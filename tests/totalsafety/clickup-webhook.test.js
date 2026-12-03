// Testes do webhook do ClickUp (api/clickup-webhook.js): leitura do card, filtro "ganho + TOTALSAFETY",
// chave opcional e gravação (upsert sem duplicar, sem mexer em status/empresa já definidos).
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cardDoCorpo, conferirOrigem, ehTotalsafety, gravarTotalsafety, POST, restritoDoCard, valorCampo, totalsafetyDoCard } from '../../api/clickup-webhook.js'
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

describe('totalsafetyDoCard', () => {
  const v = totalsafetyDoCard(cardFalso())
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
      agendor_id: '999',
      whatsapp: '+5584000000000',
      vendedores: [{ nome: 'vendedor teste', email: 'vendedor@exemplo.invalid' }],
    })
    expect(v.anexos_clickup).toEqual([{ id: 'anx1', nome: 'contrato.pdf', url: 'https://exemplo.invalid/contrato.pdf', tamanho: 1000, data: '1764000000000' }])
    expect(v.descricao_md).toContain('**Empresa:**')
  })
  it('valor e card bruto NÃO vão no Totalsafety (ficam na tabela restrita)', () => {
    expect(v).not.toHaveProperty('valor')
    expect(v).not.toHaveProperty('dados_clickup')
    expect(JSON.stringify(v)).not.toContain('12345.5')
  })
  it('não grava status, empresa, contrato nem o vencimento do card (são da tela)', () => {
    for (const k of ['status', 'company_id', 'group_id', 'contrato_grupo', 'contract_id', 'data_prevista']) expect(v).not.toHaveProperty(k)
  })
  it('sem url no card, monta o link pelo id', () => expect(totalsafetyDoCard(cardFalso({ url: undefined })).clickup_url).toBe('https://app.clickup.com/t/abc123xyz'))
  it('campos numéricos inválidos viram null', () =>
    expect(totalsafetyDoCard(comCampo(cardFalso(), 'Quantidade de Funcionários', 'muitos')).qtd_funcionarios).toBeNull())
})

describe('restritoDoCard', () => {
  it('valor da Oportunidade e o card bruto', () => {
    const r = restritoDoCard(cardFalso())
    expect(r.valor).toBe(12345.5)
    expect(r.dados_clickup.id).toBe('abc123xyz')
  })
  it('sem valor válido → null', () => expect(restritoDoCard(comCampo(cardFalso(), '💸 Oportunidade', 'abc')).valor).toBeNull())
})

describe('ehTotalsafety', () => {
  it('ganho + TOTALSAFETY → sim', () => expect(ehTotalsafety(cardFalso())).toBe(true))
  it('status sem diferenciar maiúscula/acento, em texto ou objeto', () => {
    expect(ehTotalsafety(cardFalso({ status: 'GANHO' }))).toBe(true)
    expect(ehTotalsafety(cardFalso({ status: { status: 'Ganho ' } }))).toBe(true)
  })
  it('não ganho → não', () => expect(ehTotalsafety(cardFalso({ status: { status: 'perdido' } }))).toBe(false))
  it('outra contratação → não', () => expect(ehTotalsafety(comCampo(cardFalso(), 'Contratação', 1))).toBe(false))
  it('sem o campo Contratação → não', () =>
    expect(ehTotalsafety({ ...cardFalso(), custom_fields: cardFalso().custom_fields.filter((c) => c.name !== 'Contratação') })).toBe(false))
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

describe('gravarTotalsafety', () => {
  const responder = ({ existe = false, empresa = 'emp-1', erroUpsert = null, erroRestrito = null } = {}) => (r) => {
    if (r.tabela === 'totalsafety_restrito') return { data: null, error: erroRestrito ? { message: erroRestrito } : null }
    if (r.tabela === 'totalsafety' && op(r, 'upsert')) return erroUpsert ? { data: null, error: { message: erroUpsert } } : { data: { id: 'ts-1' }, error: null }
    if (r.tabela === 'totalsafety' && op(r, 'maybeSingle')) return { data: existe ? { id: 'ts-1' } : null, error: null }
    if (r.tabela === 'companies') return { data: empresa ? { id: empresa } : null, error: null }
    return { data: null, error: null }
  }

  it('upsert pelo id do card (reenvio não duplica) e informa se é nova', async () => {
    const sb = supabaseFalso(responder())
    expect(await gravarTotalsafety(sb, cardFalso())).toEqual({ id: 'ts-1', nova: true })
    const upsert = sb.chamadas.map((r) => op(r, 'upsert')).find(Boolean)
    expect(upsert[2]).toEqual({ onConflict: 'clickup_task_id' })
    expect(upsert[1]).not.toHaveProperty('status')
  })
  it('valor e card bruto vão para a tabela restrita, pelo Totalsafety (reenvio regrava)', async () => {
    const sb = supabaseFalso(responder())
    await gravarTotalsafety(sb, cardFalso())
    const r = sb.chamadas.find((c) => c.tabela === 'totalsafety_restrito')
    expect(op(r, 'upsert')[1]).toMatchObject({ totalsafety_id: 'ts-1', valor: 12345.5 })
    expect(op(r, 'upsert')[2]).toEqual({ onConflict: 'totalsafety_id' })
  })
  it('falha ao gravar o valor é repassada', async () => {
    await expect(gravarTotalsafety(supabaseFalso(responder({ erroRestrito: 'sem permissão' })), cardFalso())).rejects.toThrow('sem permissão')
  })
  it('Totalsafety que já existia → nova: false', async () => {
    expect((await gravarTotalsafety(supabaseFalso(responder({ existe: true })), cardFalso())).nova).toBe(false)
  })
  it('não liga grupo nem empresa (é manual na tela), mesmo com empresa de mesmo CNPJ', async () => {
    const sb = supabaseFalso(responder())
    await gravarTotalsafety(sb, cardFalso())
    expect(sb.chamadas.some((r) => op(r, 'update'))).toBe(false)
    expect(sb.chamadas.some((r) => r.tabela === 'companies' || r.tabela === 'totalsafety_empresas')).toBe(false)
  })
  it('erro do banco é repassado', async () => {
    await expect(gravarTotalsafety(supabaseFalso(responder({ erroUpsert: 'falhou' })), cardFalso())).rejects.toThrow('falhou')
  })
})

describe('POST /api/clickup-webhook', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('JSON inválido → 400', async () => expect((await POST(pedido('{x'))).status).toBe(400))
  it('corpo que não é card → 400', async () => expect((await POST(pedido({ id: '1' }))).status).toBe(400))
  it('card que não é contrato Totalsafety ganho → 200 ignorado (nada gravado)', async () => {
    const r = await POST(pedido(cardFalso({ status: { status: 'em negociação' } })))
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ok: true, ignorado: true })
  })
  it('com token configurado e sem token no pedido → 401', async () => {
    vi.stubEnv('CLICKUP_WEBHOOK_TOKEN', 'tk')
    expect((await POST(pedido(cardFalso()))).status).toBe(401)
  })
  it('Totalsafety válida sem Supabase configurado → 500 (não finge que gravou)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    expect((await POST(pedido(cardFalso()))).status).toBe(500)
  })
})
