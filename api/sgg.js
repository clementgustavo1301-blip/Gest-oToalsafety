// Repasse ao SGG (app.sgg.net.br/api/v3) para a aba Integração — substitui o servidor Go do IpaPlus.
// O SGG não aceita chamada direta do navegador (CORS) e a chave não pode ir para o browser.
//
//   GET|POST|PUT /api/sgg?sgg_recurso=setor&id_empresa=123   →   https://app.sgg.net.br/api/v3/setor/?id_empresa=123
//
// Segurança:
// - exige o token de login do Supabase (Authorization: Bearer <access_token>) de um usuário com vínculo
//   aprovado em SST, Diretoria ou Admin (ou role Admin / setor IPA, como o hasAccess do front);
// - só os recursos e métodos que a aba usa; DELETE nunca (regra: nada é excluído no SGG);
// - a chave do SGG fica em SGG_API_KEY (variável da Vercel) e é injetada aqui.
import { createClient } from '@supabase/supabase-js';

const SGG_BASE = (process.env.SGG_BASE_URL || 'https://app.sgg.net.br/api/v3').replace(/\/+$/, '');

/** recurso do SGG → métodos permitidos */
export const RECURSOS = {
  empresa: ['GET', 'POST'],
  setor: ['GET', 'POST'],
  cargo: ['GET', 'POST', 'PUT'],
  avaliacao_de_riscos: ['GET', 'POST'],
  recomendacao_de_exames: ['GET', 'POST'],
  funcionario: ['GET', 'POST'],
  // etapa ASO: consultar o exame do CPF, lançar o exame, emitir o ASO e anexar o PDF (sem exclusão pela API)
  'exames-realizados': ['GET', 'POST'],
  'solicitacoes-exames': ['GET'],
  aso: ['POST'],
  'exames-realizados-documento': ['POST'],
};

/**
 * Como montar o corpo para o SGG (?sgg_formato=). A tela sempre manda JSON; nos recursos do ASO o SGG
 * respondeu D012 ao JSON comum e leu o "JSON ASCII" (2026-12-03), então a tela tenta os formatos em ordem.
 */
const jsonAscii = (v) =>
  JSON.stringify(v)
    .replace(/[\u0080-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
    .replace(/\//g, '\\/');

/** Corpo e Content-Type no formato pedido. Formato desconhecido = JSON comum. */
export function corpoSgg(formato, dados) {
  if (formato === 'json_ascii') return { tipo: 'application/json', corpo: jsonAscii(dados) };
  if (formato === 'formulario') return { corpo: new URLSearchParams({ json: JSON.stringify(dados) }) };
  if (formato === 'multipart') {
    const f = new FormData();
    f.append('json', JSON.stringify(dados));
    return { corpo: f };
  }
  return { tipo: 'application/json; charset=utf-8', corpo: JSON.stringify(dados) };
}

const SETORES_LIBERADOS = ['SST', 'Diretoria', 'Admin'];

const erro = (res, status, codigo, msg) => res.status(status).json({ erro: codigo, msg });

let admin = null;
function supabaseAdmin() {
  const url = process.env.VITE_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) return null;
  admin ??= createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** Confere o login e o vínculo. Devolve null se pode seguir, ou [status, código, mensagem]. */
export async function conferirAcesso(token, sb = supabaseAdmin()) {
  if (!sb) return [500, 'C500', 'Integração SGG sem configuração do Supabase no servidor'];
  if (!token) return [401, 'L401', 'Login necessário'];
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return [401, 'L401', 'Sessão inválida ou expirada'];
  const { data: vinculos, error: e2 } = await sb
    .from('user_links')
    .select('sector, role, status')
    .eq('user_id', data.user.id)
    .eq('status', 'approved');
  if (e2) return [500, 'C500', 'Falha ao conferir o acesso'];
  const pode = (vinculos || []).some(
    (v) => v.role === 'Admin' || v.sector === 'IPA' || SETORES_LIBERADOS.includes(v.sector),
  );
  return pode ? null : [403, 'L403', 'Sem acesso à Integração SGG'];
}

/** Monta a URL do SGG a partir da query recebida (sem o sgg_recurso). */
export function urlSgg(recurso, query) {
  const u = new URL(`${SGG_BASE}/${recurso}/`);
  for (const [k, v] of Object.entries(query || {})) {
    if (k === 'sgg_recurso' || k === 'sgg_formato' || v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) u.searchParams.append(k, String(item));
  }
  return u;
}

export default async function handler(req, res) {
  const recurso = String(req.query?.sgg_recurso || '');
  const metodos = Object.prototype.hasOwnProperty.call(RECURSOS, recurso) ? RECURSOS[recurso] : null;
  if (!metodos || !metodos.includes(req.method)) {
    return erro(res, 400, 'R400', `Não permitido: ${req.method} ${recurso || '(sem recurso)'}`);
  }

  const chaveSgg = process.env.SGG_API_KEY;
  if (!chaveSgg) return erro(res, 500, 'C500', 'SGG_API_KEY não configurada');

  const auth = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const negado = await conferirAcesso(token);
  if (negado) return erro(res, ...negado);

  return repassar(recurso, req, res, chaveSgg);
}

/** Repassa a chamada ao SGG (já autorizada) e devolve status e corpo como vieram. */
export async function repassar(recurso, req, res, chaveSgg) {
  // POST/PUT: o SGG espera JSON puro (o exemplo "-d json=" da doc dá D012)
  const temCorpo = req.method === 'POST' || req.method === 'PUT';
  const formato = req.query?.sgg_formato ? String(req.query.sgg_formato) : '';
  let corpo;
  let tipo = temCorpo ? 'application/json; charset=utf-8' : undefined;
  if (temCorpo && !formato) {
    corpo = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  } else if (temCorpo) {
    // recursos do ASO: remonta o corpo no formato pedido pela tela (ver corpoSgg)
    let dados;
    try {
      dados = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {});
    } catch {
      return erro(res, 400, 'R400', 'Corpo inválido');
    }
    ({ corpo, tipo } = corpoSgg(formato, dados));
  }

  try {
    const r = await fetch(urlSgg(recurso, req.query), {
      method: req.method,
      headers: {
        // Basic base64("<chave>:") — senha em branco (doc SGG)
        Authorization: 'Basic ' + Buffer.from(`${chaveSgg}:`).toString('base64'),
        // formulário e multipart: o fetch põe o Content-Type (com o boundary)
        ...(tipo ? { 'Content-Type': tipo } : {}),
      },
      body: corpo,
    });
    // repassa status e corpo como vieram (o sucesso do SGG é um JSON inválido que a tela trata)
    const texto = await r.text();
    res.status(r.status);
    res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(texto);
  } catch (e) {
    console.error('repasse SGG:', e?.message);
    return erro(res, 502, 'P502', 'Falha ao falar com o SGG');
  }
}
