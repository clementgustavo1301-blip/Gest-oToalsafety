// Gerador Executivo Minimalista em PDF do Relatório Mensal / Por Período para Empresa Cliente
// Integra Entregáveis (PGR, PCMSO, LTCAT, LI, LP), Calendário (com Relatório de Ações SST sem fotos),
// Exames Realizados (SGG) e eSocial (S-2240 e S-2210).
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoBase64 } from '../assets/logoBase64.js';
import { filterClientReportData } from './clientMonthlyReport';

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const PAGE_MARGIN_X = 15;
const RUNNING_TOP_Y = 21;
const BOTTOM_MARGIN = 17;

// Paleta minimalista e coesa: grafite, cinzas suaves e um único acento institucional (verde-petróleo)
const COLORS = {
  brand: [15, 118, 110],       // #0f766e Acento institucional principal
  brandDark: [17, 94, 89],     // #115e59 Acento escuro
  brandSoft: [240, 253, 250],  // #f0fdfa Fundo suave institucional
  ink: [15, 23, 42],           // #0f172a Texto principal
  inkSecondary: [51, 65, 85],  // #334155 Texto secundário
  inkMuted: [100, 116, 139],   // #64748b Legendas, rótulos e rodapé
  inkLight: [148, 163, 184],   // #94a3b8 Detalhes sutis
  line: [226, 232, 240],       // #e2e8f0 Linhas divisórias finas
  lineStrong: [203, 213, 225], // #cbd5e1 Divisória de cabeçalho de tabela
  surface: [248, 250, 252],    // #f8fafc Superfície neutra clara
  headFill: [241, 245, 249],   // #f1f5f9 Cabeçalho minimalista das tabelas
  white: [255, 255, 255],
  // Semânticos discretos (status)
  green: [21, 128, 61],
  greenSoft: [240, 253, 244],
  amber: [180, 83, 9],
  amberSoft: [255, 251, 235],
  red: [185, 28, 28],
  redSoft: [254, 242, 242],
};

function safePdfText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/→/g, '->')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function plural(count, singular, pluralWord) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function formatDateBR(val) {
  if (!val) return '-';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const d = String(val.getDate()).padStart(2, '0');
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const y = val.getFullYear();
    return `${d}/${m}/${y}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str.split('-').reverse().join('/');
  }
  return safePdfText(str) || '-';
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .toLowerCase().substring(0, 45);
}

function formatNow() {
  const now = new Date();
  return `${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function ensureSpace(doc, currentY, neededHeight) {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - BOTTOM_MARGIN) {
    doc.addPage();
    return RUNNING_TOP_Y;
  }
  return currentY;
}

function drawSectionHeader(doc, y, title, metaText = '') {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2);
  const cursorY = ensureSpace(doc, y, 20);

  // Pequeno marcador vertical minimalista na cor da marca
  doc.setFillColor(...COLORS.brand);
  doc.roundedRect(PAGE_MARGIN_X, cursorY + 0.6, 1.4, 4.4, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text(safePdfText(title), PAGE_MARGIN_X + 4, cursorY + 4.1);

  if (metaText) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(safePdfText(metaText), PAGE_MARGIN_X + contentWidth, cursorY + 4.1, { align: 'right' });
  }

  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.2);
  doc.line(PAGE_MARGIN_X, cursorY + 6.8, PAGE_MARGIN_X + contentWidth, cursorY + 6.8);

  return cursorY + 10;
}

function drawEmptyNotice(doc, y, message) {
  const cursorY = ensureSpace(doc, y, 10);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(safePdfText(message), PAGE_MARGIN_X + 1, cursorY + 3.5);
  return cursorY + 10;
}

function drawSoftCallout(doc, y, title, lines) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2);
  const lineH = 3.9;
  const boxH = 8 + (lines.length * lineH);
  const cursorY = ensureSpace(doc, y, boxH + 4);

  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(PAGE_MARGIN_X, cursorY, contentWidth, boxH, 1.5, 1.5, 'F');

  doc.setFillColor(...COLORS.brand);
  doc.rect(PAGE_MARGIN_X, cursorY, 1.2, boxH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.brandDark);
  doc.text(safePdfText(title), PAGE_MARGIN_X + 4.2, cursorY + 4.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(...COLORS.inkSecondary);
  lines.forEach((line, idx) => {
    doc.text(line, PAGE_MARGIN_X + 4.2, cursorY + 9.1 + (idx * lineH));
  });

  return cursorY + boxH + 4.5;
}

