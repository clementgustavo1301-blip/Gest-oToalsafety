import { supabase } from '../lib/supabase';
import { createSafeError, sanitizeErrorMessage } from '../utils/errorPolicy';
import { invalidateStorageCache, parseContactData, resolveCompaniesWithHeritage } from './storageService';
import { getActivityTypeMeta, resolveActivityType, stripActivityTypeTag } from '../utils/activityTypes';

const DAY_NAMES = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

const ALLOWED_READ_TABLES = new Set([
  'companies', 'groups', 'contracts', 'deliverables', 'trainings',
  'inventory', 'convocations', 'group_contacts', 'ipa_campaigns', 'ipa_partners',
  'training_classes', 'training_enrollments', 'cat_records', 'profiles'
]);

const ALLOWED_WRITE_TABLES = new Set([
  'companies', 'groups', 'contracts', 'deliverables', 'trainings',
  'inventory', 'convocations', 'group_contacts', 'ipa_campaigns'
]);

const PAGE_SIZE = 1000;
const MAX_FETCH_ROWS = 5000;

const pad2 = (n) => String(n).padStart(2, '0');
const formatDateYMD = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const formatDateBR = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return 'Sem data';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const parseDateString = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

export const normalizeSearchText = (value = '') =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const matchesTextTerm = (haystack, needle) => {
  const normNeedle = normalizeSearchText(needle);
  if (!normNeedle) return true;
  const normHaystack = normalizeSearchText(haystack);
  if (!normHaystack) return false;
  if (normHaystack.includes(normNeedle)) return true;

  // Permite correspondência por todas as palavras relevantes (ex: "Katty Marinho" em "Katty S. Marinho")
  const tokens = normNeedle.split(' ').filter((t) => t.length >= 2);
  if (tokens.length > 1) {
    return tokens.every((token) => normHaystack.includes(token));
  }
  return false;
};

const matchesAnyField = (fields, needle) => {
  const normNeedle = normalizeSearchText(needle);
  if (!normNeedle) return true;
  return fields.some((field) => matchesTextTerm(field, normNeedle));
};

const extractExternalCompanyFromDescription = (description = '') => {
  if (!description || typeof description !== 'string') return null;
  const match = description.match(/\[EXTERNAL_COMPANY:([^\]]+)\]/);
  return match ? match[1].trim() : null;
};

const cleanTrainingDescription = (description = '') =>
  stripActivityTypeTag(
    String(description || '')
      .replace(/\[EXTERNAL_COMPANY:[^\]]+\]/g, '')
      .replace(/\[NO_TRAVEL\]/g, '')
      .replace(/\[SHARED_TRIP\]/g, '')
      .replace(/\[RESP2_ID:[^\]]+\]/g, '')
      .trim()
  );

/**
 * Busca paginada no Supabase para nunca sofrer corte silencioso no limite padrão de 1.000 linhas.
 */
