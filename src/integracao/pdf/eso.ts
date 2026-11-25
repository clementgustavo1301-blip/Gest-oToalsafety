/**
 * Parser PGR/PCMSO no formato **Sistema ESO** — porte de integrador/parse_documentos.py.
 * Texto vem do pdf.js (linhas posicionadas). A maior parte é texto corrido dividido por rótulos
 * ("Exposição:", "Severidade:"…); o cabeçalho do cargo (Ambientes/Atividades/…) é lido por posição:
 * cada rótulo fica centralizado na altura da sua célula de valor.
 */
import type { Ambiente, Cargo, Dados, Empresa, Exame, Risco } from '../types'
import { textoLinha, type Linha, type Pagina } from './texto'

export const FORMATO_ESO = 'Sistema ESO'

/** linha de texto + geometria original */
interface L {
  t: string
  l: Linha
  /** y contínuo no documento (página * 10000 + y) */
  yg: number
}

const PUA = /[-]/
const colapsa = (s: string) => s.replace(/\s+/g, ' ').trim()
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const TIPOS_RISCO: Record<string, string> = {
  'ACIDENTES / MECÂNICOS': 'Acidente',
  ERGONÔMICOS: 'Ergonômico',
  FÍSICOS: 'Físico',
  QUÍMICOS: 'Químico',
  BIOLÓGICOS: 'Biológico',
}

const CAMPOS_RISCO: [string, string][] = [
  ['exposicao', 'Exposição:'],
  ['tolerancia', 'Tolerância:'],
  ['encontrado', 'Encontrado:'],
  ['perigos', 'Perigos, fontes e circunstâncias:'],
  ['metodologia', 'Metodologia:'],
  ['medidas', 'Medidas administrativas ou de organização do trabalho:'],
  ['danos', 'Possíveis danos à saúde:'],
  ['probabilidade', 'Probabilidade:'],
  ['severidade', 'Severidade:'],
  ['nivel_risco', 'Nível do Risco:'],
  ['estimativa', 'Estimativa:'],
  ['observacoes', 'Observações:'],
]

/** PGR emitido pela Ecosafety: o cabeçalho das páginas traz o CNPJ e o e-mail dela. */
export function ehEcosafety(paginas: Pagina[]): boolean {
  return paginas.slice(0, 5).some((p) => p.linhas.some((l) => /24\.724\.770\/0001-45|ecosafetyrn\.com/i.test(textoLinha(l))))
}

/**
 * Estrutura do documento do Sistema ESO (vale também para a cópia impressa sem cabeçalho/rodapé do
 * navegador — ex.: PDF assinado —, que não traz "Sistema ESO" nem a URL sistemaeso).
 */
const ESTRUTURA_ESO = [
  /^AMBIENTES LEVANTADOS \(\d+\)/,
  /^(INVENTÁRIO DE RISCOS (ACIDENTES \/ MECÂNICOS|ERGONÔMICOS|FÍSICOS|QUÍMICOS|BIOLÓGICOS)|CONTROLE MÉDICO) - /,
]

export function ehSistemaEso(paginas: Pagina[]): boolean {
  const marca = paginas
    .slice(0, 3)
    .some((p) => p.linhas.some((l) => l.itens.some((i) => /sistemaeso|Sistema ESO/i.test(i.str))))
  return marca || ESTRUTURA_ESO.every((rx) => paginas.some((p) => p.linhas.some((l) => rx.test(textoLinha(l)))))
}

/** Remove cabeçalho/rodapé repetido de cada página (URL do Sistema ESO, nº da página, data…). */
function limparPaginacao(paginas: Pagina[]): L[] {
  const lixo = [
    /^https:\/\/core\.sistemaeso\.com\.br\//,
    /^\d+\/\d+$/,
    /^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/,
    /^Sistema ESO - Documento$/,
    /^(PGR|PCMSO) - Programa de .* Rua /,
    /^CEP: [\d.-]+ – CNPJ: .* E-mail:/,
  ]
  const chave = (t: string) => t.replace(/\d+/g, '#')
  const naBorda = (p: Pagina, l: Linha) => l.y < p.altura * 0.16 || l.y > p.altura * 0.9
  const contagem = new Map<string, number>()
  for (const p of paginas)
    for (const k of new Set(p.linhas.filter((l) => naBorda(p, l)).map((l) => chave(textoLinha(l)))))
      contagem.set(k, (contagem.get(k) ?? 0) + 1)
  const repetida = (k: string) => paginas.length >= 3 && (contagem.get(k) ?? 0) >= Math.max(3, paginas.length * 0.3)
  const out: L[] = []
  for (const p of paginas)
    for (const l of p.linhas) {
      const t = textoLinha(l)
      if (lixo.some((rx) => rx.test(t))) continue
      if (naBorda(p, l) && repetida(chave(t))) continue
      out.push({ t, l, yg: p.n * 10000 + l.y })
    }
  return out
}

