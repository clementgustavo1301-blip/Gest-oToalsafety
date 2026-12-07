// Acessos do Portal do cliente, pela equipe (docs/portal-cliente.md): na edição do grupo e da empresa.
//
//   GET  /api/portal-acessos?grupo=<id>   → { grupo, empresas, acessos }  (acessos do grupo e das empresas dele; sem senha)
//   GET  /api/portal-acessos?empresa=<id> → { empresa, grupo, acessosDoGrupo, acessos }
//   POST /api/portal-acessos  { acao: 'criar', grupo | empresa, email }   → { acesso, senha }  (senha só desta vez)
//   POST /api/portal-acessos  { acao: 'resetar', id }                       → { senha }          (senha só desta vez)
//   POST /api/portal-acessos  { acao: 'ativo', id, ativo }
//
// Segurança: token de login do Supabase (Authorization: Bearer) com vínculo aprovado em SST, Diretoria ou Admin
// (ou papel Admin / setor IPA) — o mesmo conferirAcesso da Integração SGG. A senha nunca é guardada nem listada:
// só o resumo (scrypt). Resetar ou desativar derruba as sessões abertas do acesso.
import { conferirAcesso } from './sgg.js';
import { emailValido, gerarSenha, normalizarEmail, resposta, resumirSenha, supabasePortal } from './_portal.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAMPOS = 'id, email, ativo, group_id, company_id, ultimo_acesso, senha_gerada_em, bloqueado_ate, criado_em';

/** Confere o login da equipe. Devolve { sb, usuario } ou { erro: Response }. */
async function equipe(request, env = process.env) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const negado = await conferirAcesso(token);
  if (negado) return { erro: resposta(negado[0], { ok: false, erro: negado[0] === 403 ? 'Sem acesso aos acessos do portal' : negado[2] }) };
  const sb = supabasePortal(env);
  if (!sb) return { erro: resposta(500, { ok: false, erro: 'Portal sem configuração do Supabase no servidor' }) };
  const { data } = await sb.auth.getUser(token);
  return { sb, usuario: data?.user?.id ?? null };
}

/** grupo/empresa do pedido → coluna e id. */
function alvoDe(v) {
  if (v?.grupo && UUID.test(v.grupo)) return { coluna: 'group_id', id: v.grupo, tabela: 'groups' };
  if (v?.empresa && UUID.test(v.empresa)) return { coluna: 'company_id', id: v.empresa, tabela: 'companies' };
  return null;
}

export async function GET(request) {
  const e = await equipe(request);
  if (e.erro) return e.erro;
  const url = new URL(request.url);
  const alvo = alvoDe({ grupo: url.searchParams.get('grupo'), empresa: url.searchParams.get('empresa') });
  if (!alvo) return resposta(400, { ok: false, erro: 'Informe o grupo ou a empresa' });
  try {
    return resposta(200, { ok: true, ...(await listar(e.sb, alvo)) });
  } catch (err) {
    console.error('portal-acessos listar:', err?.message);
    return resposta(500, { ok: false, erro: 'Falha ao listar os acessos (rodou supabase/portal_cliente.sql?)' });
  }
}

const porCriacao = (a, b) => String(a.criado_em).localeCompare(String(b.criado_em));

/**
 * Grupo: acessos do grupo e das empresas dele, com o nome do grupo e as empresas (o que cada acesso vê).
 * Empresa: acessos dela, o grupo e quantos acessos do grupo também a veem.
 */
async function listar(sb, alvo) {
  const ler = async (q) => {
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  };
  if (alvo.tabela === 'groups') {
    const [grupos, empresas, doGrupo] = await Promise.all([
      ler(sb.from('groups').select('id, name').eq('id', alvo.id)),
      ler(sb.from('companies').select('id, name').eq('group_id', alvo.id).order('name')),
      ler(sb.from('portal_acessos').select(CAMPOS).eq('group_id', alvo.id).order('criado_em')),
    ]);
    const dasEmpresas = empresas.length
      ? await ler(sb.from('portal_acessos').select(CAMPOS).in('company_id', empresas.map((x) => x.id)).order('criado_em'))
      : [];
    return {
      grupo: grupos[0] ? { id: grupos[0].id, nome: grupos[0].name } : null,
      empresas: empresas.map((x) => ({ id: x.id, nome: x.name })),
      acessos: [...doGrupo, ...dasEmpresas].sort(porCriacao),
    };
  }
  const [empresa] = await ler(sb.from('companies').select('id, name, group_id').eq('id', alvo.id));
  const acessos = await ler(sb.from('portal_acessos').select(CAMPOS).eq('company_id', alvo.id).order('criado_em'));
  if (!empresa?.group_id) return { empresa: empresa ? { id: empresa.id, nome: empresa.name } : null, grupo: null, acessosDoGrupo: 0, acessos };
  const [grupos, doGrupo] = await Promise.all([
    ler(sb.from('groups').select('id, name').eq('id', empresa.group_id)),
    ler(sb.from('portal_acessos').select('id, ativo').eq('group_id', empresa.group_id)),
  ]);
  return {
    empresa: { id: empresa.id, nome: empresa.name },
    grupo: grupos[0] ? { id: grupos[0].id, nome: grupos[0].name } : null,
    acessosDoGrupo: doGrupo.filter((x) => x.ativo).length,
    acessos,
  };
}

