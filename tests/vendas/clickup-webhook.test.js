// Testes do webhook do ClickUp (api/clickup-webhook.js): leitura do card, filtro "ganho + TOTALSAFETY",
// chave opcional e gravação (upsert sem duplicar, sem mexer em status/empresa já definidos).
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardDoCorpo, conferirOrigem, ehVendaTotalsafety, gravarVenda, POST, valorCampo, vendaDoCard } from '../../api/clickup-webhook.js'
import { cardFalso, comCampo, op, supabaseFalso } from './_falsos.js'

const pedido = (corpo, cabecalhos = {}, url = 'https://x/api/clickup-webhook') =>
  new Request(url, { method: 'POST', headers: cabecalhos, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) })

describe('valorCampo', () => {
  const opcoes = { type_config: { options: [{ id: 'a', name: 'Natal', orderindex: 0 }, { id: 'b', name: 'Mossoró', orderindex: 1 }] } }
  it('drop_down pelo índice da opção (formato da API)', () => expect(valorCampo({ type: 'drop_down', value: 1, ...opcoes })).toBe('Mossoró'))
  it('drop_down pelo id da opção', () => expect(valorCampo({ type: 'drop_down', value: 'a', ...opcoes })).toBe('Natal'))
  it('drop_down já resolvido (automação manda o objeto)', () => expect(valorCampo({ type: 'drop_down', value: { name: 'Natal' } })).toBe('Natal'))
  it('número e moeda viram Number', () => {
    expect(valorCampo({ type: 'number', value: '128' })).toBe(128)
    expect(valorCampo({ type: 'currency', value: '59904.5' })).toBe(59904.5)
  })
  it('usuários viram { nome, email }', () =>
    expect(valorCampo({ type: 'users', value: [{ username: 'ana', email: 'a@x' }] })).toEqual([{ nome: 'ana', email: 'a@x' }]))
  it('vazio/sem campo → undefined', () => {
    expect(valorCampo(undefined)).toBeUndefined()
    expect(valorCampo({ type: 'short_text', value: '' })).toBeUndefined()
    expect(valorCampo({ type: 'short_text', value: null })).toBeUndefined()
  })
})

describe('vendaDoCard', () => {
  const v = vendaDoCard(cardFalso())
  it('lê os campos do card', () => {
    expect(v).toMatchObject({
      clickup_task_id: 'abc123xyz',
      clickup_url: 'https://app.clickup.com/t/abc123xyz',
      titulo: '1000 - EMPRESA TESTE - TOTALSAFETY 2026',
      empresa_nome: 'EMPRESA TESTE LTDA',
      cnpj: '00.000.000/0001-91',
      cidade: 'Mossoró',
      uf: 'RN',
      grau_risco: '3',
      qtd_funcionarios: 10,
      valor: 12345.5,
      agendor_id: '999',
      whatsapp: '+5584000000000',
      vendedores: [{ nome: 'vendedor teste', email: 'vendedor@exemplo.invalid' }],
    })
    expect(v.anexos_clickup).toEqual([{ id: 'anx1', nome: 'contrato.pdf', url: 'https://exemplo.invalid/contrato.pdf', tamanho: 1000, data: '1764000000000' }])
    expect(v.dados_clickup.id).toBe('abc123xyz')
  })
  it('não grava status, empresa, contrato nem o vencimento do card (são da tela)', () => {
    for (const k of ['status', 'company_id', 'contract_id', 'data_prevista']) expect(v).not.toHaveProperty(k)
  })
  it('sem url no card, monta o link pelo id', () => expect(vendaDoCard(cardFalso({ url: undefined })).clickup_url).toBe('https://app.clickup.com/t/abc123xyz'))
  it('campos numéricos inválidos viram null', () =>
    expect(vendaDoCard(comCampo(cardFalso(), 'Quantidade de Funcionários', 'muitos')).qtd_funcionarios).toBeNull())
})

describe('ehVendaTotalsafety', () => {
  it('ganho + TOTALSAFETY → sim', () => expect(ehVendaTotalsafety(cardFalso())).toBe(true))
  it('status sem diferenciar maiúscula/acento, em texto ou objeto', () => {
    expect(ehVendaTotalsafety(cardFalso({ status: 'GANHO' }))).toBe(true)
    expect(ehVendaTotalsafety(cardFalso({ status: { status: 'Ganho ' } }))).toBe(true)
  })
  it('não ganho → não', () => expect(ehVendaTotalsafety(cardFalso({ status: { status: 'perdido' } }))).toBe(false))
  it('outra contratação → não', () => expect(ehVendaTotalsafety(comCampo(cardFalso(), 'Contratação', 1))).toBe(false))
  it('sem o campo Contratação → não', () =>
    expect(ehVendaTotalsafety({ ...cardFalso(), custom_fields: cardFalso().custom_fields.filter((c) => c.name !== 'Contratação') })).toBe(false))
})

