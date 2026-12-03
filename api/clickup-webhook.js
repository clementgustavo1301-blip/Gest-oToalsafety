// Recebe do ClickUp o card de um Totalsafety e grava em totalsafety (aba "Totalsafety").
// Só grava quando o card está "ganho" e o campo Contratação = TOTALSAFETY; o resto responde 200 "ignorado".
// O webhook é criado no ClickUp pelo usuário e manda o CARD COMPLETO (mesmo formato do GET de tarefa);
// aqui não se consulta o ClickUp. (Importar pelo link do card, na tela: api/clickup-importar.js, que usa o
// mesmo gravarTotalsafety.)
//
// Segurança — OPCIONAL (decisão do usuário, 2026-11-25: sem chave por enquanto). Sem variável configurada,
// aceita qualquer chamada; configurando uma das duas na Vercel, passa a conferir:
// - CLICKUP_WEBHOOK_SECRET: assinatura do webhook da API do ClickUp — cabeçalho X-Signature =
//   HMAC-SHA256 (hex) do corpo bruto com o "secret" do webhook;
// - CLICKUP_WEBHOOK_TOKEN: token combinado, no cabeçalho "x-webhook-token" ou em ?token= (automação do ClickUp).
// Mesmo sem chave, o webhook só cria/atualiza dados vindos do ClickUp: status, empresa, contrato,
// comentários e anexos da tela não são alterados por ele.
// Usa a assinatura web padrão (Request → Response) para ler o corpo bruto, como a doc da Vercel recomenda
// para verificar assinatura de webhook.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const iguais = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** null = autorizado; senão [status, mensagem] */
export function conferirOrigem(request, corpoBruto, env = process.env) {
  const segredo = env.CLICKUP_WEBHOOK_SECRET;
  const token = env.CLICKUP_WEBHOOK_TOKEN;
  if (!segredo && !token) return null; // sem chave configurada: aceita (ver cabeçalho)
  const assinatura = request.headers.get('x-signature');
  if (segredo && assinatura) {
    const esperado = createHmac('sha256', segredo).update(corpoBruto).digest('hex');
    return iguais(assinatura, esperado) ? null : [401, 'Assinatura inválida'];
  }
  if (token) {
    const recebido = request.headers.get('x-webhook-token') || new URL(request.url).searchParams.get('token') || '';
    return recebido && iguais(recebido, token) ? null : [401, 'Token inválido'];
  }
  return [401, 'Assinatura ausente'];
}

// ---------------------------------------------------------------- leitura do card
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Valor "legível" de um campo personalizado, nos formatos do ClickUp (API crua, automação ou já resolvido). */
export function valorCampo(campo) {
  if (!campo) return undefined;
  const v = campo.value;
  if (v === undefined || v === null || v === '') return undefined;
  const opcoes = campo.type_config?.options ?? [];
  const opcao = (x) => {
    if (x && typeof x === 'object') return x.name ?? x.label ?? x.username ?? x.email;
    const o = opcoes.find((op) => op.id === x || op.orderindex === x || String(op.orderindex) === String(x));
    return o ? (o.name ?? o.label) : x;
  };
  switch (campo.type) {
    case 'drop_down':
      return opcao(v);
    case 'labels':
      return (Array.isArray(v) ? v : [v]).map(opcao);
    case 'users':
      return (Array.isArray(v) ? v : [v]).map((u) => (u && typeof u === 'object' ? { nome: u.username, email: u.email } : { id: u }));
    case 'checkbox':
      return v === true || v === 'true';
    case 'number':
    case 'currency':
      return Number(v);
    default:
      return typeof v === 'object' ? v : String(v);
  }
}

/** Card → linha de totalsafety (sem status/empresa/contrato, que são da tela; sem valor — ver restritoDoCard). */
export function totalsafetyDoCard(card) {
  const campos = new Map((card.custom_fields ?? []).map((c) => [semAcento(c.name), c]));
  const campo = (nome) => valorCampo(campos.get(semAcento(nome)));
  const descricao = card.text_content ?? card.description ?? card.markdown_description ?? '';
  const empresa = descricao.match(/Empresa:\**\s*([^\n*]+)/i)?.[1]?.trim();
  return {
    clickup_task_id: String(card.id),
    clickup_url: card.url ?? `https://app.clickup.com/t/${card.id}`,
    titulo: card.name ?? String(card.id),
    empresa_nome: empresa ?? null,
    cnpj: campo('CNPJ') ?? null,
    cidade: campo('Cidade') ?? null,
    uf: campo('Estado') ?? null,
    grau_risco: campo('Grau de Risco') != null ? String(campo('Grau de Risco')) : null,
    qtd_funcionarios: Number.isFinite(campo('Quantidade de Funcionários')) ? campo('Quantidade de Funcionários') : null,
    vendedores: campo('VENDEDOR') ?? [],
    escopo: descricao || null,
    descricao_md: card.markdown_description || null,
    agendor_id: campo('Id Agendor') ?? null,
    whatsapp: campo('Whatsapp') ?? null,
    anexos_clickup: (card.attachments ?? []).map((a) => ({
      id: a.id,
      nome: a.title,
      url: a.url ?? null,
      tamanho: a.size ?? null,
      data: a.date ?? null,
    })),
  };
}