export async function POST(request) {
  const e = await equipe(request);
  if (e.erro) return e.erro;
  let corpo;
  try {
    corpo = await request.json();
  } catch {
    return resposta(400, { ok: false, erro: 'JSON inválido' });
  }
  try {
    if (corpo?.acao === 'criar') return await criar(e, corpo);
    if (corpo?.acao === 'resetar') return await resetar(e, corpo);
    if (corpo?.acao === 'ativo') return await mudarAtivo(e, corpo);
    return resposta(400, { ok: false, erro: 'Ação inválida' });
  } catch (err) {
    console.error('portal-acessos:', err?.message);
    return resposta(500, { ok: false, erro: 'Falha ao salvar o acesso' });
  }
}

async function criar({ sb, usuario }, corpo) {
  const alvo = alvoDe(corpo);
  if (!alvo) return resposta(400, { ok: false, erro: 'Informe o grupo ou a empresa' });
  const email = normalizarEmail(corpo.email);
  if (!emailValido(email)) return resposta(400, { ok: false, erro: 'E-mail inválido' });
  const { data: existe, error: e1 } = await sb.from(alvo.tabela).select('id').eq('id', alvo.id).maybeSingle();
  if (e1) throw e1;
  if (!existe) return resposta(404, { ok: false, erro: alvo.tabela === 'groups' ? 'Grupo não encontrado' : 'Empresa não encontrada' });

  const senha = gerarSenha();
  const { data, error } = await sb
    .from('portal_acessos')
    .insert({ [alvo.coluna]: alvo.id, email, senha_hash: await resumirSenha(senha), criado_por: usuario })
    .select(CAMPOS)
    .single();
  if (error?.code === '23505') return resposta(409, { ok: false, erro: 'Esse e-mail já tem acesso ao portal' });
  if (error) throw error;
  return resposta(200, { ok: true, acesso: data, senha });
}

async function lerAcesso(sb, id) {
  if (!UUID.test(id ?? '')) return null;
  const { data, error } = await sb.from('portal_acessos').select('id, sessao_versao').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

async function resetar({ sb }, corpo) {
  const acesso = await lerAcesso(sb, corpo.id);
  if (!acesso) return resposta(404, { ok: false, erro: 'Acesso não encontrado' });
  const senha = gerarSenha();
  const { data, error } = await sb
    .from('portal_acessos')
    .update({
      senha_hash: await resumirSenha(senha),
      sessao_versao: acesso.sessao_versao + 1,
      falhas: 0,
      bloqueado_ate: null,
      senha_gerada_em: new Date().toISOString(),
    })
    .eq('id', acesso.id)
    .select(CAMPOS)
    .single();
  if (error) throw error;
  return resposta(200, { ok: true, acesso: data, senha });
}

async function mudarAtivo({ sb }, corpo) {
  const acesso = await lerAcesso(sb, corpo.id);
  if (!acesso) return resposta(404, { ok: false, erro: 'Acesso não encontrado' });
  if (typeof corpo.ativo !== 'boolean') return resposta(400, { ok: false, erro: 'Informe ativo: true ou false' });
  const { data, error } = await sb
    .from('portal_acessos')
    // desativar derruba as sessões abertas
    .update(corpo.ativo ? { ativo: true } : { ativo: false, sessao_versao: acesso.sessao_versao + 1 })
    .eq('id', acesso.id)
    .select(CAMPOS)
    .single();
  if (error) throw error;
  return resposta(200, { ok: true, acesso: data });
}
