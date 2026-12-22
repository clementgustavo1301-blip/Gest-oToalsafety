// Serviço de consulta de Exames Realizados via API do SGG para o Relatório para Empresas.
// Prioriza `/api/portal?acao=sgg&tipo=exames` (usa cache no Supabase `portal_cache` e evita limite 60 req/min)
// com fallback automático para `/api/sgg?sgg_recurso=exames-realizados` caso necessário.
import { supabase } from '../lib/supabase';

const sessionExamsCache = new Map(); // chave: `${companyId}|${mes}` -> { items, warning }
const sessionSggIdsCache = new Map(); // chave: cnpjDigits -> string[]

const onlyDigits = (v) => String(v ?? '').replace(/\D/g, '');
const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
const safeDate = (v) => (/^\d{4}-\d{2}-\d{2}/.test(txt(v)) && !txt(v).startsWith('0000') ? txt(v).slice(0, 10) : '');
const formatCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function monthBounds(mes) {
  const [y, m] = mes.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(last).padStart(2, '0')}` };
}

function mapRawSggExam(x) {
  return {
    id: txt(x.id_exames_lancados),
    idSgg: txt(x.id_empresa),
    func: txt(x.id_funcionario),
    nome: txt(x.nome_funcionario),
    data: safeDate(x.data_exames_lancados),
    tipo: txt(x.tipo_exame),
    exame: txt(x.exame),
    codigo: txt(x.codigo_exame),
    clinico: txt(x.codigo_exame) === '0',
    apto: txt(x.resultado_atestado),
  };
}

async function getAccessToken() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Faça login novamente.');
  return token;
}

async function sggDirectList(recurso, params, token, signal) {
  const out = [];
  for (let pagina = 0; pagina < 50; pagina++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (pagina > 0) await sleep(1050);

    const u = new URL('/api/sgg', window.location.origin);
    u.searchParams.set('sgg_recurso', recurso);
    u.searchParams.set('paginador[pagina]', String(pagina));
    u.searchParams.set('paginador[tamanho]', '100');
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
    });

    const resp = await fetch(u.pathname + u.search, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });

    if (resp.status === 429) {
      await sleep(5000);
      pagina -= 1;
      continue;
    }

    const text = (await resp.text()).replace(/^\uFEFF/, '');
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }

    const code = body?.statusCode ?? body?.erro;
    if (code === 'D001') return out;
    if (!resp.ok || !body || (code && code !== 'D000')) {
      throw new Error(body?.msg || body?.statusMsg || `Erro HTTP ${resp.status} no SGG`);
    }

    const res = body.resultado;
    if (Array.isArray(res)) out.push(...res);
    else if (res) out.push(res);
    if (!body.temProximaPagina) return out;
  }
  return out;
}

async function fetchViaDirectSgg(company, mes, token, signal) {
  const cnpjDigits = onlyDigits(company.cnpj);
  if (cnpjDigits.length !== 14) return { items: [], fromCache: true };

  let idList = sessionSggIdsCache.get(cnpjDigits);
  if (!idList) {
    const empresas = await sggDirectList('empresa', { cnpj_cpf: formatCnpj(cnpjDigits) }, token, signal);
    idList = empresas
      .filter((x) => onlyDigits(x.CNPJ) === cnpjDigits && txt(x.id_empresa))
      .map((x) => txt(x.id_empresa));
    sessionSggIdsCache.set(cnpjDigits, idList);
  }

  const { de, ate } = monthBounds(mes);
  const items = [];
  for (const idSgg of idList) {
    const raw = await sggDirectList(
      'exames-realizados',
      { empresa: idSgg, dataExame_aPartirDe: de, dataExame_ate: ate },
      token,
      signal
    );
    items.push(...raw.map(mapRawSggExam).filter((x) => x.idSgg === idSgg));
  }
  return { items, fromCache: false };
}

async function fetchMonthViaPortalOrFallback(company, mes, token, signal) {
  const u = new URL('/api/portal', window.location.origin);
  u.searchParams.set('acao', 'sgg');
  u.searchParams.set('tipo', 'exames');
  u.searchParams.set('empresa', String(company.id));
  u.searchParams.set('mes', mes);
  u.searchParams.set('previa', `empresa:${company.id}`);

  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const resp = await fetch(u.pathname + u.search, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });

    let body = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }

    if (resp.status === 429) {
      await sleep(4000 * (attempt + 1));
      continue;
    }

    if (resp.ok && body?.ok) {
      return { items: Array.isArray(body.itens) ? body.itens : [], fromCache: Boolean(body.cache) };
    }

    // Se o portal estiver sem PORTAL_SESSAO_SEGREDO ou mês fora da janela de -24/+12 meses, usa /api/sgg direto
    const shouldFallback =
      resp.status === 400 ||
      (resp.status === 500 && /PORTAL_SESSAO_SEGREDO/i.test(String(body?.erro || '')));
    if (shouldFallback) {
      return fetchViaDirectSgg(company, mes, token, signal);
    }

    if (resp.status === 409) {
      return {
        items: [],
        fromCache: true,
        warning: body?.erro || 'CNPJ duplicado em outro cliente — consulta SGG bloqueada por segurança.',
      };
    }

    if (resp.status === 401 || resp.status === 403) {
      throw new Error(body?.erro || 'Sem permissão para consultar a API do SGG.');
    }

    if (attempt < 2 && resp.status >= 502) {
      await sleep(3000 * (attempt + 1));
      continue;
    }

    return {
      items: [],
      fromCache: false,
      warning: body?.erro || `Falha ao consultar SGG (HTTP ${resp.status}).`,
    };
  }

  return {
    items: [],
    fromCache: false,
    warning: 'Limite temporário de consultas no SGG. Tente novamente em instantes.',
  };
}

export function clearSggExamsReportCache() {
  sessionExamsCache.clear();
  sessionSggIdsCache.clear();
}

/**
 * Busca exames realizados na API do SGG para uma lista de empresas e competências (YYYY-MM),
 * filtrando exatamente para o intervalo [rangeStart, rangeEnd].
 */
export async function fetchSggExamsForReport({
  companies = [],
  competencias = [],
  rangeStart = '',
  rangeEnd = '',
  forceRefresh = false,
  onProgress = null,
  signal = undefined,
}) {
  const validCompanies = (companies || []).filter((c) => c?.id);
  const validMonths = [...new Set((competencias || []).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort();

  if (validCompanies.length === 0 || validMonths.length === 0) {
    return { items: [], warnings: [], queriedCompanies: 0, fromCacheCount: 0, liveFetchCount: 0 };
  }

  const token = await getAccessToken();

  const tasks = [];
  const warnings = [];
  const skippedNoCnpj = [];

  validCompanies.forEach((comp) => {
    const digits = onlyDigits(comp.cnpj);
    if (digits.length !== 14) {
      skippedNoCnpj.push(comp.name || 'Empresa');
      return;
    }
    validMonths.forEach((mes) => {
      tasks.push({ comp, mes });
    });
  });

  if (skippedNoCnpj.length > 0 && validCompanies.length <= 5) {
    warnings.push({
      companyId: null,
      companyName: skippedNoCnpj.join(', '),
      message: `CNPJ incompleto ou não informado (${skippedNoCnpj.join(', ')}) — não foi possível consultar no SGG.`,
    });
  }

  const allItems = [];
  const seenKeys = new Set();
  const warnedCompanyMsg = new Set();
  let fromCacheCount = 0;
  let liveFetchCount = 0;

  for (let idx = 0; idx < tasks.length; idx++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const { comp, mes } = tasks[idx];
    const cacheKey = `${comp.id}|${mes}`;

    let result;
    if (!forceRefresh && sessionExamsCache.has(cacheKey)) {
      result = { ...sessionExamsCache.get(cacheKey), fromCache: true };
    } else {
      if (typeof onProgress === 'function') {
        onProgress({
          done: idx,
          total: tasks.length,
          companyName: comp.name || 'Empresa',
          mes,
          fromCache: false,
        });
      }
      result = await fetchMonthViaPortalOrFallback(comp, mes, token, signal);
      sessionExamsCache.set(cacheKey, { items: result.items || [], warning: result.warning || null });
      if (!result.fromCache && idx < tasks.length - 1) {
        await sleep(150);
      }
    }

    if (result.fromCache) fromCacheCount += 1;
    else liveFetchCount += 1;

    if (result.warning) {
      const wKey = `${comp.id}|${result.warning}`;
      if (!warnedCompanyMsg.has(wKey)) {
        warnedCompanyMsg.add(wKey);
        warnings.push({
          companyId: comp.id,
          companyName: comp.name || 'Empresa',
          message: result.warning,
        });
      }
    }

    (result.items || []).forEach((item) => {
      const itemDate = safeDate(item.data);
      if (!itemDate) return;
      if (rangeStart && itemDate < rangeStart) return;
      if (rangeEnd && itemDate > rangeEnd) return;

      const dedupeKey = item.id
        ? `${comp.id}|${item.id}`
        : `${comp.id}|${itemDate}|${item.func || item.nome}|${item.codigo || item.exame}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

      allItems.push({
        id: item.id || dedupeKey,
        companyId: comp.id,
        companyName: comp.name || 'N/A',
        idSgg: item.idSgg || '',
        func: item.func || '',
        nome: item.nome || '',
        data: itemDate,
        tipo: item.tipo || '',
        exame: item.exame || (item.clinico ? 'Clínico' : 'Exame'),
        codigo: item.codigo || '',
        clinico: Boolean(item.clinico || String(item.codigo || '') === '0'),
        apto: item.apto || '',
      });
    });

    if (typeof onProgress === 'function') {
      onProgress({
        done: idx + 1,
        total: tasks.length,
        companyName: comp.name || 'Empresa',
        mes,
        fromCache: result.fromCache,
      });
    }
  }

  return {
    items: allItems,
    warnings,
    queriedCompanies: validCompanies.length - skippedNoCnpj.length,
    fromCacheCount,
    liveFetchCount,
  };
}
