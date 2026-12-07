// Portal do cliente (docs/portal-cliente.md). O cliente entra com e-mail e senha do acesso (portal_acessos) e recebe
// um cookie de sessão; tudo o que ele vê passa por aqui, filtrado pelo grupo/empresa do acesso.
//
//   POST /api/portal?acao=entrar   { email, senha }
//   POST /api/portal?acao=sair
//   GET  /api/portal?acao=dados
//   GET  /api/portal?acao=sgg&tipo=empresa|exames|proximos|agenda|funcionarios&empresa=<id>&mes=AAAA-MM
//
// Prévia da equipe: com Authorization: Bearer <token do Supabase> (mesmo acesso da Integração) e
// &previa=grupo:<id> ou &previa=empresa:<id>, mostra o que aquele cliente vê (e já aquece o cache).
// Variáveis: PORTAL_SESSAO_SEGREDO, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, SGG_API_KEY.
import { conferirAcesso } from './sgg.js';
import {
  BLOQUEIO_MIN, carregarDados, carregarEscopo, conferirSenha, consultarSgg, cookieApagar, cookieDe, cookieSessao,
  criarSessao, empresasDoAcesso, ErroSgg, gastarTempo, lerSessao, MAX_FALHAS, normalizarEmail, resposta, supabasePortal, TIPOS,
} from './_portal.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERRO_LOGIN = 'E-mail ou senha incorretos';

/** Meses que o portal consulta: até 24 para trás e 12 para a frente. */
function mesValido(mes, agora = new Date()) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? '')) return false;
  const [a, m] = mes.split('-').map(Number);
  const dif = (a - agora.getFullYear()) * 12 + (m - 1 - agora.getMonth());
  return dif >= -24 && dif <= 12;
}

function config(env = process.env) {
  const sb = supabasePortal(env);
  if (!sb) return { erro: resposta(500, { ok: false, erro: 'Portal sem configuração do Supabase no servidor' }) };
  if (!env.PORTAL_SESSAO_SEGREDO || env.PORTAL_SESSAO_SEGREDO.length < 32) {
    return { erro: resposta(500, { ok: false, erro: 'Portal sem configuração: falta PORTAL_SESSAO_SEGREDO na Vercel' }) };
  }
  return { sb, segredo: env.PORTAL_SESSAO_SEGREDO };
}

/**
 * Quem está pedindo e o que pode ver. Cookie do cliente, ou prévia da equipe (Bearer + previa=).
 * Devolve { escopo } ou { erro: Response }.
 */
export async function obterEscopo(request, sb, segredo, url) {
  const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const previa = url.searchParams.get('previa') || '';
  if (bearer && previa) {
    const negado = await conferirAcesso(bearer);
    if (negado) return { erro: resposta(negado[0], { ok: false, erro: negado[2] }) };
    const [tipo, id] = previa.split(':');
    if (!['grupo', 'empresa'].includes(tipo) || !UUID.test(id ?? '')) return { erro: resposta(400, { ok: false, erro: 'Prévia inválida' }) };
    const escopo = await carregarEscopo(sb, { [tipo]: id });
    return escopo ? { escopo: { ...escopo, previa: true } } : { erro: resposta(404, { ok: false, erro: 'Grupo ou empresa não encontrado' }) };
  }

  const sessao = lerSessao(cookieDe(request), segredo);
  if (!sessao) return { erro: resposta(401, { ok: false, erro: 'Sessão expirada. Entre de novo.' }) };
  const { data: acesso, error } = await sb
    .from('portal_acessos')
    .select('id, group_id, company_id, restrito, ativo, sessao_versao')
    .eq('id', sessao.a)
    .maybeSingle();
  if (error) throw error;
  if (!acesso || !acesso.ativo || acesso.sessao_versao !== sessao.v) {
    return { erro: resposta(401, { ok: false, erro: 'Sessão expirada. Entre de novo.' }, { 'Set-Cookie': cookieApagar() }) };
  }
  // restrito: só as empresas escolhidas (nunca o grupo todo, nem com a lista vazia)
  const alvo = acesso.company_id
    ? { empresa: acesso.company_id }
    : acesso.restrito ? { grupo: acesso.group_id, so: await empresasDoAcesso(sb, acesso.id) } : { grupo: acesso.group_id };
  const escopo = await carregarEscopo(sb, alvo);
  if (!escopo) return { erro: resposta(404, { ok: false, erro: 'Cadastro do cliente não encontrado' }) };
  return { escopo };
}

