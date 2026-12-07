// Núcleo do Portal do cliente (docs/portal-cliente.md): senha, sessão, escopo do acesso e consultas ao SGG com cache.
// Usado por api/portal.js (cliente) e api/portal-acessos.js (equipe). O "_" na frente: a Vercel não publica como rota.
//
// O cliente não tem login do Supabase (as tabelas do sistema liberam tudo para qualquer autenticado): a sessão é um
// cookie assinado aqui, e todos os dados passam pela service role, filtrados pelo grupo/empresa do acesso.
import { createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const scrypt = promisify(scryptCb);

// ---------------------------------------------------------------- senha
const SCRYPT = { N: 16384, r: 8, p: 1 };
const TAM_RESUMO = 32;
// sem letras/números que se confundem (I, l, 1, O, 0)
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Senha nova para o cliente (12 caracteres, ~70 bits). */
export function gerarSenha(tamanho = 12) {
  let s = '';
  for (let i = 0; i < tamanho; i++) s += ALFABETO[randomInt(ALFABETO.length)];
  return s;
}

/** Resumo para guardar: scrypt$N$r$p$sal$resumo. A senha não é guardada. */
export async function resumirSenha(senha) {
  const sal = randomBytes(16);
  const resumo = await scrypt(String(senha), sal, TAM_RESUMO, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, sal.toString('base64url'), resumo.toString('base64url')].join('$');
}

/** Confere a senha com o resumo guardado (tempo constante). */
export async function conferirSenha(senha, guardado) {
  const partes = String(guardado || '').split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, N, r, p, sal, resumo] = partes;
  const esperado = Buffer.from(resumo, 'base64url');
  const obtido = await scrypt(String(senha ?? ''), Buffer.from(sal, 'base64url'), esperado.length, { N: +N, r: +r, p: +p });
  return obtido.length === esperado.length && timingSafeEqual(obtido, esperado);
}

// resumo de mentira: e-mail que não existe gasta o mesmo tempo que senha errada
let resumoFalso;
export async function gastarTempo(senha) {
  resumoFalso ??= await resumirSenha(gerarSenha());
  await conferirSenha(senha, resumoFalso);
}

export const normalizarEmail = (e) => String(e ?? '').trim().toLowerCase();
export const emailValido = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 200;

// ---------------------------------------------------------------- sessão (cookie assinado)
export const COOKIE = 'portal_sessao';
export const SESSAO_HORAS = 12;
export const MAX_FALHAS = 5;
export const BLOQUEIO_MIN = 15;

const assinar = (texto, segredo) => createHmac('sha256', segredo).update(texto).digest('base64url');

/** Token da sessão: acesso, versão da sessão (sobe ao resetar/desativar) e validade. */
export function criarSessao(acesso, segredo, agora = Date.now()) {
  const corpo = Buffer.from(
    JSON.stringify({ a: acesso.id, v: acesso.sessao_versao, e: Math.floor(agora / 1000) + SESSAO_HORAS * 3600 }),
  ).toString('base64url');
  return `${corpo}.${assinar(corpo, segredo)}`;
}

/** Lê o token. Devolve { a, v } ou null (assinatura errada, vencido ou malformado). */
export function lerSessao(token, segredo, agora = Date.now()) {
  if (!token || !segredo) return null;
  const [corpo, assinatura, sobra] = String(token).split('.');
  if (!corpo || !assinatura || sobra !== undefined) return null;
  const a = Buffer.from(assinatura);
  const b = Buffer.from(assinar(corpo, segredo));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
    if (!s?.a || !Number.isInteger(s.v) || !(s.e * 1000 > agora)) return null;
    return { a: String(s.a), v: s.v };
  } catch {
    return null;
  }
}