/**
 * Título do cargo: "CARGO <NOME> - CBO: <nº>". Sem CBO cadastrado vem só "CARGO <NOME>" — aceito se
 * estiver em maiúsculas e o nome reaparecer num título de riscos/controle médico (o texto corrido
 * também tem frases começando com "Cargo").
 */
function tituloCargo(t: string, linhas: L[]): [string, string] | null {
  const m = t.match(/^CARGO (.+?) - CBO: (\d+)/)
  if (m) return [m[1].trim(), m[2]]
  const s = t.match(/^CARGO (.+)$/)
  if (!s || t !== t.toUpperCase()) return null
  const nome = s[1].trim()
  const confirma = linhas.some(
    (x) => x.t === `CONTROLE MÉDICO - ${nome}` || (/^(INVENTÁRIO DE RISCOS|RISCOS) /.test(x.t) && x.t.endsWith(` - ${nome}`)),
  )
  return confirma ? [nome, ''] : null
}

function blocosCargo(linhas: L[]): [string, string, L[]][] {
  const fimSecao = /^\d{1,2} – [A-ZÁÉÍÓÚÇ]/
  const res: [string, string, L[]][] = []
  let atual: [string, string, L[]] | null = null
  for (const ln of linhas) {
    if (atual && fimSecao.test(ln.t)) {
      atual = null // fim da seção de cargos (ex.: "10 – GARANTIA…")
      continue
    }
    const m = /^CARGO /.test(ln.t) ? tituloCargo(ln.t, linhas) : null
    if (m) {
      atual = [m[0], m[1], []]
      res.push(atual)
    } else if (atual) atual[2].push(ln)
  }
  return res
}

/** Divide texto corrido em campos pelos rótulos conhecidos. */
function separarCampos(texto: string, campos: [string, string][]): Record<string, string> {
  const pos: [number, number, string][] = []
  for (const [chave, rot] of campos)
    for (const m of texto.matchAll(new RegExp(escRe(rot), 'g'))) pos.push([m.index!, m.index! + rot.length, chave])
  pos.sort((a, b) => a[0] - b[0])
  const d: Record<string, string> = {}
  pos.forEach(([, fim, chave], i) => {
    const prox = i + 1 < pos.length ? pos[i + 1][0] : texto.length
    d[chave] = colapsa(texto.slice(fim, prox))
  })
  return d
}

/** 'Possível (3)' -> ['Possível', 3] */
function grau(s?: string): [string | null, number | null] {
  if (!s) return [null, null]
  const m = s.match(/^(.+?)\s*\((\d+)\)/)
  return m ? [m[1].trim(), Number(m[2])] : [s, null]
}

const EPI_INICIO =
  /(?<=[A-ZÇÃÕÍ])\s(?=(?:BOTA|LUVA|PROTETOR|ÓCULOS|OCULOS|CAPACETE|MÁSCARA|MASCARA|RESPIRADOR|CINTO|AVENTAL|PERNEIRA|CREME|PROTEÇÃO|PROTECAO|BONÉ|BONE|VESTIMENTA|UNIFORME|CAMISA|CALÇA)\b)/

