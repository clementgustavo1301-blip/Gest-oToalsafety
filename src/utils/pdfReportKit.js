// Kit visual dos relatórios corporativos em PDF (jsPDF + jspdf-autotable).
// Centraliza cores, tipografia, medidas e os componentes: cabeçalho, identificação, cards,
// seções, etiquetas, badges, tabelas com paginação inteligente e rodapé.
import { autoTable, __createTable as measureAutoTable } from 'jspdf-autotable';

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------
export const THEME = {
  color: {
    navy: [18, 42, 66],
    petrol: [13, 106, 103],
    petrolSoft: [231, 243, 242],
    detail: [243, 248, 248],
    ink: [30, 41, 59],
    muted: [90, 104, 122],
    line: [220, 227, 234],
    zebra: [244, 247, 250],
    surface: [245, 248, 250],
    total: [232, 238, 244],
    white: [255, 255, 255],
  },
  // fundo suave / texto de alto contraste / contorno
  tone: {
    green: { fill: [226, 244, 233], text: [18, 92, 48], line: [164, 212, 183] },
    blue: { fill: [226, 238, 251], text: [24, 72, 138], line: [167, 200, 238] },
    amber: { fill: [254, 243, 214], text: [133, 77, 14], line: [238, 208, 138] },
    red: { fill: [253, 230, 230], text: [153, 27, 27], line: [240, 178, 178] },
    neutral: { fill: [238, 241, 245], text: [71, 85, 105], line: [203, 212, 222] },
  },
  // tamanho (pt) e estilo
  type: {
    title: [18, 'bold'],
    entity: [14, 'bold'],
    section: [13, 'bold'],
    kpi: [21, 'bold'],
    subheading: [10, 'bold'],
    body: [9, 'normal'],
    bodyBold: [9, 'bold'],
    tableHead: [8.5, 'bold'],
    label: [7.5, 'normal'],
    labelBold: [7.5, 'bold'],
    small: [8, 'normal'],
    smallBold: [8, 'bold'],
  },
  page: { marginX: 15, runningTop: 24, bottom: 20 },
  space: { section: 11, block: 5 },
  lineHeight: 1.3,
};

const PT = 25.4 / 72;
const { color: C, tone: TONES, type: TYPE, page: PAGE } = THEME;

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
const CP1252_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const CHAR_REPLACEMENTS = {
  '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '→': '->', '←': '<-', '−': '-', '‐': '-', '‑': '-',
  'μ': 'µ', 'Ω': 'ohm', '✓': '•', '✔': '•', '☑': '•', '●': '•', '▪': '•', '■': '•', '◦': '•', '➤': '•', '►': '•', '▶': '•',
};

function isPrintable(ch) {
  const code = ch.codePointAt(0);
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff && code !== 0xad) || CP1252_EXTRA.includes(ch);
}

/** Adapta o texto às fontes padrão do PDF (Windows-1252), preservando acentos, travessões e aspas. */
export function cleanText(value) {
  if (value === null || value === undefined) return '';
  let out = '';
  for (const ch of String(value).normalize('NFC').replace(/\s+/g, ' ')) {
    if (isPrintable(ch)) out += ch;
    else if (CHAR_REPLACEMENTS[ch]) out += CHAR_REPLACEMENTS[ch];
    else out += [...ch.normalize('NFKD')].filter(isPrintable).join('');
  }
  return out.replace(/ +/g, ' ').trim();
}

/** Divide o texto em parágrafos, respeitando as quebras de linha digitadas. */
export function toParagraphs(value) {
  return String(value ?? '').split(/\r\n|\r|\n/).map(cleanText).filter(Boolean);
}