function formatPdfActionReportBlock(summary) {
  if (!summary?.hasContent) return '';

  const lines = [];
  const headerParts = ['Relatório de Ações'];
  if (summary.reportNumber) {
    headerParts[0] = `${headerParts[0]} (Nº ${summary.reportNumber})`;
  }
  if (summary.reportTitle) {
    headerParts.push(`- ${summary.reportTitle}`);
  }
  const sitePart = summary.siteName ? ` | Local: ${summary.siteName}` : '';
  lines.push(safePdfText(`${headerParts.join(' ')}${sitePart}`));

  summary.actions.forEach((a, idx) => {
    lines.push(safePdfText(`Ação ${idx + 1}: ${a.actionText || 'Sem título'}`));
    if (a.justificationText) {
      lines.push(`  ${safePdfText(`Justificativa: ${a.justificationText}`)}`);
    }
    if (a.irregularities.length > 0) {
      lines.push(`  ${safePdfText(`Irregularidades: ${a.irregularities.join('; ')}`)}`);
    }
    if (a.recommendations.length > 0) {
      lines.push(`  ${safePdfText(`Recomendações: ${a.recommendations.join('; ')}`)}`);
    }
  });

  if (summary.observation) {
    lines.push(safePdfText(`Observações: ${summary.observation}`));
  }
  if (summary.professionalDisplay) {
    lines.push(safePdfText(`Profissional: ${summary.professionalDisplay}`));
  }

  return lines.join('\n');
}

function getStatusCellStyle(rawText) {
  const norm = String(rawText || '').toLowerCase();
  if (norm.includes('conclu') || norm.includes('enviado') || norm.includes('feito') || norm.includes('entregue') || norm.includes('vig')) {
    return { textColor: COLORS.green, fillColor: COLORS.greenSoft, fontStyle: 'bold' };
  }
  if (norm.includes('vencid') || norm.includes('nao feito') || norm.includes('não feito')) {
    return { textColor: COLORS.red, fillColor: COLORS.redSoft, fontStyle: 'bold' };
  }
  if (norm.includes('sem eventos')) {
    return { textColor: COLORS.inkMuted, fillColor: COLORS.surface, fontStyle: 'normal' };
  }
  return { textColor: COLORS.amber, fillColor: COLORS.amberSoft, fontStyle: 'bold' };
}

// Desenha apenas linhas horizontais finas nas tabelas (estética editorial minimalista)
function drawMinimalRowRule(doc, hookData) {
  const { cell, section } = hookData;
  if (section === 'head') {
    doc.setDrawColor(...COLORS.lineStrong);
    doc.setLineWidth(0.3);
    doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height);
  } else if (section === 'body') {
    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.15);
    doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height);
  }
}

function buildMinimalTableBase(startY, tableMargin, contentWidth) {
  return {
    startY,
    margin: tableMargin,
    tableWidth: contentWidth,
    theme: 'plain',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 2.2 },
      overflow: 'linebreak',
      textColor: COLORS.ink,
      lineWidth: 0,
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLORS.headFill,
      textColor: COLORS.inkSecondary,
      fontStyle: 'bold',
      fontSize: 7.1,
      cellPadding: { top: 2.4, right: 2.2, bottom: 2.4, left: 2.2 },
    },
  };
}

