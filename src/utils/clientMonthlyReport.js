// Gerador do Relatório Mensal / Por Período para envio à Empresa Cliente (.xlsx)
// Integra Entregáveis (PGR, PCMSO, LTCAT, LI, LP), Calendário (Treinamentos, Perícia Judicial,
// Monitoramento, Visita, DDS, Mês em Cores, In Loco) e eSocial da Visão Geral (S-2240 e S-2210).
import { buildXlsxBlob, downloadBlob, columnLetter, XLSX_STYLES as S } from './xlsxWriter';
import { buildReportRows, REPORT_DOC_KEYS } from './deliverablesReport';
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

function splitNonEmptyLines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function extractAgendaReportSummary(reportData) {
  if (!reportData || typeof reportData !== 'object') return null;

  const reportTitle = String(reportData.report_title || '').trim();
  const reportNumber = String(reportData.report_number || '').trim();
  const reportDate = String(reportData.report_date || '').trim();
  const siteName = String(reportData.site_name || '').trim();
  const observation = String(reportData.observation || '').trim();
  const professionalName = String(reportData.technician_name || '').trim();
  const professionalRole = String(reportData.technician_role || '').trim();
  const professionalRegister = String(reportData.technician_register || '').trim();

  const actions = (Array.isArray(reportData.actions) ? reportData.actions : [])
    .map((action) => {
      const actionText = String(action?.actionText || '').trim();
      const justificationText = String(action?.justificationText || '').trim();
      const irregularities = splitNonEmptyLines(action?.irregularities);
      const recommendations = splitNonEmptyLines(action?.recommendations);
      return {
        actionText,
        justificationText,
        irregularities,
        recommendations,
      };
    })
    .filter(
      (a) =>
        Boolean(a.actionText) ||
        Boolean(a.justificationText) ||
        a.irregularities.length > 0 ||
        a.recommendations.length > 0
    );

  const hasContent = actions.length > 0 || Boolean(observation);
  if (!hasContent) return null;

  const professionalParts = [];
  if (professionalName) professionalParts.push(professionalName);
  if (professionalRole) {
    professionalParts.push(professionalName ? `— ${professionalRole}` : professionalRole);
  }
  const professionalBase = professionalParts.join(' ');
  const professionalDisplay = professionalRegister
    ? (professionalBase ? `${professionalBase} (${professionalRegister})` : professionalRegister)
    : professionalBase;

  return {
    reportTitle,
    reportNumber,
    reportDate,
    siteName,
    observation,
    professionalName,
    professionalRole,
    professionalRegister,
    professionalDisplay,
    actions,
    hasContent,
  };
}