export function plural(count, singular, pluralWord) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function setType(doc, typeKey, color = C.ink) {
  const [size, style] = TYPE[typeKey];
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

function lineHeightOf(typeKey) {
  return TYPE[typeKey][0] * PT * THEME.lineHeight;
}

function wrap(doc, text, typeKey, width) {
  setType(doc, typeKey);
  return doc.splitTextToSize(cleanText(text) || '–', width);
}

function drawLines(doc, lines, x, baseline, typeKey, color, options) {
  setType(doc, typeKey, color);
  const step = lineHeightOf(typeKey);
  lines.forEach((line, i) => doc.text(line, x, baseline + i * step, options));
}

/** Reduz com reticências o texto que não cabe em uma linha (uso restrito a cabeçalhos e rodapés corridos). */
function ellipsize(doc, text, typeKey, width) {
  setType(doc, typeKey);
  const clean = cleanText(text);
  if (doc.getTextWidth(clean) <= width) return clean;
  let cut = clean;
  while (cut && doc.getTextWidth(`${cut}…`) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Ícones vetoriais (grade 24 × 24, somente traços)
// ---------------------------------------------------------------------------
function arcPoints(cx, cy, r, from, to) {
  const steps = 14;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
}

const line = (...points) => ({ points });
const shape = (...points) => ({ points, closed: true });
const box = (x, y, w, h, r) => ({ box: [x, y, w, h, r] });
const circle = (x, y, r) => ({ circle: [x, y, r] });

const CALENDAR = [box(3.5, 5, 17, 16, 2), line([3.5, 10], [20.5, 10]), line([8, 3], [8, 7]), line([16, 3], [16, 7])];

const ICONS = {
  building: [
    box(5, 3, 14, 18, 1.5), line([10, 21], [10, 17], [14, 17], [14, 21]),
    line([9, 7.5], [10, 7.5]), line([14, 7.5], [15, 7.5]), line([9, 12], [10, 12]), line([14, 12], [15, 12]),
  ],
  calendar: [...CALENDAR, line([8.5, 15.5], [11, 17.8], [15.5, 13.2])],
  clock: [circle(12, 12, 9), line([12, 7], [12, 12], [15.5, 14])],
  check: [circle(12, 12, 9), line([8, 12.3], [10.8, 15], [16, 9.5])],
  exam: [
    box(5, 4, 14, 17, 2), box(9, 2.5, 6, 3.4, 1),
    line([7.8, 14], [10, 14], [11.2, 10.8], [13, 16.8], [14.2, 14], [16.2, 14]),
  ],
  shield: [
    shape([12, 3], [19.5, 5.8], [19.5, 11.5], [18.3, 15.5], [15.7, 18.8], [12, 21], [8.3, 18.8], [5.7, 15.5], [4.5, 11.5], [4.5, 5.8]),
    line([8.8, 12], [11.2, 14.4], [15.4, 9.9]),
  ],
  document: [
    shape([5.5, 3], [14, 3], [18.5, 7.5], [18.5, 21], [5.5, 21]), line([14, 3], [14, 7.5], [18.5, 7.5]),
    line([9, 12.5], [15, 12.5]), line([9, 16.5], [15, 16.5]),
  ],
  revision: [
    line(...arcPoints(12, 12, 8, 190, 330)), line([19.6, 3.6], [19.2, 8.2], [14.7, 7.8]),
    line(...arcPoints(12, 12, 8, 10, 150)), line([4.4, 20.4], [4.8, 15.8], [9.3, 16.2]),
  ],
};

function drawIcon(doc, name, x, y, size, color) {
  const k = size / 24;
  doc.setDrawColor(...color);
  doc.setLineWidth(size * 0.075);
  doc.setLineCap('round');
  doc.setLineJoin('round');
  (ICONS[name] || []).forEach((part) => {
    if (part.box) {
      const [bx, by, w, h, r] = part.box;
      doc.roundedRect(x + bx * k, y + by * k, w * k, h * k, r * k, r * k, 'S');
    } else if (part.circle) {
      const [cx, cy, r] = part.circle;
      doc.circle(x + cx * k, y + cy * k, r * k, 'S');
    } else {
      const [first, ...rest] = part.points;
      let prev = first;
      const deltas = rest.map((p) => {
        const delta = [(p[0] - prev[0]) * k, (p[1] - prev[1]) * k];
        prev = p;
        return delta;
      });
      doc.lines(deltas, x + first[0] * k, y + first[1] * k, [1, 1], 'S', Boolean(part.closed));
    }
  });
  doc.setLineCap('butt');
  doc.setLineJoin('miter');
}

function drawIconTile(doc, name, x, y, size) {
  doc.setFillColor(...C.petrolSoft);
  doc.roundedRect(x, y, size, size, 1.6, 1.6, 'F');
  const pad = size * 0.2;
  drawIcon(doc, name, x + pad, y + pad, size - pad * 2, C.petrol);
}

// ---------------------------------------------------------------------------
// Contexto e paginação
// ---------------------------------------------------------------------------
export function createReportContext(doc) {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  doc.setLineHeightFactor(THEME.lineHeight);
  return {
    doc,
    pageWidth: width,
    pageHeight: height,
    left: PAGE.marginX,
    right: width - PAGE.marginX,
    contentWidth: width - PAGE.marginX * 2,
    bottom: height - PAGE.bottom,
    y: 0,
    sectionCount: 0,
  };
}

function newPage(ctx) {
  ctx.doc.addPage();
  ctx.y = PAGE.runningTop;
}

function hasRoom(ctx, needed) {
  return ctx.y + needed <= ctx.bottom;
}

function ensureRoom(ctx, needed) {
  if (!hasRoom(ctx, needed) && ctx.y > PAGE.runningTop) newPage(ctx);
}

function hairline(doc, x1, x2, y, color = C.line, width = 0.2) {
  doc.setDrawColor(...color);
  doc.setLineWidth(width);
  doc.line(x1, y, x2, y);
}

// ---------------------------------------------------------------------------
// Cabeçalho da primeira página
// ---------------------------------------------------------------------------
/** `logo.visible` é a área útil da imagem (frações), para alinhar a marca ignorando a margem transparente. */
export function drawCoverHeader(ctx, { logo, title, tagline, facts }) {
  const { doc, left, right, pageWidth } = ctx;
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, pageWidth, 2.2, 'F');
  doc.setFillColor(...C.petrol);
  doc.rect(0, 2.2, pageWidth, 0.8, 'F');

  const top = 11;
  const logoW = 38;
  let textX = left;
  let logoBottom = top;
  if (logo?.data) {
    try {
      const props = doc.getImageProperties(logo.data);
      const { x, y, w, h } = logo.visible;
      const fullW = logoW / w;
      const fullH = (fullW * props.height) / props.width;
      doc.addImage(logo.data, 'PNG', left - x * fullW, top - y * fullH, fullW, fullH, 'marca', 'FAST');
      logoBottom = top + h * fullH;
      textX = left + logoW + 7;
      doc.setDrawColor(...C.line);
      doc.setLineWidth(0.3);
      doc.line(textX - 3.5, top, textX - 3.5, logoBottom);
    } catch {
      // Sem a imagem o cabeçalho segue apenas com o texto
    }
  }

  setType(doc, 'labelBold', C.petrol);
  doc.text(cleanText(tagline), textX, top + 2.6);
  const titleLines = wrap(doc, title, 'title', right - textX);
  drawLines(doc, titleLines, textX, top + 10, 'title', C.navy);

  let factX = textX;
  const factY = top + 10 + (titleLines.length - 1) * lineHeightOf('title') + 7.4;
  facts.forEach(({ label, value }) => {
    setType(doc, 'small', C.muted);
    const labelText = `${cleanText(label)}  `;
    doc.text(labelText, factX, factY);
    factX += doc.getTextWidth(labelText);
    setType(doc, 'smallBold', C.ink);
    doc.text(cleanText(value), factX, factY);
    factX += doc.getTextWidth(cleanText(value)) + 7;
  });

  const lineY = Math.max(logoBottom, factY) + 6;
  hairline(doc, left, right, lineY, C.line, 0.3);
  ctx.y = lineY + 6;
}

// ---------------------------------------------------------------------------
// Bloco de identificação
// ---------------------------------------------------------------------------
export function drawIdentity(ctx, { eyebrow, name, fields }) {
  const { doc, left, contentWidth } = ctx;
  const pad = 6;
  const cols = fields.length === 4 ? 4 : Math.min(3, fields.length);
  const gap = 5;
  const innerW = contentWidth - pad * 2;
  const colW = (innerW - gap * (cols - 1)) / cols;

  const nameLines = wrap(doc, name, 'entity', innerW);
  const cells = fields.map((f) => ({ label: cleanText(f.label), lines: wrap(doc, f.value, 'bodyBold', colW) }));
  const rows = [];
  for (let i = 0; i < cells.length; i += cols) rows.push(cells.slice(i, i + cols));
  const rowHeights = rows.map((row) => 4.4 + Math.max(...row.map((c) => c.lines.length)) * lineHeightOf('bodyBold'));
  const rowGap = 3.5;

  const nameBlock = 10.6 + nameLines.length * lineHeightOf('entity');
  const height = nameBlock + 5 + rowHeights.reduce((a, b) => a + b, 0) + rowGap * (rows.length - 1) + pad - 3.5;

  doc.setFillColor(...C.surface);
  doc.roundedRect(left, ctx.y, contentWidth, height, 2.2, 2.2, 'F');

  setType(doc, 'labelBold', C.petrol);
  doc.text(cleanText(eyebrow), left + pad, ctx.y + 7.6);
  drawLines(doc, nameLines, left + pad, ctx.y + 14, 'entity', C.navy);
  hairline(doc, left + pad, left + contentWidth - pad, ctx.y + nameBlock);

  let rowY = ctx.y + nameBlock + 5;
  rows.forEach((row, r) => {
    row.forEach((cell, i) => {
      const x = left + pad + i * (colW + gap);
      setType(doc, 'label', C.muted);
      doc.text(cell.label, x, rowY + 1);
      drawLines(doc, cell.lines, x, rowY + 5.4, 'bodyBold', C.ink);
    });
    rowY += rowHeights[r] + rowGap;
  });
  ctx.y += height + 8;
}

// ---------------------------------------------------------------------------
// Cards de indicadores
// ---------------------------------------------------------------------------
export function drawKpiCards(ctx, title, cards) {
  if (cards.length === 0) return;
  const { doc, left, contentWidth } = ctx;
  setType(doc, 'section', C.navy);
  doc.text(cleanText(title), left, ctx.y + 3.6);
  ctx.y += 8;

  // Até 5 cards em uma linha; 6 ou mais em linhas de 3
  const perRow = cards.length <= 5 ? cards.length : 3;
  const gap = 4;
  const pad = 4;
  for (let i = 0; i < cards.length; i += perRow) {
    const row = cards.slice(i, i + perRow);
    const cardW = (contentWidth - gap * (row.length - 1)) / row.length;
    const parts = row.map((card) => ({
      ...card,
      labelLines: wrap(doc, card.label, 'bodyBold', cardW - pad * 2),
      noteLines: card.note ? wrap(doc, card.note, 'small', cardW - pad * 2) : [],
    }));
    const noteOffset = (p) => 18.6 + p.labelLines.length * lineHeightOf('bodyBold');
    const height = Math.max(...parts.map((p) => noteOffset(p) + p.noteLines.length * lineHeightOf('small'))) + 0.8;
    ensureRoom(ctx, height);

    parts.forEach((card, idx) => {
      const x = left + idx * (cardW + gap);
      doc.setFillColor(...C.white);
      doc.setDrawColor(...C.line);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, ctx.y, cardW, height, 2.2, 2.2, 'FD');
      setType(doc, 'kpi', card.value > 0 ? C.navy : C.muted);
      doc.text(String(card.value), x + pad, ctx.y + 11.6);
      drawIconTile(doc, card.icon, x + cardW - pad - 8, ctx.y + pad, 8);
      drawLines(doc, card.labelLines, x + pad, ctx.y + 18.4, 'bodyBold', C.ink);
      drawLines(doc, card.noteLines, x + pad, ctx.y + noteOffset(card), 'small', C.muted);
    });
    ctx.y += height + gap;
  }
  ctx.y += THEME.space.section - gap;
}

// ---------------------------------------------------------------------------
// Seções
// ---------------------------------------------------------------------------
const SECTION_HEAD_H = 15;

/** Título numerado. `need` é a altura mínima do conteúdo que deve acompanhar o título na mesma página. */
export function drawSection(ctx, { icon, title, count, need = 12 }) {
  ensureRoom(ctx, SECTION_HEAD_H + need);
  const { doc, left, right } = ctx;
  ctx.sectionCount += 1;
  const number = String(ctx.sectionCount).padStart(2, '0');
  const { y } = ctx;

  drawIconTile(doc, icon, left, y, 8.4);
  setType(doc, 'section', C.petrol);
  doc.text(number, left + 11.8, y + 5.9);
  const titleX = left + 11.8 + doc.getTextWidth(number) + 3;
  setType(doc, 'section', C.navy);
  doc.text(cleanText(title), titleX, y + 5.9);

  if (count) {
    const label = cleanText(count);
    setType(doc, 'smallBold', C.muted);
    doc.text(label, right, y + 5.7, { align: 'right' });
  }
  hairline(doc, left, right, y + 11, C.line, 0.3);
  ctx.y = y + SECTION_HEAD_H;
}

export function endSection(ctx) {
  ctx.y += THEME.space.section;
}

export function drawSubheading(ctx, title, need = 12) {
  ensureRoom(ctx, 7 + need);
  setType(ctx.doc, 'subheading', C.navy);
  ctx.doc.text(cleanText(title), ctx.left, ctx.y + 3.4);
  ctx.y += 7;
}

export function drawEmptyNotice(ctx, message) {
  const { doc, left, contentWidth } = ctx;
  const lines = wrap(doc, message, 'body', contentWidth - 10);
  const height = 6.4 + lines.length * lineHeightOf('body');
  ensureRoom(ctx, height);
  doc.setFillColor(...C.surface);
  doc.roundedRect(left, ctx.y, contentWidth, height, 1.8, 1.8, 'F');
  drawLines(doc, lines, left + 5, ctx.y + 6.4, 'body', C.muted);
  ctx.y += height;
}

/** Linha de totais curtos ("Rótulo 12") com quebra automática. */
function layoutStats(ctx, stats) {
  const { doc } = ctx;
  let x = 0;
  let row = 0;
  const placed = stats.map(({ label, value }) => {
    const labelText = cleanText(label);
    const valueText = String(value);
    setType(doc, 'small');
    const labelW = doc.getTextWidth(labelText);
    setType(doc, 'smallBold');
    const width = labelW + doc.getTextWidth(valueText) + 8;
    if (x > 0 && x + width > ctx.contentWidth) {
      x = 0;
      row += 1;
    }
    const item = { labelText, valueText, labelW, width, x, row };
    x += width + 2.5;
    return item;
  });
  return { placed, height: (row + 1) * 7.6 + 2 };
}

export function measureStats(ctx, stats) {
  return layoutStats(ctx, stats).height;
}

export function drawStats(ctx, stats) {
  const { doc, left } = ctx;
  const { placed, height } = layoutStats(ctx, stats);
  placed.forEach((s) => {
    const x = left + s.x;
    const y = ctx.y + s.row * 7.6;
    doc.setFillColor(...C.surface);
    doc.roundedRect(x, y, s.width, 6, 3, 3, 'F');
    setType(doc, 'small', C.muted);
    doc.text(s.labelText, x + 3, y + 4);
    setType(doc, 'smallBold', C.navy);
    doc.text(s.valueText, x + s.width - 3, y + 4, { align: 'right' });
  });
  ctx.y += height;
}

// ---------------------------------------------------------------------------
// Badges de status
// ---------------------------------------------------------------------------
export function statusTone(label) {
  const norm = String(label || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/vencid|\bnao\b|cancelad/.test(norm)) return 'red';
  if (/a vencer|pendente|atencao|adiad/.test(norm)) return 'amber';
  if (/agendad|andamento|elaboracao/.test(norm)) return 'blue';
  if (/conclu|realizad|vigen|vigor|enviad|entregue|feito/.test(norm)) return 'green';
  return 'neutral';
}

const BADGE_H = 5.4;

function badgeWidth(doc, label) {
  setType(doc, 'smallBold');
  return doc.getTextWidth(label) + 8;
}

function drawBadge(doc, label, x, y, maxWidth) {
  const tone = TONES[statusTone(label)];
  const text = ellipsize(doc, label, 'smallBold', maxWidth - 8);
  const width = badgeWidth(doc, text);
  doc.setFillColor(...tone.fill);
  doc.setDrawColor(...tone.line);
  doc.setLineWidth(0.2);
  doc.roundedRect(x, y, width, BADGE_H, BADGE_H / 2, BADGE_H / 2, 'FD');
  doc.setFillColor(...tone.text);
  doc.circle(x + 3, y + BADGE_H / 2, 0.75, 'F');
  setType(doc, 'smallBold', tone.text);
  doc.text(text, x + 5, y + 3.7);
}

// ---------------------------------------------------------------------------
// Tabelas
// ---------------------------------------------------------------------------
const CELL_PAD = { top: 2.7, right: 2.5, bottom: 2.7, left: 2.5 };

/**
 * Coluna: { title, width?, fit?, align?, kind?: 'badge' | 'stack', bold?, muted? }
 *   - width omitido em UMA coluna: recebe o espaço restante. fit: largura do próprio título.
 *   - badge: etiqueta de status; largura calculada pelo maior rótulo quando omitida.
 *   - stack: primeira linha em destaque e as demais em texto secundário.
 * Linha: { cells } | { type: 'total', cells } | { type: 'group', text } | linha criada por buildDetailRows.
 */
export function prepareTable(ctx, { columns, rows }) {
  const { doc, contentWidth } = ctx;
  const sized = columns.map((col, i) => {
    if (col.fit) {
      setType(doc, 'tableHead');
      return { ...col, width: Math.max(14, doc.getTextWidth(cleanText(col.title)) + CELL_PAD.left + CELL_PAD.right + 0.5) };
    }
    if (col.width || col.kind !== 'badge') return { ...col };
    const labels = rows.filter((r) => r.cells).map((r) => cleanText(r.cells[i]));
    return { ...col, width: Math.min(38, Math.max(20, ...labels.map((l) => badgeWidth(doc, l) + CELL_PAD.left + CELL_PAD.right))) };
  });
  const used = sized.reduce((acc, col) => acc + (col.width || 0), 0);
  sized.forEach((col) => {
    if (!col.width) col.width = contentWidth - used;
  });

  let stripe = 0;
  let group = null;
  const groupCells = (text) => [{
    content: cleanText(text),
    colSpan: sized.length,
    styles: { fillColor: C.petrolSoft, textColor: C.petrol, fontStyle: 'bold', cellPadding: { ...CELL_PAD, top: 2, bottom: 2 } },
  }];
  const prepared = rows.map((row, i) => {
    const next = rows[i + 1];
    if (row.type === 'detail') return row;
    if (row.type === 'group') {
      stripe = 0;
      group = { type: 'group', tableCells: groupCells(`${row.text} (continuação)`) };
      return { ...row, keepWithNext: true, tableCells: groupCells(row.text) };
    }
    const isTotal = row.type === 'total';
    const fill = isTotal ? C.total : (stripe % 2 ? C.zebra : C.white);
    stripe += 1;
    return {
      ...row,
      continuedGroup: isTotal ? null : group,
      // O total nunca abre uma página sozinho, e a atividade acompanha o próprio detalhamento
      keepWithNext: next?.type === 'total' || next?.type === 'detail',
      tableCells: sized.map((col, c) => ({
        content: toParagraphs(row.cells[c]).join('\n') || (row.cells[c] === '' ? '' : '–'),
        styles: {
          fillColor: fill,
          halign: col.align || 'left',
          fontStyle: isTotal || col.bold || col.kind === 'stack' ? 'bold' : 'normal',
          textColor: isTotal ? C.navy : (col.muted ? C.muted : C.ink),
        },
      })),
    };
  });

  const table = { columns: sized, rows: prepared };
  const measured = measureAutoTable(doc, tableOptions(ctx, table, prepared, PAGE.runningTop));
  table.headHeight = measured.head.reduce((acc, r) => acc + r.height, 0);
  table.heights = measured.body.map((r) => r.height);
  table.leadHeight = table.headHeight + chainFrom(table, 0).height;
  return table;
}

function tableOptions(ctx, table, rows, startY) {
  const { doc, left, contentWidth } = ctx;
  return {
    startY,
    margin: { top: PAGE.runningTop, bottom: PAGE.bottom - 0.5, left, right: PAGE.marginX },
    tableWidth: contentWidth,
    theme: 'plain',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: TYPE.body[0], cellPadding: CELL_PAD, overflow: 'linebreak', valign: 'top', lineWidth: 0, textColor: C.ink },
    head: [table.columns.map((col) => ({
      content: cleanText(col.title),
      styles: { halign: col.align || 'left', fillColor: C.navy, textColor: C.white, fontStyle: 'bold', fontSize: TYPE.tableHead[0], valign: 'middle' },
    }))],
    body: rows.map((r) => r.tableCells),
    columnStyles: Object.fromEntries(table.columns.map((col, i) => [i, { cellWidth: col.width }])),
    willDrawCell: ({ section, row, column, cell }) => {
      if (column.index === 0) {
        // Fundo contínuo da linha: evita emendas claras entre as células
        doc.setFillColor(...cell.styles.fillColor);
        doc.rect(cell.x, cell.y, contentWidth, row.height, 'F');
      }
      if (section !== 'body') return;
      const meta = rows[row.index];
      if (meta.type === 'detail') {
        // Cobre a emenda entre as linhas para o bloco de leitura parecer contínuo
        if (row.index > 0 && rows[row.index - 1].type === 'detail') {
          doc.setFillColor(...C.detail);
          doc.rect(cell.x, cell.y - 0.2, cell.width, 0.4, 'F');
        }
        if (meta.lead) {
          cell.leadLines = cell.text;
          cell.text = [];
        }
        return;
      }
      const kind = meta.type ? null : table.columns[column.index].kind;
      if (kind) {
        cell.customLines = cell.text;
        cell.text = [];
      }
    },
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body') return;
      const meta = rows[row.index];
      if (meta.bullet) {
        doc.setFillColor(...C.petrol);
        doc.circle(cell.x + meta.bullet.x, cell.y + meta.bullet.y, 0.6, 'F');
      }
      if (meta.lead) drawLeadLines(doc, cell, meta);
      if (cell.customLines?.length) {
        const x = cell.x + CELL_PAD.left;
        if (table.columns[column.index].kind === 'badge') {
          drawBadge(doc, cell.customLines.join(' '), x, cell.y + 1.75, cell.width - CELL_PAD.left - CELL_PAD.right);
        } else {
          drawStackedLines(doc, cell, meta.cells[column.index], x);
        }
      }
      const next = rows[row.index + 1];
      if (next?.type !== 'detail') hairline(doc, cell.x, cell.x + cell.width, cell.y + cell.height, C.line, 0.2);
    },
  };
}

