/**
 * Cliente da API SGG v3 pela função da Vercel `api/sgg.js` (/api/sgg?sgg_recurso=setor&… → app.sgg.net.br/api/v3/setor/).
 * A chave do SGG fica só no servidor (SGG_API_KEY); o navegador manda o token de login do Supabase,
 * e a função confere se o usuário tem vínculo aprovado com acesso à aba Integração.
 *
 * Regras da doc (docs/API SGG/Autenticação SGG.md):
 * - URL termina com "/".
 * - POST/PUT: form-urlencoded com campo `json` = string JSON.
 * - GET: paginador[pagina], paginador[tamanho] (máx 100); resposta {resultado, temProximaPagina}.
 * - Limite 60 req/min (05h-20h) -> fila global com intervalo mínimo.
 * - D001 em GET = sucesso com retorno vazio.
 * - Observado (2026-11-13): erros podem vir com HTTP 200 e corpo {statusCode, statusMsg}
 *   (ex.: D001 vazio, S006 acesso negado). Tratado em statusLogico().
 */
import { supabase } from '../../lib/supabase'
import { diag } from './diagnostico'
import { registrarLog } from './log'

const INTERVALO_MS = 1050

export class SggErro extends Error {
  status: number
  codigo?: string
  msg: string
  corpo: unknown
  constructor(status: number, corpo: unknown) {
    // SGG usa {erro,msg} (HTTP 400) ou {statusCode,statusMsg} (às vezes HTTP 200)
    const c = corpo as { erro?: string; msg?: string; statusCode?: string; statusMsg?: string } | null
    // 502/503/504 em HTML: página de erro do CloudFront na frente do SGG (o servidor deles não respondeu)
    const gateway = typeof corpo === 'string' && /<html|<!doctype/i.test(corpo)
    const codigo = gateway ? `G${status}` : (c?.erro ?? c?.statusCode)
    const msg = gateway
      ? 'O servidor do SGG não respondeu (erro de gateway do SGG)'
      : (c?.msg ?? c?.statusMsg ?? String(corpo).slice(0, 200))
    super(`HTTP ${status}${codigo ? ' ' + codigo : ''} — ${msg}`)
    this.status = status
    this.codigo = codigo
    this.msg = msg
    this.corpo = corpo
  }
}

/**
 * O SGG devolve o sucesso de POST/PUT com JSON inválido (aspas não escapadas):
 *   {"returnInfo":"{"type":"SUCESSO","msg":"Cadastro efetuado com sucesso","id":"1510"}","statusCode":"D000",...}
 * Extrai os campos por expressão regular. O erro também pode vir aí dentro, com statusCode D000 por fora
 * (visto em 2026-12-03): {"returnInfo":"{"erro":"D23015","msg":"Já existe um arquivo…"}","statusCode":"D000",...}
 */
function respostaQuebrada(texto: string): unknown {
  const campo = (nome: string) => texto.match(new RegExp(`"${nome}"\\s*:\\s*"([^"]*)"`))?.[1]
  const statusCode = campo('statusCode')
  if (!statusCode && !campo('id') && !campo('codigo') && !campo('erro')) return texto
  const id = campo('id') ?? campo('codigo')
  return {
    erro: campo('erro'),
    statusCode,
    statusMsg: campo('statusMsg'),
    tipo: campo('type'),
    msg: campo('msg'),
    id: id && /^\d+$/.test(id) ? Number(id) : id,
  }
}

/** returnInfo com JSON válido (objeto, ou texto com aspas escapadas): junta os campos de dentro aos de fora. */
function desembrulhar(body: unknown): unknown {
  const b = body as { returnInfo?: unknown } | null
  if (!b || typeof b !== 'object' || !b.returnInfo) return body
  let dentro = b.returnInfo
  if (typeof dentro === 'string') {
    try {
      dentro = JSON.parse(dentro)
    } catch {
      return body
    }
  }
  return dentro && typeof dentro === 'object' && !Array.isArray(dentro) ? { ...b, ...dentro } : body
}

/** Erro "lógico" do SGG mesmo com HTTP 200: {statusCode:'S006', ...}. D000 = sem problema. */
function statusLogico(body: unknown): string | undefined {
  const b = body as { erro?: string; statusCode?: string; tipo?: string } | null
  // erro de dentro do returnInfo vale mais que o D000 de fora
  if (typeof b?.erro === 'string' && b.erro && b.erro !== 'D000') return b.erro
  const sc = b?.statusCode
  if (typeof sc === 'string' && sc !== 'D000') return sc
  // returnInfo com "type" diferente de SUCESSO (ex.: ERRO) também é falha
  if (typeof b?.tipo === 'string' && b.tipo.toUpperCase() !== 'SUCESSO') return b.tipo
  return undefined
}

