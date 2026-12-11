import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_ATTACHMENT_FILES = 5;
export const MAX_ATTACHMENT_SIZE_MB = 20;
const MAX_ATTACHMENT_SIZE_BYTES = MAX_ATTACHMENT_SIZE_MB * 1024 * 1024;
const MAX_INLINE_PDF_BYTES = 15 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 120000;
const MAX_SCANNED_PDF_PREVIEW_PAGES = 5;

export const ACCEPTED_DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.xlsx',
  '.xls',
  '.ods',
  '.csv',
  '.pptx',
  '.txt',
  '.md',
  '.json',
  '.xml',
  '.html',
  '.htm',
  '.log',
  '.sql',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp'
];

export const ACCEPTED_DOCUMENT_INPUT = ACCEPTED_DOCUMENT_EXTENSIONS.join(',');

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const SPREADSHEET_EXTENSIONS = new Set(['xlsx', 'xls', 'ods']);
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'json', 'xml', 'html', 'htm', 'log', 'sql']);

export const formatFileSize = (bytes = 0) => {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileExtension = (fileName = '') => {
  const parts = String(fileName || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
};

const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
};

const truncateText = (text = '', maxChars = MAX_EXTRACTED_CHARS) => {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars)}\n\n[... conteúdo truncado em ${maxChars.toLocaleString('pt-BR')} caracteres para caber no limite de análise ...]`;
};

const groupPdfTextItemsIntoLines = (items = [], viewportHeight = 0) => {
  const positioned = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;
    const transform = item.transform || [1, 0, 0, 1, 0, 0];
    const [a, b, , , x, y] = transform;
    const size = Math.hypot(a, b) || item.height || 8;
    positioned.push({
      x,
      x2: x + (item.width || 0),
      y: viewportHeight - y,
      size,
      str: item.str
    });
  }

  positioned.sort((p, q) => p.y - q.y || p.x - q.x);

  const lines = [];
  for (const item of positioned) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(item.y - lastLine.y) <= Math.max(2, item.size * 0.35)) {
      lastLine.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines
    .map((line) => {
      line.items.sort((p, q) => p.x - q.x);
      let text = '';
      let prevEnd = -Infinity;
      for (const it of line.items) {
        const gap = it.x - prevEnd;
        if (text && gap > it.size * 0.14 && !text.endsWith(' ') && !it.str.startsWith(' ')) {
          text += ' ';
        }
        text += it.str;
        prevEnd = it.x2;
      }
      return text.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
};

const renderPdfPagesAsImages = async (pdf, maxPages = MAX_SCANNED_PDF_PREVIEW_PAGES) => {
  if (typeof document === 'undefined') return [];
  const rendered = [];
  const totalToRender = Math.min(pdf.numPages, maxPages);

  for (let pageNum = 1; pageNum <= totalToRender; pageNum++) {
    const page = await pdf.getPage(pageNum);
    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = Math.min(1.8, Math.max(1.0, 1400 / Math.max(baseViewport.width, baseViewport.height, 1)));
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const base64 = dataUrl.split(',')[1];
      if (base64) {
        rendered.push({
          mimeType: 'image/jpeg',
          base64,
          dataUrl
        });
      }
    } catch (renderErr) {
      console.warn(`Não foi possível renderizar página ${pageNum} do PDF:`, renderErr);
    } finally {
      page.cleanup?.();
    }
  }

  return rendered;
};

const parsePdfFile = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const base64Pdf = arrayBuffer.byteLength <= MAX_INLINE_PDF_BYTES
    ? arrayBufferToBase64(arrayBuffer)
    : null;

  let extractedPages = [];
  let pageCount = 0;
  let isScannedPdf = false;
  let previewImages = [];

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) });
  try {
    const pdf = await loadingTask.promise;
    pageCount = pdf.numPages;

    let totalReadableChars = 0;
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const textContent = await page.getTextContent();
        const pageText = groupPdfTextItemsIntoLines(textContent.items, viewport.height);
        totalReadableChars += pageText.replace(/\s+/g, '').length;
        if (pageText) {
          extractedPages.push(`[Página ${pageNum}]\n${pageText}`);
        }
      } finally {
        page.cleanup?.();
      }
    }

    // Se o PDF tiver pouquíssimo texto selecionável por página, provavelmente é digitalizado (imagem)
    isScannedPdf = pageCount > 0 && totalReadableChars / pageCount < 40;
    if (isScannedPdf) {
      previewImages = await renderPdfPagesAsImages(pdf, MAX_SCANNED_PDF_PREVIEW_PAGES);
    }
  } catch (err) {
    console.warn('Falha ao extrair texto local do PDF com pdf.js:', err);
    if (!base64Pdf) {
      throw new Error(
        `Não foi possível ler o PDF "${file.name}". O arquivo pode estar corrompido, protegido por senha ou acima de ${MAX_INLINE_PDF_BYTES / (1024 * 1024)} MB.`
      );
    }
    isScannedPdf = true;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignora erro de limpeza do worker
    }
  }

  const extractedText = truncateText(extractedPages.join('\n\n'));

  return {
    name: file.name,
    size: file.size,
    extension: 'pdf',
    kind: 'pdf',
    mimeType: 'application/pdf',
    pageCount,
    isScannedPdf,
    extractedText,
    binaryData: base64Pdf ? { mimeType: 'application/pdf', base64: base64Pdf } : null,
    previewImages
  };
};

const extractTextFromWordXml = (xmlString) => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');

  // Remove nós mc:Fallback para evitar duplicação de caixas de texto no Word
  const fallbacks = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'Fallback'
  );
  fallbacks.forEach((node) => node.parentNode?.removeChild(node));

  const readParagraphText = (pNode) => {
    const parts = [];
    const walk = (node) => {
      if (!node || !node.childNodes) return;
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        const name = child.localName;
        if (name === 't') {
          parts.push(child.textContent || '');
        } else if (name === 'tab') {
          parts.push('\t');
        } else if (name === 'br' || name === 'cr') {
          parts.push('\n');
        } else if (name !== 'Fallback' && name !== 'instrText' && name !== 'delText') {
          walk(child);
        }
      }
    };
    walk(pNode);
    return parts.join('').replace(/[ \t]+/g, ' ').trim();
  };

  const blocks = [];
  const body = Array.from(doc.getElementsByTagName('*')).find((el) => el.localName === 'body') || doc.documentElement;

  const visitChildren = (parent) => {
    if (!parent || !parent.childNodes) return;
    for (const child of parent.childNodes) {
      if (child.nodeType !== 1) continue;
      if (child.localName === 'p') {
        const text = readParagraphText(child);
        if (text) blocks.push(text);
      } else if (child.localName === 'tbl') {
        const rows = Array.from(child.childNodes).filter((n) => n.nodeType === 1 && n.localName === 'tr');
        const tableLines = [];
        rows.forEach((tr) => {
          const cells = Array.from(tr.childNodes)
            .filter((n) => n.nodeType === 1 && n.localName === 'tc')
            .map((tc) => {
              const cellParas = Array.from(tc.getElementsByTagName('*'))
                .filter((el) => el.localName === 'p')
                .map(readParagraphText)
                .filter(Boolean);
              return cellParas.join(' / ').replace(/\|/g, '\\|');
            });
          if (cells.some(Boolean)) {
            tableLines.push(`| ${cells.join(' | ')} |`);
          }
        });
        if (tableLines.length > 0) {
          blocks.push(tableLines.join('\n'));
        }
      } else {
        visitChildren(child);
      }
    }
  };

  visitChildren(body);
  return blocks.join('\n');
};

const parseDocxFile = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const sections = [];
  const xmlPaths = Object.keys(zip.files)
    .filter((name) => /^word\/(header\d+|document|footer\d+)\.xml$/i.test(name))
    .sort((a, b) => {
      const rank = (p) => (p.includes('header') ? 0 : p.includes('document') ? 1 : 2);
      return rank(a) - rank(b) || a.localeCompare(b);
    });

  if (xmlPaths.length === 0) {
    throw new Error(`O arquivo "${file.name}" não parece ser um documento .docx válido.`);
  }

  for (const path of xmlPaths) {
    const xmlStr = await zip.file(path).async('string');
    const text = extractTextFromWordXml(xmlStr);
    if (text) sections.push(text);
  }

  const extractedText = truncateText(sections.join('\n\n'));
  if (!extractedText) {
    throw new Error(`Não foi encontrado texto legível no documento "${file.name}".`);
  }

  return {
    name: file.name,
    size: file.size,
    extension: 'docx',
    kind: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extractedText,
    binaryData: null,
    previewImages: []
  };
};

const parsePptxFile = async (file) => {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slideFiles.length === 0) {
    throw new Error(`Não foram encontrados slides legíveis em "${file.name}".`);
  }

  const parser = new DOMParser();
  const slidesText = [];

  for (let i = 0; i < slideFiles.length; i++) {
    const xmlStr = await zip.file(slideFiles[i]).async('string');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
    const lines = paragraphs
      .map((p) => {
        const runs = Array.from(p.getElementsByTagName('*'))
          .filter((el) => el.localName === 't')
          .map((t) => t.textContent || '');
        return runs.join('').replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean);

    if (lines.length > 0) {
      slidesText.push(`[Slide ${i + 1}]\n${lines.join('\n')}`);
    }
  }

  const extractedText = truncateText(slidesText.join('\n\n'));
  if (!extractedText) {
    throw new Error(`Não foi encontrado texto legível na apresentação "${file.name}".`);
  }

  return {
    name: file.name,
    size: file.size,
    extension: 'pptx',
    kind: 'pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    pageCount: slideFiles.length,
    extractedText,
    binaryData: null,
    previewImages: []
  };
};

const parseSpreadsheetFile = async (file, extension) => {
  const XLSX = await import('xlsx');
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });

  const sheetBlocks = [];
  for (const sheetName of workbook.SheetNames || []) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
    const nonEmptyRows = rows.filter((row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''));
    if (nonEmptyRows.length === 0) continue;

    const maxCols = Math.min(
      30,
      Math.max(...nonEmptyRows.map((r) => r.length), 1)
    );
    const lines = nonEmptyRows.map((row) => {
      const cells = [];
      for (let c = 0; c < maxCols; c++) {
        cells.push(String(row[c] ?? '').replace(/\|/g, '\\|').replace(/\r?\n+/g, ' ').trim());
      }
      return `| ${cells.join(' | ')} |`;
    });

    sheetBlocks.push(`[Aba: ${sheetName} — ${nonEmptyRows.length} linhas]\n${lines.join('\n')}`);
  }

  const extractedText = truncateText(sheetBlocks.join('\n\n'));
  if (!extractedText) {
    throw new Error(`A planilha "${file.name}" está vazia ou não possui células legíveis.`);
  }

  return {
    name: file.name,
    size: file.size,
    extension,
    kind: 'spreadsheet',
    mimeType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sheetCount: (workbook.SheetNames || []).length,
    extractedText,
    binaryData: null,
    previewImages: []
  };
};

const normalizeImageForAI = async (file, extension) => {
  const fallbackMime = file.type && file.type.startsWith('image/')
    ? file.type
    : (extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg');

  // Tenta normalizar/redimensionar imagens grandes via Canvas para reduzir latência e payload
  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && extension !== 'gif') {
    try {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const imageEl = new Image();
          imageEl.onload = () => resolve(imageEl);
          imageEl.onerror = reject;
          imageEl.src = objectUrl;
        });

        const maxDim = 2048;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        if (scale < 1 || file.size > 3 * 1024 * 1024 || extension === 'bmp') {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const targetMime = extension === 'png' && file.size <= 2 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
            const dataUrl = canvas.toDataURL(targetMime, 0.88);
            const base64 = dataUrl.split(',')[1];
            if (base64) {
              return { mimeType: targetMime, base64, dataUrl };
            }
          }
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (imgErr) {
      console.warn('Falha ao redimensionar imagem, enviando original:', imgErr);
    }
  }

  const arrayBuffer = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(arrayBuffer);
  return {
    mimeType: fallbackMime,
    base64,
    dataUrl: `data:${fallbackMime};base64,${base64}`
  };
};

const parseImageFile = async (file, extension) => {
  const imagePayload = await normalizeImageForAI(file, extension);
  return {
    name: file.name,
    size: file.size,
    extension,
    kind: 'image',
    mimeType: imagePayload.mimeType,
    extractedText: '',
    binaryData: { mimeType: imagePayload.mimeType, base64: imagePayload.base64 },
    previewImages: [imagePayload]
  };
};

const parseTextFile = async (file, extension) => {
  const raw = await file.text();
  const extractedText = truncateText(raw);
  if (!extractedText) {
    throw new Error(`O arquivo "${file.name}" está vazio.`);
  }

  return {
    name: file.name,
    size: file.size,
    extension,
    kind: 'text',
    mimeType: file.type || 'text/plain',
    extractedText,
    binaryData: null,
    previewImages: []
  };
};

/**
 * Lê e prepara qualquer documento suportado (PDF, DOCX, XLSX/XLS/ODS/CSV, PPTX, TXT/MD/JSON/XML/HTML e Imagens)
 * para análise pela EcoIA (Gemini e OpenAI).
 */
export const parseDocumentForAI = async (file) => {
  if (!file) {
    throw new Error('Nenhum arquivo selecionado.');
  }

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error(
      `O arquivo "${file.name}" excede o limite de ${MAX_ATTACHMENT_SIZE_MB} MB (${formatFileSize(file.size)}).`
    );
  }

  const ext = getFileExtension(file.name);
  const mime = String(file.type || '').toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') {
    return await parsePdfFile(file);
  }
  if (ext === 'docx' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return await parseDocxFile(file);
  }
  if (ext === 'doc') {
    throw new Error(
      `O arquivo "${file.name}" está no formato legado .doc. Salve-o como .docx ou .pdf para a EcoIA ler com precisão.`
    );
  }
  if (ext === 'pptx' || mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
    return await parsePptxFile(file);
  }
  if (SPREADSHEET_EXTENSIONS.has(ext) || mime.includes('spreadsheet') || mime.includes('excel')) {
    return await parseSpreadsheetFile(file, ext || 'xlsx');
  }
  if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
    return await parseImageFile(file, ext || 'png');
  }
  if (TEXT_EXTENSIONS.has(ext) || mime.startsWith('text/')) {
    return await parseTextFile(file, ext || 'txt');
  }

  throw new Error(
    `Formato não suportado para "${file.name}". Envie PDF, Word (.docx), Excel (.xlsx/.xls/.csv), PowerPoint (.pptx), Texto (.txt/.md/.json/.xml) ou Imagem (.png/.jpg/.webp).`
  );
};

/**
 * Monta o texto estruturado dos documentos anexados para injetar no contexto da IA.
 */
export const buildDocumentsContextText = (parsedDocs = [], userMessageText = '') => {
  const promptText = String(userMessageText || '').trim();
  if (!Array.isArray(parsedDocs) || parsedDocs.length === 0) {
    return promptText;
  }

  const namesList = parsedDocs.map((d) => d.name).join(', ');
  const header = `📎 DOCUMENTO(S) ANEXADO(S) PELO USUÁRIO (${parsedDocs.length}): ${namesList}`;

  const bodySections = parsedDocs.map((doc, idx) => {
    const metaParts = [doc.extension?.toUpperCase() || doc.kind?.toUpperCase(), formatFileSize(doc.size)];
    if (doc.pageCount) metaParts.push(`${doc.pageCount} pág.`);
    if (doc.sheetCount) metaParts.push(`${doc.sheetCount} aba(s)`);
    const titleLine = `--- [ANEXO ${idx + 1}: ${doc.name} (${metaParts.join(' · ')})] ---`;

    if (doc.kind === 'image') {
      return `${titleLine}\n[Imagem anexada diretamente para leitura visual completa. Extraia e analise todo o conteúdo visível na imagem.]`;
    }

    if (doc.kind === 'pdf' && doc.isScannedPdf && !doc.extractedText) {
      return `${titleLine}\n[PDF digitalizado / baseado em imagem anexado diretamente para leitura visual completa. Leia todas as páginas, textos, carimbos, datas, CPFs, CNPJs e tabelas visíveis no documento.]`;
    }

    if (doc.kind === 'pdf' && doc.isScannedPdf && doc.extractedText) {
      return `${titleLine}\n[Nota: PDF parcialmente digitalizado — arquivo original também anexado para leitura visual.]\n${doc.extractedText}`;
    }

    return `${titleLine}\n${doc.extractedText || '[Documento anexado diretamente para leitura.]'}`;
  });

  const instructionLine = promptText || 'Analise cuidadosamente o(s) documento(s) anexado(s), faça um resumo objetivo e destaque os principais dados encontrados.';

  return `${header}\n\nPedido do usuário:\n${instructionLine}\n\n${bodySections.join('\n\n')}`;
};