export function cookieDe(request, nome = COOKIE) {
  const linha = request.headers.get('cookie') || '';
  for (const parte of linha.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return '';
}

/** Set-Cookie da sessão: só para /api/portal, sem acesso pelo JavaScript da página. */
export const cookieSessao = (token) =>
  `${COOKIE}=${token}; Path=/api/portal; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSAO_HORAS * 3600}`;
export const cookieApagar = () => `${COOKIE}=; Path=/api/portal; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

// ---------------------------------------------------------------- banco
export function supabasePortal(env = process.env) {
  const url = env.VITE_SUPABASE_URL;
  const chave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) return null;
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const resposta = (status, corpo, extra = {}) =>
  Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store', ...extra } });

const soDigitos = (v) => String(v ?? '').replace(/\D/g, '');

/** Lê tudo de uma consulta, em páginas de 1000 (limite do Supabase). */
async function todas(consulta) {
  const out = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta().range(de, de + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/** Empresas escolhidas de um acesso restrito (portal_acesso_empresas). */
export async function empresasDoAcesso(sb, acessoId) {
  const { data, error } = await sb.from('portal_acesso_empresas').select('company_id').eq('acesso_id', acessoId);
  if (error) throw error;
  return (data || []).map((l) => l.company_id);
}

/**
 * Escopo de um acesso: o que ele pode ver. alvo = { grupo }, { grupo, so: [ids] } (só algumas empresas do grupo)
 * ou { empresa }. Com `so`, vale só o que estiver no grupo E na lista (lista vazia = nada).
 * Devolve { cliente, grupos, empresas } (empresas com CNPJ só em dígitos).
 */
export async function carregarEscopo(sb, alvo) {
  if (alvo.grupo) {
    const { data: g, error } = await sb.from('groups').select('id, name').eq('id', alvo.grupo).maybeSingle();
    if (error) throw error;
    if (!g) return null;
    const doGrupo = await todas(() => sb.from('companies').select('id, name, cnpj, group_id').eq('group_id', g.id).order('name'));
    const so = Array.isArray(alvo.so) ? new Set(alvo.so) : null;
    const emps = so ? doGrupo.filter((e) => so.has(e.id)) : doGrupo;
    return {
      cliente: { tipo: 'grupo', id: g.id, nome: g.name },
      grupos: [{ id: g.id, nome: g.name }],
      empresas: emps.map((e) => ({ id: e.id, grupo: e.group_id, nome: e.name, cnpj: soDigitos(e.cnpj) })),
    };
  }
  const { data: e, error } = await sb.from('companies').select('id, name, cnpj, group_id').eq('id', alvo.empresa).maybeSingle();
  if (error) throw error;
  if (!e) return null;
  return {
    cliente: { tipo: 'empresa', id: e.id, nome: e.name },
    grupos: [],
    empresas: [{ id: e.id, grupo: e.group_id, nome: e.name, cnpj: soDigitos(e.cnpj) }],
  };
}

const PROGRAMAS = new Set(['PGR', 'PGRTR', 'PCMSO', 'LTCAT', 'LI', 'LP', 'LTIP']);
const TIPO_NA_DESCRICAO = /\[ACTIVITY_TYPE:([^\]]+)\]/;

/** Programas (entregáveis) e eventos (treinamentos/visitas) das empresas do escopo. Só os campos que a tela usa. */
export async function carregarDados(sb, escopo) {
  const ids = escopo.empresas.map((e) => e.id);
  if (!ids.length) return { programas: [], eventos: [] };
  const [entregaveis, treinos] = await Promise.all([
    todas(() =>
      sb
        .from('deliverables')
        .select('id, company_id, title, status, validity_date, due_date, delivered_date, data_emissao, data_envio, ultima_revisao, file_name')
        .in('company_id', ids)
        .order('id'),
    ),
    // "*": activity_type é coluna recente (bancos antigos não têm); só os campos mapeados abaixo vão para a tela
    todas(() => sb.from('trainings').select('*').in('company_id', ids).order('id')),
  ]);
  const programas = entregaveis
    .map((d) => ({ ...d, titulo: String(d.title ?? '').trim().toUpperCase() }))
    .filter((d) => PROGRAMAS.has(d.titulo))
    .map((d) => ({
      id: d.id, empresa: d.company_id, titulo: d.titulo, status: d.status,
      validade: d.validity_date, vencimento: d.due_date, entregue: d.delivered_date,
      emissao: d.data_emissao, envio: d.data_envio, revisao: d.ultima_revisao, arquivo: !!d.file_name,
    }));
  const eventos = treinos
    .map((t) => ({
      id: t.id, empresa: t.company_id, titulo: t.title, data: t.date, hora: t.time, status: t.status,
      tipo: t.activity_type || String(t.description ?? '').match(TIPO_NA_DESCRICAO)?.[1] || null,
    }))
    .sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`));
  return { programas, eventos };
}

// ---------------------------------------------------------------- SGG (só GET)
export class ErroSgg extends Error {
  constructor(status, codigo, msg) {
    super(msg);
    this.status = status;
    this.codigo = codigo;
  }
}