/** Login: confere e grava o cookie. Erro genérico para e-mail inexistente e senha errada. */
export async function entrar(request, sb, segredo, agora = Date.now()) {
  let corpo;
  try {
    corpo = await request.json();
  } catch {
    return resposta(400, { ok: false, erro: 'JSON inválido' });
  }
  const email = normalizarEmail(corpo?.email);
  const senha = String(corpo?.senha ?? '');
  if (!email || !senha) return resposta(400, { ok: false, erro: 'Informe e-mail e senha' });

  const { data: acesso, error } = await sb
    .from('portal_acessos')
    .select('id, senha_hash, ativo, sessao_versao, falhas, bloqueado_ate')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  if (!acesso) {
    await gastarTempo(senha);
    return resposta(401, { ok: false, erro: ERRO_LOGIN });
  }
  if (acesso.bloqueado_ate && new Date(acesso.bloqueado_ate).getTime() > agora) {
    const min = Math.ceil((new Date(acesso.bloqueado_ate).getTime() - agora) / 60_000);
    return resposta(429, { ok: false, erro: `Muitas tentativas erradas. Tente de novo em ${min} min.` });
  }
  if (!(await conferirSenha(senha, acesso.senha_hash))) {
    const falhas = (acesso.falhas || 0) + 1;
    const bloquear = falhas >= MAX_FALHAS;
    await sb
      .from('portal_acessos')
      .update(bloquear ? { falhas: 0, bloqueado_ate: new Date(agora + BLOQUEIO_MIN * 60_000).toISOString() } : { falhas })
      .eq('id', acesso.id);
    return resposta(401, { ok: false, erro: bloquear ? `Muitas tentativas erradas. Tente de novo em ${BLOQUEIO_MIN} min.` : ERRO_LOGIN });
  }
  if (!acesso.ativo) return resposta(403, { ok: false, erro: 'Acesso desativado. Fale com a Ecosafety.' });

  await sb
    .from('portal_acessos')
    .update({ falhas: 0, bloqueado_ate: null, ultimo_acesso: new Date(agora).toISOString() })
    .eq('id', acesso.id);
  return resposta(200, { ok: true }, { 'Set-Cookie': cookieSessao(criarSessao(acesso, segredo, agora)) });
}

export async function POST(request) {
  const url = new URL(request.url);
  const acao = url.searchParams.get('acao');
  if (acao === 'sair') return resposta(200, { ok: true }, { 'Set-Cookie': cookieApagar() });
  if (acao !== 'entrar') return resposta(400, { ok: false, erro: 'Ação inválida' });
  const c = config();
  if (c.erro) return c.erro;
  try {
    return await entrar(request, c.sb, c.segredo);
  } catch (e) {
    console.error('portal entrar:', e?.message);
    return resposta(500, { ok: false, erro: 'Falha ao entrar. Tente de novo.' });
  }
}

export async function GET(request) {
  const url = new URL(request.url);
  const acao = url.searchParams.get('acao');
  if (acao !== 'dados' && acao !== 'sgg') return resposta(400, { ok: false, erro: 'Ação inválida' });
  const c = config();
  if (c.erro) return c.erro;
  try {
    const { escopo, erro } = await obterEscopo(request, c.sb, c.segredo, url);
    if (erro) return erro;

    if (acao === 'dados') {
      const { programas, eventos } = await carregarDados(c.sb, escopo);
      return resposta(200, { ok: true, cliente: escopo.cliente, previa: !!escopo.previa, grupos: escopo.grupos, empresas: escopo.empresas, programas, eventos, turmas: [] });
    }

    const tipo = url.searchParams.get('tipo') || '';
    const empresa = escopo.empresas.find((e) => e.id === url.searchParams.get('empresa'));
    const mes = url.searchParams.get('mes') || '';
    if (tipo !== 'empresa' && !Object.prototype.hasOwnProperty.call(TIPOS, tipo)) return resposta(400, { ok: false, erro: 'Tipo inválido' });
    // empresa fora do escopo = 404 (não revela se existe)
    if (!empresa) return resposta(404, { ok: false, erro: 'Empresa não encontrada' });
    if (tipo !== 'empresa' && !TIPOS[tipo].semMes && !mesValido(mes)) return resposta(400, { ok: false, erro: 'Mês inválido' });
    const r = await consultarSgg(c.sb, empresa, tipo, mes);
    return resposta(200, { ok: true, itens: r.itens, cache: r.doCache });
  } catch (e) {
    if (e instanceof ErroSgg) return resposta(e.status, { ok: false, erro: e.message, codigo: e.codigo });
    console.error('portal:', e?.message);
    return resposta(500, { ok: false, erro: 'Falha ao ler os dados. Tente de novo.' });
  }
}