function drawStackedLines(doc, cell, raw, x) {
  const [first = ''] = toParagraphs(raw);
  setType(doc, 'bodyBold');
  const headCount = doc.splitTextToSize(first, cell.width - CELL_PAD.left - CELL_PAD.right + PT).length;
  const step = lineHeightOf('body');
  const baseline = cell.y + CELL_PAD.top + TYPE.body[0] * PT * 0.85;
  cell.customLines.forEach((text, i) => {
    setType(doc, i < headCount ? 'bodyBold' : 'small', i < headCount ? C.ink : C.muted);
    doc.text(text, x, baseline + i * step);
  });
}

/** Conjunto de linhas que precisa permanecer junto a partir de `start`. */
function chainFrom(table, start) {
  let end = start;
  let height = table.heights[start] || 0;
  while (end < table.rows.length - 1 && table.rows[end].keepWithNext) {
    end += 1;
    height += table.heights[end];
  }
  return { end: end + 1, height };
}

const CONTINUATION_PAD = 1.8;

/** Abertura de um trecho em nova página: repete o grupo atual ou dá respiro ao texto que continua. */
function continueRows(ctx, table, start, rows) {
  const first = table.rows[start];
  if (start === 0) return { rows, extra: 0 };
  if (first.type === 'detail') {
    const [cell] = first.tableCells;
    const cellPadding = { ...cell.styles.cellPadding, top: cell.styles.cellPadding.top + CONTINUATION_PAD };
    const bullet = first.bullet && { ...first.bullet, y: first.bullet.y + CONTINUATION_PAD };
    const padded = { ...first, bullet, tableCells: [{ ...cell, styles: { ...cell.styles, cellPadding } }] };
    return { rows: [padded, ...rows.slice(1)], extra: CONTINUATION_PAD };
  }
  if (first.continuedGroup) {
    const [cell] = first.continuedGroup.tableCells;
    const lines = wrap(ctx.doc, cell.content, 'bodyBold', ctx.contentWidth - CELL_PAD.left - CELL_PAD.right).length;
    return { rows: [first.continuedGroup, ...rows], extra: lines * lineHeightOf('bodyBold') + 4 };
  }
  return { rows, extra: 0 };
}

