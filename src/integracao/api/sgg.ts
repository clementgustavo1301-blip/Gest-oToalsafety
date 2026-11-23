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
 * Extrai os campos por expressão regular.
 */
function respostaQuebrada(texto: string): unknown {
  const campo = (nome: string) => texto.match(new RegExp(`"${nome}"\\s*:\\s*"([^"]*)"`))?.[1]
  const statusCode = campo('statusCode')
  if (!statusCode && !campo('id')) return texto
  const id = campo('id')
  return {
    statusCode,
    statusMsg: campo('statusMsg'),
    tipo: campo('type'),
    msg: campo('msg'),
    id: id && /^\d+$/.test(id) ? Number(id) : id,
  }
}

/** Erro "lógico" do SGG mesmo com HTTP 200: {statusCode:'S006', ...}. D000 = sem problema. */
function statusLogico(body: unknown): string | undefined {
  const b = body as { statusCode?: string; tipo?: string } | null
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

function enfileirar<T>(fn: () => Promise<T>): Promise<T> {
  const p = fila.then(async () => {
    const espera = ultima + INTERVALO_MS - Date.now()
    if (espera > 0) await dormir(espera)
    ultima = Date.now()
    return fn()
  })
  fila = p.catch(() => undefined)
  return p
}

type Params = Record<string, string | number | undefined>

function urlDe(recurso: string, params?: Params) {
  const u = new URL('/api/sgg', window.location.origin)
  u.searchParams.set('sgg_recurso', recurso.replace(/^\/|\/$/g, ''))
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== '') u.searchParams.set(k, String(v))
  return u.pathname + u.search
}

/** Token do login (Supabase) do usuário; a função da Vercel só repassa ao SGG com ele. */
async function tokenLogin(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new SggErro(401, { erro: 'L401', msg: 'Sessão expirada' })
  return token
}

async function requisitar(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', recurso: string, params?: Params, corpo?: unknown) {
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const token = await tokenLogin()
    const resp = await enfileirar(() =>
      fetch(urlDe(recurso, params), {
        method: metodo,
        // Corpo = JSON puro (spec: in body, consumes application/json). O exemplo "curl -d json=..." da doc
        // está errado: enviado como formulário o SGG responde D012 "JSON informado com formato incorreto".
        // Confirmado em 2026-11-13 (POST /empresa/ → id 1510).
        headers: {
          Authorization: `Bearer ${token}`,
          ...(corpo !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
        },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      }),
    )
    if (resp.status === 429) {
      registrarLog({ metodo, recurso, params, corpo, status: 429, resposta: 'limite excedido; aguardando' })
      await dormir(15000 * (tentativa + 1))
      continue
    }
    // POST de empresa não repete: se o SGG gravou antes de falhar, a 2ª tentativa criaria outro cadastro.
    // Nos demais, a repetição de algo já gravado volta como "já existe" (JA_EXISTE), que conta como sucesso.
    const podeRepetir = !(metodo === 'POST' && recurso.replace(/^\/|\/$/g, '') === 'empresa')
    if (GATEWAY.has(resp.status) && podeRepetir && tentativa < REPETE_GATEWAY) {
      registrarLog({ metodo, recurso, params, corpo, status: resp.status, resposta: 'SGG não respondeu; repetindo' })
      await dormir(5000 * (tentativa + 1))
      continue
    }
    const texto = (await resp.text()).replace(/^\uFEFF/, '')
    let body: unknown = texto
    try {
      body = JSON.parse(texto)
    } catch {
      body = respostaQuebrada(texto)
    }
    registrarLog({ metodo, recurso, params, corpo, status: resp.status, resposta: body })
    if (!resp.ok || statusLogico(body)) throw new SggErro(resp.status, body)
    return body
  }
  throw new SggErro(429, { erro: '429', msg: 'Limite de requisições excedido' })
}

/** GET paginado: retorna todos os registros (D001 = vazio). */
export async function sggListar<T>(recurso: string, params: Params = {}): Promise<T[]> {
  const out: T[] = []
  for (let pagina = 0; ; pagina++) {
    let body: { resultado?: T | T[]; temProximaPagina?: boolean }
    try {
      body = (await requisitar('GET', recurso, {
        'paginador[pagina]': pagina,
        'paginador[tamanho]': 100,
        ...params,
      })) as typeof body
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

export const sggPost = (recurso: string, corpo: unknown) => requisitar('POST', recurso, undefined, corpo) as Promise<SggSucesso>
export const sggPut = (recurso: string, corpo: unknown) => requisitar('PUT', recurso, undefined, corpo) as Promise<SggSucesso>
