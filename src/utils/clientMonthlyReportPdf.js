// Gerador Executivo em PDF do Relatório Mensal / Por Período para Empresa Cliente
// Integra Entregáveis (PGR, PCMSO, LTCAT, LI, LP), Calendário (Treinamentos, Perícia Judicial,
// Monitoramento, Visita, DDS, Mês em Cores, In Loco) e eSocial (S-2240 e S-2210).
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoBase64 } from '../assets/logoBase64.js';
import { filterClientReportData } from './clientMonthlyReport';

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const PAGE_MARGIN_X = 14;
const RUNNING_TOP_Y = 20;
const BOTTOM_MARGIN = 16;

const COLORS = {
  petrol: [15, 76, 92],        // #0f4c5c Cabeçalho principal
  teal: [13, 148, 136],        // #0d9488 Destaque / eSocial
  blue: [2, 132, 199],         // #0284c7 Calendário / acento primário
  purple: [124, 58, 237],      // #7c3aed Exames Realizados (SGG)
  purpleSoft: [245, 243, 255], // #f5f3ff Fundo suave exames SGG
  green: [21, 128, 61],        // #15803d Conformidade / Entregue
  amber: [180, 83, 9],         // #b45309 Pendente / Agendado
  red: [185, 28, 28],          // #b91c1c Vencido / Não feito
  slate900: [15, 23, 42],      // #0f172a Texto principal
  slate700: [51, 65, 85],      // #334155 Texto secundário escuro
  slate500: [100, 116, 139],   // #64748b Rótulos e rodapé
  slate200: [226, 232, 240],   // #e2e8f0 Bordas e divisores
  slate50: [248, 250, 252],    // #f8fafc Fundos suaves
  skyLight: [186, 230, 253],   // #bae6fd Subtítulo no hero
  greenSoft: [240, 253, 244],  // #f0fdf4 Fundo sucesso
  greenBorder: [187, 247, 208],
  greenBgBadge: [220, 252, 231],
  amberBgBadge: [254, 243, 199],
  redBgBadge: [254, 226, 226],
  blueBgBadge: [224, 242, 254],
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

function drawSectionHeader(doc, y, title, badgeText = '', accentRgb = COLORS.blue) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2);
  let cursorY = ensureSpace(doc, y, 22);

  doc.setFillColor(...accentRgb);
  doc.roundedRect(PAGE_MARGIN_X, cursorY, 2.5, 6, 0.8, 0.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.slate900);
  doc.text(safePdfText(title), PAGE_MARGIN_X + 5, cursorY + 4.4);

  if (badgeText) {
    const cleanBadge = safePdfText(badgeText);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const badgeW = Math.max(doc.getTextWidth(cleanBadge) + 6, 18);
    const badgeX = PAGE_MARGIN_X + contentWidth - badgeW;
    doc.setFillColor(...COLORS.slate50);
    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.25);
    doc.roundedRect(badgeX, cursorY + 0.3, badgeW, 5.4, 2, 2, 'FD');
    doc.setTextColor(...accentRgb);
    doc.text(cleanBadge, badgeX + (badgeW / 2), cursorY + 3.9, { align: 'center' });
  }

  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.25);
  doc.line(PAGE_MARGIN_X, cursorY + 7.5, PAGE_MARGIN_X + contentWidth, cursorY + 7.5);

  return cursorY + 10.5;
}

function drawEmptyNotice(doc, y, message, tone = 'neutral') {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2);
  let cursorY = ensureSpace(doc, y, 13);

  const isSuccess = tone === 'success';
  doc.setFillColor(...(isSuccess ? COLORS.greenSoft : COLORS.slate50));
  doc.setDrawColor(...(isSuccess ? COLORS.greenBorder : COLORS.slate200));
  doc.setLineWidth(0.25);
  doc.roundedRect(PAGE_MARGIN_X, cursorY, contentWidth, 9.5, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', isSuccess ? 'bold' : 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...(isSuccess ? COLORS.green : COLORS.slate500));
  doc.text(safePdfText(message), PAGE_MARGIN_X + 4, cursorY + 6);

  return cursorY + 14;
}

