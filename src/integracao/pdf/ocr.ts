/**
 * OCR no navegador (tesseract.js 7) para PDF que é só imagem (ex.: ficha "impressa para PDF").
 * Cada página é desenhada num canvas pelo pdf.js (~200 dpi) e lida em português.
 * Nada sai do navegador: o tesseract.js só baixa o próprio motor e o pacote de português (CDN jsDelivr,
 * 1ª vez; depois fica em cache no IndexedDB).
 * Modo de página 4 (uma coluna, tamanhos variados): no padrão do tesseract.js (6, bloco único) a ficha
 * perdia as linhas de Admissão/Setor e de Cargo — testado em 2026-11-25.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'

/** escala do pdf.js: 72 pt/pol → ~200 dpi */
const ESCALA = 200 / 72

export type Progresso = (feitas: number, total: number) => void

/**
 * Lê cada página no modo 4 (coluna). Se `completo(texto)` disser que faltou algo, relê no modo 3
 * (automático) — cada modo erra em lugares diferentes. Devolve 1 ou 2 textos por página.
 * `paginas`: só estas (a partir de 1); sem valor = todas.
 */
export async function ocrPaginas(
  doc: PDFDocumentProxy,
  onProgresso?: Progresso,
  completo: (texto: string) => boolean = () => true,
  paginas: number[] = Array.from({ length: doc.numPages }, (_, i) => i + 1),
): Promise<string[][]> {
  const { createWorker, PSM } = await import('tesseract.js') // só baixa quando precisa
  const worker = await createWorker('por', 1)
  const textos: string[][] = []
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN })
    onProgresso?.(0, paginas.length)
    for (const n of paginas) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: ESCALA })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      const { data } = await worker.recognize(canvas)
      const leituras = [data.text]
      if (!completo(data.text)) {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
        leituras.push((await worker.recognize(canvas)).data.text)
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN })
      }
      textos.push(leituras)
      page.cleanup()
      canvas.width = canvas.height = 0 // libera a memória do canvas
      onProgresso?.(textos.length, paginas.length)
    }
  } finally {
    await worker.terminate()
  }
  return textos
}
