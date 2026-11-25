// Testes da importação pelo link do card (api/clickup-importar.js): link → id, leitura do card (só GET),
// acesso por login e as mesmas regras do webhook.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardFalso } from './_falsos.js'

const acesso = vi.hoisted(() => ({ resultado: null }))
const gravacao = vi.hoisted(() => ({ fn: vi.fn() }))

vi.mock('../../api/sgg.js', () => ({ conferirAcesso: vi.fn(async () => acesso.resultado) }))
vi.mock('../../api/clickup-webhook.js', async (original) => ({
  ...(await original()),
  gravarVenda: (...a) => gravacao.fn(...a),
  supabaseServico: () => ({}),
}))

const { idDoLink, lerCard, POST } = await import('../../api/clickup-importar.js')

const resposta = (status, corpo = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => corpo })
const pedido = (corpo, token = 'tk') =>
  new Request('https://x/api/clickup-importar', {
    method: 'POST',
    headers: { authorization: token ? `Bearer ${token}` : '', 'content-type': 'application/json' },
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  })

describe('idDoLink', () => {
  it.each([
    ['https://app.clickup.com/t/36989887/17trt6jg3tb', '17trt6jg3tb'],
    ['https://app.clickup.com/t/17trt6jg3tb', '17trt6jg3tb'],
    ['https://app.clickup.com/t/36989887/17trt6jg3tb?comment=1', '17trt6jg3tb'],
    ['  https://app.clickup.com/t/17trt6jg3tb/  ', '17trt6jg3tb'],
    ['17trt6jg3tb', '17trt6jg3tb'],
  ])('%s → %s', (link, id) => expect(idDoLink(link)).toBe(id))
  it.each([[''], [null], ['https://google.com'], ['abc'], ['https://app.clickup.com/v/l/123']])('inválido: %s', (link) =>
    expect(idDoLink(link)).toBeNull())
})

describe('lerCard', () => {
  it('sem CLICKUP_API_TOKEN não chama o ClickUp', async () => {
    const buscar = vi.fn()
    expect((await lerCard('x', {}, buscar)).status).toBe(500)
    expect(buscar).not.toHaveBeenCalled()
  })
  it('GET na API de tarefa com o token no Authorization', async () => {
    const buscar = vi.fn(async () => resposta(200, { id: 'x' }))
    expect((await lerCard('a b', { CLICKUP_API_TOKEN: 'pk_teste' }, buscar)).card).toEqual({ id: 'x' })
    const [url, opcoes] = buscar.mock.calls[0]
    expect(url).toBe('https://api.clickup.com/api/v2/task/a%20b?include_markdown_description=true')
    expect(opcoes.headers.Authorization).toBe('pk_teste')
    expect(opcoes.method ?? 'GET').toBe('GET')
  })
  it.each([
    [401, 502, 'token'],
    [404, 404, 'não encontrado'],
    [400, 404, 'não encontrado'],
    [500, 502, '500'],
  ])('ClickUp %i → %i', async (doClickup, nosso, texto) => {
    const r = await lerCard('x', { CLICKUP_API_TOKEN: 'pk' }, async () => resposta(doClickup))
    expect(r.status).toBe(nosso)
    expect(r.erro).toContain(texto)
  })
})

describe('POST /api/clickup-importar', () => {
  beforeEach(() => {
    acesso.resultado = null
    gravacao.fn = vi.fn(async () => ({ id: 'venda-1', nova: true }))
    vi.stubEnv('CLICKUP_API_TOKEN', 'pk_teste')
    vi.stubGlobal('fetch', vi.fn(async () => resposta(200, cardFalso())))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('sem login → 401 e não consulta o ClickUp', async () => {
    acesso.resultado = [401, 'L401', 'Login necessário']
    const r = await POST(pedido({ link: '17trt6jg3tb' }, ''))
    expect(r.status).toBe(401)
    expect((await r.json()).erro).toBe('Login necessário')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('sem acesso → 403 com mensagem da Venda Totalsafety', async () => {
    acesso.resultado = [403, 'L403', 'Sem acesso à Integração SGG']
    const r = await POST(pedido({ link: '17trt6jg3tb' }))
    expect(r.status).toBe(403)
    expect((await r.json()).erro).toBe('Sem acesso à Venda Totalsafety')
  })
  it('link inválido → 400', async () => expect((await POST(pedido({ link: 'https://google.com' }))).status).toBe(400))
  it('JSON inválido → 400', async () => expect((await POST(pedido('{x'))).status).toBe(400))
  it('card que não é venda Totalsafety ganha → 422 explicando, nada gravado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => resposta(200, cardFalso({ status: { status: 'perdido' } }))))
    const r = await POST(pedido({ link: 'https://app.clickup.com/t/1/abc123xyz' }))
    expect(r.status).toBe(422)
    expect((await r.json()).erro).toContain('perdido')
    expect(gravacao.fn).not.toHaveBeenCalled()
  })
  it('card válido → grava e devolve o id da venda', async () => {
    const r = await POST(pedido({ link: 'https://app.clickup.com/t/36989887/abc123xyz' }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, venda_id: 'venda-1', nova: true })
    expect(gravacao.fn.mock.calls[0][1].id).toBe('abc123xyz')
  })
  it('falha ao gravar → 500', async () => {
    gravacao.fn = vi.fn(async () => {
      throw new Error('x')
    })
    expect((await POST(pedido({ link: 'abc123xyz' }))).status).toBe(500)
  })
})
