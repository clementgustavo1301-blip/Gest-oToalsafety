// Relatório de Atividades e Entregáveis em PDF para a empresa cliente (mensal ou por período).
// Este arquivo define o conteúdo de cada seção; os componentes visuais ficam em pdfReportKit.js.
import { jsPDF } from 'jspdf';
import { logoBase64 } from '../assets/logoBase64.js';
import { filterClientReportData } from './clientMonthlyReport';
import {
  buildDetailRows,
  cleanText,
  createReportContext,
  drawClosingNote,
  drawCoverHeader,
  drawEmptyNotice,
  drawIdentity,
  drawKpiCards,
  drawPageChrome,
  drawSection,
  drawStats,
  drawSubheading,
  drawTable,
  endSection,
  measureStats,
  plural,
  prepareTable,
} from './pdfReportKit';

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const REPORT_TITLE = 'Relatório de Atividades e Entregáveis';
const ISSUER = 'TotalSafety & EcoClinic';
const UNDEFINED_PERSON = 'Não definido';
const INLINE_LIST_MAX = 180; // caracteres, cerca de duas linhas

// Área útil do logotipo dentro do PNG (o restante é margem transparente)
const LOGO = { data: logoBase64, visible: { x: 0.14, y: 0.172, w: 0.737, h: 0.572 } };