function formatPdfActionReportBlock(summary) {
  if (!summary?.hasContent) return '';

  const lines = [];
  const headerParts = ['RELATÓRIO DE AÇÕES'];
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
      lines.push(`  ${safePdfText(`Ações Recomendadas: ${a.recommendations.join('; ')}`)}`);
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
    return { textColor: COLORS.green, fillColor: COLORS.greenBgBadge, fontStyle: 'bold' };
  }
  if (norm.includes('vencid') || norm.includes('nao feito') || norm.includes('não feito')) {
    return { textColor: COLORS.red, fillColor: COLORS.redBgBadge, fontStyle: 'bold' };
  }
  if (norm.includes('sem eventos')) {
    return { textColor: COLORS.slate500, fillColor: COLORS.slate50, fontStyle: 'normal' };
  }
  return { textColor: COLORS.amber, fillColor: COLORS.amberBgBadge, fontStyle: 'bold' };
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
  const contentWidth = pageWidth - (PAGE_MARGIN_X * 2); // 182mm
  const generatedAt = formatNow();
  const isMultiCompany = targetCompanies.length > 1;
  const tableMargin = { top: RUNNING_TOP_Y, bottom: BOTTOM_MARGIN, left: PAGE_MARGIN_X, right: PAGE_MARGIN_X };

  // =========================================================================
  // 1. CABEÇALHO HERO (PÁGINA 1)
  // =========================================================================
  doc.setFillColor(...COLORS.petrol);
  doc.rect(0, 0, pageWidth, 29, 'F');
  doc.setFillColor(...COLORS.teal);
  doc.rect(0, 29, pageWidth, 2, 'F');

  // Caixa branca para o logo mantendo proporção original
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(PAGE_MARGIN_X, 5, 31, 19, 2, 2, 'F');
  if (logoBase64) {
    try {
      const props = doc.getImageProperties(logoBase64);
      const boxW = 27;
      const boxH = 15;
      const ratio = props.width / props.height;
      let renderW = boxW;
      let renderH = renderW / ratio;
      if (renderH > boxH) {
        renderH = boxH;
        renderW = renderH * ratio;
      }
      const imgX = PAGE_MARGIN_X + (31 - renderW) / 2;
      const imgY = 5 + (19 - renderH) / 2;
      doc.addImage(logoBase64, 'PNG', imgX, imgY, renderW, renderH, undefined, 'FAST');
    } catch {
      // Ignora erro de imagem do logo
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.skyLight);
  doc.text('TOTALSAFETY & ECOCLINIC - GESTÃO INTEGRADA EM SST', PAGE_MARGIN_X + 35, 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.2);
  doc.setTextColor(255, 255, 255);
  doc.text('RELATÓRIO DE ATIVIDADES E ENTREGÁVEIS', PAGE_MARGIN_X + 35, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(
    safePdfText(`Período de Referência: ${periodLabel}   |   Emissão: ${generatedAt}`),
    PAGE_MARGIN_X + 35,
    22.5
  );

  let y = 36;

  // =========================================================================
  // 2. CARTÃO DE IDENTIFICAÇÃO (EMPRESA OU GRUPO ECONÔMICO)
  // =========================================================================
  const cardHeight = 26;
  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN_X, y, contentWidth, cardHeight, 2, 2, 'FD');

  doc.setFillColor(...COLORS.blue);
  doc.roundedRect(PAGE_MARGIN_X, y, 3, cardHeight, 1.5, 1.5, 'F');
  doc.rect(PAGE_MARGIN_X + 1.5, y, 1.5, cardHeight, 'F');

  if (!isMultiCompany && targetCompanies[0]) {
    const comp = targetCompanies[0];
    const tech = comp.tecnicoResponsavel || comp.responsible || selectedGroup?.tecnicoResponsavel || 'Não definido';
    const sup = comp.supervisor || comp.supportResponsible || selectedGroup?.supervisor || 'Não definido';
    const groupText = comp.groupName && comp.groupName !== 'Sem Grupo' ? comp.groupName : (selectedGroupName || 'Individual / Sem Grupo');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.blue);
    doc.text('EMPRESA CLIENTE SELECIONADA', PAGE_MARGIN_X + 6, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.slate900);
    doc.text(safePdfText(comp.name || 'Empresa').toUpperCase(), PAGE_MARGIN_X + 6, y + 11.5, { maxWidth: contentWidth - 10 });

    const leftColX = PAGE_MARGIN_X + 6;
    const rightColX = PAGE_MARGIN_X + 98;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLORS.slate700);
    doc.text('CNPJ:', leftColX, y + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(comp.cnpj || 'Não informado'), leftColX + 11, y + 17.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Grupo Econômico:', leftColX, y + 22.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(groupText), leftColX + 29, y + 22.5, { maxWidth: 60 });

    doc.setFont('helvetica', 'bold');
    doc.text('Técnico Responsável:', rightColX, y + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(tech), rightColX + 33, y + 17.5, { maxWidth: 48 });

    doc.setFont('helvetica', 'bold');
    doc.text('Supervisor SST:', rightColX, y + 22.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(sup), rightColX + 25, y + 22.5, { maxWidth: 56 });
  } else {
    const scopeLabel = selectedGroup?.name
      ? `GRUPO ECONÔMICO: ${selectedGroup.name}`
      : (selectedGroupName || 'TODAS AS EMPRESAS');
    const tech = selectedGroup?.tecnicoResponsavel || 'Equipe Técnica TotalSafety';
    const sup = selectedGroup?.supervisor || 'Coordenação SST';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.blue);
    doc.text('ESCOPO DO RELATÓRIO CONSOLIDADO', PAGE_MARGIN_X + 6, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.slate900);
    doc.text(safePdfText(scopeLabel).toUpperCase(), PAGE_MARGIN_X + 6, y + 11.5, { maxWidth: contentWidth - 10 });

    const leftColX = PAGE_MARGIN_X + 6;
    const rightColX = PAGE_MARGIN_X + 98;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...COLORS.slate700);
    doc.text('Empresas no escopo:', leftColX, y + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`${targetCompanies.length} unidade(s) ativa(s)`, leftColX + 33, y + 17.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Período:', leftColX, y + 22.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(periodLabel), leftColX + 15, y + 22.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Técnico do Grupo:', rightColX, y + 17.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(tech), rightColX + 29, y + 17.5, { maxWidth: 52 });

    doc.setFont('helvetica', 'bold');
    doc.text('Supervisor:', rightColX, y + 22.5);
    doc.setFont('helvetica', 'normal');
    doc.text(safePdfText(sup), rightColX + 19, y + 22.5, { maxWidth: 62 });
  }

  y += cardHeight + 5;

  // =========================================================================
  // 3. CARDS DE INDICADORES EXECUTIVOS (SOMENTE SEÇÕES ATIVAS)
  // =========================================================================
  const kpiCards = [];
  if (includeCalendar) {
    const doneCount = calendarItems.filter((i) => i.statusKey === 'concluido').length;
    const schedCount = calendarItems.length - doneCount;
    kpiCards.push({
      label: 'ATIVIDADES CALENDÁRIO',
      value: String(calendarItems.length),
      sub: `${doneCount} concl. | ${schedCount} agend./outros`,
      accent: COLORS.blue,
    });
  }
  if (includeSggExams) {
    kpiCards.push({
      label: 'EXAMES REALIZADOS (SGG)',
      value: String(sggExamsSummary.totalExams),
      sub: sggExamsSummary.totalExams > 0
        ? `${sggExamsSummary.totalClinical} ASO | ${sggExamsSummary.totalComplementary} compl. | ${sggExamsSummary.daysCount} data(s)`
        : 'Sem registros no período',
      accent: COLORS.purple,
    });
  }
  if (includeDeliverables && deliverableRows.length > 0) {
    kpiCards.push({
      label: 'PROGRAMAS E LAUDOS',
      value: String(deliverableRows.length),
      sub: programRevisionsInPeriod.length > 0
        ? `Em vigência | ${programRevisionsInPeriod.length} revisão(ões)`
        : 'Em vigência',
      accent: COLORS.green,
    });
  }
  if (includeEsocial && includeS2240 && esocialS2240Rows.length > 0) {
    const value2240 = esocialS2240Rows.length === 1
      ? 'Enviado'
      : `${esocialS2240Rows.length} enviado(s)`;
    kpiCards.push({
      label: 'ESOCIAL S-2240',
      value: safePdfText(value2240),
      sub: esocialS2240Rows.length === 1 ? esocialS2240Rows[0].periodDisplay : 'Competências enviadas',
      accent: COLORS.teal,
    });
  }
  if (includeEsocial && includeS2210 && esocialS2210Rows.length > 0) {
    kpiCards.push({
      label: 'ESOCIAL S-2210 (CAT)',
      value: `${esocialS2210Rows.length} enviado(s)`,
      sub: 'Eventos enviados no período',
      accent: COLORS.teal,
    });
  }

  if (kpiCards.length > 0) {
    const gap = 3;
    const cardW = (contentWidth - gap * (kpiCards.length - 1)) / kpiCards.length;
    const kpiH = 19;

    kpiCards.forEach((card, idx) => {
      const cardX = PAGE_MARGIN_X + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.3);
      doc.roundedRect(cardX, y, cardW, kpiH, 1.8, 1.8, 'FD');

      doc.setFillColor(...card.accent);
      doc.roundedRect(cardX, y, cardW, 1.6, 1, 1, 'F');
      doc.rect(cardX, y + 0.8, cardW, 0.8, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...COLORS.slate500);
      doc.text(safePdfText(card.label), cardX + 3, y + 5.5, { maxWidth: cardW - 6 });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...card.accent);
      doc.text(safePdfText(card.value), cardX + 3, y + 11.8, { maxWidth: cardW - 6 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...COLORS.slate700);
      doc.text(safePdfText(card.sub), cardX + 3, y + 16.5, { maxWidth: cardW - 6 });
    });

    y += kpiH + 7;
  }

  // =========================================================================
  // 4. SEÇÃO 1 — RESUMO POR EMPRESA (QUANDO MÚLTIPLAS EMPRESAS)
  // =========================================================================
  if (isMultiCompany) {
    y = drawSectionHeader(doc, y, 'Resumo Consolidado por Empresa', `${targetCompanies.length} empresas`, COLORS.petrol);

    const showGroupCol = !selectedGroup;
    const showS2240Col = includeEsocial && includeS2240 && esocialS2240Rows.length > 0;
    const showS2210Col = includeEsocial && includeS2210 && esocialS2210Rows.length > 0;

    const summaryCols = [{ header: 'Empresa', dataKey: 'empresa' }];
    if (showGroupCol) summaryCols.push({ header: 'Grupo', dataKey: 'grupo' });
    if (includeDeliverables) summaryCols.push({ header: 'Prog./Laudos', dataKey: 'prog' });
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
      empresa: `TOTAL GERAL (${targetCompanies.length} empresas)`,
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
      prog: 18,
      trn: 12,
      per: 13,
      mon: 13,
      out: 13,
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
        summaryColumnStyles[index] = { cellWidth: flexW - Math.round(flexW * 0.62) };
      } else {
        summaryColumnStyles[index] = { cellWidth: fixedColWidths[col.dataKey], halign: 'center' };
      }
    });

    autoTable(doc, {
      startY: y,
      margin: tableMargin,
      tableWidth: contentWidth,
      columns: summaryCols,
      body: summaryRows,
      styles: {
        fontSize: 7.2,
        cellPadding: 1.8,
        overflow: 'linebreak',
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLORS.petrol,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.3,
      },
      alternateRowStyles: { fillColor: COLORS.slate50 },
      columnStyles: summaryColumnStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.raw?.__isTotal) {
          hookData.cell.styles.fillColor = COLORS.slate200;
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.textColor = COLORS.slate900;
        }
      },
    });

    y = doc.lastAutoTable.finalY + 7;
  }

  // =========================================================================
  // 5. SEÇÃO 2 — ATIVIDADES DO CALENDÁRIO
  // =========================================================================
  if (includeCalendar) {
    y = drawSectionHeader(doc, y, 'Atividades Realizadas e Agendadas (Calendário)', `${calendarItems.length} registro(s)`, COLORS.blue);

    const activeCatChips = [];
    if (includeTrainings) activeCatChips.push(`Treinamentos: ${countsByCategory.treinamento}`);
    if (includePericia) activeCatChips.push(`Perícia Judicial: ${countsByCategory.pericia_judicial}`);
    if (includeMonitoramento) activeCatChips.push(`Monitoramento: ${countsByCategory.monitoramento}`);
    if (includeOtherCalendar) activeCatChips.push(`Visita / DDS / Mês em Cores / In Loco: ${countsByCategory.outros}`);

    if (activeCatChips.length > 0) {
      y = ensureSpace(doc, y, 8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...COLORS.slate700);
      doc.text(safePdfText(activeCatChips.join('   |   ')), PAGE_MARGIN_X, y + 1.5, { maxWidth: contentWidth });
      y += 5.5;
    }

    if (calendarItems.length > 0) {
      const calColumns = isMultiCompany
        ? [
            { header: 'Data / Horário', dataKey: 'dataHora' },
            { header: 'Empresa', dataKey: 'empresa' },
            { header: 'Tipo', dataKey: 'tipo' },
            { header: 'Atividade / Observações', dataKey: 'atividade' },
            { header: 'Responsável', dataKey: 'responsavel' },
            { header: 'Status', dataKey: 'status' },
          ]
        : [
            { header: 'Data / Horário', dataKey: 'dataHora' },
            { header: 'Tipo', dataKey: 'tipo' },
            { header: 'Atividade / Observações', dataKey: 'atividade' },
            { header: 'Responsável', dataKey: 'responsavel' },
            { header: 'Status', dataKey: 'status' },
          ];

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
              colSpan: calColumns.length,
              __isReportDetail: true,
              styles: {
                fillColor: [241, 245, 249],
                textColor: COLORS.slate700,
                fontSize: 6.9,
                cellPadding: { top: 2.2, right: 3, bottom: 2.2, left: 4.5 },
                fontStyle: 'normal',
                halign: 'left',
              },
            },
          ]);
        }
      });

      const calColStyles = isMultiCompany
        ? {
            0: { cellWidth: 23, halign: 'center' },
            1: { cellWidth: 36 },
            2: { cellWidth: 27 },
            3: { cellWidth: 46 },
            4: { cellWidth: 29 },
            5: { cellWidth: 21, halign: 'center' },
          }
        : {
            0: { cellWidth: 26, halign: 'center' },
            1: { cellWidth: 32 },
            2: { cellWidth: 68 },
            3: { cellWidth: 34 },
            4: { cellWidth: 22, halign: 'center' },
          };

      autoTable(doc, {
        startY: y,
        margin: tableMargin,
        tableWidth: contentWidth,
        columns: calColumns,
        body: calBody,
        styles: {
          fontSize: 7.4,
          cellPadding: 2,
          overflow: 'linebreak',
          textColor: COLORS.slate900,
          lineColor: COLORS.slate200,
          lineWidth: 0.15,
        },
        headStyles: {
          fillColor: COLORS.blue,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
        },
        alternateRowStyles: { fillColor: COLORS.slate50 },
        columnStyles: calColStyles,
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && !hookData.cell.raw?.__isReportDetail && hookData.column.dataKey === 'status') {
            const stStyle = getStatusCellStyle(hookData.cell.raw);
            Object.assign(hookData.cell.styles, stStyle);
          }
        },
        didDrawCell: (hookData) => {
          if (hookData.section === 'body' && hookData.cell.raw?.__isReportDetail) {
            doc.setFillColor(...COLORS.teal);
            doc.rect(hookData.cell.x, hookData.cell.y, 1.4, hookData.cell.height, 'F');
          }
        },
      });

      y = doc.lastAutoTable.finalY + 7;
    } else {
      y = drawEmptyNotice(doc, y, 'Nenhuma atividade registrada no calendário para os filtros selecionados.');
    }
  }

  // =========================================================================
  // 5B. SEÇÃO EXAMES OCUPACIONAIS REALIZADOS POR DATA (API SGG)
  // =========================================================================
  if (includeSggExams) {
    const exBadge = sggExamsSummary.totalExams > 0
      ? `${sggExamsSummary.totalExams} exame(s) em ${sggExamsSummary.daysCount} data(s)`
      : '0 exames';
    y = drawSectionHeader(doc, y, 'Exames Ocupacionais Realizados por Data (SGG)', exBadge, COLORS.purple);

    if (sggExamsDailyRows.length > 0) {
      y = ensureSpace(doc, y, 8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...COLORS.slate700);
      doc.text(
        safePdfText(
          `Total de exames: ${sggExamsSummary.totalExams}   |   Clínicos / ASO: ${sggExamsSummary.totalClinical}   |   Complementares: ${sggExamsSummary.totalComplementary}   |   Colaboradores atendidos: ${sggExamsSummary.totalEmployees}`
        ),
        PAGE_MARGIN_X,
        y + 1.5,
        { maxWidth: contentWidth }
      );
      y += 5.5;

      const exColumns = isMultiCompany
        ? [
            { header: 'Data', dataKey: 'data' },
            { header: 'Empresa', dataKey: 'empresa' },
            { header: 'Qtd. Exames', dataKey: 'qtd' },
            { header: 'Clínico/ASO', dataKey: 'clinico' },
            { header: 'Compl.', dataKey: 'compl' },
            { header: 'Colab.', dataKey: 'colab' },
            { header: 'Detalhamento dos Exames Realizados', dataKey: 'detalhes' },
          ]
        : [
            { header: 'Data', dataKey: 'data' },
            { header: 'Qtd. Exames', dataKey: 'qtd' },
            { header: 'Clínico/ASO', dataKey: 'clinico' },
            { header: 'Compl.', dataKey: 'compl' },
            { header: 'Colab.', dataKey: 'colab' },
            { header: 'Detalhamento dos Exames Realizados', dataKey: 'detalhes' },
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
        data: 'TOTAL',
        empresa: `${sggExamsSummary.daysCount} data(s)`,
        qtd: String(sggExamsSummary.totalExams),
        clinico: String(sggExamsSummary.totalClinical),
        compl: String(sggExamsSummary.totalComplementary),
        colab: String(sggExamsSummary.totalEmployees),
        detalhes: safePdfText(`${sggExamsByType.length} tipo(s) distinto(s) no período`),
        __isTotal: true,
      });

      const exColStyles = isMultiCompany
        ? {
            0: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 38 },
            2: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
            3: { cellWidth: 18, halign: 'center' },
            4: { cellWidth: 15, halign: 'center' },
            5: { cellWidth: 14, halign: 'center' },
            6: { cellWidth: 59 },
          }
        : {
            0: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
            1: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
            2: { cellWidth: 21, halign: 'center' },
            3: { cellWidth: 17, halign: 'center' },
            4: { cellWidth: 16, halign: 'center' },
            5: { cellWidth: 86 },
          };

      autoTable(doc, {
        startY: y,
        margin: tableMargin,
        tableWidth: contentWidth,
        columns: exColumns,
        body: exBody,
        styles: {
          fontSize: 7.3,
          cellPadding: 1.9,
          overflow: 'linebreak',
          textColor: COLORS.slate900,
          lineColor: COLORS.slate200,
          lineWidth: 0.15,
        },
        headStyles: {
          fillColor: COLORS.purple,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.4,
        },
        alternateRowStyles: { fillColor: COLORS.slate50 },
        columnStyles: exColStyles,
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && hookData.row.raw?.__isTotal) {
            hookData.cell.styles.fillColor = COLORS.slate200;
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.textColor = COLORS.slate900;
          } else if (hookData.section === 'body' && hookData.column.dataKey === 'qtd') {
            hookData.cell.styles.textColor = COLORS.purple;
            hookData.cell.styles.fontStyle = 'bold';
          }
        },
      });

      y = doc.lastAutoTable.finalY + 4;

      if (sggExamsByType.length > 0) {
        const typeSummaryLine = sggExamsByType
          .slice(0, 14)
          .map((t) => `${t.exame} (${t.count})`)
          .join('  |  ') + (sggExamsByType.length > 14 ? `  |  +${sggExamsByType.length - 14} outro(s)` : '');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        const wrapped = doc.splitTextToSize(safePdfText(typeSummaryLine), contentWidth - 8);
        const boxH = 7.5 + (wrapped.length * 3.8);
        y = ensureSpace(doc, y, boxH + 4);

        doc.setFillColor(...COLORS.purpleSoft);
        doc.setDrawColor(...COLORS.purple);
        doc.setLineWidth(0.25);
        doc.roundedRect(PAGE_MARGIN_X, y, contentWidth, boxH, 1.8, 1.8, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...COLORS.purple);
        doc.text('Resumo por tipo de exame realizado no período:', PAGE_MARGIN_X + 4, y + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.3);
        doc.setTextColor(...COLORS.slate900);
        wrapped.forEach((line, idx) => {
          doc.text(line, PAGE_MARGIN_X + 4, y + 9.0 + (idx * 3.8));
        });

        y += boxH + 5;
      } else {
        y += 3;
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

    y = drawSectionHeader(doc, y, 'Conformidade eSocial (Visão Geral)', `${combinedEsocial.length} enviado(s)`, COLORS.teal);

    const esoColumns = isMultiCompany
      ? [
          { header: 'Empresa', dataKey: 'empresa' },
          { header: 'Evento eSocial', dataKey: 'evento' },
          { header: 'Competência / Data', dataKey: 'periodo' },
          { header: 'Descrição / Detalhes', dataKey: 'descricao' },
          { header: 'Status', dataKey: 'status' },
        ]
      : [
          { header: 'Evento eSocial', dataKey: 'evento' },
          { header: 'Competência / Data', dataKey: 'periodo' },
          { header: 'Descrição / Detalhes', dataKey: 'descricao' },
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
          2: { cellWidth: 28, halign: 'center' },
          3: { cellWidth: 55 },
          4: { cellWidth: 24, halign: 'center' },
        }
      : {
          0: { cellWidth: 36, fontStyle: 'bold' },
          1: { cellWidth: 32, halign: 'center' },
          2: { cellWidth: 86 },
          3: { cellWidth: 28, halign: 'center' },
        };

    autoTable(doc, {
      startY: y,
      margin: tableMargin,
      tableWidth: contentWidth,
      columns: esoColumns,
      body: esoBody,
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        overflow: 'linebreak',
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLORS.teal,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: { fillColor: COLORS.slate50 },
      columnStyles: esoColStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.dataKey === 'status') {
          const stStyle = getStatusCellStyle(hookData.cell.raw);
          Object.assign(hookData.cell.styles, stStyle);
        }
      },
    });

    y = doc.lastAutoTable.finalY + 7;
  }

  // =========================================================================
  // 7. SEÇÃO 4 — PROGRAMAS E LAUDOS (EM VIGÊNCIA E REVISÕES)
  // =========================================================================
  if (includeDeliverables && deliverableRows.length > 0) {
    y = drawSectionHeader(doc, y, 'Programas e Laudos Técnicos (PGR, PCMSO, LTCAT, LI, LP)', `${deliverableRows.length} doc(s)`, COLORS.green);

    if (programRevisionsInPeriod.length > 0) {
      const revLines = programRevisionsInPeriod.map((rev) => {
        const compSuffix = isMultiCompany ? ` (${rev.companyName})` : '';
        const valSuffix = rev.newValidityBR && rev.newValidityBR !== '-' ? ` - Nova validade: ${rev.newValidityBR}` : '';
        const noteSuffix = rev.notes ? ` | ${rev.notes}` : '';
        return safePdfText(`${rev.programTitle}${compSuffix}: revisado em ${rev.revisionDateBR}${valSuffix}${noteSuffix}`);
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      const wrappedLines = [];
      revLines.forEach((line) => {
        wrappedLines.push(...doc.splitTextToSize(`- ${line}`, contentWidth - 10));
      });
      const boxH = 8 + (wrappedLines.length * 4.1);
      y = ensureSpace(doc, y, boxH + 4);

      doc.setFillColor(...COLORS.blueBgBadge);
      doc.setDrawColor(...COLORS.blue);
      doc.setLineWidth(0.25);
      doc.roundedRect(PAGE_MARGIN_X, y, contentWidth, boxH, 1.8, 1.8, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...COLORS.blue);
      doc.text('Revisões registradas no período:', PAGE_MARGIN_X + 4, y + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...COLORS.slate900);
      wrappedLines.forEach((wLine, idx) => {
        doc.text(wLine, PAGE_MARGIN_X + 4, y + 9.8 + (idx * 4.1));
      });

      y += boxH + 4;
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
          0: { cellWidth: 35 },
          1: { cellWidth: 15, halign: 'center' },
          2: { cellWidth: 32 },
          3: { cellWidth: 19, halign: 'center' },
          4: { cellWidth: 19, halign: 'center' },
          5: { cellWidth: 38 },
          6: { cellWidth: 24, halign: 'center' },
        }
      : {
          0: { cellWidth: 17, halign: 'center' },
          1: { cellWidth: 46 },
          2: { cellWidth: 21, halign: 'center' },
          3: { cellWidth: 21, halign: 'center' },
          4: { cellWidth: 52 },
          5: { cellWidth: 25, halign: 'center' },
        };

    autoTable(doc, {
      startY: y,
      margin: tableMargin,
      tableWidth: contentWidth,
      columns: delivColumns,
      body: delivBody,
      styles: {
        fontSize: 7.4,
        cellPadding: 2,
        overflow: 'linebreak',
        textColor: COLORS.slate900,
        lineColor: COLORS.slate200,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: COLORS.green,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: { fillColor: COLORS.slate50 },
      columnStyles: delivColStyles,
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.dataKey === 'status') {
          const stStyle = getStatusCellStyle(hookData.cell.raw);
          Object.assign(hookData.cell.styles, stStyle);
        } else if (hookData.section === 'body' && hookData.column.dataKey === 'revisao' && hookData.row.raw?.__hasRevInPeriod) {
          hookData.cell.styles.textColor = COLORS.blue;
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
    });

    y = doc.lastAutoTable.finalY + 7;
  }

  // =========================================================================
  // 8. BLOCO INSTITUCIONAL DE ENCERRAMENTO
  // =========================================================================
  y = ensureSpace(doc, y, 22);
  doc.setFillColor(...COLORS.slate50);
  doc.setDrawColor(...COLORS.slate200);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN_X, y, contentWidth, 16, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.petrol);
  doc.text('TotalSafety & EcoClinic - Gestão Integrada em Saúde e Segurança do Trabalho', PAGE_MARGIN_X + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.slate500);
  doc.text(
    safePdfText(`Documento emitido em ${generatedAt} referente ao período "${periodLabel}" (${scopeTitle}).`),
    PAGE_MARGIN_X + 4,
    y + 11.5,
    { maxWidth: contentWidth - 8 }
  );

  // =========================================================================
  // 9. CABEÇALHO CORRIDO (PÁGINAS 2+) E RODAPÉ EM TODAS AS PÁGINAS
  // =========================================================================
  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);

    if (page >= 2) {
      doc.setFillColor(...COLORS.petrol);
      doc.rect(PAGE_MARGIN_X, 7, 3, 5.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLORS.slate900);
      doc.text(safePdfText(`Relatório SST - ${scopeTitle}`), PAGE_MARGIN_X + 5, 11, { maxWidth: 120 });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLORS.slate500);
      doc.text(safePdfText(`Período: ${periodLabel}`), pageWidth - PAGE_MARGIN_X, 11, { align: 'right' });

      doc.setDrawColor(...COLORS.slate200);
      doc.setLineWidth(0.25);
      doc.line(PAGE_MARGIN_X, 14.5, pageWidth - PAGE_MARGIN_X, 14.5);
    }

    doc.setDrawColor(...COLORS.slate200);
    doc.setLineWidth(0.25);
    doc.line(PAGE_MARGIN_X, pageHeight - 12, pageWidth - PAGE_MARGIN_X, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...COLORS.slate500);
    doc.text(
      safePdfText(`TotalSafety & EcoClinic | ${scopeTitle}`),
      PAGE_MARGIN_X,
      pageHeight - 7.5,
      { maxWidth: 135 }
    );
    doc.text(`Página ${page} de ${totalPages}`, pageWidth - PAGE_MARGIN_X, pageHeight - 7.5, { align: 'right' });
  }

  const periodSlug = slugify(periodLabel);
  doc.save(`relatorio-empresa-${fileSlug || 'empresas'}-${periodSlug}.pdf`);
}
