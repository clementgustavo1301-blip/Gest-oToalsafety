/**
 * Leitura dos PDFs no navegador (pdf.js). Detecta o formato (Sistema ESO ou Vida Care) e gera o mesmo
 * `Dados` do integrador Python. Nada é enviado a servidor.
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Dados, FichaFuncionario } from '../types'
import { ehEcosafety, ehSistemaEso, gerarEso } from './eso'
import { ehFichaRegistro, lerFichas } from './ficha'
import { lerPaginas, type Pagina } from './texto'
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

/** Ficha de registro dos empregados (uma página por funcionário; pode ter várias empresas). */
export async function lerFichaRegistro(arquivo: File): Promise<FichaFuncionario[]> {
  const p = await paginas(arquivo)
  if (!ehFichaRegistro(p)) throw new Error('Não parece uma "Ficha de registro dos empregados".')
  const fichas = lerFichas(p)
  if (!fichas.length) throw new Error('Nenhum funcionário encontrado na ficha.')
  return fichas
}
