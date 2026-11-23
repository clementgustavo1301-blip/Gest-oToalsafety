/**
 * Texto posicionado a partir do pdf.js (TextItem: str + transform[4]=x, transform[5]=y da linha de base,
 * origem embaixo à esquerda). Agrupa itens em linhas (mesma linha de base) ordenadas de cima p/ baixo.
 * Não depende do navegador: recebe o documento já aberto (navegador ou Node nos testes).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'

export interface Item {
  x: number
  /** fim horizontal (x + largura) */
  x2: number
  /** topo da linha, medido de cima para baixo */
  y: number
  /** tamanho da fonte (pt) */
  tam: number
  str: string
}

export interface Linha {
  y: number
  itens: Item[]
}

export interface Pagina {
  n: number
  largura: number
  altura: number
  linhas: Linha[]
}

export async function lerPaginas(doc: PDFDocumentProxy, ate = doc.numPages): Promise<Pagina[]> {
  const out: Pagina[] = []
  for (let n = 1; n <= Math.min(ate, doc.numPages); n++) {
    const page = await doc.getPage(n)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const itens: Item[] = []
    for (const it of tc.items) {
      if (!('str' in it) || !it.str.trim()) continue
      const [a, b, , , x, y] = it.transform as number[]
      const tam = Math.hypot(a, b) || it.height || 8
      itens.push({ x, x2: x + it.width, y: vp.height - y, tam, str: it.str })
    }
    out.push({ n, largura: vp.width, altura: vp.height, linhas: agruparLinhas(itens) })
    page.cleanup()
  }
  return out
}

/** Itens com a mesma linha de base (tolerância ~30% da fonte) formam uma linha. */
export function agruparLinhas(itens: Item[]): Linha[] {
  const ord = [...itens].sort((p, q) => p.y - q.y || p.x - q.x)
  const linhas: Linha[] = []
  for (const it of ord) {
    const ult = linhas[linhas.length - 1]
    if (ult && Math.abs(it.y - ult.y) <= Math.max(1.5, it.tam * 0.3)) ult.itens.push(it)
    else linhas.push({ y: it.y, itens: [it] })
  }
  for (const l of linhas) {
    l.itens.sort((p, q) => p.x - q.x)
    // "negrito falso": o mesmo texto desenhado várias vezes quase na mesma posição
    l.itens = l.itens.filter(
      (it, i) => !l.itens.slice(0, i).some((o) => o.str === it.str && Math.abs(o.x - it.x) < it.tam * 0.5),
    )
  }
  return linhas
}

/** Texto corrido da linha: itens em ordem com um espaço entre palavras separadas. */
export function textoLinha(l: Linha): string {
  let s = ''
  let fim = -Infinity
  for (const it of l.itens) {
    const gap = it.x - fim
    if (s && gap > it.tam * 0.12 && !s.endsWith(' ') && !it.str.startsWith(' ')) s += ' '
    s += it.str
    fim = it.x2
  }
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Linha "em grade" (como `pdftotext -table`): cada item vai para a coluna round((x - x0) / cw).
 * Colunas largas separadas por 3+ espaços; usado pelo parser Vida Care, que divide colunas por posição.
 */
export function linhaGrade(l: Linha, x0: number, cw: number): string {
  let s = ''
  for (const it of l.itens) {
    const txt = it.str
    const col = Math.max(0, Math.round((it.x - x0) / cw))
    if (col > s.length) s += ' '.repeat(col - s.length)
    else if (s && !s.endsWith(' ') && !txt.startsWith(' ')) s += ' '
    s += txt
  }
  return s.replace(/\s+$/, '')
}