const INTERVALO_MS = 1050;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET paginado no SGG. D001 = vazio. Limite excedido vira ErroSgg 429 (a tela espera e tenta de novo). */
export async function sggListar(recurso, params, env = process.env, buscar = fetch, esperar = dormir) {
  const chave = env.SGG_API_KEY;
  if (!chave) throw new ErroSgg(500, 'C500', 'SGG_API_KEY não configurada');
  const base = (env.SGG_BASE_URL || 'https://app.sgg.net.br/api/v3').replace(/\/+$/, '');
  const out = [];
  for (let pagina = 0; pagina < 50; pagina++) {
    if (pagina > 0) await esperar(INTERVALO_MS);
    const u = new URL(`${base}/${recurso}/`);
    u.searchParams.set('paginador[pagina]', String(pagina));
    u.searchParams.set('paginador[tamanho]', '100');
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
    const r = await buscar(u, { headers: { Authorization: 'Basic ' + Buffer.from(`${chave}:`).toString('base64') } });
    const texto = await r.text();
    let corpo;
    try {
      corpo = JSON.parse(texto);
    } catch {
      corpo = null;
    }
    const codigo = corpo?.statusCode ?? corpo?.erro;
    if (r.status === 429 || /limite/i.test(String(corpo?.statusMsg ?? corpo?.msg ?? ''))) {
      throw new ErroSgg(429, 'S429', 'Limite de consultas ao SGG: tentando de novo');
    }
    if (codigo === 'D001') return out;
    if (!r.ok || !corpo || (codigo && codigo !== 'D000')) {
      throw new ErroSgg(502, codigo || `H${r.status}`, `O SGG respondeu ${codigo || r.status}`);
    }
    const res = corpo.resultado;
    if (Array.isArray(res)) out.push(...res);
    else if (res) out.push(res);
    if (!corpo.temProximaPagina) return out;
  }
  return out;
}