/** Desenha a tabela em trechos por página, repetindo o cabeçalho e sem separar linhas dependentes. */
export function drawTable(ctx, table) {
  const total = table.rows.length;
  let start = 0;
  while (start < total) {
    const room = ctx.bottom - ctx.y - table.headHeight - continueRows(ctx, table, start, []).extra;
    let used = 0;
    let end = start;
    while (end < total) {
      const chain = chainFrom(table, end);
      if (used + chain.height > room) break;
      used += chain.height;
      end = chain.end;
    }
    if (end === start) {
      if (ctx.y > PAGE.runningTop) {
        newPage(ctx);
        continue;
      }
      // Bloco maior que uma página inteira: segue linha a linha
      do {
        used += table.heights[end];
        end += 1;
      } while (end < total && used + table.heights[end] <= room);
    }
    const { rows } = continueRows(ctx, table, start, table.rows.slice(start, end));
    autoTable(ctx.doc, tableOptions(ctx, table, rows, ctx.y));
    ctx.y = ctx.doc.lastAutoTable.finalY;
    start = end;
    if (start < total) newPage(ctx);
  }
}

// ---------------------------------------------------------------------------
// Blocos de leitura (descrições e relatórios de ações) dentro das tabelas
// ---------------------------------------------------------------------------
// `lead` é o estilo do rótulo que abre a linha ("Justificativa: texto…"), para economizar altura
const DETAIL_STYLES = {
  report: { type: 'small', color: C.muted, lead: { type: 'bodyBold', color: C.petrol }, before: 1.2, indent: 0, keep: true },
  item: { type: 'bodyBold', color: C.navy, before: 1, indent: 0, keep: true },
  text: { type: 'body', color: C.ink, lead: { type: 'bodyBold', color: C.petrol }, indent: 0 },
  field: { type: 'body', color: C.ink, lead: { type: 'bodyBold', color: C.muted }, indent: 4 },
  bullet: { type: 'body', color: C.ink, indent: 7.5 },
};
const DETAIL_PAD_X = 7;
const DETAIL_GAP = 0.35;
const DETAIL_EDGE = 1.6;
const DETAIL_CHUNK = 3;

