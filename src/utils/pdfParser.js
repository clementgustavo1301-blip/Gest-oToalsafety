import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Configura o worker do pdf.js de forma compatível com Vite 5 + pdfjs-dist v6
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const extractTextFromPDF = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });

  try {
    const pdf = await loadingTask.promise;
    let fullText = '';

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map(item => item.str).join(' ');
        fullText += `[Página ${pageNum}] ` + pageText + '\n\n';
      } finally {
        page.cleanup?.();
      }
    }

    return fullText;
  } catch (error) {
    console.error('Erro ao ler PDF:', error);
    throw new Error('Falha ao extrair texto do PDF anexado. O arquivo pode estar corrompido ou protegido.');
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignora erro de limpeza
    }
  }
};