describe('cardDoCorpo', () => {
  it('card solto, em payload ou em task', () => {
    expect(cardDoCorpo({ id: 1 })).toEqual({ id: 1 })
    expect(cardDoCorpo({ payload: { id: 2 } })).toEqual({ id: 2 })
    expect(cardDoCorpo({ task: { id: 3 } })).toEqual({ id: 3 })
  })
})

describe('conferirOrigem (chave opcional)', () => {
  const corpo = '{"id":"1"}'
  it('sem chave configurada aceita', () => expect(conferirOrigem(pedido(corpo), corpo, {})).toBeNull())
  it('assinatura HMAC certa aceita; errada recusa', () => {
    const env = { CLICKUP_WEBHOOK_SECRET: 'segredo' }
    const certa = createHmac('sha256', 'segredo').update(corpo).digest('hex')
    expect(conferirOrigem(pedido(corpo, { 'x-signature': certa }), corpo, env)).toBeNull()
    expect(conferirOrigem(pedido(corpo, { 'x-signature': 'errada' }), corpo, env)?.[0]).toBe(401)
  })
  it('segredo configurado e nenhuma assinatura → recusa', () =>
    expect(conferirOrigem(pedido(corpo), corpo, { CLICKUP_WEBHOOK_SECRET: 's' })?.[0]).toBe(401))
  it('token no cabeçalho ou na URL', () => {
    const env = { CLICKUP_WEBHOOK_TOKEN: 'tk' }
    expect(conferirOrigem(pedido(corpo, { 'x-webhook-token': 'tk' }), corpo, env)).toBeNull()
    expect(conferirOrigem(pedido(corpo, {}, 'https://x/api/clickup-webhook?token=tk'), corpo, env)).toBeNull()
    expect(conferirOrigem(pedido(corpo, { 'x-webhook-token': 'outro' }), corpo, env)?.[0]).toBe(401)
    expect(conferirOrigem(pedido(corpo), corpo, env)?.[0]).toBe(401)
  })
})

describe('gravarVenda', () => {
  const responder = ({ existe = false, empresa = 'emp-1', erroUpsert = null } = {}) => (r) => {
    if (r.tabela === 'vendas_totalsafety' && op(r, 'upsert')) return erroUpsert ? { data: null, error: { message: erroUpsert } } : { data: { id: 'venda-1' }, error: null }
    if (r.tabela === 'vendas_totalsafety' && op(r, 'maybeSingle')) return { data: existe ? { id: 'venda-1' } : null, error: null }
    if (r.tabela === 'companies') return { data: empresa ? { id: empresa } : null, error: null }
    return { data: null, error: null }
  }

  it('upsert pelo id do card (reenvio não duplica) e informa se é nova', async () => {
    const sb = supabaseFalso(responder())
    expect(await gravarVenda(sb, cardFalso())).toEqual({ id: 'venda-1', nova: true })
    const upsert = sb.chamadas.map((r) => op(r, 'upsert')).find(Boolean)
    expect(upsert[2]).toEqual({ onConflict: 'clickup_task_id' })
    expect(upsert[1]).not.toHaveProperty('status')
  })
  it('venda que já existia → nova: false', async () => {
    expect((await gravarVenda(supabaseFalso(responder({ existe: true })), cardFalso())).nova).toBe(false)
  })
  it('liga à empresa pelo CNPJ só se a venda ainda não tiver empresa', async () => {
    const sb = supabaseFalso(responder())
    await gravarVenda(sb, cardFalso())
    const ligar = sb.chamadas.find((r) => r.tabela === 'vendas_totalsafety' && op(r, 'update'))
    expect(op(ligar, 'update')[1]).toEqual({ company_id: 'emp-1' })
    expect(op(ligar, 'is')).toEqual(['is', 'company_id', null])
  })
  it('sem empresa com o CNPJ não liga nada', async () => {
    const sb = supabaseFalso(responder({ empresa: null }))
    await gravarVenda(sb, cardFalso())
    expect(sb.chamadas.some((r) => op(r, 'update'))).toBe(false)
  })
  it('erro do banco é repassado', async () => {
    await expect(gravarVenda(supabaseFalso(responder({ erroUpsert: 'falhou' })), cardFalso())).rejects.toThrow('falhou')
  })
})

describe('POST /api/clickup-webhook', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('JSON inválido → 400', async () => expect((await POST(pedido('{x'))).status).toBe(400))
  it('corpo que não é card → 400', async () => expect((await POST(pedido({ id: '1' }))).status).toBe(400))
  it('card que não é venda Totalsafety ganha → 200 ignorado (nada gravado)', async () => {
    const r = await POST(pedido(cardFalso({ status: { status: 'em negociação' } })))
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ok: true, ignorado: true })
  })
  it('com token configurado e sem token no pedido → 401', async () => {
    vi.stubEnv('CLICKUP_WEBHOOK_TOKEN', 'tk')
    expect((await POST(pedido(cardFalso()))).status).toBe(401)
  })
  it('venda válida sem Supabase configurado → 500 (não finge que gravou)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    expect((await POST(pedido(cardFalso()))).status).toBe(500)
  })
})
