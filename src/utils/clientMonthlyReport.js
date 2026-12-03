// Gerador do Relatório Mensal / Por Período para envio à Empresa Cliente (.xlsx)
// Integra Entregáveis (PGR, PCMSO, LTCAT, LI, LP), Calendário (Treinamentos, Perícia Judicial,
// Monitoramento, Visita, DDS, Mês em Cores, In Loco) e eSocial da Visão Geral (S-2240 e S-2210).
import { buildXlsxBlob, downloadBlob, columnLetter, XLSX_STYLES as S } from './xlsxWriter';
import { buildReportRows, REPORT_DOC_KEYS, REPORT_STATUS_KEYS } from './deliverablesReport';
import { getActivityTypeMeta, resolveActivityType, stripActivityTypeTag } from './activityTypes';
import { parseSafeDate } from './deliverableTiming';

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const TRAINING_STATUS_LABELS = {
  agendado: 'Agendado',
  concluido: 'Concluído',
  adiado: 'Adiado',
  nao_feito: 'Não Feito',
};

const CALENDAR_CATEGORY_LABELS = {
  treinamento: 'Treinamento',
  pericia_judicial: 'Perícia Judicial',
  monitoramento: 'Monitoramento',
  outros: 'Visita / DDS / Ação in Loco',
};

export function classifyCalendarCategory(training) {
  const typeId = resolveActivityType(training);
  if (typeId === 'pericia_judicial') return 'pericia_judicial';
  if (typeId === 'monitoramento') return 'monitoramento';
  if (typeId === 'treinamento') return 'treinamento';
  if (typeId) return 'outros';

  const title = (training?.title || '').toLowerCase();
  if (/per[ií]cia/i.test(title)) return 'pericia_judicial';
  if (/monitoramento/i.test(title)) return 'monitoramento';
  if (/visita|\bdds\b|outubro rosa|novembro azul|setembro amarelo|janeiro branco|\baso\b|exame/i.test(title)) {
    return 'outros';
  }
  return 'treinamento';
}

function cleanCalendarDescription(desc = '') {
  return stripActivityTypeTag(
    String(desc || '')
      .replace(/\[NO_TRAVEL\]/g, '')
      .replace(/\[SHARED_TRIP\]/g, '')
      .replace(/\[RESP2_ID:[^\]]+\]/g, '')
      .replace(/\[EXTERNAL_COMPANY:[^\]]+\]/g, '')
      .trim()
  );
}

function resolvePeriodBounds({ periodMode = 'month', selectedMonth = '', dateFrom = '', dateTo = '' }) {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  let rangeStart = '';
  let rangeEnd = '';
  let periodLabel = '';

  if (periodMode === 'month') {
    const targetMonth = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : currentMonth;
    const [yStr, mStr] = targetMonth.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const lastDay = new Date(year, month, 0).getDate();
    rangeStart = `${targetMonth}-01`;
    rangeEnd = `${targetMonth}-${String(lastDay).padStart(2, '0')}`;
    periodLabel = `${MONTH_NAMES_PT[month - 1] || targetMonth}/${year}`;
  } else {
    const firstDayMonth = `${currentMonth}-01`;
    const todayStr = now.toISOString().slice(0, 10);
    rangeStart = dateFrom || firstDayMonth;
    rangeEnd = dateTo || todayStr;
    if (rangeStart > rangeEnd) {
      const tmp = rangeStart;
      rangeStart = rangeEnd;
      rangeEnd = tmp;
    }
    const fmt = (d) => (d ? d.split('-').reverse().join('/') : '');
    periodLabel = `${fmt(rangeStart)} a ${fmt(rangeEnd)}`;
  }

  // Lista todas as competências YYYY-MM compreendidas entre rangeStart e rangeEnd
  const competencias = [];
  if (rangeStart && rangeEnd) {
    let [curY, curM] = rangeStart.slice(0, 7).split('-').map(Number);
    const [endY, endM] = rangeEnd.slice(0, 7).split('-').map(Number);
    let safety = 0;
    while ((curY < endY || (curY === endY && curM <= endM)) && safety < 48) {
      competencias.push(`${curY}-${String(curM).padStart(2, '0')}`);
      curM += 1;
      if (curM > 12) {
        curM = 1;
        curY += 1;
      }
      safety += 1;
    }
  }

  return { rangeStart, rangeEnd, competencias, periodLabel };
}