// Fila global: serializa TODAS as chamadas ao SGG com intervalo mínimo.
let fila: Promise<unknown> = Promise.resolve()
let ultima = 0
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Erros de gateway (SGG fora do ar por instantes): repete a chamada, esperando 5 s e depois 10 s. */
const GATEWAY = new Set([502, 503, 504])
const REPETE_GATEWAY = 2

function enfileirar<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const p = fila.then(async () => {
    signal?.throwIfAborted() // tela trocou de empresa: não gasta a vez na fila
    const espera = ultima + INTERVALO_MS - Date.now()
    if (espera > 0) await dormir(espera)
    ultima = Date.now()
    return fn()
  })
  fila = p.catch(() => undefined)
  return p
}

/** Enviado que fica no Log: nos recursos de saúde só os códigos (sem resultado, sem PDF e sem CPF). */
export function enviadoLog(recurso: string, corpo: unknown): unknown {
  if (!SIGILOSOS.has(recurso) || !corpo || typeof corpo !== 'object') return corpo
  const codigos = Object.entries(corpo).filter(([k, v]) => /^(id_|data|paginador)/.test(k) && !/CPF/i.test(String(v)))
  return { ...Object.fromEntries(codigos), obs: 'dados de saúde não ficam no log' }
}

type Params = Record<string, string | number | undefined>

function urlDe(recurso: string, params?: Params, formato: Formato = 'json') {
  const u = new URL('/api/sgg', window.location.origin)
  u.searchParams.set('sgg_recurso', recurso.replace(/^\/|\/$/g, ''))
  // a função da Vercel lê o corpo como JSON e o remonta no formato pedido (api/sgg.js)
  if (formato !== 'json') u.searchParams.set('sgg_formato', formato)
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== '') u.searchParams.set(k, String(v))
  return u.pathname + u.search
}

/** Dados de saúde não ficam guardados no Log: só a quantidade de registros. */
const SIGILOSOS = new Set(['exames-realizados', 'agendamento', 'exames-realizados-documento', 'aso', 'solicitacoes-exames'])
function resumoLog(recurso: string, body: unknown): unknown {
  const r = (body as { resultado?: unknown } | null)?.resultado
  return SIGILOSOS.has(recurso) && Array.isArray(r) ? `${r.length} registro(s) — dados de saúde não ficam no log` : body
}

/**
 * Formas de mandar o corpo. O normal é 'json' (confirmado em /empresa/, /setor/, /cargo/). Nos recursos do ASO a
 * doc se contradiz e o SGG respondeu D012 ao JSON puro em 2026-12-03: tenta as outras até uma ser aceita.
 */
type Formato = 'json' | 'formulario' | 'json_ascii' | 'multipart'
/** 'json_ascii' primeiro: foi o aceito em /exames-realizados-documento/ em 2026-12-03 (json e formulário deram D012) */
const FORMATOS: Formato[] = ['json_ascii', 'json', 'formulario', 'multipart']
const VARIOS_FORMATOS = new Set(['exames-realizados', 'aso', 'exames-realizados-documento'])
/** o que já funcionou em cada recurso (enquanto a página estiver aberta) */
const formatoBom = new Map<string, Formato>()

/** Grava tentando os formatos. D011/D012 = o SGG não leu o JSON, logo não gravou: repetir não duplica. */
async function gravar(metodo: 'POST' | 'PUT', recurso: string, corpo: unknown) {
  if (!VARIOS_FORMATOS.has(recurso)) return requisitar(metodo, recurso, undefined, corpo)
  const bom = formatoBom.get(recurso)
  let primeiro: unknown
  for (const f of bom ? [bom, ...FORMATOS.filter((x) => x !== bom)] : FORMATOS) {
    try {
      const r = await requisitar(metodo, recurso, undefined, corpo, undefined, f)
      aceitou(recurso, f)
      // a resposta destes recursos só tem códigos; guarda o começo para ver o que o SGG devolve
      diag('sgg_resposta', { recurso, resposta: (typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 400) })
      return r
    } catch (e) {
      const cod = e instanceof SggErro ? e.codigo : undefined
      if (cod !== 'D011' && cod !== 'D012') {
        // outro código do SGG (ex.: D23012) = o JSON foi lido: este formato serve
        if (cod && /^D\d/.test(cod)) aceitou(recurso, f)
        throw e
      }
      diag('sgg_formato', { recurso, formato: f, aceito: false, codigo: cod, kb: Math.round(JSON.stringify(corpo).length / 1024) })
      primeiro ??= e
    }
  }
  throw primeiro
}
function aceitou(recurso: string, f: Formato) {
  if (formatoBom.get(recurso) === f) return
  formatoBom.set(recurso, f)
  diag('sgg_formato', { recurso, formato: f, aceito: true })
}