function formatDateBR(val) {
  if (!val) return '–';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '–';
    const d = String(val.getDate()).padStart(2, '0');
    const m = String(val.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${val.getFullYear()}`;
  }
  const str = String(val).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(str) ? str.slice(0, 10).split('-').reverse().join('/') : str;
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

const normalizeText = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const isDefined = (name) => Boolean(name && name.trim() && name !== UNDEFINED_PERSON);

/** Responsável do grupo ou, na falta dele, os nomes cadastrados nas próprias empresas. */
function resolvePeople(fromGroup, companyNames) {
  if (isDefined(fromGroup)) return fromGroup;
  const names = [...new Set(companyNames.filter(isDefined).map((n) => n.trim()))].sort(collator.compare);
  if (names.length === 0) return UNDEFINED_PERSON;
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} e mais ${names.length - 2}`;
}

const technicianOf = (comp) => comp.tecnicoResponsavel || comp.responsible;
const supervisorOf = (comp) => comp.supervisor || comp.supportResponsible;

function buildIdentity({ targetCompanies, selectedGroup, selectedGroupName, periodLabel }) {
  if (targetCompanies.length === 1) {
    const [comp] = targetCompanies;
    const groupName = comp.groupName && comp.groupName !== 'Sem Grupo' ? comp.groupName : '';
    return {
      eyebrow: 'EMPRESA CLIENTE',
      name: comp.name || 'Empresa',
      fields: [
        { label: 'CNPJ', value: comp.cnpj || 'Não informado' },
        { label: 'Período de referência', value: periodLabel },
        ...(groupName ? [{ label: 'Grupo econômico', value: groupName }] : []),
        { label: 'Técnico responsável', value: technicianOf(comp) || selectedGroup?.tecnicoResponsavel || UNDEFINED_PERSON },
        { label: 'Supervisor de SST', value: supervisorOf(comp) || selectedGroup?.supervisor || UNDEFINED_PERSON },
      ],
    };
  }
  return {
    eyebrow: selectedGroup?.name ? 'GRUPO ECONÔMICO' : 'ESCOPO CONSOLIDADO',
    name: selectedGroup?.name || selectedGroupName || 'Todas as Empresas',
    fields: [
      { label: 'Unidades contempladas', value: plural(targetCompanies.length, 'unidade', 'unidades') },
      { label: 'Período de referência', value: periodLabel },
      { label: 'Técnico responsável', value: resolvePeople(selectedGroup?.tecnicoResponsavel, targetCompanies.map(technicianOf)) },
      { label: 'Supervisor de SST', value: resolvePeople(selectedGroup?.supervisor, targetCompanies.map(supervisorOf)) },
    ],
  };
}

function buildKpis(data, options) {
  const { calendarItems, sggExamsSummary, esocialS2240Rows, esocialS2210Rows, deliverableRows, programRevisionsInPeriod } = data;
  const cards = [];

  if (options.includeCalendar) {
    const done = calendarItems.filter((i) => i.statusKey === 'concluido').length;
    const scheduled = calendarItems.filter((i) => i.statusKey === 'agendado').length;
    const others = calendarItems.length - done - scheduled;
    const reports = calendarItems.filter((i) => i.hasActionReport).length;
    cards.push({
      icon: 'check',
      value: done,
      label: 'Atividades realizadas',
      note: reports > 0 ? `${plural(reports, 'relatório', 'relatórios')} de ações SST` : 'Concluídas no período',
    });
    if (!options.onlyCompletedCalendar) {
      cards.push({
        icon: 'clock',
        value: scheduled,
        label: 'Atividades agendadas',
        note: others > 0 ? `Mais ${others} em outros status` : 'Programadas no período',
      });
    }
  }
  if (options.includeSggExams) {
    cards.push({
      icon: 'exam',
      value: sggExamsSummary.totalExams,
      label: 'Exames ocupacionais realizados',
      note: sggExamsSummary.totalExams > 0
        ? `${plural(sggExamsSummary.totalClinical, 'clínico', 'clínicos')} e ${plural(sggExamsSummary.totalComplementary, 'complementar', 'complementares')}`
        : 'Sem registros no período',
    });
  }
  const esocialTotal = esocialS2240Rows.length + esocialS2210Rows.length;
  if (options.includeEsocial && esocialTotal > 0) {
    cards.push({
      icon: 'shield',
      value: esocialTotal,
      label: 'Eventos enviados ao eSocial',
      note: [
        esocialS2240Rows.length > 0 ? `S-2240: ${esocialS2240Rows.length}` : '',
        esocialS2210Rows.length > 0 ? `S-2210: ${esocialS2210Rows.length}` : '',
      ].filter(Boolean).join('  •  '),
    });
  }
  if (options.includeDeliverables && deliverableRows.length > 0) {
    cards.push({ icon: 'document', value: deliverableRows.length, label: 'Programas e laudos vigentes', note: 'Documentos em vigência' });
    if (programRevisionsInPeriod.length > 0) {
      cards.push({ icon: 'revision', value: programRevisionsInPeriod.length, label: 'Revisões realizadas', note: 'PGR e PCMSO no período' });
    }
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Seções
// ---------------------------------------------------------------------------
function renderCompanySummary(ctx, data, options) {
  const { targetCompanies, selectedGroup, calendarItems, deliverableRows, sggExamsDailyRows, esocialS2240Rows, esocialS2210Rows } = data;
  const countBy = (rows) => {
    const map = new Map();
    rows.forEach((r) => map.set(r.companyId, (map.get(r.companyId) || 0) + (r.totalExams ?? 1)));
    return map;
  };
  const byCategory = (category) => countBy(calendarItems.filter((i) => i.category === category));

  const metrics = [
    options.includeDeliverables && { title: 'Vigentes', counts: countBy(deliverableRows) },
    options.includeCalendar && options.includeTrainings && { title: 'Trein.', counts: byCategory('treinamento') },
    options.includeCalendar && options.includePericia && { title: 'Perícia', counts: byCategory('pericia_judicial') },
    options.includeCalendar && options.includeMonitoramento && { title: 'Monit.', counts: byCategory('monitoramento') },
    options.includeCalendar && options.includeOtherCalendar && { title: 'Outros', counts: byCategory('outros') },
    options.includeSggExams && { title: 'Exames', counts: countBy(sggExamsDailyRows) },
    esocialS2240Rows.length > 0 && { title: 'S-2240', counts: countBy(esocialS2240Rows) },
    esocialS2210Rows.length > 0 && { title: 'S-2210', counts: countBy(esocialS2210Rows) },
  ].filter(Boolean);

  const rows = [];
  let currentGroup = null;
  targetCompanies.forEach((comp) => {
    if (!selectedGroup && comp.groupName !== currentGroup) {
      currentGroup = comp.groupName;
      rows.push({ type: 'group', text: currentGroup === 'Sem Grupo' ? 'Empresas sem grupo' : `Grupo ${currentGroup}` });
    }
    rows.push({
      cells: [
        [comp.name || 'N/A', comp.cnpj ? `CNPJ ${comp.cnpj}` : ''].filter(Boolean).join('\n'),
        ...metrics.map((m) => String(m.counts.get(comp.id) || 0)),
      ],
    });
  });
  rows.push({
    type: 'total',
    cells: ['Total geral', ...metrics.map((m) => String([...m.counts.values()].reduce((a, b) => a + b, 0)))],
  });

  const table = prepareTable(ctx, {
    columns: [
      { title: 'Empresa', kind: 'stack' },
      ...metrics.map((m) => ({ title: m.title, fit: true, align: 'right' })),
    ],
    rows,
  });
  drawSection(ctx, {
    icon: 'building',
    title: 'Resumo por Empresa',
    count: plural(targetCompanies.length, 'empresa', 'empresas'),
    need: table.leadHeight,
  });
  drawTable(ctx, table);
  endSection(ctx);
}

/** Descrição da atividade e relatório de ações SST (sem fotos), na íntegra. */
function buildActivityBlocks(item) {
  const blocks = [];
  if (item.description) blocks.push({ kind: 'text', label: 'Descrição:', text: item.description });
  const report = item.hasActionReport ? item.reportSummary : null;
  if (!report) return blocks;

  // Título padrão e local igual à empresa já estão visíveis na linha da atividade
  const hasCustomTitle = report.reportTitle && !/^relatorio de acoes (de )?sst$/.test(normalizeText(report.reportTitle));
  const hasOtherSite = report.siteName && normalizeText(report.siteName) !== normalizeText(item.companyName);
  blocks.push({
    kind: 'report',
    label: `Relatório de Ações SST${report.reportNumber ? ` Nº ${report.reportNumber}` : ''}`,
    text: [
      hasCustomTitle ? report.reportTitle : '',
      hasOtherSite ? `Local: ${report.siteName}` : '',
      report.reportDate ? `Data: ${formatDateBR(report.reportDate)}` : '',
      report.professionalDisplay ? `Profissional: ${report.professionalDisplay}` : '',
    ].filter(Boolean).join(' • '),
  });

  // Listas curtas ficam em uma linha corrida; as longas viram tópicos
  const pushList = (label, items) => {
    if (items.length === 0) return;
    const inline = items.join(' • ');
    if (inline.length <= INLINE_LIST_MAX) {
      blocks.push({ kind: 'field', label, text: inline });
    } else {
      blocks.push({ kind: 'field', label, text: '' }, ...items.map((text) => ({ kind: 'bullet', text })));
    }
  };
  report.actions.forEach((action, idx) => {
    // Só a primeira linha vira título; o restante do texto segue como parágrafo
    const [headline = 'Sem título', ...rest] = action.actionText.split(/\r?\n/).filter((l) => l.trim());
    blocks.push({ kind: 'item', text: `Ação ${idx + 1}: ${headline}` });
    if (rest.length > 0) blocks.push({ kind: 'field', text: rest.join('\n') });
    if (action.justificationText) blocks.push({ kind: 'field', label: 'Justificativa:', text: action.justificationText });
    pushList('Irregularidades:', action.irregularities);
    pushList('Ações recomendadas:', action.recommendations);
  });
  if (report.observation) blocks.push({ kind: 'text', label: 'Observações:', text: report.observation });
  return blocks;
}
function renderCalendar(ctx, data, options) {
  const { calendarItems, countsByCategory, targetCompanies } = data;
  const section = {
    icon: 'calendar',
    title: 'Atividades do Calendário',
    count: plural(calendarItems.length, 'registro', 'registros'),
  };
  if (calendarItems.length === 0) {
    drawSection(ctx, section);
    drawEmptyNotice(ctx, 'Nenhuma atividade registrada no calendário para os filtros selecionados.');
    endSection(ctx);
    return;
  }

  const isMulti = targetCompanies.length > 1;
  const columns = [
    { title: 'Data', width: 27, kind: 'stack' },
    { title: isMulti ? 'Atividade / Empresa' : 'Atividade', kind: 'stack' },
    { title: 'Tipo', width: 34 },
    { title: 'Responsável', width: 32 },
    { title: 'Status', kind: 'badge' },
  ];
  const rows = calendarItems.flatMap((item) => [
    {
      cells: [
        [formatDateBR(item.dateStr), item.time && item.time !== '-' ? item.time : ''].filter(Boolean).join('\n'),
        isMulti ? `${cleanText(item.title)}\n${item.companyName}` : cleanText(item.title),
        item.typeLabel,
        item.responsible,
        item.statusLabel,
      ],
    },
    ...buildDetailRows(ctx, buildActivityBlocks(item), columns.length),
  ]);
  const stats = [
    options.includeTrainings && { label: 'Treinamentos', value: countsByCategory.treinamento },
    options.includePericia && { label: 'Perícia Judicial', value: countsByCategory.pericia_judicial },
    options.includeMonitoramento && { label: 'Monitoramento', value: countsByCategory.monitoramento },
    options.includeOtherCalendar && { label: 'Visita / DDS / Mês em Cores / In Loco', value: countsByCategory.outros },
  ].filter(Boolean);

  const table = prepareTable(ctx, { columns, rows });
  drawSection(ctx, { ...section, need: measureStats(ctx, stats) + table.leadHeight });
  drawStats(ctx, stats);
  drawTable(ctx, table);
  endSection(ctx);
}

function renderExams(ctx, data) {
  const { sggExamsDailyRows, sggExamsByType, sggExamsSummary: summary, targetCompanies } = data;
  const section = {
    icon: 'exam',
    title: 'Exames Ocupacionais',
    count: summary.totalExams > 0
      ? `${plural(summary.totalExams, 'exame', 'exames')} em ${plural(summary.daysCount, 'data', 'datas')}`
      : '0 exames',
  };
  if (sggExamsDailyRows.length === 0) {
    drawSection(ctx, section);
    drawEmptyNotice(ctx, 'Nenhum exame realizado encontrado para o período selecionado.');
    endSection(ctx);
    return;
  }

  const isMulti = targetCompanies.length > 1;
  const withCompany = (value) => (isMulti ? [value] : []);
  const table = prepareTable(ctx, {
    columns: [
      { title: 'Data', width: 23, bold: true },
      ...withCompany({ title: 'Empresa', width: 42 }),
      { title: 'Total', width: 14, align: 'right', bold: true },
      { title: 'Clínicos', width: 18, align: 'right' },
      { title: 'Compl.', width: 16, align: 'right' },
      { title: 'Colab.', width: 16, align: 'right' },
      { title: 'Exames realizados' },
    ],
    rows: [
      ...sggExamsDailyRows.map((r) => ({
        cells: [
          formatDateBR(r.dateStr),
          ...withCompany(r.companyName),
          String(r.totalExams),
          String(r.clinicalCount),
          String(r.complementaryCount),
          String(r.employeesCount),
          r.examBreakdown,
        ],
      })),
      {
        type: 'total',
        cells: [
          'Total',
          ...withCompany(plural(summary.daysCount, 'data', 'datas')),
          String(summary.totalExams),
          String(summary.totalClinical),
          String(summary.totalComplementary),
          String(summary.totalEmployees),
          plural(sggExamsByType.length, 'tipo de exame', 'tipos de exame'),
        ],
      },
    ],
  });
  const stats = [
    { label: 'Clínicos / ASO', value: summary.totalClinical },
    { label: 'Complementares', value: summary.totalComplementary },
    { label: 'Colaboradores atendidos', value: summary.totalEmployees },
  ];
  drawSection(ctx, { ...section, need: measureStats(ctx, stats) + table.leadHeight });
  drawStats(ctx, stats);
  drawTable(ctx, table);

  if (sggExamsByType.length > 0) {
    // Duas colunas lado a lado, com leitura de cima para baixo
    const half = Math.ceil(sggExamsByType.length / 2);
    const pair = (t) => (t ? [t.exame, String(t.count)] : ['', '']);
    const byType = prepareTable(ctx, {
      columns: [
        { title: 'Tipo de exame', width: 70 },
        { title: 'Qtd.', width: 16, align: 'right', bold: true },
        { title: '', width: 8 },
        { title: sggExamsByType.length > 1 ? 'Tipo de exame' : '', width: 70 },
        { title: sggExamsByType.length > 1 ? 'Qtd.' : '', width: 16, align: 'right', bold: true },
      ],
      rows: sggExamsByType.slice(0, half).map((t, i) => ({ cells: [...pair(t), '', ...pair(sggExamsByType[half + i])] })),
    });
    ctx.y += 7;
    drawSubheading(ctx, 'Exames por tipo no período', byType.leadHeight);
    drawTable(ctx, byType);
  }
  endSection(ctx);
}

function renderEsocial(ctx, data) {
  const isMulti = data.targetCompanies.length > 1;
  const events = [...data.esocialS2240Rows, ...data.esocialS2210Rows].sort((a, b) =>
    collator.compare(a.companyName, b.companyName) || collator.compare(a.eventType, b.eventType)
  );
  const table = prepareTable(ctx, {
    columns: [
      ...(isMulti ? [{ title: 'Empresa', width: 46 }] : []),
      { title: 'Evento', width: isMulti ? 32 : 40, bold: true },
      { title: 'Referência', width: isMulti ? 29 : 32 },
      { title: 'Descrição' },
      { title: 'Status', kind: 'badge' },
    ],
    rows: events.map((r) => ({
      cells: [...(isMulti ? [r.companyName] : []), r.eventType, r.periodDisplay, r.description, r.statusLabel],
    })),
  });
  drawSection(ctx, { icon: 'shield', title: 'Conformidade eSocial', count: plural(events.length, 'envio', 'envios'), need: table.leadHeight });
  drawTable(ctx, table);
  endSection(ctx);
}

function renderDeliverables(ctx, data) {
  const isMulti = data.targetCompanies.length > 1;
  const docs = [...data.deliverableRows].sort((a, b) =>
    collator.compare(a.companyName, b.companyName) || collator.compare(String(a.companyId), String(b.companyId)) || (a.docOrder - b.docOrder) || collator.compare(a.title, b.title)
  );
  const detailedDocs = new Set(data.programRevisionsInPeriod.map((r) => `${r.companyId}|${r.docKey}`));
  const rows = [];
  docs.forEach((r, i) => {
    if (isMulti && r.companyId !== docs[i - 1]?.companyId) rows.push({ type: 'group', text: r.companyName });
    // As observações de PGR/PCMSO aparecem na íntegra na seção de revisões
    const isDetailed = r.hasRevisionInPeriod && detailedDocs.has(`${r.companyId}|${r.docKey}`);
    rows.push({
      cells: [
        r.title,
        r.typeLabel,
        formatDateBR(r.emissionDate),
        formatDateBR(r.validity?.date),
        isDetailed
          ? `Revisão em ${formatDateBR(r.revisionsInPeriod[0].date)}`
          : r.revisionDisplay.replace(/^-$/, '–'),
        r.clientStatusLabel || 'Em Vigência',
      ],
    });
  });
  const table = prepareTable(ctx, {
    columns: [
      { title: 'Documento', bold: true },
      { title: 'Tipo', width: 22, muted: true },
      { title: 'Emissão', width: 22 },
      { title: 'Validade', width: 22 },
      { title: 'Revisão', width: 36 },
      { title: 'Status', kind: 'badge' },
    ],
    rows,
  });
  drawSection(ctx, {
    icon: 'document',
    title: 'Programas e Laudos Técnicos',
    count: plural(docs.length, 'documento', 'documentos'),
    need: table.leadHeight,
  });
  drawTable(ctx, table);
  endSection(ctx);
}

function renderRevisions(ctx, data) {
  const isMulti = data.targetCompanies.length > 1;
  const revisions = data.programRevisionsInPeriod;
  const table = prepareTable(ctx, {
    columns: [
      ...(isMulti ? [{ title: 'Empresa', width: 46 }] : []),
      { title: 'Documento', width: isMulti ? 34 : 44, bold: true },
      { title: 'Revisado em', width: 25 },
      { title: 'Nova validade', width: 27 },
      { title: 'Observações' },
    ],
    rows: revisions.map((r) => ({
      cells: [
        ...(isMulti ? [r.companyName] : []),
        r.programTitle,
        r.revisionDateBR,
        r.newValidityBR === '-' ? '–' : r.newValidityBR,
        r.notes || '–',
      ],
    })),
  });
  drawSection(ctx, {
    icon: 'revision',
    title: 'Revisões realizadas no período',
    count: plural(revisions.length, 'revisão', 'revisões'),
    need: table.leadHeight,
  });
  drawTable(ctx, table);
  endSection(ctx);
}

export async function generateClientMonthlyReportPdf(params) {
  const data = filterClientReportData(params);
  const { targetCompanies, scopeTitle, fileSlug, periodLabel } = data;
  const isOn = (key) => params[key] ?? true;
  const options = {
    includeCalendar: isOn('includeCalendar'),
    includeTrainings: isOn('includeTrainings'),
    includePericia: isOn('includePericia'),
    includeMonitoramento: isOn('includeMonitoramento'),
    includeOtherCalendar: isOn('includeOtherCalendar'),
    includeEsocial: isOn('includeEsocial'),
    includeDeliverables: isOn('includeDeliverables'),
    includeSggExams: isOn('includeSggExams'),
    onlyCompletedCalendar: Boolean(params.onlyCompletedCalendar),
  };
  const generatedAt = formatNow();

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `${REPORT_TITLE} - ${scopeTitle}`, subject: periodLabel, author: ISSUER, creator: ISSUER });
  const ctx = createReportContext(doc);

  drawCoverHeader(ctx, {
    logo: LOGO,
    title: REPORT_TITLE,
    tagline: 'TOTALSAFETY & ECOCLINIC  •  GESTÃO INTEGRADA EM SST',
    facts: [
      { label: 'Período', value: periodLabel },
      { label: 'Emitido em', value: generatedAt },
    ],
  });
  drawIdentity(ctx, buildIdentity(data));
  drawKpiCards(ctx, 'Resumo Executivo', buildKpis(data, options));

  // Seções habilitadas, numeradas automaticamente. eSocial, programas e revisões só entram quando há registros.
  if (targetCompanies.length > 1) renderCompanySummary(ctx, data, options);
  if (options.includeCalendar) renderCalendar(ctx, data, options);
  if (options.includeSggExams) renderExams(ctx, data);
  if (options.includeEsocial && (data.esocialS2240Rows.length > 0 || data.esocialS2210Rows.length > 0)) renderEsocial(ctx, data);
  if (options.includeDeliverables && data.deliverableRows.length > 0) renderDeliverables(ctx, data);
  if (options.includeDeliverables && data.programRevisionsInPeriod.length > 0) renderRevisions(ctx, data);

  drawClosingNote(ctx, `Documento emitido eletronicamente por ${ISSUER} em ${generatedAt}. Referência: ${periodLabel}.`);
  drawPageChrome(ctx, { title: REPORT_TITLE, scope: scopeTitle, period: periodLabel, issuer: ISSUER });

  doc.save(`relatorio-empresa-${fileSlug || 'empresas'}-${slugify(periodLabel)}.pdf`);
}