function parseRiscos(corpo: L[], cargo: string, prefixo: string): [Risco[], string[]] {
  let linhas = corpo
  const epis: string[] = []
  const iEpi = corpo.findIndex((x) => x.t.startsWith('EPIS - ' + cargo))
  if (iEpi >= 0) {
    // cabeçalho: "EPIS - <CARGO>" | "Risco"; linhas: EPI na coluna da esquerda, risco na da direita
    for (const x of corpo.slice(iEpi + 1)) {
      // EPI = itens do começo da linha até o primeiro espaço grande (coluna "Risco")
      const esq: typeof x.l.itens = []
      for (const it of x.l.itens) {
        if (esq.length && it.x - esq[esq.length - 1].x2 > it.tam * 2) break
        esq.push(it)
      }
      if (esq.length === x.l.itens.length && x.l.itens.length && x.l.itens[0].x > 100) break
      if (!esq.length) break
      const t = textoLinha({ y: x.l.y, itens: esq })
      if (t) epis.push(...t.split(new RegExp(`\\s{2,}|${EPI_INICIO.source}`)).map((e) => e.trim()).filter(Boolean))
    }
    linhas = corpo.slice(0, iEpi)
  }
  const texto = linhas.map((x) => x.t).join('\n')
  const tipos = Object.keys(TIPOS_RISCO).map(escRe).join('|')
  const rxSec = new RegExp(`(?:^|\\s)${escRe(prefixo)} (${tipos}) - ${escRe(cargo)}(?![\\p{L}\\p{N}_])`, 'gu')
  const secs = [...texto.matchAll(rxSec)]
  const riscos: Risco[] = []
  secs.forEach((s, i) => {
    const tipo = TIPOS_RISCO[s[1]]
    const fim = i + 1 < secs.length ? secs[i + 1].index! : texto.length
    const bloco = texto.slice(s.index! + s[0].length, fim)
    for (const parte of bloco.split(PUA).slice(1)) {
      const p = parte.trim()
      if (!p) continue
      const idx = CAMPOS_RISCO.map(([, rot]) => p.indexOf(rot)).filter((i) => i >= 0)
      const corte = idx.length ? Math.min(...idx) : p.length
      const campos = separarCampos(p.slice(corte), CAMPOS_RISCO)
      const [probT, probN] = grau(campos.probabilidade)
      const [sevT, sevN] = grau(campos.severidade)
      const met = campos.metodologia ?? ''
      riscos.push({
        tipo,
        agente: colapsa(p.slice(0, corte)),
        exposicao: campos.exposicao ?? null,
        perigos: campos.perigos ?? null,
        metodologia: met,
        tipo_avaliacao: met.includes('Quantitativo') ? 'Quantitativa' : 'Qualitativa',
        tolerancia: campos.tolerancia ?? null,
        encontrado: campos.encontrado ?? null,
        medidas: campos.medidas ?? null,
        danos: campos.danos ?? null,
        probabilidade: probT,
        probabilidade_n: probN,
        severidade: sevT,
        severidade_n: sevN,
        nivel_risco: campos.nivel_risco ?? null,
        estimativa: campos.estimativa ?? null,
        observacoes: campos.observacoes ?? null,
      })
    }
  })
  return [riscos, epis]
}

const ROTULOS_CAB = /^(Ambientes|Atividades|Jornada|IQCT|Metodologia erg\.|Recomendações):$/

/**
 * Cabeçalho do cargo por posição: rótulos na coluna da esquerda; valores à direita agrupados em blocos
 * (linhas próximas); cada bloco pertence ao rótulo que está na altura dele (rótulo centralizado na célula).
 */
