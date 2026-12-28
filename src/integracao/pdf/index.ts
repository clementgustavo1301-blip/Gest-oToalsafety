/**
 * Leitura dos PDFs no navegador (pdf.js). Detecta o formato (Sistema ESO, Vida Care ou GHER) e gera o mesmo
 * `Dados` do integrador Python. Nada é enviado a servidor.
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Dados, FichaFuncionario } from '../types'
import { agruparAsos, asoCompleto, asoDaPagina, combinarAsos, ehAso, type AsoLido } from './aso'
import { ehEcosafety, ehSistemaEso, gerarEso } from './eso'
import { ehPcmsoGher, ehPgrGher, gerarGher } from './gher'
import { ehFichaRegistro, lerFichas } from './ficha'
import { ocrPaginas, type Progresso } from './ocr'
import { combinarFichas, ehRegistroEmpregado, fichaCompleta, fichaDeRegistro } from './registro'
import { lerPaginas, textoLinha, type Pagina } from './texto'
import { ehVidaCare, gerarVidaCare } from './vidacare'

GlobalWorkerOptions.workerSrc = workerUrl

async function paginas(arquivo: File): Promise<Pagina[]> {
  const tarefa = getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  try {
    return await lerPaginas(await tarefa.promise)
  } finally {
    await tarefa.destroy() // libera o worker/documento (destroy fica na tarefa de carregamento)
  }
}

export async function lerDocumentos(pgr: File, pcmso: File): Promise<Dados> {
  const [p1, p2] = await Promise.all([paginas(pgr), paginas(pcmso)])
  const vc = [ehVidaCare(p1), ehVidaCare(p2)]
  if (vc[0] || vc[1]) {
    if (!(vc[0] && vc[1])) throw new Error('PGR e PCMSO são de fornecedores diferentes (só um é Vida Care).')
    return { ...gerarVidaCare(p1, p2), emissor_ecosafety: false }
  }
  if (ehSistemaEso(p1) && ehSistemaEso(p2)) return { ...gerarEso(p1, p2), emissor_ecosafety: ehEcosafety(p1) }
  const gherPgr = [ehPgrGher(p1), ehPgrGher(p2)]
  const gherPcmso = [ehPcmsoGher(p1), ehPcmsoGher(p2)]
  if (gherPgr[0] || gherPgr[1] || gherPcmso[0] || gherPcmso[1]) {
    if (gherPgr[0] && gherPcmso[1]) return { ...gerarGher(p1, p2), emissor_ecosafety: false }
    if (gherPgr[1] && gherPcmso[0]) return { ...gerarGher(p2, p1), emissor_ecosafety: false }
    throw new Error('Para o formato GHER, envie o PGR (planilhas de riscos por GHER) e o PCMSO (Programação de exames por GHER).')
  }
  throw new Error('Formato não reconhecido. Aceitos: PGR/PCMSO do Sistema ESO, Vida Care e GHER.')
}

/**
 * ASOs assinados e digitalizados (um PDF pode ter vários). Usa o texto que o digitalizador gravou; página sem
 * texto, ou ASO em que faltou CPF ou data, é relida por OCR no navegador.
 */
export async function lerAsos(arquivo: File, onProgresso?: Progresso): Promise<{ total: number; asos: AsoLido[]; ignoradas: number[] }> {
  const tarefa = getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  try {
    const doc = await tarefa.promise
    const textos = (await lerPaginas(doc)).map((p) => p.linhas.map(textoLinha).join('\n'))
    const lidos = textos.map((t, i): AsoLido | null => {
      const a = asoDaPagina(t, i + 1)
      return a && { ...a, origem: 'texto' }
    })
    const reler = textos.flatMap((t, i) => (t.trim().length < 40 || (ehAso(t) && !asoCompleto(lidos[i])) ? [i + 1] : []))
    if (reler.length) {
      const ocr = await ocrPaginas(doc, onProgresso, (t) => asoCompleto(asoDaPagina(t, 0)), reler)
      reler.forEach((n, k) => {
        const a = ocr[k].map((t) => asoDaPagina(t, n)).reduce(combinarAsos, lidos[n - 1])
        lidos[n - 1] = a && { ...a, origem: 'ocr' }
      })
    }
    const asos = agruparAsos(lidos.filter((a): a is AsoLido => a !== null))
    if (!asos.length) throw new Error('Nenhum ASO encontrado neste PDF.')
    return { total: doc.numPages, asos, ignoradas: lidos.flatMap((a, i) => (a ? [] : [i + 1])) }
  } finally {
    await tarefa.destroy()
  }
}

/** PDF só com as páginas pedidas (a partir de 1). Se forem todas, devolve o arquivo original, sem mexer. */
export async function separarPaginas(arquivo: File, paginas: number[]): Promise<Uint8Array> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const tarefa = getDocument({ data: bytes.slice() })
  try {
    const doc = await tarefa.promise
    if (paginas.length === doc.numPages) return bytes
    return await doc.extractPages([{ document: null, includePages: paginas.map((n) => n - 1) }])
  } finally {
    await tarefa.destroy()
  }
}

/**
 * Ficha de registro dos empregados (uma página por funcionário; pode ter várias empresas). Modelos:
 * - "FICHA DE REGISTRO DOS EMPREGADOS" (PDF com texto) → pdf/ficha.ts;
 * - "REGISTRO DE EMPREGADO" → pdf/registro.ts, com texto ou, se o PDF for só imagem, por OCR (pdf/ocr.ts).
 */
export async function lerFichaRegistro(arquivo: File, onProgresso?: Progresso): Promise<FichaFuncionario[]> {
  const tarefa = getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  try {
    const doc = await tarefa.promise
    const p = await lerPaginas(doc)
    let fichas: FichaFuncionario[]
    if (ehFichaRegistro(p)) fichas = lerFichas(p).map((f) => ({ ...f, origem: 'texto' as const }))
    else {
      const comTexto = p.some((x) => x.linhas.length)
      const textos: string[][] = comTexto
        ? p.map((x) => [x.linhas.map(textoLinha).join('\n')])
        : await ocrPaginas(doc, onProgresso, (t) => fichaCompleta(fichaDeRegistro(t, 0)))
      if (!textos.some((l) => l.some(ehRegistroEmpregado)))
        throw new Error(
          comTexto
            ? 'Modelo de ficha não reconhecido. Aceitos: "Ficha de registro dos empregados" e "Registro de empregado".'
            : 'O PDF é imagem e o OCR não encontrou uma ficha "Registro de empregado".',
        )
      fichas = textos
        .map((leituras, i) => leituras.map((t) => fichaDeRegistro(t, i + 1)).reduce(combinarFichas))
        .filter((f): f is FichaFuncionario => f !== null)
        .map((f) => ({ ...f, origem: comTexto ? ('texto' as const) : ('ocr' as const) }))
    }
    if (!fichas.length) throw new Error('Nenhum funcionário encontrado na ficha.')
    return fichas
  } finally {
    await tarefa.destroy()
  }
}