/**
 * Converte blocos { kind, label?, text } em linhas de tabela. Parágrafos longos são divididos em trechos,
 * para que possam continuar na página seguinte sem cortar uma linha de texto.
 */
export function buildDetailRows(ctx, blocks, colSpan) {
  const { doc, contentWidth } = ctx;
  const out = [];
  blocks.forEach(({ kind, label, text }) => {
    const st = DETAIL_STYLES[kind];
    const [fontSize, fontStyle] = TYPE[st.type];
    const left = DETAIL_PAD_X + st.indent;
    const paragraphs = toParagraphs(text);
    if (paragraphs.length === 0) paragraphs.push('');
    paragraphs.forEach((paragraph, p) => {
      let lead = null;
      if (label && p === 0) {
        setType(doc, st.lead.type);
        lead = { ...st.lead, text: cleanText(label), width: doc.getTextWidth(cleanText(label)) + 1.4 };
      }
      setType(doc, st.type);
      const lines = doc.splitTextToSize(paragraph, contentWidth - left - DETAIL_PAD_X - 1, { textIndent: lead?.width || 0 });
      let from = 0;
      while (from < lines.length) {
        // Evita que uma única linha sobre no último trecho
        const remaining = lines.length - from;
        const size = remaining === DETAIL_CHUNK + 1 ? DETAIL_CHUNK - 1 : Math.min(DETAIL_CHUNK, remaining);
        const isFirst = from === 0;
        const isLast = from + size >= lines.length;
        out.push({
          type: 'detail',
          // Rótulo sem texto abre uma lista e acompanha o primeiro item
          keepWithNext: Boolean(st.keep) || !paragraph,
          bullet: kind === 'bullet' && isFirst ? { x: left - 2.6, y: DETAIL_GAP + fontSize * PT * 0.62 } : null,
          lead: isFirst ? lead : null,
          textStyle: st,
          tableCells: [{
            content: lines.slice(from, from + size).join('\n'),
            colSpan,
            styles: {
              fillColor: C.detail,
              textColor: st.color,
              fontSize,
              fontStyle,
              halign: 'left',
              cellPadding: { top: isFirst ? DETAIL_GAP + (out.length > 0 ? st.before || 0 : 0) : 0, bottom: isLast ? DETAIL_GAP : 0, left, right: DETAIL_PAD_X },
            },
          }],
        });
        from += size;
      }
    });
  });
  if (out.length > 0) {
    const [first] = out;
    const last = out[out.length - 1];
    first.tableCells[0].styles.cellPadding.top += DETAIL_EDGE;
    if (first.bullet) first.bullet.y += DETAIL_EDGE;
    last.keepWithNext = false;
    last.tableCells[0].styles.cellPadding.bottom += DETAIL_EDGE;
  }
  return out;
}