const fetchAllRows = async (buildQuery, maxRows = MAX_FETCH_ROWS) => {
  const all = [];
  let offset = 0;

  while (offset < maxRows) {
    const end = Math.min(offset + PAGE_SIZE - 1, maxRows - 1);
    const { data, error } = await buildQuery().range(offset, end);
    if (error) {
      return { data: all, error };
    }
    const batch = Array.isArray(data) ? data : [];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return { data: all, error: null };
};

/**
 * Resolve intervalo de datas a partir de `period`, `date_from`, `date_to`, `month`, `year`.
 */
const resolveDateRange = ({ period, date_from, date_to, month, year } = {}) => {
  const now = new Date();
  const todayStr = formatDateYMD(now);

  let fromDate = date_from || null;
  let toDate = date_to || null;

  if (period === 'all') {
    // Mantém apenas date_from/date_to se o chamador especificou explicitamente
  } else if (period === 'today') {
    fromDate = todayStr;
    toDate = todayStr;
  } else if (period === 'tomorrow') {
    const tm = new Date(now);
    tm.setDate(tm.getDate() + 1);
    fromDate = formatDateYMD(tm);
    toDate = fromDate;
  } else if (period === 'yesterday') {
    const yest = new Date(now);
    yest.setDate(yest.getDate() - 1);
    fromDate = formatDateYMD(yest);
    toDate = fromDate;
  } else if (period === 'this_week') {
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    const endOfWeek = new Date(now);
    endOfWeek.setDate(now.getDate() + (6 - now.getDay()));
    fromDate = formatDateYMD(startOfWeek);
    toDate = formatDateYMD(endOfWeek);
  } else if (period === 'next_week') {
    const startOfNext = new Date(now);
    startOfNext.setDate(now.getDate() - now.getDay() + 7);
    const endOfNext = new Date(now);
    endOfNext.setDate(now.getDate() - now.getDay() + 13);
    fromDate = formatDateYMD(startOfNext);
    toDate = formatDateYMD(endOfNext);
  } else if (period === 'this_month') {
    fromDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    toDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(lastDay)}`;
  } else if (period === 'last_month') {
    const prevM = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    fromDate = formatDateYMD(prevM);
    const lastDay = new Date(prevM.getFullYear(), prevM.getMonth() + 1, 0).getDate();
    toDate = `${prevM.getFullYear()}-${pad2(prevM.getMonth() + 1)}-${pad2(lastDay)}`;
  } else if (period === 'next_month') {
    const nextM = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    fromDate = formatDateYMD(nextM);
    const lastDay = new Date(nextM.getFullYear(), nextM.getMonth() + 1, 0).getDate();
    toDate = `${nextM.getFullYear()}-${pad2(nextM.getMonth() + 1)}-${pad2(lastDay)}`;
  } else if (period === 'upcoming') {
    fromDate = fromDate || todayStr;
  } else if (period === 'past') {
    toDate = toDate || todayStr;
  }

  if (month && !date_from && !date_to) {
    const targetYear = Number(year) || now.getFullYear();
    const mNum = parseInt(month, 10);
    if (mNum >= 1 && mNum <= 12) {
      fromDate = `${targetYear}-${pad2(mNum)}-01`;
      const lastDay = new Date(targetYear, mNum, 0).getDate();
      toDate = `${targetYear}-${pad2(mNum)}-${pad2(lastDay)}`;
    }
  } else if (year && !month && !date_from && !date_to && (!period || period === 'custom' || period === 'all')) {
    const targetYear = Number(year);
    if (targetYear >= 2000 && targetYear <= 2100) {
      fromDate = `${targetYear}-01-01`;
      toDate = `${targetYear}-12-31`;
    }
  }

  return { todayStr, fromDate, toDate };
};

const normalizeStatusFilter = (status) => {
  if (!status || status === 'all') return null;
  const list = Array.isArray(status) ? status : [status];
  return list.map((s) => normalizeSearchText(s)).filter(Boolean);
};

const matchesStatus = (itemStatus, normalizedStatusList) => {
  if (!normalizedStatusList || normalizedStatusList.length === 0) return true;
  const norm = normalizeSearchText(itemStatus || 'agendado');
  return normalizedStatusList.some((target) => {
    if (norm === target) return true;
    if (target === 'concluido' && (norm === 'concluida' || norm === 'entregue' || norm === 'feito' || norm === 'realizado')) {
      return true;
    }
    if (target === 'agendado' && (norm === 'aberta' || norm === 'em andamento' || norm === 'pendente')) {
      return true;
    }
    if (target === 'nao_feito' && (norm === 'nao feito' || norm === 'cancelado')) {
      return true;
    }
    return false;
  });
};

const extractClassPeopleNames = (tc) => {
  const names = [];
  if (tc.instructor_name) names.push(tc.instructor_name);
  if (Array.isArray(tc.instructors)) {
    tc.instructors.forEach((inst) => {
      if (inst?.name) names.push(inst.name);
    });
  }
  if (tc.tech_lead_name) names.push(tc.tech_lead_name);
  if (tc.tech_lead?.name) names.push(tc.tech_lead.name);
  if (tc.tech_lead?.coordinator?.name) names.push(tc.tech_lead.coordinator.name);
  if (tc.coordinator?.name) names.push(tc.coordinator.name);
  return Array.from(new Set(names.map((n) => String(n).trim()).filter(Boolean)));
};

const enrichCompaniesRows = (rawCompanies = [], rawGroups = []) => {
  const mappedGroups = rawGroups.map((g) => ({
    id: g.id,
    name: g.name,
    supervisor: g.supervisor || '',
    tecnicoResponsavel: g.tecnico_responsavel || '',
    visitasTecnicas: g.visitas_tecnicas || 'N/A'
  }));
  const mappedCompanies = rawCompanies.map((row) => {
    const contactInfo = parseContactData(row.contact);
    return {
      id: row.id,
      groupId: row.group_id,
      name: row.name,
      cnpj: row.cnpj || '',
      contact: contactInfo.contact || '',
      responsible: row.tecnico_responsavel || contactInfo.responsible || '',
      supportResponsible: row.supervisor || contactInfo.supportResponsible || '',
      supervisor: row.supervisor || contactInfo.supportResponsible || '',
      tecnicoResponsavel: row.tecnico_responsavel || contactInfo.responsible || '',
      visitasTecnicas: row.visitas_tecnicas || '',
      phone: row.phone || '',
      category: row.category || 'TotalSafety',
      address: row.address || ''
    };
  });
  const resolved = resolveCompaniesWithHeritage(mappedCompanies, mappedGroups);
  const groupNameMap = new Map(mappedGroups.map((g) => [g.id, g.name]));
  return resolved.map((c) => ({
    id: c.id,
    name: c.name,
    cnpj: c.cnpj,
    group_name: groupNameMap.get(c.groupId) || 'Sem grupo',
    category: c.category,
    supervisor: c.supervisor || 'Não definido',
    tecnico_responsavel: c.tecnicoResponsavel || 'Não definido',
    visitas_tecnicas: c.visitasTecnicas || 'N/A',
    contact: c.contact || '',
    phone: c.phone || '',
    address: c.address || ''
  }));
};

/**
 * Busca de agendas e agendamentos com máxima precisão temporal e fidelidade integral:
 * - Sem corte arbitrário de 50 registros (paginação completa no Supabase)
 * - Busca insensível a acentos e variações de nome
 * - Cobre `trainings`, `training_classes` (turmas) e `ipa_campaigns`
 */
export const getAgendaData = async ({
  period = 'all',
  date_from,
  date_to,
  month,
  year,
  company_name,
  responsible_name,
  status = 'all',
  include_campaigns = true,
  include_training_classes = true,
  limit = null
} = {}) => {
  try {
    const effectivePeriod =
      period || (date_from || date_to || month || year ? 'custom' : 'all');
    const { todayStr, fromDate, toDate } = resolveDateRange({
      period: effectivePeriod,
      date_from,
      date_to,
      month,
      year
    });

    const normalizedStatuses = normalizeStatusFilter(status);
    const hasResponsibleFilter = Boolean(normalizeSearchText(responsible_name));
    const hasCompanyFilter = Boolean(normalizeSearchText(company_name));

    console.log(
      `[EcoIA Agenda] Período: ${effectivePeriod} (${fromDate || 'início'} até ${toDate || 'fim'}) | Empresa: ${company_name || 'todas'} | Resp: ${responsible_name || 'todos'} | Status: ${status}`
    );

    // 1. Consulta paginada a trainings (sem perder registros por acento ou limite 50/1000)
    const trainingsPromise = fetchAllRows(() => {
      let q = supabase
        .from('trainings')
        .select(
          'id, title, date, time, status, instructor, participants, description, is_external, external_company_name, demand_type, company_id, responsible_id, companies(id, name, cnpj), profiles:responsible_id(id, name)'
        )
        .order('date', { ascending: true })
        .order('time', { ascending: true });

      if (fromDate) q = q.gte('date', fromDate);
      if (toDate) q = q.lte('date', toDate);
      return q;
    });

    // 2. Consulta paginada a training_classes (turmas de certificação)
    const classesPromise = include_training_classes
      ? fetchAllRows(() => {
          let q = supabase
            .from('training_classes')
            .select(
              'id, name, course_name, start_date, duration, location, company, status, instructor_name, instructors, tech_lead, tech_lead_name, validade'
            )
            .order('start_date', { ascending: true });

          if (fromDate) q = q.gte('start_date', fromDate);
          if (toDate) q = q.lte('start_date', toDate);
          return q;
        })
      : Promise.resolve({ data: [], error: null });

    // 3. Consulta paginada a ipa_campaigns
    const campaignsPromise = include_campaigns
      ? fetchAllRows(() => {
          let q = supabase
            .from('ipa_campaigns')
            .select('*')
            .order('date', { ascending: true });

          if (fromDate) q = q.gte('date', fromDate);
          if (toDate) q = q.lte('date', toDate);
          return q;
        })
      : Promise.resolve({ data: [], error: null });

    const [trainingsRes, classesRes, campaignsRes] = await Promise.all([
      trainingsPromise,
      classesPromise,
      campaignsPromise
    ]);

    if (trainingsRes.error) {
      throw createSafeError('Não foi possível consultar os agendamentos no momento.');
    }

    const unifiedEvents = [];
    let countFromTrainings = 0;
    let countFromClasses = 0;
    let countFromCampaigns = 0;

    // Formata e filtra eventos de `trainings`
    (trainingsRes.data || []).forEach((t) => {
      const extFromDesc = extractExternalCompanyFromDescription(t.description);
      const companyName =
        t.companies?.name ||
        t.external_company_name ||
        extFromDesc ||
        'Empresa não informada';
      const profileName = t.profiles?.name || '';
      const instructorText = (t.instructor || '').trim();
      const respDisplay =
        profileName && instructorText && !matchesTextTerm(profileName, instructorText) && !matchesTextTerm(instructorText, profileName)
          ? `${profileName} / ${instructorText}`
          : profileName || instructorText || 'Responsável não informado';
      const cleanedDesc = cleanTrainingDescription(t.description);

      if (hasCompanyFilter && !matchesAnyField([companyName, t.external_company_name, extFromDesc, t.title], company_name)) {
        return;
      }

      if (hasResponsibleFilter && !matchesAnyField([profileName, instructorText, cleanedDesc], responsible_name)) {
        return;
      }

      if (!matchesStatus(t.status || 'agendado', normalizedStatuses)) {
        return;
      }

      const dObj = parseDateString(t.date);
      const activityMeta = getActivityTypeMeta(resolveActivityType(t));
      countFromTrainings += 1;
      unifiedEvents.push({
        id: t.id,
        source: 'trainings',
        title: t.title || 'Agendamento / Treinamento',
        activity_type: activityMeta?.label || '',
        date: t.date || '',
        formatted_date: formatDateBR(t.date),
        day_of_week: dObj ? DAY_NAMES[dObj.getDay()] : '',
        time: t.time || 'Sem horário',
        status: t.status || 'agendado',
        company_name: companyName,
        responsible_name: respDisplay,
        participants: t.participants || 0,
        description: cleanedDesc
      });
    });

    // Formata e filtra eventos de `training_classes`
    if (!classesRes.error) {
      (classesRes.data || []).forEach((tc) => {
        const people = extractClassPeopleNames(tc);
        const respDisplay = people.length > 0 ? people.join(' / ') : 'Instrutor não informado';
        const companyName = tc.company || 'Turma Aberta / Interna';

        if (hasCompanyFilter && !matchesAnyField([companyName, tc.name, tc.location], company_name)) {
          return;
        }

        if (hasResponsibleFilter && !matchesAnyField(people, responsible_name)) {
          return;
        }

        if (!matchesStatus(tc.status || 'Aberta', normalizedStatuses)) {
          return;
        }

        const dObj = parseDateString(tc.start_date);
        countFromClasses += 1;
        unifiedEvents.push({
          id: tc.id,
          source: 'training_classes',
          title: `Turma: ${tc.course_name || tc.name || 'Treinamento'}`,
          date: tc.start_date || '',
          formatted_date: formatDateBR(tc.start_date),
          day_of_week: dObj ? DAY_NAMES[dObj.getDay()] : '',
          time: tc.duration || 'Conforme turma',
          status: tc.status || 'Aberta',
          company_name: companyName,
          responsible_name: respDisplay,
          location: tc.location || '',
          description: tc.name && tc.course_name && tc.name !== tc.course_name ? tc.name : ''
        });
      });
    }

    // Formata e filtra eventos de `ipa_campaigns`
    if (!campaignsRes.error) {
      (campaignsRes.data || []).forEach((c) => {
        const companyName = c.company || 'Empresa IPA';
        const notes = c.notes || '';
        const location = c.location || '';

        if (hasCompanyFilter && !matchesAnyField([companyName, location, notes], company_name)) {
          return;
        }

        // Quando o usuário filtra por um responsável específico, só inclui campanha se citar essa pessoa
        if (hasResponsibleFilter && !matchesAnyField([notes, location, companyName, c.responsible_name, c.instructor], responsible_name)) {
          return;
        }

        const derivedStatus =
          c.scanned && c.insertedSOC && c.kitReady ? 'concluido' : 'agendado';

        if (!matchesStatus(derivedStatus, normalizedStatuses)) {
          return;
        }

        const dObj = parseDateString(c.date);
        countFromCampaigns += 1;
        unifiedEvents.push({
          id: c.id,
          source: 'ipa_campaigns',
          title: `Campanha / Ação IPA: ${c.eventType || 'Geral'}`,
          date: c.date || '',
          formatted_date: formatDateBR(c.date),
          day_of_week: dObj ? DAY_NAMES[dObj.getDay()] : '',
          time: 'Dia todo',
          status: derivedStatus,
          company_name: companyName,
          responsible_name: 'Equipe de Ações de Saúde (IPA)',
          location,
          description: notes
        });
      });
    }

    // Ordenação cronológica ascendente determinística
    unifiedEvents.sort((a, b) => {
      const cmpDate = (a.date || '').localeCompare(b.date || '');
      if (cmpDate !== 0) return cmpDate;
      const cmpTime = (a.time || '').localeCompare(b.time || '');
      if (cmpTime !== 0) return cmpTime;
      return (a.company_name || '').localeCompare(b.company_name || '');
    });

    const totalFoundBeforeLimit = unifiedEvents.length;
    const numericLimit = Number(limit);
    const finalEvents =
      Number.isFinite(numericLimit) && numericLimit > 0
        ? unifiedEvents.slice(0, numericLimit)
        : unifiedEvents;

    let countAgendados = 0;
    let countConcluidos = 0;
    let countAdiados = 0;
    let countNaoFeitos = 0;
    let countOutros = 0;

    finalEvents.forEach((e) => {
      const s = normalizeSearchText(e.status || '');
      if (s === 'agendado' || s === 'aberta' || s === 'em andamento') countAgendados += 1;
      else if (s === 'concluido' || s === 'concluida' || s === 'entregue' || s === 'feito') countConcluidos += 1;
      else if (s === 'adiado') countAdiados += 1;
      else if (s === 'nao_feito' || s === 'nao feito' || s === 'cancelado') countNaoFeitos += 1;
      else countOutros += 1;
    });

    return {
      success: true,
      dataset_type: 'agenda',
      reference_today: todayStr,
      query_period: {
        period: effectivePeriod,
        date_from: fromDate || null,
        date_to: toDate || null,
        company_name: company_name || null,
        responsible_name: responsible_name || null,
        status
      },
      total_found: totalFoundBeforeLimit,
      returned_count: finalEvents.length,
      truncated_by_limit: finalEvents.length < totalFoundBeforeLimit,
      by_source: {
        trainings: countFromTrainings,
        training_classes: countFromClasses,
        ipa_campaigns: countFromCampaigns
      },
      summary: {
        total: finalEvents.length,
        agendados: countAgendados,
        concluidos: countConcluidos,
        adiados: countAdiados,
        nao_feitos: countNaoFeitos,
        outros: countOutros
      },
      events: finalEvents
    };
  } catch (error) {
    return {
      success: false,
      error: sanitizeErrorMessage(error, 'Não foi possível consultar a agenda no momento.'),
      total_found: 0,
      events: []
    };
  }
};

/**
 * Varredura completa e fidedigna de TODOS os registros vinculados a uma pessoa
 * (instrutor, técnico responsável, supervisor, coordenador) em todas as tabelas do sistema.
 */
export const searchPersonRecords = async ({
  person_name,
  period = 'all',
  date_from,
  date_to,
  month,
  year,
  status = 'all'
} = {}) => {
  try {
    const cleanPerson = String(person_name || '').trim();
    if (!cleanPerson) {
      return {
        success: false,
        error: 'Informe o nome da pessoa para buscar os registros.'
      };
    }

    const [profilesRes, agendaRes, deliverablesRes, companiesRes, groupsRes] = await Promise.all([
      fetchAllRows(() => supabase.from('profiles').select('id, name, role').order('name', { ascending: true })),
      getAgendaData({
        period,
        date_from,
        date_to,
        month,
        year,
        responsible_name: cleanPerson,
        status,
        include_campaigns: true,
        include_training_classes: true,
        limit: null
      }),
      fetchAllRows(() =>
        supabase
          .from('deliverables')
          .select('id, title, type, status, due_date, validity_date, delivered_date, company_id, responsible_id, companies(id, name), profiles:responsible_id(id, name)')
          .order('due_date', { ascending: true })
      ),
      fetchAllRows(() => supabase.from('companies').select('*').order('name', { ascending: true })),
      fetchAllRows(() => supabase.from('groups').select('*').order('name', { ascending: true }))
    ]);

    const matchedProfiles = (profilesRes.data || []).filter((p) => matchesTextTerm(p.name, cleanPerson));
    const matchedProfileIds = new Set(matchedProfiles.map((p) => p.id));

    const { fromDate, toDate } = resolveDateRange({ period, date_from, date_to, month, year });
    const normalizedStatuses = normalizeStatusFilter(status);

    // Entregáveis (laudos/programas) vinculados à pessoa
    const matchedDeliverables = (deliverablesRes.data || [])
      .filter((d) => {
        const respName = d.profiles?.name || '';
        const isMatch =
          (d.responsible_id && matchedProfileIds.has(d.responsible_id)) ||
          matchesTextTerm(respName, cleanPerson);
        if (!isMatch) return false;
        if (fromDate && d.due_date && d.due_date < fromDate) return false;
        if (toDate && d.due_date && d.due_date > toDate) return false;
        if (!matchesStatus(d.status || 'pendente', normalizedStatuses)) return false;
        return true;
      })
      .map((d) => ({
        id: d.id,
        title: d.title || d.type || 'Entregável',
        type: d.type || '',
        status: d.status || 'pendente',
        due_date: d.due_date || '',
        formatted_due_date: formatDateBR(d.due_date),
        validity_date: d.validity_date ? formatDateBR(d.validity_date) : '',
        company_name: d.companies?.name || 'Empresa não informada',
        responsible_name: d.profiles?.name || cleanPerson
      }));

    // Empresas (incluindo herança de grupo e JSON de contato) vinculadas à pessoa como técnico ou supervisor
    const enrichedCompanies = enrichCompaniesRows(companiesRes.data || [], groupsRes.data || []);
    const matchedCompanies = enrichedCompanies.filter((c) =>
      matchesAnyField([c.tecnico_responsavel, c.supervisor], cleanPerson)
    );

    const agendaEvents = agendaRes.success ? agendaRes.events : [];

    return {
      success: true,
      dataset_type: 'person_records',
      person_query: cleanPerson,
      matched_profiles: matchedProfiles.map((p) => ({ name: p.name, role: p.role || '' })),
      query_period: agendaRes.query_period,
      totals: {
        agenda_events: agendaEvents.length,
        trainings: agendaRes.by_source?.trainings || 0,
        training_classes: agendaRes.by_source?.training_classes || 0,
        ipa_campaigns: agendaRes.by_source?.ipa_campaigns || 0,
        deliverables: matchedDeliverables.length,
        companies_assigned: matchedCompanies.length,
        grand_total: agendaEvents.length + matchedDeliverables.length + matchedCompanies.length
      },
      agenda_summary: agendaRes.summary || null,
      events: agendaEvents,
      deliverables: matchedDeliverables,
      companies: matchedCompanies
    };
  } catch (error) {
    return {
      success: false,
      error: sanitizeErrorMessage(error, 'Não foi possível buscar os registros dessa pessoa no momento.')
    };
  }
};

/**
 * Função executada pela IA para consultar ou alterar o banco de dados Supabase.
 */
export const executeDBAction = async (table, action, data = null, filters = null) => {
  try {
    const isWriteAction = action === 'insert' || action === 'update' || action === 'delete';
    if (isWriteAction) {
      if (!ALLOWED_WRITE_TABLES.has(table)) {
        throw createSafeError('Operação não permitida.');
      }
    } else if (!ALLOWED_READ_TABLES.has(table)) {
      throw createSafeError('Acesso não autorizado.');
    }

    console.log(`[EcoIA DB Agent] Executando: ${action} na tabela ${table}`);

    switch (action) {
      case 'select': {
        const f = filters && typeof filters === 'object' ? filters : {};
        const dateColumn =
          table === 'deliverables'
            ? 'due_date'
            : table === 'training_classes'
              ? 'start_date'
              : table === 'contracts'
                ? 'start_date'
                : 'date';

        const { fromDate, toDate } = resolveDateRange({
          period: f.period || 'all',
          date_from: f.date_from || f.start_date || f.gte_date,
          date_to: f.date_to || f.end_date || f.lte_date,
          month: f.month,
          year: f.year
        });

        const selectClause =
          table === 'trainings'
            ? '*, companies(id, name, cnpj), profiles:responsible_id(id, name)'
            : ['deliverables', 'contracts'].includes(table)
              ? '*, companies(id, name, cnpj), profiles:responsible_id(id, name)'
              : '*';

        const SPECIAL_FILTER_KEYS = new Set([
          'period', 'date_from', 'date_to', 'start_date', 'end_date', 'gte_date', 'lte_date',
          'month', 'year', 'company_name', 'company', 'responsible_name', 'responsavel',
          'instructor', 'supervisor', 'tecnico_responsavel', 'status', 'search', 'query', 'q',
          'name', 'title', 'limit', 'orderBy'
        ]);

        const buildSelectQuery = () => {
          let q = supabase.from(table).select(selectClause);

          if (['trainings', 'ipa_campaigns', 'deliverables', 'training_classes', 'contracts', 'ipa_partners'].includes(table)) {
            if (fromDate) q = q.gte(dateColumn, fromDate);
            if (toDate) q = q.lte(dateColumn, toDate);
          }

          Object.entries(f).forEach(([key, value]) => {
            if (value === undefined || value === null || value === '') return;
            if (SPECIAL_FILTER_KEYS.has(key)) return;
            q = q.eq(key, value);
          });

          if (f.orderBy && typeof f.orderBy === 'object' && f.orderBy.column) {
            q = q.order(f.orderBy.column, { ascending: f.orderBy.ascending !== false });
          } else if (['trainings', 'ipa_campaigns', 'ipa_partners'].includes(table)) {
            q = q.order('date', { ascending: true });
          } else if (table === 'deliverables') {
            q = q.order('due_date', { ascending: true });
          } else if (table === 'training_classes') {
            q = q.order('start_date', { ascending: true });
          } else if (['companies', 'groups', 'profiles', 'inventory'].includes(table)) {
            q = q.order('name', { ascending: true });
          }

          return q;
        };

        const [{ data: rows, error }, groupsRes] = await Promise.all([
          fetchAllRows(buildSelectQuery),
          table === 'companies'
            ? fetchAllRows(() => supabase.from('groups').select('*'))
            : Promise.resolve({ data: [], error: null })
        ]);

        if (error) {
          throw createSafeError('Não foi possível concluir a consulta solicitada.');
        }

        let processed = rows || [];

        // Enriquecimento semântico por tabela
        if (table === 'companies') {
          processed = enrichCompaniesRows(processed, groupsRes.data || []);
        } else if (table === 'trainings') {
          processed = processed.map((item) => {
            const extFromDesc = extractExternalCompanyFromDescription(item.description);
            const companyName =
              item.companies?.name || item.external_company_name || extFromDesc || 'Empresa não informada';
            const respName =
              item.profiles?.name || (item.instructor && item.instructor.trim()) || 'Responsável não informado';
            const activityMeta = getActivityTypeMeta(resolveActivityType(item));
            return {
              id: item.id,
              title: item.title || 'Agendamento / Treinamento',
              activity_type: activityMeta?.label || '',
              date: item.date || '',
              formatted_date: formatDateBR(item.date),
              time: item.time || 'Sem horário',
              status: item.status || 'agendado',
              company_name: companyName,
              responsible_name: respName,
              instructor: item.instructor || '',
              participants: item.participants || 0,
              description: cleanTrainingDescription(item.description)
            };
          });
        } else if (table === 'deliverables') {
          processed = processed.map((item) => ({
            id: item.id,
            title: item.title || item.type || 'Entregável',
            type: item.type || '',
            status: item.status || 'pendente',
            due_date: item.due_date || '',
            formatted_due_date: formatDateBR(item.due_date),
            validity_date: item.validity_date ? formatDateBR(item.validity_date) : '',
            delivered_date: item.delivered_date ? formatDateBR(item.delivered_date) : '',
            company_name: item.companies?.name || 'Empresa não informada',
            responsible_name: item.profiles?.name || 'Responsável não informado',
            description: item.description || ''
          }));
        } else if (table === 'contracts') {
          processed = processed.map((item) => ({
            id: item.id,
            contract_number: item.contract_number || '',
            description: item.description || '',
            start_date: formatDateBR(item.start_date),
            end_date: formatDateBR(item.end_date),
            status: item.status || '',
            value: item.value ?? null,
            company_name: item.companies?.name || 'Empresa não informada',
            responsible_name: item.profiles?.name || ''
          }));
        } else if (table === 'training_classes') {
          processed = processed.map((tc) => ({
            id: tc.id,
            name: tc.name || '',
            course_name: tc.course_name || '',
            start_date: tc.start_date || '',
            formatted_date: formatDateBR(tc.start_date),
            duration: tc.duration || '',
            location: tc.location || '',
            company_name: tc.company || 'Turma Aberta / Interna',
            responsible_name: extractClassPeopleNames(tc).join(' / ') || 'Instrutor não informado',
            status: tc.status || 'Aberta'
          }));
        }

        // Filtros insensíveis a acento em memória para máxima precisão
        const companyFilter = f.company_name || f.company;
        const respFilter = f.responsible_name || f.responsavel || f.instructor;
        const supervisorFilter = f.supervisor;
        const techFilter = f.tecnico_responsavel;
        const statusFilter = normalizeStatusFilter(f.status);
        const nameFilter = f.name || f.title;
        const genericSearch = f.search || f.query || f.q;

        processed = processed.filter((item) => {
          if (companyFilter) {
            const match = matchesAnyField(
              [item.company_name, item.company, item.name, item.external_company_name],
              companyFilter
            );
            if (!match) return false;
          }
          if (respFilter) {
            const match = matchesAnyField(
              [item.responsible_name, item.instructor, item.tecnico_responsavel, item.supervisor, item.notes, item.description],
              respFilter
            );
            if (!match) return false;
          }
          if (supervisorFilter && !matchesTextTerm(item.supervisor, supervisorFilter)) {
            return false;
          }
          if (techFilter && !matchesTextTerm(item.tecnico_responsavel, techFilter)) {
            return false;
          }
          if (statusFilter && !matchesStatus(item.status, statusFilter)) {
            return false;
          }
          if (nameFilter && !matchesAnyField([item.name, item.title, item.course_name], nameFilter)) {
            return false;
          }
          if (genericSearch) {
            const searchableValues = Object.values(item).filter((v) => typeof v === 'string' || typeof v === 'number');
            if (!matchesAnyField(searchableValues, genericSearch)) return false;
          }
          return true;
        });

        const totalFound = processed.length;
        const numericLimit = Number(f.limit);
        const finalRows =
          Number.isFinite(numericLimit) && numericLimit > 0
            ? processed.slice(0, numericLimit)
            : processed;

        return {
          success: true,
          dataset_type: 'table_select',
          table,
          message: 'Consulta executada com sucesso.',
          total_found: totalFound,
          count: finalRows.length,
          truncated_by_limit: finalRows.length < totalFound,
          data: finalRows
        };
      }

      case 'insert': {
        if (!data) throw new Error('Dados não fornecidos para inserção.');

        const insertData = { ...data };
        if (table === 'trainings' && !insertData.company_id && insertData.company_name) {
          const { data: comps } = await supabase.from('companies').select('id, name');
          const matchedComp = (comps || []).find((c) => matchesTextTerm(c.name, insertData.company_name));
          if (matchedComp) {
            insertData.company_id = matchedComp.id;
          } else {
            insertData.is_external = true;
            insertData.external_company_name = insertData.company_name;
          }
          delete insertData.company_name;
        }

        if (table === 'trainings' && !insertData.responsible_id && insertData.responsible_name) {
          const { data: profs } = await supabase.from('profiles').select('id, name');
          const matchedProf = (profs || []).find((p) => matchesTextTerm(p.name, insertData.responsible_name));
          if (matchedProf) {
            insertData.responsible_id = matchedProf.id;
          } else if (!insertData.instructor) {
            insertData.instructor = insertData.responsible_name;
          }
          delete insertData.responsible_name;
        }

        const response = await supabase.from(table).insert(insertData).select();
        if (response.error) throw createSafeError('Não foi possível concluir a inserção solicitada.');
        invalidateStorageCache();

        return {
          success: true,
          message: 'Registro inserido com sucesso.',
          count: Array.isArray(response.data) ? response.data.length : undefined,
          data: response.data
        };
      }

      case 'update': {
        if (!data) throw new Error('Dados não fornecidos para atualização.');
        if (!filters || Object.keys(filters).length === 0) {
          throw new Error('Filtros não fornecidos para atualização (perigo de update sem where).');
        }

        const updateData = { ...data };
        if (table === 'trainings' && updateData.company_name && !updateData.company_id) {
          const { data: comps } = await supabase.from('companies').select('id, name');
          const matchedComp = (comps || []).find((c) => matchesTextTerm(c.name, updateData.company_name));
          if (matchedComp) {
            updateData.company_id = matchedComp.id;
          }
          delete updateData.company_name;
        }

        let query = supabase.from(table).update(updateData);
        Object.entries(filters).forEach(([key, value]) => {
          query = query.eq(key, value);
        });
        const response = await query.select();
        if (response.error) throw createSafeError('Não foi possível concluir a atualização solicitada.');
        invalidateStorageCache();

        return {
          success: true,
          message: 'Registro atualizado com sucesso.',
          count: Array.isArray(response.data) ? response.data.length : undefined,
          data: response.data
        };
      }

      case 'delete': {
        if (!filters || Object.keys(filters).length === 0) {
          throw new Error('Filtros não fornecidos para deleção (perigo de delete sem where).');
        }

        let query = supabase.from(table).delete();
        Object.entries(filters).forEach(([key, value]) => {
          query = query.eq(key, value);
        });
        const response = await query.select();
        if (response.error) throw createSafeError('Não foi possível concluir a exclusão solicitada.');
        invalidateStorageCache();

        return {
          success: true,
          message: 'Registro excluído com sucesso.',
          count: Array.isArray(response.data) ? response.data.length : undefined,
          data: response.data
        };
      }

      default:
        throw new Error(`Ação não suportada: ${action}`);
    }
  } catch (error) {
    return {
      success: false,
      error: sanitizeErrorMessage(error, 'Não foi possível concluir a operação solicitada.')
    };
  }
};