/** Token do login (Supabase) do usuário; a função da Vercel só repassa ao SGG com ele. */
async function tokenLogin(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new SggErro(401, { erro: 'L401', msg: 'Sessão expirada' })
  return token
}

async function requisitar(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', recurso: string, params?: Params, corpo?: unknown, signal?: AbortSignal, formato: Formato = 'json') {
  const pLog = enviadoLog(recurso, params)
  const cLog = enviadoLog(recurso, corpo)
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const token = await tokenLogin()
    const resp = await enfileirar(() =>
      fetch(urlDe(recurso, params, formato), {
        method: metodo,
        // Corpo = JSON puro (spec: in body, consumes application/json). O exemplo "curl -d json=..." da doc
        // está errado em /empresa/: como formulário o SGG responde D012. Confirmado em 2026-11-13 (id 1510).
        // Nos recursos do ASO a função da Vercel remonta o corpo no formato pedido (sgg_formato).
        headers: {
          Authorization: `Bearer ${token}`,
          ...(corpo !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
        },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        signal,
      }),
      signal,
    )
    if (resp.status === 429) {
      registrarLog({ metodo, recurso, params: pLog, corpo: cLog, status: 429, resposta: 'limite excedido; aguardando' })
      await dormir(15000 * (tentativa + 1))
      continue
    }
    // POST de empresa e de exame não repete: se o SGG gravou antes de falhar, a 2ª tentativa criaria outro cadastro.
    // Nos demais, a repetição de algo já gravado volta como "já existe" (JA_EXISTE), que conta como sucesso.
    const podeRepetir = !(metodo === 'POST' && ['empresa', 'exames-realizados'].includes(recurso.replace(/^\/|\/$/g, '')))
    if (GATEWAY.has(resp.status) && podeRepetir && tentativa < REPETE_GATEWAY) {
      registrarLog({ metodo, recurso, params: pLog, corpo: cLog, status: resp.status, resposta: 'SGG não respondeu; repetindo' })
      await dormir(5000 * (tentativa + 1))
      continue
    }
    const texto = (await resp.text()).replace(/^\uFEFF/, '')
    let body: unknown = texto
    try {
      body = desembrulhar(JSON.parse(texto))
    } catch {
      body = respostaQuebrada(texto)
    }
    registrarLog({ metodo, recurso, params: pLog, corpo: cLog, status: resp.status, resposta: resumoLog(recurso, body) })
    if (!resp.ok || statusLogico(body)) {
      const erro = new SggErro(resp.status, body)
      // D001 = consulta vazia, não é erro
      if (erro.codigo !== 'D001') diag('sgg_erro', { metodo, recurso, status: resp.status, codigo: erro.codigo, msg: erro.msg.slice(0, 200), tentativa })
      return Promise.reject(erro)
    }
    return body
  }
  throw new SggErro(429, { erro: '429', msg: 'Limite de requisições excedido' })
}

/** GET paginado: retorna todos os registros (D001 = vazio). */
export async function sggListar<T>(recurso: string, params: Params = {}, signal?: AbortSignal): Promise<T[]> {
  const out: T[] = []
  for (let pagina = 0; ; pagina++) {
    let body: { resultado?: T | T[]; temProximaPagina?: boolean }
    try {
      body = (await requisitar('GET', recurso, {
        'paginador[pagina]': pagina,
        'paginador[tamanho]': 100,
        ...params,
      }, undefined, signal)) as typeof body
    } catch (e) {
      if (e instanceof SggErro && e.codigo === 'D001') return out
      throw e
    }
    const r = body.resultado
    if (Array.isArray(r)) out.push(...r)
    else if (r) out.push(r)
    if (!body.temProximaPagina) return out
  }
}

export interface SggSucesso {
  codigo?: number
  /** POST/PUT: vem em returnInfo ({"type":"SUCESSO","msg":…,"id":"1510"}) */
  id?: number
  tipo?: string
  /** POST /empresa/ */
  idEmpresa?: number
  msg?: string
}

export const sggPost = (recurso: string, corpo: unknown) => gravar('POST', recurso, corpo) as Promise<SggSucesso>
export const sggPut = (recurso: string, corpo: unknown) => gravar('PUT', recurso, corpo) as Promise<SggSucesso>