/** Primeira linha com o rótulo em destaque; as demais seguem alinhadas à margem do bloco. */
function drawLeadLines(doc, cell, { lead, textStyle }) {
  const x = cell.x + cell.padding('left');
  const baseline = cell.y + cell.padding('top') + TYPE.body[0] * PT * 0.85;
  const step = lineHeightOf(textStyle.type);
  setType(doc, lead.type, lead.color);
  doc.text(lead.text, x, baseline);
  setType(doc, textStyle.type, textStyle.color);
  cell.leadLines.forEach((text, i) => doc.text(text, i === 0 ? x + lead.width : x, baseline + i * step));
}
// ---------------------------------------------------------------------------
// Encerramento, cabeçalho corrido e rodapé
// ---------------------------------------------------------------------------
/** Nota final, omitida quando exigiria abrir uma página apenas para ela. */
export function drawClosingNote(ctx, text) {
  const lines = wrap(ctx.doc, text, 'small', ctx.contentWidth);
  if (!hasRoom(ctx, lines.length * lineHeightOf('small') + 2)) return;
  drawLines(ctx.doc, lines, ctx.left, ctx.y + 2, 'small', C.muted);
}

export function drawPageChrome(ctx, { title, scope, period, issuer }) {
  const { doc, left, right, pageWidth, pageHeight, contentWidth } = ctx;
  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);

    if (page > 1) {
      doc.setFillColor(...C.navy);
      doc.rect(0, 0, pageWidth, 1.4, 'F');
      setType(doc, 'small', C.muted);
      doc.text(cleanText(period), right, 11.5, { align: 'right' });
      const periodW = doc.getTextWidth(cleanText(period));
      setType(doc, 'smallBold', C.navy);
      doc.text(cleanText(title), left, 11.5);
      const titleW = doc.getTextWidth(cleanText(title));
      const scopeText = ellipsize(doc, scope, 'small', contentWidth - titleW - periodW - 12);
      setType(doc, 'small', C.muted);
      doc.text(scopeText, left + titleW + 4, 11.5);
      hairline(doc, left, right, 15.5);
    }

    const baseline = pageHeight - 8.5;
    hairline(doc, left, right, pageHeight - 13.5);
    const pageLabel = `Página ${page} de ${totalPages}`;
    setType(doc, 'smallBold', C.navy);
    doc.text(cleanText(issuer), left, baseline);
    const issuerW = doc.getTextWidth(cleanText(issuer));
    doc.text(pageLabel, right, baseline, { align: 'right' });
    const pageW = doc.getTextWidth(pageLabel);
    const scopeText = ellipsize(doc, scope, 'small', contentWidth - issuerW - pageW - 12);
    setType(doc, 'small', C.muted);
    doc.text(scopeText, left + issuerW + 4, baseline);
  }
}