export function formatAgendaReportPlainText(summary) {
  if (!summary?.hasContent) return '';

  const lines = [];
  const titleText = summary.reportTitle || 'Relatório de Ações';
  const numPart = summary.reportNumber ? ` Nº ${summary.reportNumber}` : '';
  const sitePart = summary.siteName ? ` | Local: ${summary.siteName}` : '';
  lines.push(`[Relatório: ${titleText}${numPart}${sitePart}]`);

  summary.actions.forEach((a, idx) => {
    lines.push(`Ação ${idx + 1}: ${a.actionText || 'Sem título'}`);
    if (a.justificationText) {
      lines.push(`  Justificativa: ${a.justificationText}`);
    }
    if (a.irregularities.length > 0) {
      lines.push(`  Irregularidades: ${a.irregularities.join('; ')}`);
    }
    if (a.recommendations.length > 0) {
      lines.push(`  Ações Recomendadas: ${a.recommendations.join('; ')}`);
    }
  });

  if (summary.observation) {
    lines.push(`Observações: ${summary.observation}`);
  }
  if (summary.professionalDisplay) {
    lines.push(`Profissional: ${summary.professionalDisplay}`);
  }

  return lines.join('\n');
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
  includeSggExams = true,
  sggExamsItems = [],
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
        if (t.status === 'nao_feito' || t.status === 'cancelado') return false;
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

        const reportSummary = extractAgendaReportSummary(t.reportData);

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
          reportSummary,
          hasActionReport: Boolean(reportSummary?.hasContent),
        };
      })
      .sort((a, b) => (a.dateStr || '').localeCompare(b.dateStr || '') || collator.compare(a.companyName, b.companyName));
  }

  const actionReportsCount = calendarItems.filter((i) => i.hasActionReport).length;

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
          if (!isSent) return;
          esocialS2240Rows.push({
            companyId: comp.id,
            companyName: comp.name || 'N/A',
            cnpj: comp.cnpj || '',
            eventType: 'eSocial S-2240',
            competencia: compMonth,
            periodDisplay: formatCompetenciaLabel(compMonth),
            dateObj: null,
            status: 'enviado',
            statusLabel: 'Enviado',
            description: 'Condições Ambientais do Trabalho - Agentes Nocivos (Visão Geral)',
          });
        });
      }

      if (includeS2210) {
        const events = Array.isArray(comp.s2210Events) ? comp.s2210Events : [];
        events
          .filter((ev) => ev?.date && ev.date >= rangeStart && ev.date <= rangeEnd && ev.status === 'enviado')
          .forEach((ev) => {
            esocialS2210Rows.push({
              id: ev.id,
              companyId: comp.id,
              companyName: comp.name || 'N/A',
              cnpj: comp.cnpj || '',
              eventType: 'eSocial S-2210 (CAT)',
              competencia: ev.date.slice(0, 7),
              periodDisplay: ev.date.split('-').reverse().join('/'),
              dateObj: parseSafeDate(ev.date),
              status: 'enviado',
              statusLabel: 'Feito / Enviado',
              description: ev.description || 'Comunicação de Acidente de Trabalho (Visão Geral)',
            });
          });
      }
    });
  }

  const fmtIsoBR = (isoVal) => {
    if (!isoVal) return '-';
    const s = String(isoVal).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10).split('-').reverse().join('/');
    return '-';
  };

  let deliverableRows = [];
  const programRevisionsInPeriod = [];
  if (includeDeliverables) {
    deliverableRows = buildReportRows({
      deliverables,
      companies: targetCompanies,
      contracts,
      profiles,
      docKeys: REPORT_DOC_KEYS,
      statusKeys: ['entregue', 'a_vencer'],
      includeInactive: false,
    })
      .filter((r) => targetCompanyIds.has(r.companyId) && (r.situation.key === 'entregue' || r.situation.isDelivered))
      .map((r) => {
        const raw = r.raw || {};
        const revs = Array.isArray(raw.revisions) ? [...raw.revisions] : [];
        if (raw.ultimaRevisao && !revs.some((ev) => ev?.date === raw.ultimaRevisao)) {
          revs.push({
            date: raw.ultimaRevisao,
            newValidityDate: raw.validityDate || (r.validity?.date ? r.validity.date.toISOString().slice(0, 10) : null),
            notes: '',
          });
        }
        revs.sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));

        const revisionsInPeriod = revs.filter((ev) => ev?.date && ev.date >= rangeStart && ev.date <= rangeEnd);
        const latestRevision = revs[0] || null;
        const hasRevisionInPeriod = revisionsInPeriod.length > 0;

        let revisionDisplay = '-';
        if (hasRevisionInPeriod) {
          const ev = revisionsInPeriod[0];
          revisionDisplay = `Revisão em ${fmtIsoBR(ev.date)}${ev.notes ? ` (${ev.notes})` : ''}`;
        } else if (latestRevision?.date) {
          revisionDisplay = `Últ. revisão: ${fmtIsoBR(latestRevision.date)}`;
        }

        if ((r.docKey === 'pgr' || r.docKey === 'pcmso') && hasRevisionInPeriod) {
          revisionsInPeriod.forEach((ev) => {
            const valIso = ev.newValidityDate || raw.validityDate || (r.validity?.date ? r.validity.date.toISOString().slice(0, 10) : '');
            programRevisionsInPeriod.push({
              companyId: r.companyId,
              companyName: r.companyName,
              docKey: r.docKey,
              programTitle: r.title,
              revisionDate: ev.date,
              revisionDateBR: fmtIsoBR(ev.date),
              newValidityDate: valIso || null,
              newValidityBR: fmtIsoBR(valIso),
              notes: ev.notes || '',
            });
          });
        }

        return {
          ...r,
          clientStatusLabel: 'Em Vigência',
          hasRevisionInPeriod,
          revisionsInPeriod,
          latestRevision,
          revisionDisplay,
        };
      });
  }

  // Exames Realizados via API do SGG agrupados por Empresa + Data
  const sggExamsDailyRows = [];
  const sggExamsByType = [];
  const sggExamsSummary = {
    totalExams: 0,
    totalClinical: 0,
    totalComplementary: 0,
    totalEmployees: 0,
    daysCount: 0,
  };

  if (includeSggExams && Array.isArray(sggExamsItems) && sggExamsItems.length > 0) {
    const dailyMap = new Map();
    const periodTypeMap = new Map();
    const periodEmployeesSet = new Set();
    const distinctDatesSet = new Set();

    sggExamsItems.forEach((item) => {
      if (!item?.companyId || !targetCompanyIds.has(item.companyId)) return;
      const dateStr = String(item.data || '').slice(0, 10);
      if (!dateStr || dateStr < rangeStart || dateStr > rangeEnd) return;

      const comp = companiesById.get(item.companyId);
      const companyName = comp?.name || item.companyName || 'N/A';
      const isClin = Boolean(item.clinico || String(item.codigo || '') === '0');
      const examName = (item.exame && String(item.exame).trim()) || (isClin ? 'Exame Clínico' : 'Exame');
      const empKey = item.func || item.nome || `${item.id}`;
      const tipoAtend = (item.tipo && String(item.tipo).trim()) || '';

      sggExamsSummary.totalExams += 1;
      if (isClin) sggExamsSummary.totalClinical += 1;
      else sggExamsSummary.totalComplementary += 1;
      periodEmployeesSet.add(`${item.companyId}|${empKey}`);
      distinctDatesSet.add(dateStr);

      const pType = periodTypeMap.get(examName) || { exame: examName, clinico: isClin, count: 0 };
      pType.count += 1;
      if (isClin) pType.clinico = true;
      periodTypeMap.set(examName, pType);

      const dayKey = `${item.companyId}|${dateStr}`;
      let bucket = dailyMap.get(dayKey);
      if (!bucket) {
        bucket = {
          companyId: item.companyId,
          companyName,
          dateStr,
          dateObj: parseSafeDate(dateStr),
          totalExams: 0,
          clinicalCount: 0,
          complementaryCount: 0,
          employeesSet: new Set(),
          examCounts: new Map(),
          empTipos: new Map(),
        };
        dailyMap.set(dayKey, bucket);
      }

      bucket.totalExams += 1;
      if (isClin) bucket.clinicalCount += 1;
      else bucket.complementaryCount += 1;
      bucket.employeesSet.add(empKey);
      bucket.examCounts.set(examName, (bucket.examCounts.get(examName) || 0) + 1);
      if (tipoAtend && (!bucket.empTipos.has(empKey) || isClin)) {
        bucket.empTipos.set(empKey, tipoAtend);
      }
    });

    sggExamsSummary.totalEmployees = periodEmployeesSet.size;
    sggExamsSummary.daysCount = distinctDatesSet.size;

    [...dailyMap.values()]
      .sort((a, b) => (a.dateStr || '').localeCompare(b.dateStr || '') || collator.compare(a.companyName, b.companyName))
      .forEach((b) => {
        const sortedExams = [...b.examCounts.entries()].sort((a, c) => c[1] - a[1] || collator.compare(a[0], c[0]));
        const examBreakdown = sortedExams.map(([name, qty]) => `${name} (${qty})`).join(', ');

        const tipoCountMap = new Map();
        b.empTipos.forEach((t) => tipoCountMap.set(t, (tipoCountMap.get(t) || 0) + 1));
        const tipoBreakdown = [...tipoCountMap.entries()]
          .sort((a, c) => c[1] - a[1] || collator.compare(a[0], c[0]))
          .map(([t, qty]) => `${t} (${qty})`)
          .join(', ');

        sggExamsDailyRows.push({
          companyId: b.companyId,
          companyName: b.companyName,
          dateStr: b.dateStr,
          dateObj: b.dateObj,
          totalExams: b.totalExams,
          clinicalCount: b.clinicalCount,
          complementaryCount: b.complementaryCount,
          employeesCount: b.employeesSet.size,
          examBreakdown,
          tipoBreakdown: tipoBreakdown || '-',
        });
      });

    [...periodTypeMap.values()]
      .sort((a, b) => b.count - a.count || collator.compare(a.exame, b.exame))
      .forEach((t) => sggExamsByType.push(t));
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
    actionReportsCount,
    countsByCategory,
    esocialS2240Rows,
    esocialS2210Rows,
    deliverableRows,
    programRevisionsInPeriod,
    sggExamsDailyRows,
    sggExamsByType,
    sggExamsSummary,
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

  const showGroupColumn = targetCompanies.length > 1;
  const title = `Relatório de Atividades SST — ${scopeTitle}`;
  const subtitle = `Período: ${periodLabel} • Gerado em ${formatNow()}`;

  const sheets = [];

  const showS2240Col = includeEsocial && includeS2240 && esocialS2240Rows.length > 0;
  const showS2210Col = includeEsocial && includeS2210 && esocialS2210Rows.length > 0;

  // 1. Aba Resumo Executivo
  const summaryHeaders = showGroupColumn
    ? ['Empresa', 'Grupo Econômico', 'CNPJ', 'Responsável Técnico']
    : ['Empresa', 'CNPJ', 'Responsável Técnico'];
  const summaryCols = showGroupColumn
    ? [{ width: 38 }, { width: 28 }, { width: 20 }, { width: 26 }]
    : [{ width: 40 }, { width: 20 }, { width: 26 }];

  if (includeDeliverables) {
    summaryHeaders.push('Programas/Laudos em Vigência');
    summaryCols.push({ width: 26 });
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
  if (includeSggExams) {
    summaryHeaders.push('Exames Realizados (SGG)');
    summaryCols.push({ width: 23 });
    summaryHeaders.push('Clínicos / ASO (SGG)');
    summaryCols.push({ width: 20 });
  }
  if (showS2240Col) {
    summaryHeaders.push('eSocial S-2240');
    summaryCols.push({ width: 18 });
  }
  if (showS2210Col) {
    summaryHeaders.push('eSocial S-2210');
    summaryCols.push({ width: 18 });
  }

  const summaryHead = headerBlock(title, subtitle, summaryHeaders.length);
  const summaryHeaderRow = summaryHead.rows.length + 1;
  const summaryRows = [...summaryHead.rows, summaryHeaders.map((h) => ({ v: h, s: S.HEADER }))];

  let totalDelivAll = 0;
  let totalTrn = 0;
  let totalPer = 0;
  let totalMon = 0;
  let totalOut = 0;
  let totalExamsSgg = 0;
  let totalClinSgg = 0;
  let totalS2240Sent = 0;
  let totalS2210Sent = 0;

  targetCompanies.forEach((comp) => {
    const compCal = calendarItems.filter((i) => i.companyId === comp.id);
    const compTrn = compCal.filter((i) => i.category === 'treinamento').length;
    const compPer = compCal.filter((i) => i.category === 'pericia_judicial').length;
    const compMon = compCal.filter((i) => i.category === 'monitoramento').length;
    const compOut = compCal.filter((i) => i.category === 'outros').length;
    const compDeliv = deliverableRows.filter((r) => r.companyId === comp.id);
    const compExamsRows = sggExamsDailyRows.filter((r) => r.companyId === comp.id);
    const compExamsTotal = compExamsRows.reduce((acc, r) => acc + r.totalExams, 0);
    const compClinTotal = compExamsRows.reduce((acc, r) => acc + r.clinicalCount, 0);
    const comp2240 = esocialS2240Rows.filter((r) => r.companyId === comp.id);
    const comp2210 = esocialS2210Rows.filter((r) => r.companyId === comp.id);

    totalDelivAll += compDeliv.length;
    totalTrn += compTrn;
    totalPer += compPer;
    totalMon += compMon;
    totalOut += compOut;
    totalExamsSgg += compExamsTotal;
    totalClinSgg += compClinTotal;
    totalS2240Sent += comp2240.length;
    totalS2210Sent += comp2210.length;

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
        v: compDeliv.length,
        s: compDeliv.length > 0 ? S.STATUS_GREEN : S.CENTER,
      });
    }
    if (includeCalendar && includeTrainings) row.push({ v: compTrn, s: compTrn > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includePericia) row.push({ v: compPer, s: compPer > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includeMonitoramento) row.push({ v: compMon, s: compMon > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeCalendar && includeOtherCalendar) row.push({ v: compOut, s: compOut > 0 ? S.STATUS_BLUE : S.CENTER });
    if (includeSggExams) {
      row.push({ v: compExamsTotal, s: compExamsTotal > 0 ? S.STATUS_BLUE : S.CENTER });
      row.push({ v: compClinTotal, s: compClinTotal > 0 ? S.STATUS_GREEN : S.CENTER });
    }
    if (showS2240Col) {
      const label2240 = comp2240.length === 0 ? '-' : (comp2240.length === 1 ? 'Enviado' : `${comp2240.length} enviado(s)`);
      row.push({
        v: label2240,
        s: comp2240.length > 0 ? S.STATUS_GREEN : S.CENTER,
      });
    }
    if (showS2210Col) {
      const label2210 = comp2210.length === 0 ? '-' : `${comp2210.length} enviado(s)`;
      row.push({
        v: label2210,
        s: comp2210.length > 0 ? S.STATUS_GREEN : S.CENTER,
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
    if (includeDeliverables) totalRow.push({ v: totalDelivAll, s: S.TOTAL });
    if (includeCalendar && includeTrainings) totalRow.push({ v: totalTrn, s: S.TOTAL });
    if (includeCalendar && includePericia) totalRow.push({ v: totalPer, s: S.TOTAL });
    if (includeCalendar && includeMonitoramento) totalRow.push({ v: totalMon, s: S.TOTAL });
    if (includeCalendar && includeOtherCalendar) totalRow.push({ v: totalOut, s: S.TOTAL });
    if (includeSggExams) {
      totalRow.push({ v: totalExamsSgg, s: S.TOTAL });
      totalRow.push({ v: totalClinSgg, s: S.TOTAL });
    }
    if (showS2240Col) totalRow.push({ v: `${totalS2240Sent} enviado(s)`, s: S.TOTAL });
    if (showS2210Col) totalRow.push({ v: `${totalS2210Sent} enviado(s)`, s: S.TOTAL });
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
      { h: 'Relatório de Ações (SST)', w: 54 },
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
          s: item.statusKey === 'concluido' ? S.STATUS_GREEN : S.STATUS_AMBER,
        },
        { v: item.responsible, s: S.CELL },
        { v: item.description, s: S.CELL },
        { v: formatAgendaReportPlainText(item.reportSummary) || '-', s: S.CELL },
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

  // 2B. Aba Exames Realizados por Data (API SGG)
  if (includeSggExams) {
    const exCols = [
      { h: 'Empresa', w: 38 },
      { h: 'Data', w: 14 },
      { h: 'Total de Exames', w: 16 },
      { h: 'Clínicos / ASO', w: 16 },
      { h: 'Complementares', w: 16 },
      { h: 'Colab. Atendidos', w: 17 },
      { h: 'Tipos de Atendimento', w: 28 },
      { h: 'Detalhamento dos Exames Realizados', w: 48 },
    ];
    const exHead = headerBlock(`Exames Ocupacionais Realizados por Data (SGG) — ${scopeTitle}`, subtitle, exCols.length);
    const exHeaderRow = exHead.rows.length + 1;
    const exRows = [
      ...exHead.rows,
      exCols.map((c) => ({ v: c.h, s: S.HEADER })),
      ...sggExamsDailyRows.map((r) => [
        { v: r.companyName, s: S.CELL },
        { v: r.dateObj, s: S.DATE },
        { v: r.totalExams, s: S.STATUS_BLUE },
        { v: r.clinicalCount, s: r.clinicalCount > 0 ? S.STATUS_GREEN : S.CENTER },
        { v: r.complementaryCount, s: S.CENTER },
        { v: r.employeesCount, s: S.CENTER },
        { v: r.tipoBreakdown, s: S.CELL },
        { v: r.examBreakdown, s: S.CELL },
      ]),
    ];

    if (sggExamsDailyRows.length > 0) {
      exRows.push([
        { v: `TOTAL NO PERÍODO (${sggExamsSummary.daysCount} data(s))`, s: S.GROUP },
        { v: '', s: S.GROUP },
        { v: sggExamsSummary.totalExams, s: S.TOTAL },
        { v: sggExamsSummary.totalClinical, s: S.TOTAL },
        { v: sggExamsSummary.totalComplementary, s: S.TOTAL },
        { v: sggExamsSummary.totalEmployees, s: S.TOTAL },
        { v: '', s: S.TOTAL },
        { v: `${sggExamsByType.length} tipo(s) de exame realizado(s)`, s: S.TOTAL },
      ]);
    } else {
      exRows.push([
        { v: 'Nenhum exame realizado encontrado no SGG para o período selecionado.', s: S.CELL },
        { v: '', s: S.CELL },
        { v: 0, s: S.CENTER },
        { v: 0, s: S.CENTER },
        { v: 0, s: S.CENTER },
        { v: 0, s: S.CENTER },
        { v: '-', s: S.CENTER },
        { v: '-', s: S.CELL },
      ]);
    }

    if (sggExamsByType.length > 0) {
      exRows.push([]);
      exRows.push([
        { v: 'RESUMO POR TIPO DE EXAME NO PERÍODO', s: S.GROUP },
        { v: 'Categoria', s: S.HEADER },
        { v: 'Qtd. Realizada', s: S.HEADER },
      ]);
      sggExamsByType.forEach((t) => {
        exRows.push([
          { v: t.exame, s: S.CELL },
          { v: t.clinico ? 'Clínico / ASO' : 'Complementar', s: t.clinico ? S.STATUS_GREEN : S.CENTER },
          { v: t.count, s: S.STATUS_BLUE },
        ]);
      });
    }

    sheets.push({
      name: 'Exames Realizados (SGG)',
      rows: exRows,
      merges: exHead.merges,
      freezeRow: exHeaderRow,
      autoFilter: `A${exHeaderRow}:${columnLetter(exCols.length - 1)}${exHeaderRow + Math.max(sggExamsDailyRows.length, 1)}`,
      columns: exCols.map((c) => ({ width: c.w })),
    });
  }

  // 3. Aba eSocial (S-2240 e S-2210 — somente eventos enviados)
  if (includeEsocial && (esocialS2240Rows.length > 0 || esocialS2210Rows.length > 0)) {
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
        { v: r.statusLabel, s: S.STATUS_GREEN },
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

  // 4. Aba Programas e Laudos (em vigência e revisões)
  if (includeDeliverables && deliverableRows.length > 0) {
    const delivCols = [
      { h: 'Empresa', w: 40 },
      { h: 'Tipo', w: 12 },
      { h: 'Documento', w: 32 },
      { h: 'Status', w: 18 },
      { h: 'Data de Emissão', w: 16 },
      { h: 'Validade', w: 15 },
      { h: 'Revisão', w: 34 },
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
        { v: r.clientStatusLabel || 'Em Vigência', s: S.STATUS_GREEN },
        { v: r.emissionDate, s: S.DATE },
        { v: r.validity.date, s: S.DATE },
        { v: r.revisionDisplay || '-', s: r.hasRevisionInPeriod ? S.STATUS_BLUE : S.CELL },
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