function parseCabecalhoCargo(corpo: L[]) {
  const fim = corpo.findIndex((x) => /^(INVENTÁRIO DE RISCOS|CONTROLE MÉDICO|RISCOS )/.test(x.t))
  const cab = corpo.slice(0, fim < 0 ? corpo.length : fim)
  const rotulos: { nome: string; y: number; x2: number }[] = []
  const valores: { y: number; t: string }[] = []
  for (const { l } of cab) {
    const rot = l.itens.find((i) => ROTULOS_CAB.test(i.str.trim()))
    if (rot) rotulos.push({ nome: rot.str.trim().slice(0, -1), y: l.y, x2: rot.x2 })
    const xMin = rot ? rot.x2 + 2 : -Infinity
    const vals = l.itens.filter((i) => i !== rot && i.x > xMin && i.x > (rotulos[0]?.x2 ?? 0) - 2)
    if (vals.length) valores.push({ y: l.y, t: textoLinha({ y: l.y, itens: vals }) })
  }
  const passo = Math.min(...valores.slice(1).map((v, i) => v.y - valores[i].y).filter((d) => d > 1), 12)
  const blocos: { y0: number; y1: number; t: string[] }[] = []
  for (const v of valores) {
    const b = blocos[blocos.length - 1]
    if (b && v.y - b.y1 <= passo * 1.3) {
      b.y1 = v.y
      b.t.push(v.t)
    } else blocos.push({ y0: v.y, y1: v.y, t: [v.t] })
  }
  const d: Record<string, string> = {}
  for (const r of rotulos) {
    const b = blocos.find((x) => r.y >= x.y0 - 3 && r.y <= x.y1 + 3)
    if (b) d[r.nome] = colapsa(b.t.join(' '))
  }
  const ambientes: string[] = []
  let principal: string | null = null
  for (let a of (d.Ambientes ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    if (a.includes('(Ambiente Principal)')) {
      a = a.replace('(Ambiente Principal)', '').trim()
      principal = a
    }
    ambientes.push(a)
  }
  return {
    ambientes,
    ambiente_principal: principal ?? ambientes[0] ?? null,
    atividades: d.Atividades ?? null,
    jornada: d.Jornada ?? null,
    iqct: d.IQCT ?? null,
    metodologia_erg: d['Metodologia erg.'] ?? null,
    recomendacoes: d['Recomendações'] ?? null,
  }
}

function parseExames(corpo: L[]): Exame[] {
  const ini = corpo.findIndex((x) => x.t.startsWith('CONTROLE MÉDICO - '))
  if (ini < 0) return []
  let fim = corpo.findIndex((x, i) => i > ini && (x.t.startsWith('*Nos casos de mudança') || x.t.startsWith('RISCOS ')))
  if (fim < 0) fim = corpo.length
  const bloco = corpo.slice(ini + 1, fim)
  // coluna das marcações começa no 1º "Fazer no/na"
  const xDir = Math.min(
    ...bloco.flatMap((x) => x.l.itens.filter((i) => /^Fazer n[oa] /.test(i.str.trim())).map((i) => i.x - 14)),
    Infinity,
  )
  type Ex = { nome: string[]; codigo: string; obs: string[]; y0: number; y1: number; dir: string[] }
  const exames: Ex[] = []
  let modo: 'nome' | 'obs' | null = null
  const esquerda: { yg: number; t: string }[] = []
  const direita: { yg: number; t: string }[] = []
  for (const x of bloco) {
    const e = x.l.itens.filter((i) => i.x < xDir)
    const d = x.l.itens.filter((i) => i.x >= xDir)
    if (e.length) esquerda.push({ yg: x.yg, t: textoLinha({ y: x.l.y, itens: e }) })
    if (d.length) direita.push({ yg: x.yg, t: textoLinha({ y: x.l.y, itens: d }) })
  }
  let pend: string[] = []
  for (const { yg, t } of esquerda) {
    const ult = exames[exames.length - 1]
    const cod = t.match(/^Código\(s\) eSocial:\s*(\d+)/)
    if (cod && ult) {
      ult.codigo = cod[1]
      ult.y1 = yg
      modo = null
    } else if (t.startsWith('Observações:') && ult) {
      modo = 'obs'
      const resto = t.slice('Observações:'.length).trim()
      if (resto) ult.obs.push(resto)
      ult.y1 = yg
    } else if (t.endsWith(':') && (modo !== 'obs' || !ult || ult.obs.length)) {
      exames.push({ nome: [...pend, t.slice(0, -1)], codigo: '', obs: [], y0: yg, y1: yg, dir: [] })
      pend = []
      modo = 'nome'
    } else if (modo === 'obs' && ult) {
      ult.obs.push(t)
      ult.y1 = yg
    } else pend.push(t)
  }
  // grupos de marcações (linhas próximas) vão para o exame mais próximo na altura
  const grupos: { y0: number; y1: number; t: string[] }[] = []
  for (const r of direita) {
    const g = grupos[grupos.length - 1]
    if (g && r.yg - g.y1 <= 12) {
      g.y1 = r.yg
      g.t.push(r.t)
    } else grupos.push({ y0: r.yg, y1: r.yg, t: [r.t] })
  }
  for (const g of grupos) {
    const c = (g.y0 + g.y1) / 2
    const alvo = exames.reduce<Ex | null>(
      (m, e) => (!m || Math.abs((e.y0 + e.y1) / 2 - c) < Math.abs((m.y0 + m.y1) / 2 - c) ? e : m),
      null,
    )
    alvo?.dir.push(...g.t)
  }
  return exames.map((e) => {
    const c = e.dir.join('\n')
    const per = c.match(/periódico será feito a cada (\d+) meses/)
    return {
      exame: colapsa(e.nome.join(' ')),
      codigo_esocial: e.codigo,
      admissional: c.includes('Fazer no Admissional'),
      demissional: c.includes('Fazer no Demissional'),
      retorno: c.includes('Fazer no Retorno Ao Trabalho'),
      mudanca_risco: c.includes('Fazer na Mudança de Riscos'),
      periodico: c.includes('Fazer no Periódico'),
      periodicidade_meses: per ? Number(per[1]) : null,
      observacoes: e.obs.length ? e.obs[0] : null,
    }
  })
}

function parseAmbientes(linhas: L[]): Ambiente[] {
  // "AMBIENTES LEVANTADOS (N)"; cada ambiente: marcador + nome, depois "Descrição do Ambiente: …" (pode quebrar)
  const ini = linhas.findIndex((x) => /^AMBIENTES LEVANTADOS \(\d+\)/.test(x.t))
  if (ini < 0) return []
  const res: { nome: string; descricao: string[] }[] = []
  for (const { t } of linhas.slice(ini + 1)) {
    if (/^CARGO /.test(t)) break
    if (PUA.test(t)) {
      const nome = t.replace(new RegExp(PUA.source, 'g'), '').trim()
      const m = nome.match(/^(.+?) Descrição do Ambiente:\s*(.*)$/)
      res.push(m ? { nome: m[1].trim(), descricao: m[2] ? [m[2]] : [] } : { nome, descricao: [] })
    } else if (res.length) {
      const m = t.match(/^Descrição do Ambiente:\s*(.*)$/)
      res[res.length - 1].descricao.push(m ? m[1] : t)
    }
  }
  return res.map((a) => ({ nome: a.nome, descricao: colapsa(a.descricao.join(' ')) }))
}

function parseEmpresa(linhas: L[], doc: 'pgr' | 'pcmso'): Record<string, string> {
  const texto = linhas
    .slice(0, 80)
    .map((x) => x.t)
    .join('\n')
  const emp: Record<string, string> = {}
  let m = texto.match(/^(?:Empregador:\s*)?(.+?) \(Grau de Risco: (\d)\)/m)
  if (m) [emp.razao_social, emp.grau_risco] = [m[1].trim(), m[2]]
  const cnpjs = [...texto.matchAll(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g)].map((x) => x[0]).filter((c) => c !== '24.724.770/0001-45')
  if (cnpjs.length) emp.cnpj = cnpjs[0]
  m = texto.match(/\((\d{4}-\d\/\d{2})\)\s*(.+)/)
  if (m) [emp.cnae, emp.atividade] = [m[1], m[2].trim()]
  m = texto.match(/INÍCIO DA VALIDADE:\s*(\d{2}\/\d{2}\/\d{4})\s*REVISAR ATÉ:\s*(\d{2}\/\d{2}\/\d{4})/)
  if (m) [emp[`${doc}_inicio`], emp[`${doc}_validade`]] = [m[1], m[2]]
  return emp
}

export function gerarEso(pgrPags: Pagina[], pcmsoPags: Pagina[]): Dados {
  const pgr = limparPaginacao(pgrPags)
  const pcmso = limparPaginacao(pcmsoPags)
  const avisos: string[] = []
  const empresa = parseEmpresa(pgr, 'pgr')
  for (const [k, v] of Object.entries(parseEmpresa(pcmso, 'pcmso'))) if (k.startsWith('pcmso_')) empresa[k] = v

  const cargos = new Map<string, Cargo>()
  for (const [nome, cbo, corpo] of blocosCargo(pgr)) {
    const [riscos, epis] = parseRiscos(corpo, nome, 'INVENTÁRIO DE RISCOS')
    cargos.set(nome, { cargo: nome, cbo, ...parseCabecalhoCargo(corpo), riscos, epis, exames: [] })
  }
  for (const [nome, cbo, corpo] of blocosCargo(pcmso)) {
    let c = cargos.get(nome)
    if (!c) {
      c = { cargo: nome, cbo, ...parseCabecalhoCargo(corpo), riscos: [], epis: [], exames: [], so_no_pcmso: true }
      cargos.set(nome, c)
    }
    c.exames = parseExames(corpo)
    if (c.cbo !== cbo) avisos.push(`CBO diverge ${nome}: PGR ${c.cbo} x PCMSO ${cbo}`)
    const [riscosPc] = parseRiscos(corpo, nome, 'RISCOS')
    const agPgr = new Set(c.riscos.map((r) => r.agente))
    const agPc = new Set(riscosPc.map((r) => r.agente))
    const soPgr = [...agPgr].filter((a) => !agPc.has(a)).sort()
    const soPc = [...agPc].filter((a) => !agPgr.has(a)).sort()
    if (soPgr.length || soPc.length) c.divergencia_riscos_pgr_pcmso = { so_pgr: soPgr, so_pcmso: soPc }
  }
  const ambientes = parseAmbientes(pgr)
  return { formato: FORMATO_ESO, empresa: empresa as unknown as Empresa, ambientes, cargos: [...cargos.values()], avisos }
}