export async function generateClientMonthlyReportPdf(params) {
  const data = filterClientReportData(params);
  const {
    targetCompanies,
    selectedGroup,
    selectedGroupName,
    scopeTitle,
    fileSlug,
    periodLabel,
    calendarItems,
    countsByCategory,
    esocialS2240Rows,
    esocialS2210Rows,
    deliverableRows,
    programRevisionsInPeriod = [],
    sggExamsDailyRows = [],
    sggExamsByType = [],
    sggExamsSummary = { totalExams: 0, totalClinical: 0, totalComplementary: 0, totalEmployees: 0, daysCount: 0 },
  } = data;

  const {
    includeCalendar = true,
    includeTrainings = true,
    includePericia = true,
    includeMonitoramento = true,
    includeOtherCalendar = true,
    includeEsocial = true,
    includeS2240 = true,
    includeS2210 = true,
    includeDeliverables = true,
    includeSggExams = true,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();   // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2); // 180mm
  const generatedAt = formatNow();
  const isMultiCompany = targetCompanies.length > 1;
  const tableMargin = { top: RUNNING_TOP_Y, bottom: BOTTOM_MARGIN, left: PAGE_MARGIN_X, right: PAGE_MARGIN_X };

  // =========================================================================
  // 1. CABEÇALHO EDITORIAL MINIMALISTA (PÁGINA 1)
  // =========================================================================
  // Filete superior sutil na cor da marca
  doc.setFillColor(...COLORS.brand);
  doc.rect(0, 0, pageWidth, 1.5, 'F');

  let logoRightX = PAGE_MARGIN_X;
  if (logoBase64) {
    try {
      const props = doc.getImageProperties(logoBase64);
      const boxW = 28;
      const boxH = 13;
      const ratio = props.width / props.height;
      let renderW = boxW;
      let renderH = renderW / ratio;
      if (renderH > boxH) {
        renderH = boxH;
        renderW = renderH * ratio;
      }
      const imgY = 9 + (boxH - renderH) / 2;
      doc.addImage(logoBase64, 'PNG', PAGE_MARGIN_X, imgY, renderW, renderH, undefined, 'FAST');
      logoRightX = PAGE_MARGIN_X + renderW + 5;
    } catch {
      // Ignora erro de imagem do logo
    }
  }

  // Eyebrow + Título
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.brand);
  doc.text('TOTALSAFETY & ECOCLINIC  |  GESTÃO INTEGRADA EM SST', logoRightX, 12.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...COLORS.ink);
  doc.text('Relatório de Atividades e Entregáveis', logoRightX, 18.8);

  // Período e emissão discretos à direita
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...COLORS.ink);
  doc.text(safePdfText(periodLabel), pageWidth - PAGE_MARGIN_X, 13.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(safePdfText(`Emitido em ${generatedAt}`), pageWidth - PAGE_MARGIN_X, 18.2, { align: 'right' });

  // Divisória fina abaixo do cabeçalho
  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.25);
  doc.line(PAGE_MARGIN_X, 25.5, PAGE_MARGIN_X + contentWidth, 25.5);

  let y = 30.5;

  // =========================================================================
  // 2. BLOCO DE IDENTIFICAÇÃO (CLEAN, SEM BORDAS PESADAS)
  // =========================================================================
  const cardHeight = 25;
  doc.setFillColor(...COLORS.surface);
  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.2);
  doc.roundedRect(PAGE_MARGIN_X, y, contentWidth, cardHeight, 1.8, 1.8, 'FD');

  const metaItems = [];
  let entityEyebrow = '';
  let entityTitle = '';

  if (!isMultiCompany && targetCompanies[0]) {
    const comp = targetCompanies[0];
    const tech = comp.tecnicoResponsavel || comp.responsible || selectedGroup?.tecnicoResponsavel || 'Não definido';
    const sup = comp.supervisor || comp.supportResponsible || selectedGroup?.supervisor || 'Não definido';
    const groupText = comp.groupName && comp.groupName !== 'Sem Grupo' ? comp.groupName : (selectedGroupName || 'Individual');

    entityEyebrow = 'EMPRESA CLIENTE';
    entityTitle = comp.name || 'Empresa';
    metaItems.push(
      { label: 'CNPJ', value: comp.cnpj || 'Não informado', width: 42 },
      { label: 'GRUPO ECONÔMICO', value: groupText, width: 48 },
      { label: 'TÉCNICO RESPONSÁVEL', value: tech, width: 44 },
      { label: 'SUPERVISOR SST', value: sup, width: 38 }
    );
  } else {
    const scopeLabel = selectedGroup?.name
      ? selectedGroup.name
      : (selectedGroupName || 'Todas as Empresas');
    const tech = selectedGroup?.tecnicoResponsavel || 'Equipe Técnica TotalSafety';
    const sup = selectedGroup?.supervisor || 'Coordenação SST';

    entityEyebrow = selectedGroup?.name ? 'GRUPO ECONÔMICO' : 'ESCOPO CONSOLIDADO';
    entityTitle = scopeLabel;
    metaItems.push(
      { label: 'UNIDADES ATIVAS', value: plural(targetCompanies.length, 'unidade', 'unidades'), width: 36 },
      { label: 'PERÍODO', value: periodLabel, width: 40 },
      { label: 'TÉCNICO RESPONSÁVEL', value: tech, width: 50 },
      { label: 'SUPERVISOR SST', value: sup, width: 46 }
    );
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...COLORS.brand);
  doc.text(entityEyebrow, PAGE_MARGIN_X + 4.5, y + 5.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(safePdfText(entityTitle), PAGE_MARGIN_X + 4.5, y + 10.6, { maxWidth: contentWidth - 9 });

  // Hairline sutil separando nome dos metadados
  doc.setDrawColor(...COLORS.line);
  doc.setLineWidth(0.15);
  doc.line(PAGE_MARGIN_X + 4.5, y + 13.4, PAGE_MARGIN_X + contentWidth - 4.5, y + 13.4);

  let metaX = PAGE_MARGIN_X + 4.5;
  metaItems.forEach((m) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.0);
    doc.setTextColor(...COLORS.inkLight);
    doc.text(safePdfText(m.label), metaX, y + 17.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(safePdfText(m.value), metaX, y + 21.8, { maxWidth: m.width - 3 });
    metaX += m.width;
  });

  y += cardHeight + 6;

  // =========================================================================
  // 3. INDICADORES EXECUTIVOS (CARDS LEVES E MINIMALISTAS)
  // =========================================================================
  const kpiCards = [];
  if (includeCalendar) {
    const doneCount = calendarItems.filter((i) => i.statusKey === 'concluido').length;
    const schedCount = calendarItems.length - doneCount;
    kpiCards.push({
      label: 'ATIVIDADES NO PERÍODO',
      value: String(calendarItems.length),
      sub: `${doneCount} concl.  |  ${schedCount} agend.`,
      highlight: calendarItems.length > 0,
    });
  }
  if (includeSggExams) {
    kpiCards.push({
      label: 'EXAMES REALIZADOS',
      value: String(sggExamsSummary.totalExams),
      sub: sggExamsSummary.totalExams > 0
        ? `${sggExamsSummary.totalClinical} ASO  |  ${sggExamsSummary.totalComplementary} compl.`
        : 'Sem registros no período',
      highlight: sggExamsSummary.totalExams > 0,
    });
  }
  if (includeDeliverables && deliverableRows.length > 0) {
    kpiCards.push({
      label: 'PROGRAMAS E LAUDOS',
      value: String(deliverableRows.length),
      sub: programRevisionsInPeriod.length > 0
        ? `Em vigência  |  ${plural(programRevisionsInPeriod.length, 'revisão', 'revisões')}`
        : 'Em vigência',
      highlight: true,
    });
  }
  if (includeEsocial && includeS2240 && esocialS2240Rows.length > 0) {
    const value2240 = esocialS2240Rows.length === 1
      ? 'Enviado'
      : String(esocialS2240Rows.length);
    kpiCards.push({
      label: 'ESOCIAL S-2240',
      value: safePdfText(value2240),
      sub: esocialS2240Rows.length === 1 ? esocialS2240Rows[0].periodDisplay : 'Competências enviadas',
      highlight: true,
    });
  }
  if (includeEsocial && includeS2210 && esocialS2210Rows.length > 0) {
    kpiCards.push({
      label: 'ESOCIAL S-2210 (CAT)',
      value: String(esocialS2210Rows.length),
      sub: plural(esocialS2210Rows.length, 'evento enviado', 'eventos enviados'),
      highlight: true,
    });
  }

  if (kpiCards.length > 0) {
    const gap = 3.5;
    const cardW = (contentWidth - gap * (kpiCards.length - 1)) / kpiCards.length;
    const kpiH = 19.5;

    kpiCards.forEach((card, idx) => {
      const cardX = PAGE_MARGIN_X + idx * (cardW + gap);
      doc.setFillColor(...COLORS.white);
      doc.setDrawColor(...COLORS.line);
      doc.setLineWidth(0.2);
      doc.roundedRect(cardX, y, cardW, kpiH, 1.8, 1.8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(safePdfText(card.label), cardX + 3.5, y + 5.2, { maxWidth: cardW - 7 });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(...(card.highlight ? COLORS.brand : COLORS.inkLight));
      doc.text(safePdfText(card.value), cardX + 3.5, y + 12.2, { maxWidth: cardW - 7 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(safePdfText(card.sub), cardX + 3.5, y + 16.8, { maxWidth: cardW - 7 });
    });

    y += kpiH + 8.5;
  }

  // =========================================================================
  // 4. SEÇÃO 1 — RESUMO CONSOLIDADO POR EMPRESA (QUANDO MÚLTIPLAS EMPRESAS)
  // =========================================================================
  if (isMultiCompany) {
    y = drawSectionHeader(doc, y, 'Resumo por Empresa', plural(targetCompanies.length, 'empresa', 'empresas'));

    const showGroupCol = !selectedGroup;
    const showS2240Col = includeEsocial && includeS2240 && esocialS2240Rows.length > 0;
    const showS2210Col = includeEsocial && includeS2210 && esocialS2210Rows.length > 0;

    const summaryCols = [{ header: 'Empresa', dataKey: 'empresa' }];
    if (showGroupCol) summaryCols.push({ header: 'Grupo', dataKey: 'grupo' });
    if (includeDeliverables) summaryCols.push({ header: 'Vigentes', dataKey: 'prog' });
    if (includeCalendar && includeTrainings) summaryCols.push({ header: 'Trein.', dataKey: 'trn' });
    if (includeCalendar && includePericia) summaryCols.push({ header: 'Perícia', dataKey: 'per' });
    if (includeCalendar && includeMonitoramento) summaryCols.push({ header: 'Monit.', dataKey: 'mon' });
    if (includeCalendar && includeOtherCalendar) summaryCols.push({ header: 'Outros', dataKey: 'out' });
    if (includeSggExams) summaryCols.push({ header: 'Exames', dataKey: 'exames' });
    if (showS2240Col) summaryCols.push({ header: 'S-2240', dataKey: 's2240' });
    if (showS2210Col) summaryCols.push({ header: 'S-2210', dataKey: 's2210' });

    let totDelivAll = 0;
    let totTrn = 0;
    let totPer = 0;
    let totMon = 0;
    let totOut = 0;
    let totExams = 0;
    let tot2240Ok = 0;
    let tot2210Ok = 0;

    const summaryRows = targetCompanies.map((comp) => {
      const compCal = calendarItems.filter((i) => i.companyId === comp.id);
      const compTrn = compCal.filter((i) => i.category === 'treinamento').length;
      const compPer = compCal.filter((i) => i.category === 'pericia_judicial').length;
      const compMon = compCal.filter((i) => i.category === 'monitoramento').length;
      const compOut = compCal.filter((i) => i.category === 'outros').length;
      const compDeliv = deliverableRows.filter((r) => r.companyId === comp.id);
      const compExams = sggExamsDailyRows
        .filter((r) => r.companyId === comp.id)
        .reduce((acc, r) => acc + r.totalExams, 0);
      const comp2240 = esocialS2240Rows.filter((r) => r.companyId === comp.id);
      const comp2210 = esocialS2210Rows.filter((r) => r.companyId === comp.id);

      totDelivAll += compDeliv.length;
      totTrn += compTrn;
      totPer += compPer;
      totMon += compMon;
      totOut += compOut;
      totExams += compExams;
      tot2240Ok += comp2240.length;
      tot2210Ok += comp2210.length;

      return {
        empresa: safePdfText(comp.name || 'N/A'),
        grupo: safePdfText(comp.groupName || 'Sem Grupo'),
        prog: String(compDeliv.length),
        trn: String(compTrn),
        per: String(compPer),
        mon: String(compMon),
        out: String(compOut),
        exames: String(compExams),
        s2240: comp2240.length > 0 ? (comp2240.length === 1 ? 'Enviado' : `${comp2240.length} env.`) : '-',
        s2210: comp2210.length > 0 ? `${comp2210.length} env.` : '-',
      };
    });

    summaryRows.push({
      empresa: `Total (${plural(targetCompanies.length, 'empresa', 'empresas')})`,
      grupo: '-',
      prog: String(totDelivAll),
      trn: String(totTrn),
      per: String(totPer),
      mon: String(totMon),
      out: String(totOut),
      exames: String(totExams),
      s2240: `${tot2240Ok} env.`,
      s2210: `${tot2210Ok} env.`,
      __isTotal: true,
    });

    const fixedColWidths = {
      prog: 17,
      trn: 13,
      per: 14,
      mon: 14,
      out: 14,
      exames: 15,
      s2240: 16,
      s2210: 16,
    };
    const usedFixedW = summaryCols.reduce((acc, col) => acc + (fixedColWidths[col.dataKey] || 0), 0);
    const flexW = contentWidth - usedFixedW;
    const summaryColumnStyles = {};
    summaryCols.forEach((col, index) => {
      if (col.dataKey === 'empresa') {
        summaryColumnStyles[index] = { cellWidth: showGroupCol ? Math.round(flexW * 0.62) : flexW, fontStyle: 'bold' };
      } else if (col.dataKey === 'grupo') {
        summaryColumnStyles[index] = { cellWidth: flexW - Math.round(flexW * 0.62), textColor: COLORS.inkMuted };
      } else {
        summaryColumnStyles[index] = { cellWidth: fixedColWidths[col.dataKey], halign: 'center' };
      }
    });

    autoTable(doc, {
      ...buildMinimalTableBase(y, tableMargin, contentWidth),
      columns: summaryCols,
      body: summaryRows,
      columnStyles: summaryColumnStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.raw?.__isTotal) {
          hookData.cell.styles.fillColor = COLORS.surface;
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.textColor = COLORS.ink;
        }
      },
      didDrawCell: (hookData) => drawMinimalRowRule(doc, hookData),
    });

    y = doc.lastAutoTable.finalY + 9;
  }

  // =========================================================================
  // 5. SEÇÃO 2 — ATIVIDADES DO CALENDÁRIO (+ RELATÓRIO DE AÇÕES SST SEM FOTOS)
  // =========================================================================
  if (includeCalendar) {
    y = drawSectionHeader(doc, y, 'Atividades do Calendário', plural(calendarItems.length, 'registro', 'registros'));

    const activeCatChips = [];
    if (includeTrainings) activeCatChips.push(`Treinamentos: ${countsByCategory.treinamento}`);
    if (includePericia) activeCatChips.push(`Perícia Judicial: ${countsByCategory.pericia_judicial}`);
    if (includeMonitoramento) activeCatChips.push(`Monitoramento: ${countsByCategory.monitoramento}`);
    if (includeOtherCalendar) activeCatChips.push(`Visita / DDS / Mês em Cores / In Loco: ${countsByCategory.outros}`);

    if (activeCatChips.length > 0 && calendarItems.length > 0) {
      y = ensureSpace(doc, y, 7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(safePdfText(activeCatChips.join('   |   ')), PAGE_MARGIN_X, y + 0.8, { maxWidth: contentWidth });
      y += 4.5;
    }

    if (calendarItems.length > 0) {
      const calHeaders = isMultiCompany
        ? ['Data / Horário', 'Empresa', 'Tipo', 'Atividade / Observações', 'Responsável', 'Status']
        : ['Data / Horário', 'Tipo', 'Atividade / Observações', 'Responsável', 'Status'];
      const statusColIndex = calHeaders.length - 1;

      const calBody = [];
      calendarItems.forEach((item) => {
        const obsSuffix = item.description ? `\n${safePdfText(item.description)}` : '';
        const timeLine = item.time && item.time !== '-' ? `\n${safePdfText(item.time)}` : '';
        const dataHora = `${formatDateBR(item.dateStr)}${timeLine}`;
        const empresa = safePdfText(item.companyName);
        const tipo = safePdfText(item.typeLabel);
        const atividade = `${safePdfText(item.title)}${obsSuffix}`;
        const responsavel = safePdfText(item.responsible);
        const status = safePdfText(item.statusLabel);

        if (isMultiCompany) {
          calBody.push([dataHora, empresa, tipo, atividade, responsavel, status]);
        } else {
          calBody.push([dataHora, tipo, atividade, responsavel, status]);
        }

        if (item.hasActionReport && item.reportSummary) {
          calBody.push([
            {
              content: formatPdfActionReportBlock(item.reportSummary),
              colSpan: calHeaders.length,
              __isReportDetail: true,
              styles: {
                fillColor: COLORS.surface,
                textColor: COLORS.inkSecondary,
                fontSize: 7.0,
                cellPadding: { top: 2.8, right: 3.2, bottom: 2.8, left: 5.0 },
                fontStyle: 'normal',
                halign: 'left',
              },
            },
          ]);
        }
      });

      const calColStyles = isMultiCompany
        ? {
            0: { cellWidth: 24, halign: 'center' },
            1: { cellWidth: 37 },
            2: { cellWidth: 25 },
            3: { cellWidth: 45 },
            4: { cellWidth: 28 },
            5: { cellWidth: 21, halign: 'center' },
          }
        : {
            0: { cellWidth: 26, halign: 'center' },
            1: { cellWidth: 30 },
            2: { cellWidth: 68 },
            3: { cellWidth: 34 },
            4: { cellWidth: 22, halign: 'center' },
          };

      autoTable(doc, {
        ...buildMinimalTableBase(y, tableMargin, contentWidth),
        head: [calHeaders],
        body: calBody,
        columnStyles: calColStyles,
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && !hookData.cell.raw?.__isReportDetail && hookData.column.index === statusColIndex) {
            const stStyle = getStatusCellStyle(hookData.cell.raw);
            Object.assign(hookData.cell.styles, stStyle);
          }
        },
        didDrawCell: (hookData) => {
          drawMinimalRowRule(doc, hookData);
          if (hookData.section === 'body' && hookData.cell.raw?.__isReportDetail) {
            doc.setFillColor(...COLORS.brand);
            doc.rect(hookData.cell.x, hookData.cell.y, 1.2, hookData.cell.height, 'F');
          }
        },
      });

      y = doc.lastAutoTable.finalY + 9;
    } else {
      y = drawEmptyNotice(doc, y, 'Nenhuma atividade registrada no calendário para os filtros selecionados.');
    }
  }

  // =========================================================================
  // 5B. SEÇÃO EXAMES OCUPACIONAIS REALIZADOS POR DATA (API SGG)
  // =========================================================================
  if (includeSggExams) {
    const exBadge = sggExamsSummary.totalExams > 0
      ? `${plural(sggExamsSummary.totalExams, 'exame', 'exames')} em ${plural(sggExamsSummary.daysCount, 'data', 'datas')}`
      : '0 exames';
    y = drawSectionHeader(doc, y, 'Exames Ocupacionais Realizados (SGG)', exBadge);

    if (sggExamsDailyRows.length > 0) {
      y = ensureSpace(doc, y, 7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(
        safePdfText(
          `Total: ${sggExamsSummary.totalExams}   |   Clínicos / ASO: ${sggExamsSummary.totalClinical}   |   Complementares: ${sggExamsSummary.totalComplementary}   |   Colaboradores atendidos: ${sggExamsSummary.totalEmployees}`
        ),
        PAGE_MARGIN_X,
        y + 0.8,
        { maxWidth: contentWidth }
      );
      y += 4.5;

      const exColumns = isMultiCompany
        ? [
            { header: 'Data', dataKey: 'data' },
            { header: 'Empresa', dataKey: 'empresa' },
            { header: 'Total', dataKey: 'qtd' },
            { header: 'Clínico', dataKey: 'clinico' },
            { header: 'Compl.', dataKey: 'compl' },
            { header: 'Colab.', dataKey: 'colab' },
            { header: 'Detalhamento dos Exames', dataKey: 'detalhes' },
          ]
        : [
            { header: 'Data', dataKey: 'data' },
            { header: 'Total', dataKey: 'qtd' },
            { header: 'Clínico', dataKey: 'clinico' },
            { header: 'Compl.', dataKey: 'compl' },
            { header: 'Colab.', dataKey: 'colab' },
            { header: 'Detalhamento dos Exames', dataKey: 'detalhes' },
          ];

      const exBody = sggExamsDailyRows.map((r) => ({
        data: formatDateBR(r.dateStr),
        empresa: safePdfText(r.companyName),
        qtd: String(r.totalExams),
        clinico: String(r.clinicalCount),
        compl: String(r.complementaryCount),
        colab: String(r.employeesCount),
        detalhes: safePdfText(r.examBreakdown || '-'),
      }));

      exBody.push({
        data: 'Total',
        empresa: plural(sggExamsSummary.daysCount, 'data', 'datas'),
        qtd: String(sggExamsSummary.totalExams),
        clinico: String(sggExamsSummary.totalClinical),
        compl: String(sggExamsSummary.totalComplementary),
        colab: String(sggExamsSummary.totalEmployees),
        detalhes: safePdfText(`${plural(sggExamsByType.length, 'tipo distinto', 'tipos distintos')} no período`),
        __isTotal: true,
      });

      const exColStyles = isMultiCompany
        ? {
            0: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 38 },
            2: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
            3: { cellWidth: 16, halign: 'center' },
            4: { cellWidth: 15, halign: 'center' },
            5: { cellWidth: 14, halign: 'center' },
            6: { cellWidth: 62 },
          }
        : {
            0: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
            2: { cellWidth: 19, halign: 'center' },
            3: { cellWidth: 17, halign: 'center' },
            4: { cellWidth: 16, halign: 'center' },
            5: { cellWidth: 88 },
          };

      autoTable(doc, {
        ...buildMinimalTableBase(y, tableMargin, contentWidth),
        columns: exColumns,
        body: exBody,
        columnStyles: exColStyles,
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.row.raw?.__isTotal) {
            hookData.cell.styles.fillColor = COLORS.surface;
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.textColor = COLORS.ink;
          } else if (hookData.section === 'body' && hookData.column.dataKey === 'qtd') {
            hookData.cell.styles.textColor = COLORS.brand;
            hookData.cell.styles.fontStyle = 'bold';
          }
        },
        didDrawCell: (hookData) => drawMinimalRowRule(doc, hookData),
      });

      y = doc.lastAutoTable.finalY + 5;

      if (sggExamsByType.length > 0) {
        const typeSummaryLine = sggExamsByType
          .slice(0, 14)
          .map((t) => `${t.exame} (${t.count})`)
          .join('  |  ') + (sggExamsByType.length > 14 ? `  |  +${sggExamsByType.length - 14} outro(s)` : '');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.3);
        const wrapped = doc.splitTextToSize(safePdfText(typeSummaryLine), contentWidth - 8);
        y = drawSoftCallout(doc, y, 'Resumo por tipo de exame realizado no período', wrapped) + 3;
      } else {
        y += 4;
      }
    } else {
      y = drawEmptyNotice(doc, y, 'Nenhum exame realizado encontrado no SGG para o período selecionado.');
    }
  }

  // =========================================================================
  // 6. SEÇÃO 3 — EVENTOS ESOCIAL (SOMENTE S-2240 E S-2210 EFETIVAMENTE FEITOS)
  // =========================================================================
  if (includeEsocial && (esocialS2240Rows.length > 0 || esocialS2210Rows.length > 0)) {
    const combinedEsocial = [...esocialS2240Rows, ...esocialS2210Rows].sort((a, b) =>
      collator.compare(a.companyName, b.companyName) || collator.compare(a.eventType, b.eventType)
    );

    y = drawSectionHeader(doc, y, 'Conformidade eSocial', plural(combinedEsocial.length, 'envio', 'envios'));

    const esoColumns = isMultiCompany
      ? [
          { header: 'Empresa', dataKey: 'empresa' },
          { header: 'Evento', dataKey: 'evento' },
          { header: 'Referência', dataKey: 'periodo' },
          { header: 'Descrição', dataKey: 'descricao' },
          { header: 'Status', dataKey: 'status' },
        ]
      : [
          { header: 'Evento', dataKey: 'evento' },
          { header: 'Referência', dataKey: 'periodo' },
          { header: 'Descrição', dataKey: 'descricao' },
          { header: 'Status', dataKey: 'status' },
        ];

    const esoBody = combinedEsocial.map((r) => ({
      empresa: safePdfText(r.companyName),
      evento: safePdfText(r.eventType),
      periodo: safePdfText(r.periodDisplay),
      descricao: safePdfText(r.description),
      status: safePdfText(r.statusLabel),
    }));

    const esoColStyles = isMultiCompany
      ? {
          0: { cellWidth: 44 },
          1: { cellWidth: 31, fontStyle: 'bold' },
          2: { cellWidth: 27, halign: 'center' },
          3: { cellWidth: 54 },
          4: { cellWidth: 24, halign: 'center' },
        }
      : {
          0: { cellWidth: 36, fontStyle: 'bold' },
          1: { cellWidth: 32, halign: 'center' },
          2: { cellWidth: 86 },
          3: { cellWidth: 26, halign: 'center' },
        };

    autoTable(doc, {
      ...buildMinimalTableBase(y, tableMargin, contentWidth),
      columns: esoColumns,
      body: esoBody,
      columnStyles: esoColStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.dataKey === 'status') {
          const stStyle = getStatusCellStyle(hookData.cell.raw);
          Object.assign(hookData.cell.styles, stStyle);
        }
      },
      didDrawCell: (hookData) => drawMinimalRowRule(doc, hookData),
    });

    y = doc.lastAutoTable.finalY + 9;
  }

  // =========================================================================
  // 7. SEÇÃO 4 — PROGRAMAS E LAUDOS (EM VIGÊNCIA E REVISÕES)
  // =========================================================================
  if (includeDeliverables && deliverableRows.length > 0) {
    y = drawSectionHeader(
      doc,
      y,
      'Programas e Laudos Técnicos',
      plural(deliverableRows.length, 'documento', 'documentos')
    );

    if (programRevisionsInPeriod.length > 0) {
      const revLines = programRevisionsInPeriod.map((rev) => {
        const compSuffix = isMultiCompany ? ` (${rev.companyName})` : '';
        const valSuffix = rev.newValidityBR && rev.newValidityBR !== '-' ? ` - Nova validade: ${rev.newValidityBR}` : '';
        const noteSuffix = rev.notes ? ` | ${rev.notes}` : '';
        return safePdfText(`${rev.programTitle}${compSuffix}: revisado em ${rev.revisionDateBR}${valSuffix}${noteSuffix}`);
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      const wrappedLines = [];
      revLines.forEach((line) => {
        wrappedLines.push(...doc.splitTextToSize(`- ${line}`, contentWidth - 10));
      });
      y = drawSoftCallout(doc, y, 'Revisões registradas no período', wrappedLines);
    }

    const delivColumns = isMultiCompany
      ? [
          { header: 'Empresa', dataKey: 'empresa' },
          { header: 'Tipo', dataKey: 'tipo' },
          { header: 'Documento', dataKey: 'documento' },
          { header: 'Emissão', dataKey: 'emissao' },
          { header: 'Validade', dataKey: 'validade' },
          { header: 'Revisão', dataKey: 'revisao' },
          { header: 'Status', dataKey: 'status' },
        ]
      : [
          { header: 'Tipo', dataKey: 'tipo' },
          { header: 'Documento', dataKey: 'documento' },
          { header: 'Emissão', dataKey: 'emissao' },
          { header: 'Validade', dataKey: 'validade' },
          { header: 'Revisão', dataKey: 'revisao' },
          { header: 'Status', dataKey: 'status' },
        ];

    const delivBody = deliverableRows.map((r) => ({
      empresa: safePdfText(r.companyName),
      tipo: safePdfText(r.typeLabel),
      documento: safePdfText(r.title),
      emissao: formatDateBR(r.emissionDate),
      validade: formatDateBR(r.validity?.date),
      revisao: safePdfText(r.revisionDisplay || '-'),
      status: safePdfText(r.clientStatusLabel || 'Em Vigência'),
      __hasRevInPeriod: Boolean(r.hasRevisionInPeriod),
    }));

    const delivColStyles = isMultiCompany
      ? {
          0: { cellWidth: 39 },
          1: { cellWidth: 20, halign: 'center', textColor: COLORS.inkMuted },
          2: { cellWidth: 32, fontStyle: 'bold' },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 18, halign: 'center' },
          5: { cellWidth: 32, textColor: COLORS.inkSecondary },
          6: { cellWidth: 21, halign: 'center' },
        }
      : {
          0: { cellWidth: 21, halign: 'center', textColor: COLORS.inkMuted },
          1: { cellWidth: 48, fontStyle: 'bold' },
          2: { cellWidth: 20, halign: 'center' },
          3: { cellWidth: 20, halign: 'center' },
          4: { cellWidth: 49, textColor: COLORS.inkSecondary },
          5: { cellWidth: 22, halign: 'center' },
        };

    autoTable(doc, {
      ...buildMinimalTableBase(y, tableMargin, contentWidth),
      columns: delivColumns,
      body: delivBody,
      columnStyles: delivColStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.dataKey === 'status') {
          const stStyle = getStatusCellStyle(hookData.cell.raw);
          Object.assign(hookData.cell.styles, stStyle);
        } else if (hookData.section === 'body' && hookData.column.dataKey === 'revisao' && hookData.row.raw?.__hasRevInPeriod) {
          hookData.cell.styles.textColor = COLORS.brand;
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
      didDrawCell: (hookData) => drawMinimalRowRule(doc, hookData),
    });

    y = doc.lastAutoTable.finalY + 8;
  }

  // =========================================================================
  // 8. NOTA DISCRETA DE ENCERRAMENTO
  // =========================================================================
  y = ensureSpace(doc, y, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    safePdfText(`Documento emitido eletronicamente por TotalSafety & EcoClinic em ${generatedAt}  |  Referência: ${periodLabel}.`),
    PAGE_MARGIN_X,
    y + 3,
    { maxWidth: contentWidth }
  );

  // =========================================================================
  // 9. CABEÇALHO CORRIDO (PÁGINAS 2+) E RODAPÉ MINIMALISTA EM TODAS AS PÁGINAS
  // =========================================================================
  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);

    if (page >= 2) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...COLORS.inkSecondary);
      doc.text(safePdfText(`Relatório de Atividades  |  ${scopeTitle}`), PAGE_MARGIN_X, 11.5, { maxWidth: 125 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(safePdfText(periodLabel), pageWidth - PAGE_MARGIN_X, 11.5, { align: 'right' });

      doc.setDrawColor(...COLORS.line);
      doc.setLineWidth(0.2);
      doc.line(PAGE_MARGIN_X, 14.8, pageWidth - PAGE_MARGIN_X, 14.8);
    }

    doc.setDrawColor(...COLORS.line);
    doc.setLineWidth(0.2);
    doc.line(PAGE_MARGIN_X, pageHeight - 12.5, pageWidth - PAGE_MARGIN_X, pageHeight - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      safePdfText(`TotalSafety & EcoClinic  |  ${scopeTitle}`),
      PAGE_MARGIN_X,
      pageHeight - 8,
      { maxWidth: 138 }
    );
    doc.text(`Página ${page} / ${totalPages}`, pageWidth - PAGE_MARGIN_X, pageHeight - 8, { align: 'right' });
  }

  const periodSlug = slugify(periodLabel);
  doc.save(`relatorio-empresa-${fileSlug || 'empresas'}-${periodSlug}.pdf`);
}
