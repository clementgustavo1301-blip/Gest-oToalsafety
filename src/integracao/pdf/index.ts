/**
 * Leitura dos PDFs no navegador (pdf.js). Detecta o formato (Sistema ESO ou Vida Care) e gera o mesmo
 * `Dados` do integrador Python. Nada é enviado a servidor.
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Dados, FichaFuncionario } from '../types'
import { ehEcosafety, ehSistemaEso, gerarEso } from './eso'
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
  throw new Error('Formato não reconhecido. Aceitos: PGR/PCMSO do Sistema ESO e da Vida Care.')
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