const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
const data = (v) => (/^\d{4}-\d{2}-\d{2}/.test(txt(v)) && !txt(v).startsWith('0000') ? txt(v).slice(0, 10) : '');
const link = (v) => (/^https:\/\//i.test(txt(v)) ? txt(v) : '');
const formatarCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

/** Primeiro e último dia do mês 'AAAA-MM'. */
export function limitesMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

/**
 * O que o portal consulta no SGG. `params` monta a consulta (nada vem do navegador além do mês) e `mapear`
 * deixa só os campos que a tela mostra. Resultado de exame não vai: só se tem ASO (apto) e o link do ASO.
 */
export const TIPOS = {
  exames: {
    recurso: 'exames-realizados',
    params: (id, { de, ate }) => ({ empresa: id, dataExame_aPartirDe: de, dataExame_ate: ate }),
    mapear: (x) => paraExame(x),
  },
  proximos: {
    recurso: 'exames-realizados',
    params: (id, { de, ate }) => ({ empresa: id, data_proximo_exame_de: de, data_proximo_exame_ate: ate }),
    mapear: (x) => paraExame(x),
  },
  agenda: {
    recurso: 'agendamento',
    params: (id, { de, ate }) => ({ id_empresa: id, data_hora_agendamento_aPartirDe: `${de} 00:00:00`, data_hora_agendamento_ate: `${ate} 23:59:59` }),
    mapear: (x) => ({
      id: txt(x.id_agendamento), idSgg: txt(x.id_empresa), func: txt(x.id_funcionario), data: data(x.data_agendamento),
      hora: txt(x.hora_agendamento) === '99:99' ? '' : txt(x.hora_agendamento).slice(0, 5),
      agenda: txt(x.agenda), tipo: txt(x.tipo), situacao: txt(x.situacao),
    }),
  },
  funcionarios: {
    recurso: 'funcionario',
    semMes: true,
    params: (id) => ({ id_empresa: id }),
    mapear: (x) => ({
      id: txt(x.id_funcionario), idSgg: txt(x.id_empresa), nome: txt(x.nome), setor: txt(x.setor), cargo: txt(x.cargo),
      ativo: txt(x.situacao).toLowerCase() === 'ativo',
    }),
  },
};

function paraExame(x) {
  return {
    id: txt(x.id_exames_lancados), idSgg: txt(x.id_empresa), func: txt(x.id_funcionario), nome: txt(x.nome_funcionario),
    data: data(x.data_exames_lancados), tipo: txt(x.tipo_exame), exame: txt(x.exame), codigo: txt(x.codigo_exame),
    clinico: txt(x.codigo_exame) === '0', apto: txt(x.resultado_atestado), proximo: data(x.data_proximo_exame), link: link(x.link_aso),
  };
}

// ---------------------------------------------------------------- cache
const HORA = 3600_000;
/** Mês atual e anterior (e futuros): 6 h. Mais antigos: 7 dias. Sem mês (funcionários): 6 h. Cadastro da empresa: 7 dias. */
export function validadeCache(tipo, mes, agora = new Date()) {
  if (tipo === 'empresa') return 7 * 24 * HORA;
  if (!mes) return 6 * HORA;
  const anterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const chaveAnterior = `${anterior.getFullYear()}-${String(anterior.getMonth() + 1).padStart(2, '0')}`;
  return mes >= chaveAnterior ? 6 * HORA : 7 * 24 * HORA;
}

/** Lê do cache se ainda vale; senão busca, guarda e devolve. { dados, doCache }. */
export async function comCache(sb, chave, validadeMs, buscar, agora = Date.now()) {
  const { data: linha } = await sb.from('portal_cache').select('dados, atualizado_em').eq('chave', chave).maybeSingle();
  if (linha && agora - new Date(linha.atualizado_em).getTime() < validadeMs) return { dados: linha.dados, doCache: true };
  const dados = await buscar();
  const { error } = await sb.from('portal_cache').upsert({ chave, dados, atualizado_em: new Date(agora).toISOString() });
  if (error) console.error('portal_cache:', error.message);
  return { dados, doCache: false };
}

/** Cadastros do SGG com o CNPJ da empresa (confere o CNPJ devolvido: filtro errado devolve todas). */
export async function cadastrosSgg(sb, empresa, env, buscar) {
  if (empresa.cnpj.length !== 14) return { dados: [], doCache: true };
  return comCache(sb, `empresa|${empresa.cnpj}`, validadeCache('empresa'), async () =>
    (await sggListar('empresa', { cnpj_cpf: formatarCnpj(empresa.cnpj) }, env, buscar))
      // sem id_empresa a consulta iria sem filtro de empresa (o SGG devolve todas): descarta
      .filter((x) => soDigitos(x.CNPJ) === empresa.cnpj && txt(x.id_empresa))
      .map((x) => ({ idSgg: txt(x.id_empresa), nome: txt(x.nome) })),
  );
}

/**
 * O SGG é achado pelo CNPJ. Se o mesmo CNPJ estiver numa empresa de outro grupo (cadastro repetido ou digitado
 * errado), os exames de um cliente apareceriam para o outro: nesse caso o portal não consulta. Lista guardada 1 min.
 */
let cnpjsGuardados = null;
export async function cnpjEmOutroCliente(sb, empresa, agora = Date.now()) {
  if (!cnpjsGuardados || cnpjsGuardados.sb !== sb || agora - cnpjsGuardados.em > 60_000) {
    const emps = await todas(() => sb.from('companies').select('id, cnpj, group_id').order('id'));
    cnpjsGuardados = { sb, em: agora, emps: emps.map((e) => ({ id: e.id, dono: e.group_id ?? e.id, cnpj: soDigitos(e.cnpj) })) };
  }
  const dono = empresa.grupo ?? empresa.id;
  return cnpjsGuardados.emps.some((e) => e.id !== empresa.id && e.cnpj === empresa.cnpj && e.dono !== dono);
}

/**
 * Consulta de um tipo, para uma empresa do escopo e um mês. Junta todos os cadastros SGG da empresa e
 * descarta qualquer registro de outro cadastro. { itens, doCache }.
 */
export async function consultarSgg(sb, empresa, tipo, mes, env = process.env, buscar = fetch) {
  if (empresa.cnpj.length === 14 && (await cnpjEmOutroCliente(sb, empresa))) {
    throw new ErroSgg(409, 'P409', 'O CNPJ desta empresa também está no cadastro de outro cliente. Fale com a Ecosafety.');
  }
  const cad = await cadastrosSgg(sb, empresa, env, buscar);
  if (tipo === 'empresa') return { itens: cad.dados.map((c) => ({ ...c, empresa: empresa.id })), doCache: cad.doCache };
  const t = TIPOS[tipo];
  let doCache = cad.doCache;
  const itens = [];
  for (const { idSgg } of cad.dados) {
    if (!idSgg) continue;
    const r = await comCache(sb, `${tipo}|${idSgg}|${t.semMes ? '' : mes}`, validadeCache(tipo, t.semMes ? '' : mes), async () =>
      (await sggListar(t.recurso, t.params(idSgg, t.semMes ? {} : limitesMes(mes)), env, buscar)).map(t.mapear).filter((x) => x.idSgg === idSgg),
    );
    doCache &&= r.doCache;
    // o cache só tem o que passou pelo filtro, mas confere de novo (nunca manda registro de outro cadastro)
    itens.push(...r.dados.filter((x) => x.idSgg === idSgg));
  }
  return { itens, doCache };
}