function formatCompetenciaLabel(comp) {
  if (!comp || !/^\d{4}-\d{2}$/.test(comp)) return comp || '-';
  const [y, m] = comp.split('-');
  return `${MONTH_NAMES_PT[Number(m) - 1] || m}/${y}`;
}

export function filterClientReportData({
  companies = [],
  groups = [],
  deliverables = [],
  contracts = [],
  trainings = [],
  profiles = [],
  selectedGroupId = 'all',
  selectedCompanyId = 'all',
  periodMode = 'month',
  selectedMonth = '',
  dateFrom = '',
  dateTo = '',
  includeCalendar = true,
  includeTrainings = true,
  includePericia = true,
  includeMonitoramento = true,
  includeOtherCalendar = true,
  onlyCompletedCalendar = false,
  includeEsocial = true,
  includeS2240 = true,
  includeS2210 = true,
  includeDeliverables = true,
}) {
  const { rangeStart, rangeEnd, competencias, periodLabel } = resolvePeriodBounds({
    periodMode,
    selectedMonth,
    dateFrom,
    dateTo,
  });

  const groupsById = new Map((groups || []).map((g) => [String(g.id), g]));

  let filteredCompanies = companies || [];
  if (selectedCompanyId && selectedCompanyId !== 'all') {
    filteredCompanies = filteredCompanies.filter((c) => String(c.id) === String(selectedCompanyId));
  } else if (selectedGroupId === 'sem_grupo') {
    filteredCompanies = filteredCompanies.filter((c) => !c.groupId);
  } else if (selectedGroupId && selectedGroupId !== 'all') {
    filteredCompanies = filteredCompanies.filter((c) => String(c.groupId) === String(selectedGroupId));
  }

  const targetCompanies = filteredCompanies
    .map((c) => ({
      ...c,
      groupName: c.groupId ? (groupsById.get(String(c.groupId))?.name || 'Sem Grupo') : 'Sem Grupo',
    }))
    .sort((a, b) => collator.compare(a.groupName || '', b.groupName || '') || collator.compare(a.name || '', b.name || ''));

  const targetCompanyIds = new Set(targetCompanies.map((c) => c.id));
  const companiesById = new Map((companies || []).map((c) => [c.id, c]));
  const profilesById = new Map((profiles || []).map((p) => [p.id, p]));

  let selectedGroup = null;
  if (selectedGroupId && selectedGroupId !== 'all' && selectedGroupId !== 'sem_grupo') {
    selectedGroup = groupsById.get(String(selectedGroupId)) || null;
  } else if (targetCompanies.length === 1 && targetCompanies[0].groupId) {
    selectedGroup = groupsById.get(String(targetCompanies[0].groupId)) || null;
  }

  const selectedGroupName = selectedGroup?.name || (selectedGroupId === 'sem_grupo' ? 'Empresas sem Grupo' : '');

  let scopeTitle = `Todas as Empresas (${targetCompanies.length})`;
  let fileSlug = 'todas-empresas';
  if (targetCompanies.length === 1) {
    scopeTitle = targetCompanies[0].name;
    fileSlug = slugify(targetCompanies[0].name);
  } else if (selectedGroup?.name) {
    scopeTitle = `Grupo ${selectedGroup.name} (${targetCompanies.length} empresas)`;
    fileSlug = `grupo-${slugify(selectedGroup.name)}`;
  } else if (selectedGroupId === 'sem_grupo') {
    scopeTitle = `Empresas sem Grupo (${targetCompanies.length})`;
    fileSlug = 'sem-grupo';
  }

  const countsByCategory = {
    treinamento: 0,
    pericia_judicial: 0,
    monitoramento: 0,
    outros: 0,
  };

  let calendarItems = [];
  if (includeCalendar) {
    calendarItems = (trainings || [])
      .filter((t) => {
        if (!t.companyId || !targetCompanyIds.has(t.companyId)) return false;
        if (!t.date || t.date < rangeStart || t.date > rangeEnd) return false;
        if (onlyCompletedCalendar && t.status !== 'concluido') return false;

        const cat = classifyCalendarCategory(t);
        if (cat === 'treinamento' && !includeTrainings) return false;
        if (cat === 'pericia_judicial' && !includePericia) return false;
        if (cat === 'monitoramento' && !includeMonitoramento) return false;
        if (cat === 'outros' && !includeOtherCalendar) return false;
        return true;
      })
      .map((t) => {
        const cat = classifyCalendarCategory(t);
        countsByCategory[cat] += 1;
        const typeMeta = getActivityTypeMeta(resolveActivityType(t));
        const company = companiesById.get(t.companyId);
        const respName =
          profilesById.get(t.responsibleId)?.name ||
          (t.instructor && t.instructor.trim()) ||
          company?.tecnicoResponsavel ||
          company?.responsible ||
          'Não informado';

        return {
          id: t.id,
          companyId: t.companyId,
          companyName: company?.name || 'N/A',
          dateObj: parseSafeDate(t.date),
          dateStr: t.date,
          time: t.time || '-',
          category: cat,
          typeLabel: typeMeta?.label || CALENDAR_CATEGORY_LABELS[cat] || 'Atividade',
          title: t.title || 'Agendamento',
          statusKey: t.status || 'agendado',
          statusLabel: TRAINING_STATUS_LABELS[t.status] || t.status || 'Agendado',
          responsible: respName,
          description: cleanCalendarDescription(t.description),
        };
      })
      .sort((a, b) => (a.dateStr || '').localeCompare(b.dateStr || '') || collator.compare(a.companyName, b.companyName));
  }

  const esocialS2240Rows = [];
  const esocialS2210Rows = [];

  if (includeEsocial) {
    targetCompanies.forEach((comp) => {
      if (includeS2240) {
        const historySet = new Set(Array.isArray(comp.s2240History) ? comp.s2240History : []);
        if (comp.gestaoS2240 === 'enviado' && comp.s2240Month) {
          historySet.add(comp.s2240Month);
        }

        competencias.forEach((compMonth) => {
          const isSent = historySet.has(compMonth);
          esocialS2240Rows.push({
            companyId: comp.id,
            companyName: comp.name || 'N/A',
            cnpj: comp.cnpj || '',
            eventType: 'eSocial S-2240',
            competencia: compMonth,
            periodDisplay: formatCompetenciaLabel(compMonth),
            dateObj: null,
            status: isSent ? 'enviado' : 'pendente',
            statusLabel: isSent ? 'Enviado' : 'Pendente',
            description: 'Condições Ambientais do Trabalho - Agentes Nocivos (Visão Geral)',
          });
        });
      }

      if (includeS2210) {
        const events = Array.isArray(comp.s2210Events) ? comp.s2210Events : [];
        events
          .filter((ev) => ev?.date && ev.date >= rangeStart && ev.date <= rangeEnd)
          .forEach((ev) => {
            const isSent = ev.status === 'enviado';
            esocialS2210Rows.push({
              id: ev.id,
              companyId: comp.id,
              companyName: comp.name || 'N/A',
              cnpj: comp.cnpj || '',
              eventType: 'eSocial S-2210 (CAT)',
              competencia: ev.date.slice(0, 7),
              periodDisplay: ev.date.split('-').reverse().join('/'),
              dateObj: parseSafeDate(ev.date),
              status: isSent ? 'enviado' : 'pendente',
              statusLabel: isSent ? 'Feito / Enviado' : 'Pendente',
              description: ev.description || 'Comunicação de Acidente de Trabalho (Visão Geral)',
            });
          });
      }
    });
  }

  let deliverableRows = [];
  if (includeDeliverables) {
    deliverableRows = buildReportRows({
      deliverables,
      companies: targetCompanies,
      contracts,
      profiles,
      docKeys: REPORT_DOC_KEYS,
      statusKeys: REPORT_STATUS_KEYS,
      includeInactive: false,
    }).filter((r) => targetCompanyIds.has(r.companyId));
  }

  return {
    targetCompanies,
    selectedGroup,
    selectedGroupName,
    scopeTitle,
    fileSlug,
    periodLabel,
    rangeStart,
    rangeEnd,
    competencias,
    calendarItems,
    countsByCategory,
    esocialS2240Rows,
    esocialS2210Rows,
    deliverableRows,
  };
}

