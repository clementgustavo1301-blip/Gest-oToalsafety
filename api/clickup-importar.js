// Importa um Totalsafety colando o link do card do ClickUp (botão "Importar do ClickUp" na aba Totalsafety).
// Lê o card pela API do ClickUp (só GET — nada é alterado no ClickUp) e grava igual ao webhook
// (gravarTotalsafety de clickup-webhook.js): só aceita card "ganho" com Contratação = TOTALSAFETY.
//
//   POST /api/clickup-importar   { "link": "https://app.clickup.com/t/90000001/abc123xyz" }
//
// Segurança: mesmo controle da Integração SGG — token de login do Supabase (Authorization: Bearer) de usuário
// com vínculo aprovado em SST, Diretoria ou Admin (ou role Admin / setor IPA).
// Variável da Vercel: CLICKUP_API_TOKEN (token pessoal da API do ClickUp, "pk_...", de quem tem acesso à lista).
import { conferirAcesso } from './sgg.js';
import { ehTotalsafety, gravarTotalsafety, supabaseServico } from './clickup-webhook.js';

/** Link do card (app.clickup.com/t/<id> ou /t/<equipe>/<id>) ou o id puro → id do card. */
export function idDoLink(link) {
  const s = String(link ?? '').trim();
  const m = s.match(/clickup\.com\/t\/(?:\d+\/)?([a-z0-9]+)/i);
  if (m) return m[1];
  return /^[a-z0-9]{6,}$/i.test(s) ? s : null;
}

const resposta = (status, corpo) => Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } });

/** Busca o card completo no ClickUp. Devolve { card } ou { status, erro }. */
export async function lerCard(id, env = process.env, buscar = fetch) {
  const token = env.CLICKUP_API_TOKEN;
  if (!token) return { status: 500, erro: 'Importação sem configuração: falta CLICKUP_API_TOKEN na Vercel' };
  const r = await buscar(`https://api.clickup.com/api/v2/task/${encodeURIComponent(id)}?include_markdown_description=true`, {
    headers: { Authorization: token },
  });
  if (r.status === 401) return { status: 502, erro: 'O ClickUp recusou o token (CLICKUP_API_TOKEN)' };
  if (r.status === 404 || r.status === 400) return { status: 404, erro: 'Card não encontrado no ClickUp' };
  if (!r.ok) return { status: 502, erro: `O ClickUp respondeu ${r.status}` };
  return { card: await r.json() };
}

export async function POST(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const negado = await conferirAcesso(token);
  if (negado) return resposta(negado[0], { ok: false, erro: negado[0] === 403 ? 'Sem acesso ao Totalsafety' : negado[2] });

  let link;
  try {
    ({ link } = await request.json());
  } catch {
    return resposta(400, { ok: false, erro: 'JSON inválido' });
  }
  const id = idDoLink(link);
  if (!id) return resposta(400, { ok: false, erro: 'Link do card inválido (ex.: https://app.clickup.com/t/90000001/abc123xyz)' });

  const lido = await lerCard(id);
  if (!lido.card) return resposta(lido.status, { ok: false, erro: lido.erro });
  const card = lido.card;
  if (!ehTotalsafety(card)) {
    const status = typeof card.status === 'object' ? card.status?.status : card.status;
    return resposta(422, {
      ok: false,
      erro: `O card "${card.name}" não é contrato Totalsafety ganho (status: ${status ?? '?'}; precisa estar "ganho" com Contratação = TOTALSAFETY).`,
    });
  }

  const sb = supabaseServico();
  if (!sb) return resposta(500, { ok: false, erro: 'Supabase sem configuração no servidor' });
  try {
    const { id: totalsafetyId, nova } = await gravarTotalsafety(sb, card);
    return resposta(200, { ok: true, totalsafety_id: totalsafetyId, nova });
  } catch (e) {
    console.error('clickup-importar:', e.message);
    return resposta(500, { ok: false, erro: 'Falha ao gravar o contrato Totalsafety' });
  }
}

export function GET() {
  return resposta(405, { ok: false, erro: 'Use POST' });
}