/** Card → linha de totalsafety_restrito: valor e card bruto (a RLS só deixa Admin da Diretoria / IPA ler). */
export function restritoDoCard(card) {
  const campos = new Map((card.custom_fields ?? []).map((c) => [semAcento(c.name), c]));
  const valor = valorCampo(campos.get(semAcento('💸 Oportunidade')));
  return { valor: Number.isFinite(valor) ? valor : null, dados_clickup: card };
}

const textoStatus = (s) => (typeof s === 'object' && s ? s.status : s);

/** É contrato Totalsafety ganho? */
export function ehTotalsafety(card) {
  const ganho = semAcento(textoStatus(card.status)) === 'ganho';
  const contratacao = (card.custom_fields ?? []).find((c) => semAcento(c.name) === 'contratacao');
  return ganho && semAcento(valorCampo(contratacao)) === 'totalsafety';
}

/** O card pode vir solto ou embrulhado (automação: { payload: {...} }). */
export const cardDoCorpo = (corpo) => corpo?.payload ?? corpo?.task ?? corpo;

const resposta = (status, corpo) => Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } });

/** Cliente Supabase com a service role (o webhook e a importação gravam por ele). */
export function supabaseServico(env = process.env) {
  const url = env.VITE_SUPABASE_URL;
  const chave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) return null;
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Grava o Totalsafety do card (upsert pelo id do card: chegando de novo, atualiza os dados do ClickUp e mantém
 * status/empresa/contrato da tela) e liga à empresa do sistema pelo CNPJ, se ainda não tiver empresa.
 * Devolve { id, nova } ou lança erro.
 */
export async function gravarTotalsafety(sb, card) {
  const registro = totalsafetyDoCard(card);
  const { data: antes } = await sb.from('totalsafety').select('id').eq('clickup_task_id', registro.clickup_task_id).maybeSingle();
  const { data, error } = await sb.from('totalsafety').upsert(registro, { onConflict: 'clickup_task_id' }).select('id').single();
  if (error) throw new Error(error.message);
  const { error: erroRestrito } = await sb
    .from('totalsafety_restrito')
    .upsert({ totalsafety_id: data.id, ...restritoDoCard(card) }, { onConflict: 'totalsafety_id' });
  if (erroRestrito) throw new Error(erroRestrito.message);
  // grupo e empresas são ligados à mão na tela (o CNPJ do card só vira sugestão lá)
  return { id: data.id, nova: !antes };
}

export async function POST(request) {
  const bruto = await request.text();
  const negado = conferirOrigem(request, bruto);
  if (negado) return resposta(negado[0], { ok: false, erro: negado[1] });

  let card;
  try {
    card = cardDoCorpo(JSON.parse(bruto));
  } catch {
    return resposta(400, { ok: false, erro: 'JSON inválido' });
  }
  if (!card?.id || !Array.isArray(card.custom_fields))
    return resposta(400, { ok: false, erro: 'O corpo precisa ser o card completo do ClickUp (id e custom_fields)' });
  if (!ehTotalsafety(card)) return resposta(200, { ok: true, ignorado: true, motivo: 'não é contrato Totalsafety ganho' });

  const sb = supabaseServico();
  if (!sb) return resposta(500, { ok: false, erro: 'Supabase sem configuração no servidor' });
  try {
    const { id } = await gravarTotalsafety(sb, card);
    return resposta(200, { ok: true, totalsafety_id: id });
  } catch (e) {
    console.error('clickup-webhook:', e.message);
    return resposta(500, { ok: false, erro: 'Falha ao gravar o contrato Totalsafety' });
  }
}

export function GET() {
  return resposta(405, { ok: false, erro: 'Use POST' });
}
