/**
 * Abre o PDF do contrato (Storage do sistema) com o pdf.js e lê o escopo (Cláusula 1).
 * Usa a leitura de texto da Integração SGG (src/integracao/pdf/texto.ts). Carregado só quando precisa (import dinâmico).
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { lerPaginas, textoLinha } from '../integracao/pdf/texto'
import { escopoDoContrato, type LeituraEscopo } from './escopo'

GlobalWorkerOptions.workerSrc = workerUrl

export async function lerEscopoDoPdf(url: string): Promise<LeituraEscopo> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Não consegui baixar o contrato (${r.status}).`)
  const tarefa = getDocument({ data: new Uint8Array(await r.arrayBuffer()) })
  try {
    const paginas = (await lerPaginas(await tarefa.promise)).map((p) => p.linhas.map(textoLinha))
    if (!paginas.some((p) => p.length)) return { erro: 'O PDF não tem texto (parece digitalizado), então não dá para ler o escopo.' }
    const escopo = escopoDoContrato(paginas)
    return escopo ? { escopo } : { erro: 'Não achei a "CLÁUSULA 1 — DO OBJETO" no contrato.' }
  } finally {
    await tarefa.destroy() // libera o worker/documento (como em integracao/pdf)
  }
}
