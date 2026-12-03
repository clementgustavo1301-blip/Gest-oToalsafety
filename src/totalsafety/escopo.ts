/**
 * Escopo do contrato: lê a "CLÁUSULA 1 — DO OBJETO" do texto do contrato e separa em
 * parágrafos (1.1, 1.2…), grupos (1.1.1 Título:) com itens a) b)… e subitens (i) (ii)…, e "Parágrafo único".
 * Função pura (recebe as linhas de cada página); quem abre o PDF é escopoPdf.ts.
 */

export interface ItemEscopo {
  letra: string
  texto: string
  sub: { marca: string; texto: string }[]
}

export interface GrupoEscopo {
  numero: string
  titulo: string
  itens: ItemEscopo[]
}

export interface Escopo {
  /** título da cláusula, ex. "DO OBJETO" */
  titulo: string
  paragrafos: { numero: string; texto: string }[]
  grupos: GrupoEscopo[]
  observacoes: string[]
}

/** Resultado da leitura do PDF: o escopo ou o motivo de não ter (PDF sem texto, sem Cláusula 1). */
export type LeituraEscopo = { escopo: Escopo } | { erro: string }

// cabeçalho de cláusula: "CLÁUSULA 1 — DO OBJETO", "CLÁUSULA PRIMEIRA - DO OBJETO" (maiúsculas; "Cláusula 8 deste…" no meio do texto não conta)
const CLAUSULA = /^CL[ÁA]USULA\s+(\d+|[A-ZÇÃÁÉÍÓÚÂÊÔ]+)\b\s*[—–:-]?\s*(.*)$/
const PRIMEIRA = /^(1|PRIMEIRA)$/
const GRUPO = /^(\d+\.\d+\.\d+)\.?\s+(.+)$/
const PARAGRAFO = /^(\d+\.\d+)\.?\s+(.+)$/
const ITEM = /^([a-z])\)\s*(.*)$/
const SUBITEM = /^\(([ivx]+)\)\s*(.*)$/i
const NOTA = /^Par[áa]grafo\s+(?:[úu]nico|\d+\S*|primeiro|segundo|terceiro)\s*[-–—:.]?\s*(.*)$/i

/** Junta linha quebrada: "NR-" + "07" → "NR-07"; o resto com espaço. */
function juntar(a: string, b: string): string {
  if (!a) return b
  if (/[A-Za-z]-$/.test(a)) return a + b
  return `${a} ${b}`
}

/** Linhas que se repetem em várias páginas (timbre, endereço, rodapé) e número de página. */
function linhasDeTimbre(paginas: string[][]): Set<string> {
  const conta = new Map<string, number>()
  for (const p of paginas) for (const l of new Set(p)) conta.set(l, (conta.get(l) ?? 0) + 1)
  const min = Math.max(2, Math.ceil(paginas.length / 2))
  return new Set([...conta].filter(([, n]) => n >= min).map(([l]) => l))
}

const ehNumeroDePagina = (l: string) => /^(p[áa]g(ina)?\.?\s*)?\d+(\s*(de|\/)\s*\d+)?$/i.test(l)

/** Escopo da Cláusula 1, ou null se o texto não tem a cláusula. */
export function escopoDoContrato(paginas: string[][]): Escopo | null {
  const limpas = paginas.map((p) => p.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean))
  const timbre = paginas.length > 1 ? linhasDeTimbre(limpas) : new Set<string>()
  // número de página só na primeira/última linha (no meio pode ser texto quebrado, ex. "NR-" + "01")
  const linhas = limpas.flatMap((p) => p.filter((l, i) => !timbre.has(l) && !((i === 0 || i === p.length - 1) && ehNumeroDePagina(l))))

  const ini = linhas.findIndex((l) => PRIMEIRA.test(CLAUSULA.exec(l)?.[1] ?? ''))
  if (ini < 0) return null
  const resto = linhas.slice(ini + 1)
  const fimRel = resto.findIndex((l) => CLAUSULA.test(l))
  const corpo = fimRel < 0 ? resto : resto.slice(0, fimRel)

  const escopo: Escopo = {
    titulo: (CLAUSULA.exec(linhas[ini])?.[2] ?? '').trim(),
    paragrafos: [],
    grupos: [],
    observacoes: [],
  }
  // onde a linha de continuação vai: o último bloco aberto
  let anexar: ((l: string) => void) | null = null
  let grupo: GrupoEscopo | null = null
  let item: ItemEscopo | null = null

  for (const l of corpo) {
    let m: RegExpExecArray | null
    if ((m = GRUPO.exec(l))) {
      const g: GrupoEscopo = { numero: m[1], titulo: m[2], itens: [] }
      grupo = g
      item = null
      escopo.grupos.push(g)
      anexar = (x) => (g.titulo = juntar(g.titulo, x))
    } else if ((m = PARAGRAFO.exec(l))) {
      const p = { numero: m[1], texto: m[2] }
      grupo = null
      item = null
      escopo.paragrafos.push(p)
      anexar = (x) => (p.texto = juntar(p.texto, x))
    } else if ((m = SUBITEM.exec(l)) && item) {
      const s = { marca: m[1].toLowerCase(), texto: m[2] }
      item.sub.push(s)
      anexar = (x) => (s.texto = juntar(s.texto, x))
    } else if ((m = ITEM.exec(l)) && grupo) {
      const it: ItemEscopo = { letra: m[1], texto: m[2], sub: [] }
      item = it
      grupo.itens.push(it)
      anexar = (x) => (it.texto = juntar(it.texto, x))
    } else if ((m = NOTA.exec(l))) {
      const i = escopo.observacoes.push(m[1]) - 1
      grupo = null
      item = null
      anexar = (x) => (escopo.observacoes[i] = juntar(escopo.observacoes[i], x))
    } else anexar?.(l)
  }

  for (const g of escopo.grupos) g.titulo = g.titulo.replace(/\s*:$/, '')
  if (!escopo.paragrafos.length && !escopo.grupos.length) return null
  return escopo
}

/** Total de itens (a, b, c…) do escopo. */
export const itensDoEscopo = (e: Escopo) => e.grupos.reduce((n, g) => n + g.itens.length, 0)