function headerBlock(title, subtitle, colCount) {
  return {
    rows: [
      [{ v: title, s: S.TITLE }],
      [{ v: subtitle, s: S.SUBTITLE }],
      [],
    ],
    merges: [`A1:${columnLetter(colCount - 1)}1`, `A2:${columnLetter(colCount - 1)}2`],
  };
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

export async function generateClientMonthlyReport(params) {
  const data = filterClientReportData(params);
  const {
    targetCompanies,
    scopeTitle,
    fileSlug,
    periodLabel,
    calendarItems,
    esocialS2240Rows,
    esocialS2210Rows,
    deliverableRows,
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
  } = params;

  const showGroupColumn = targetCompanies.length > 1;
  const title = `Relatório de Atividades SST — ${scopeTitle}`;
  const subtitle = `Período: ${periodLabel} • Gerado em ${formatNow()}`;

  const sheets = [];

  // 1. Aba Resumo Executivo
  const summaryHeaders = showGroupColumn
    ? ['Empresa', 'Grupo Econômico', 'CNPJ', 'Responsável Técnico']
    : ['Empresa', 'CNPJ', 'Responsável Técnico'];
  const summaryCols = showGroupColumn
    ? [{ width: 38 }, { width: 28 }, { width: 20 }, { width: 26 }]
    : [{ width: 40 }, { width: 20 }, { width: 26 }];

  if (includeDeliverables) {
    summaryHeaders.push('Programas/Laudos Entregues');
    summaryCols.push({ width: 24 });
  }
  if (includeCalendar && includeTrainings) {
    summaryHeaders.push('Treinamentos');
    summaryCols.push({ width: 15 });
  }
  if (includeCalendar && includePericia) {
    summaryHeaders.push('Perícia Judicial');
    summaryCols.push({ width: 17 });
  }
  if (includeCalendar && includeMonitoramento) {
    summaryHeaders.push('Monitoramento');
    summaryCols.push({ width: 16 });
  }
  if (includeCalendar && includeOtherCalendar) {
    summaryHeaders.push('Visitas / DDS / Outros');
    summaryCols.push({ width: 22 });
  }
  if (includeEsocial && includeS2240) {
    summaryHeaders.push('eSocial S-2240');
    summaryCols.push({ width: 18 });
  }
  if (includeEsocial && includeS2210) {
    summaryHeaders.push('eSocial S-2210');
    summaryCols.push({ width: 18 });
  }

  const summaryHead = headerBlock(title, subtitle, summaryHeaders.length);
  const summaryHeaderRow = summaryHead.rows.length + 1;
  const summaryRows = [...summaryHead.rows, summaryHeaders.map((h) => ({ v: h, s: S.HEADER }))];

  let totalDelivRegular = 0;
  let totalDelivAll = 0;
  let totalTrn = 0;
  let totalPer = 0;
  let totalMon = 0;
  let totalOut = 0;
  let totalS2240Sent = 0;
  let totalS2240All = 0;
  let totalS2210Sent = 0;
  let totalS2210All = 0;

  targetCompanies.forEach((comp) => {
    const compCal = calendarItems.filter((i) => i.companyId === comp.id);
    const compTrn = compCal.filter((i) => i.category === 'treinamento').length;
    const compPer = compCal.filter((i) => i.category === 'pericia_judicial').length;
    const compMon = compCal.filter((i) => i.category === 'monitoramento').length;
    const compOut = compCal.filter((i) => i.category === 'outros').length;
    const compDeliv = deliverableRows.filter((r) => r.companyId === comp.id);
    const compDelivOk = compDeliv.filter((r) => r.situation.key === 'entregue' || r.situation.isDelivered).length;
    const comp2240 = esocialS2240Rows.filter((r) => r.companyId === comp.id);
    const comp2240Sent = comp2240.filter((r) => r.status === 'enviado').length;
    const comp2210 = esocialS2210Rows.filter((r) => r.companyId === comp.id);
    const comp2210Sent = comp2210.filter((r) => r.status === 'enviado').length;

    totalDelivRegular += compDelivOk;
    totalDelivAll += compDeliv.length;
    totalTrn += compTrn;
    totalPer += compPer;
    totalMon += compMon;
    totalOut += compOut;
    totalS2240Sent += comp2240Sent;
    totalS2240All += comp2240.length;
    totalS2210Sent += comp2210Sent;
    totalS2210All += comp2210.length;

    const row = showGroupColumn
      ? [
          { v: comp.name || 'N/A', s: S.CELL },
          { v: comp.groupName || 'Sem Grupo', s: S.CELL },
          { v: comp.cnpj || '', s: S.CELL },
          { v: comp.tecnicoResponsavel || comp.responsible || 'Não definido', s: S.CELL },
        ]
      : [
          { v: comp.name || 'N/A', s: S.CELL },
          { v: comp.cnpj || '', s: S.CELL },
          { v: comp.tecnicoResponsavel || comp.responsible || 'Não definido', s: S.CELL },
        ];

    if (includeDeliverables) {
      row.push({
        v: `${compDelivOk}/${compDeliv.length}`,
        s: compDeliv.length > 0 && compDelivOk === compDeliv.length ? S.STATUS_GREEN : S.CENTER,
      });
    }
    if (includeCalendar && includeTrainings) row.push({ v: compTrn, s: compTrn > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includePericia) row.push({ v: compPer, s: compPer > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includeMonitoramento) row.push({ v: compMon, s: compMon > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includeOtherCalendar) row.push({ v: compOut, s: compOut > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeEsocial && includeS2240) {
      const label2240 = comp2240.length === 1 ? comp2240[0].statusLabel : `${comp2240Sent}/${comp2240.length} enviado(s)`;
      row.push({
        v: label2240,
        s: comp2240Sent === comp2240.length && comp2240.length > 0 ? S.STATUS_GREEN : S.STATUS_AMBER,
      });
    }
    if (includeEsocial && includeS2210) {
      const label2210 = comp2210.length === 0 ? 'Sem eventos' : `${comp2210Sent}/${comp2210.length} enviado(s)`;
      row.push({
        v: label2210,
        s: comp2210.length === 0 ? S.STATUS_GRAY : comp2210Sent === comp2210.length ? S.STATUS_GREEN : S.STATUS_AMBER,
      });
    }

    summaryRows.push(row);
  });

  if (targetCompanies.length > 1) {
    const totalRow = [
      { v: `TOTAL GERAL (${targetCompanies.length} empresas)`, s: S.GROUP },
      { v: '', s: S.GROUP },
      { v: '', s: S.GROUP },
      { v: '', s: S.TOTAL },
    ];
    if (includeDeliverables) totalRow.push({ v: `${totalDelivRegular}/${totalDelivAll}`, s: S.TOTAL });
    if (includeCalendar && includeTrainings) totalRow.push({ v: totalTrn, s: S.TOTAL });
    if (includeCalendar && includePericia) totalRow.push({ v: totalPer, s: S.TOTAL });
    if (includeCalendar && includeMonitoramento) totalRow.push({ v: totalMon, s: S.TOTAL });
    if (includeCalendar && includeOtherCalendar) totalRow.push({ v: totalOut, s: S.TOTAL });
    if (includeEsocial && includeS2240) totalRow.push({ v: `${totalS2240Sent}/${totalS2240All}`, s: S.TOTAL });
    if (includeEsocial && includeS2210) totalRow.push({ v: `${totalS2210Sent}/${totalS2210All}`, s: S.TOTAL });
    summaryRows.push(totalRow);
  }

  sheets.push({
    name: 'Resumo Executivo',
    rows: summaryRows,
    merges: summaryHead.merges,
    freezeRow: summaryHeaderRow,
    autoFilter: `A${summaryHeaderRow}:${columnLetter(summaryHeaders.length - 1)}${summaryHeaderRow + Math.max(targetCompanies.length, 1)}`,
    columns: summaryCols,
  });

  // 2. Aba Atividades Realizadas (Calendário)
  if (includeCalendar) {
    const calCols = [
      { h: 'Empresa', w: 38 },
      { h: 'Data', w: 14 },
      { h: 'Horário', w: 16 },
      { h: 'Tipo de Agendamento', w: 28 },
      { h: 'Atividade / Título', w: 38 },
      { h: 'Status', w: 15 },
      { h: 'Responsável', w: 26 },
      { h: 'Observações', w: 36 },
    ];
    const calHead = headerBlock(`Atividades do Calendário — ${scopeTitle}`, subtitle, calCols.length);
    const calHeaderRow = calHead.rows.length + 1;
    const calRows = [
      ...calHead.rows,
      calCols.map((c) => ({ v: c.h, s: S.HEADER })),
      ...calendarItems.map((item) => [
        { v: item.companyName, s: S.CELL },
        { v: item.dateObj, s: S.DATE },
        { v: item.time, s: S.CENTER },
        { v: item.typeLabel, s: S.CELL },
        { v: item.title, s: S.CELL },
        {
          v: item.statusLabel,
          s: item.statusKey === 'concluido' ? S.STATUS_GREEN : item.statusKey === 'nao_feito' ? S.STATUS_RED : S.STATUS_AMBER,
        },
        { v: item.responsible, s: S.CELL },
        { v: item.description, s: S.CELL },
      ]),
    ];

    sheets.push({
      name: 'Atividades Realizadas',
      rows: calRows,
      merges: calHead.merges,
      freezeRow: calHeaderRow,
      autoFilter: `A${calHeaderRow}:${columnLetter(calCols.length - 1)}${calHeaderRow + Math.max(calendarItems.length, 1)}`,
      columns: calCols.map((c) => ({ width: c.w })),
    });
  }

  // 3. Aba eSocial (S-2240 e S-2210)
  if (includeEsocial && (includeS2240 || includeS2210)) {
    const combinedEsocial = [...esocialS2240Rows, ...esocialS2210Rows].sort((a, b) =>
      collator.compare(a.companyName, b.companyName) || collator.compare(a.eventType, b.eventType)
    );
    const esoCols = [
      { h: 'Empresa', w: 40 },
      { h: 'CNPJ', w: 20 },
      { h: 'Evento eSocial', w: 22 },
      { h: 'Competência / Data', w: 20 },
      { h: 'Status', w: 18 },
      { h: 'Descrição / Detalhes', w: 44 },
    ];
    const esoHead = headerBlock(`Eventos eSocial (Visão Geral) — ${scopeTitle}`, subtitle, esoCols.length);
    const esoHeaderRow = esoHead.rows.length + 1;
    const esoRows = [
      ...esoHead.rows,
      esoCols.map((c) => ({ v: c.h, s: S.HEADER })),
      ...combinedEsocial.map((r) => [
        { v: r.companyName, s: S.CELL },
        { v: r.cnpj, s: S.CELL },
        { v: r.eventType, s: S.CELL },
        { v: r.dateObj || r.periodDisplay, s: r.dateObj ? S.DATE : S.CENTER },
        { v: r.statusLabel, s: r.status === 'enviado' ? S.STATUS_GREEN : S.STATUS_AMBER },
        { v: r.description, s: S.CELL },
      ]),
    ];

    sheets.push({
      name: 'eSocial',
      rows: esoRows,
      merges: esoHead.merges,
      freezeRow: esoHeaderRow,
      autoFilter: `A${esoHeaderRow}:${columnLetter(esoCols.length - 1)}${esoHeaderRow + Math.max(combinedEsocial.length, 1)}`,
      columns: esoCols.map((c) => ({ width: c.w })),
    });
  }

  // 4. Aba Programas e Laudos
  if (includeDeliverables) {
    const delivCols = [
      { h: 'Empresa', w: 40 },
      { h: 'Tipo', w: 12 },
      { h: 'Documento', w: 32 },
      { h: 'Status', w: 18 },
      { h: 'Data de Emissão', w: 16 },
      { h: 'Validade', w: 15 },
      { h: 'Situação', w: 22 },
    ];
    const delivHead = headerBlock(`Programas e Laudos — ${scopeTitle}`, subtitle, delivCols.length);
    const delivHeaderRow = delivHead.rows.length + 1;
    const delivSheetRows = [
      ...delivHead.rows,
      delivCols.map((c) => ({ v: c.h, s: S.HEADER })),
      ...deliverableRows.map((r) => [
        { v: r.companyName, s: S.CELL },
        { v: r.typeLabel, s: S.CENTER },
        { v: r.title, s: S.CELL },
        {
          v: r.situation.label,
          s: r.situation.key === 'entregue' ? S.STATUS_GREEN : r.situation.key === 'vencido' ? S.STATUS_RED : S.STATUS_AMBER,
        },
        { v: r.emissionDate, s: S.DATE },
        { v: r.validity.date, s: S.DATE },
        { v: r.validity.label, s: S.CELL },
      ]),
    ];

    sheets.push({
      name: 'Programas e Laudos',
      rows: delivSheetRows,
      merges: delivHead.merges,
      freezeRow: delivHeaderRow,
      autoFilter: `A${delivHeaderRow}:${columnLetter(delivCols.length - 1)}${delivHeaderRow + Math.max(deliverableRows.length, 1)}`,
      columns: delivCols.map((c) => ({ width: c.w })),
    });
  }

  const blob = await buildXlsxBlob(sheets);
  const compSlug = fileSlug || (targetCompanies.length === 1 ? slugify(targetCompanies[0].name) : 'todas-empresas');
  const periodSlug = slugify(periodLabel);
  downloadBlob(blob, `relatorio-empresa-${compSlug}-${periodSlug}.xlsx`);
}
