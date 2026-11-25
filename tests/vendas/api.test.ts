// Testes das regras da aba (src/vendas/api.ts): status do contrato, auditoria, renovação, contrato e importação.
// O Supabase e o storageService do sistema são simulados — nada toca banco real.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { op, supabaseFalso } from './_falsos.js'

const banco = vi.hoisted(() => ({ responder: (() => ({ data: null, error: null })) as (r: { tabela: string; ops: unknown[][] }) => unknown, sb: null as unknown }))
const sistema = vi.hoisted(() => ({
  addContract: vi.fn(),
  updateContract: vi.fn(),
  uploadDocument: vi.fn(),
  invalidateStorageCache: vi.fn(),
}))

vi.mock('../../src/lib/supabase', () => ({
  get supabase() {
    return banco.sb
  },
}))
vi.mock('../../src/services/storageService', () => ({
  ...sistema,
  addCompany: vi.fn(),
  addGroup: vi.fn(),
  getCompanies: vi.fn(),
  getDeliverablesByCompany: vi.fn(),
  getDocumentUrl: vi.fn(),
  getGroups: vi.fn(),
}))

const api = await import('../../src/vendas/api')
import type { Venda } from '../../src/vendas/tipos'

beforeEach(() => {
  const sb = supabaseFalso((r) => banco.responder(r)) as ReturnType<typeof supabaseFalso> & { auth?: unknown }
  sb.auth = { getSession: async () => ({ data: { session: { access_token: 'jwt-teste' } } }) }
  banco.sb = sb
  banco.responder = () => ({ data: null, error: null })
  Object.values(sistema).forEach((f) => f.mockReset())
})
afterEach(() => vi.unstubAllGlobals())
const chamadas = () => (banco.sb as ReturnType<typeof supabaseFalso>).chamadas

// ---------------------------------------------------------------- status + auditoria
describe('mudarStatus', () => {
  it('muda só se ainda estiver no status de origem e registra na auditoria', async () => {
    banco.responder = (r) => (r.tabela === 'vendas_totalsafety' ? { data: [{ id: 'v1' }], error: null } : { data: null, error: null })
    expect(await api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).toBe(true)
    const [upd, aud] = chamadas()
    expect(op(upd, 'update')).toEqual(['update', { status: 'Cancelado' }])
    expect(upd.ops.filter((o) => o[0] === 'eq')).toEqual([
      ['eq', 'id', 'v1'],
      ['eq', 'status', 'Em andamento'],
    ])
    expect(aud.tabela).toBe('venda_totalsafety_historico')
    expect(op(aud, 'insert')?.[1]).toEqual({ venda_id: 'v1', de: 'Em andamento', para: 'Cancelado', autor: 'Ana', user_id: 'u1' })
  })
  it('se outra pessoa já mudou (0 linhas), devolve false e não grava auditoria', async () => {
    banco.responder = () => ({ data: [], error: null })
    expect(await api.mudarStatus('v1', 'Aguardando iniciar', 'Em andamento', 'Ana', 'u1')).toBe(false)
    expect(chamadas().some((r) => r.tabela === 'venda_totalsafety_historico')).toBe(false)
  })
  it('erro ao mudar → exceção', async () => {
    banco.responder = () => ({ data: null, error: { message: 'x' } })
    await expect(api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).rejects.toThrow('Não foi possível mudar o status')
  })
  it('status mudou mas a auditoria falhou → exceção (não fica mudo)', async () => {
    banco.responder = (r) => (r.tabela === 'vendas_totalsafety' ? { data: [{ id: 'v1' }], error: null } : { data: null, error: { message: 'rls' } })
    await expect(api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).rejects.toThrow('auditoria')
  })
  it('iniciarVenda = Aguardando iniciar → Em andamento', async () => {
    banco.responder = () => ({ data: [{ id: 'v1' }], error: null })
    await api.iniciarVenda('v1', 'Ana', 'u1')
    expect(op(chamadas()[0], 'update')?.[1]).toEqual({ status: 'Em andamento' })
    expect(chamadas()[0].ops).toContainEqual(['eq', 'status', 'Aguardando iniciar'])
  })
})

// ---------------------------------------------------------------- renovação
describe('renovacao', () => {
  const hoje = new Date(2026, 10, 25) // 25/11/2026
  it.each([
    [null, 'sem-data', 'Fim do contrato não informado'],
    ['2026-11-24', 'vencido', 'Contrato vencido em 24/11/2026 — renovar'],
    ['2026-11-25', 'renovar', 'Contrato vence hoje (25/11/2026) — renovar'],
    ['2026-11-26', 'renovar', 'Renovar: vence em 1 dia (26/11/2026)'],
    ['2027-01-24', 'renovar', 'Renovar: vence em 60 dias (24/01/2027)'],
    ['2027-01-25', 'vigente', 'Contrato até 25/01/2027'],
  ])('fim %s → %s', (fim, nivel, texto) => {
    const r = api.renovacao(fim, hoje)
    expect(r.nivel).toBe(nivel)
    expect(r.texto).toBe(texto)
  })
  it('aceita data com hora (timestamp) sem errar o dia', () => expect(api.renovacao('2026-11-26T00:00:00+00:00', hoje).dias).toBe(1))
})

describe('aRenovar', () => {
  const venda = (status: Venda['status'], fim: string | null) => ({ status, contrato: fim ? { end_date: fim } : null }) as unknown as Venda
  it('vencido ou vencendo em até 60 dias entra', () => {
    expect(api.aRenovar(venda('Em andamento', '2000-01-01'))).toBe(true)
    const em30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
    expect(api.aRenovar(venda('Aguardando iniciar', em30))).toBe(true)
  })
  it('cancelada, sem contrato ou vigente não entra', () => {
    expect(api.aRenovar(venda('Cancelado', '2000-01-01'))).toBe(false)
    expect(api.aRenovar(venda('Em andamento', null))).toBe(false)
    expect(api.aRenovar(venda('Em andamento', '2999-01-01'))).toBe(false)
  })
})

// ---------------------------------------------------------------- contrato (funções do sistema)
const dados = { contractNumber: 'CT-1', description: 'd', startDate: '2026-01-01', endDate: '2027-01-01', status: 'ativo', value: '10,00', file: null as File | null }

describe('cadastrarContrato', () => {
  it('sem arquivo: addContract do sistema e liga à venda', async () => {
    sistema.addContract.mockResolvedValue({ id: 'ct-1' })
    await api.cadastrarContrato('v1', 'emp-1', dados)
    expect(sistema.uploadDocument).not.toHaveBeenCalled()
    expect(sistema.addContract).toHaveBeenCalledWith({ ...dados, file: undefined, companyId: 'emp-1', filePath: null })
    const ligar = chamadas().find((r) => r.tabela === 'vendas_totalsafety')!
    expect(op(ligar, 'update')?.[1]).toEqual({ contract_id: 'ct-1' })
  })
  it('com arquivo: envia em contracts/<empresa> antes', async () => {
    sistema.uploadDocument.mockResolvedValue('contracts/emp-1/a.pdf')
    sistema.addContract.mockResolvedValue({ id: 'ct-1' })
    const f = new File(['x'], 'a.pdf')
    await api.cadastrarContrato('v1', 'emp-1', { ...dados, file: f })
    expect(sistema.uploadDocument).toHaveBeenCalledWith(f, 'contracts/emp-1')
    expect(sistema.addContract.mock.calls[0][0].filePath).toBe('contracts/emp-1/a.pdf')
  })
  it('upload falhou → não cadastra contrato', async () => {
    sistema.uploadDocument.mockResolvedValue(null)
    await expect(api.cadastrarContrato('v1', 'emp-1', { ...dados, file: new File(['x'], 'a.pdf') })).rejects.toThrow('arquivo')
    expect(sistema.addContract).not.toHaveBeenCalled()
  })
  it('addContract falhou → não liga à venda', async () => {
    sistema.addContract.mockResolvedValue(null)
    await expect(api.cadastrarContrato('v1', 'emp-1', dados)).rejects.toThrow('cadastrar o contrato')
    expect(chamadas()).toHaveLength(0)
  })
})

describe('datas e arquivo do contrato', () => {
  it('mudarDatasContrato manda início e fim ao updateContract', async () => {
    sistema.updateContract.mockResolvedValue({ id: 'ct-1' })
    await api.mudarDatasContrato('ct-1', '2026-01-01', '2027-01-01')
    expect(sistema.updateContract).toHaveBeenCalledWith('ct-1', { startDate: '2026-01-01', endDate: '2027-01-01' })
    expect(sistema.invalidateStorageCache).toHaveBeenCalledWith(['contracts'])
  })
  it('mudarDatasContrato com falha → exceção', async () => {
    sistema.updateContract.mockResolvedValue(null)
    await expect(api.mudarDatasContrato('ct-1', null, null)).rejects.toThrow('datas')
  })
  it('anexarArquivoContrato: upload e grava só o filePath', async () => {
    sistema.uploadDocument.mockResolvedValue('contracts/emp-1/b.pdf')
    sistema.updateContract.mockResolvedValue({ id: 'ct-1' })
    await api.anexarArquivoContrato('ct-1', 'emp-1', new File(['x'], 'b.pdf'))
    expect(sistema.updateContract).toHaveBeenCalledWith('ct-1', { filePath: 'contracts/emp-1/b.pdf' })
  })
  it('anexarArquivoContrato: upload falhou → não mexe no contrato', async () => {
    sistema.uploadDocument.mockResolvedValue(null)
    await expect(api.anexarArquivoContrato('ct-1', 'emp-1', new File(['x'], 'b.pdf'))).rejects.toThrow()
    expect(sistema.updateContract).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------- importação
describe('importarDoClickup', () => {
  it('chama a função com o login (Bearer) e devolve o id', async () => {
    const buscar = vi.fn(async () => new Response(JSON.stringify({ ok: true, venda_id: 'v9', nova: true }), { status: 200 }))
    vi.stubGlobal('fetch', buscar)
    expect(await api.importarDoClickup('https://app.clickup.com/t/abc')).toEqual({ id: 'v9', nova: true })
    const [url, opcoes] = buscar.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/clickup-importar')
    expect((opcoes.headers as Record<string, string>).Authorization).toBe('Bearer jwt-teste')
    expect(JSON.parse(opcoes.body as string)).toEqual({ link: 'https://app.clickup.com/t/abc' })
  })
  it('erro da função aparece com a mensagem dela', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, erro: 'Card não encontrado no ClickUp' }), { status: 404 }))
    await expect(api.importarDoClickup('x')).rejects.toThrow('Card não encontrado no ClickUp')
  })
  it('resposta sem JSON (ex.: rota inexistente) → mensagem com o código', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>', { status: 404 }))
    await expect(api.importarDoClickup('x')).rejects.toThrow('erro 404')
  })
})

// ---------------------------------------------------------------- comentários (paginação)
describe('comentarios (páginas por cursor)', () => {
  const linhas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, created_at: `2026-11-25T10:00:${String(59 - i).padStart(2, '0')}+00:00` }))
  it('primeira página: mais novos primeiro, sem OFFSET, pede uma linha a mais para saber se tem outra', async () => {
    banco.responder = () => ({ data: linhas(api.COMENTARIOS_POR_PAGINA + 1), error: null })
    const p = await api.comentarios('v1')
    expect(p.itens).toHaveLength(api.COMENTARIOS_POR_PAGINA)
    const ultimo = linhas(api.COMENTARIOS_POR_PAGINA)[api.COMENTARIOS_POR_PAGINA - 1]
    expect(p.proximo).toEqual({ created_at: ultimo.created_at, id: ultimo.id })
    const r = chamadas()[0]
    expect(r.ops).toContainEqual(['order', 'created_at', { ascending: false }])
    expect(r.ops).toContainEqual(['order', 'id', { ascending: false }])
    expect(op(r, 'limit')).toEqual(['limit', api.COMENTARIOS_POR_PAGINA + 1])
    expect(op(r, 'range')).toBeUndefined()
    expect(op(r, 'or')).toBeUndefined()
  })
  it('próxima página começa depois do cursor (created_at, id) — desempate pelo id', async () => {
    banco.responder = () => ({ data: linhas(3), error: null })
    const p = await api.comentarios('v1', { created_at: '2026-11-25T10:00:00.5+00:00', id: 'abc' })
    expect(op(chamadas()[0], 'or')).toEqual([
      'or',
      'created_at.lt."2026-11-25T10:00:00.5+00:00",and(created_at.eq."2026-11-25T10:00:00.5+00:00",id.lt.abc)',
    ])
    expect(p).toEqual({ itens: linhas(3), proximo: null })
  })
  it('erro → exceção', async () => {
    banco.responder = () => ({ data: null, error: { message: 'x' } })
    await expect(api.comentarios('v1')).rejects.toThrow('comentários')
  })
})

// ---------------------------------------------------------------- vínculos
describe('ligarEntregaveis', () => {
  it('já ligado é ignorado (DO NOTHING — só precisa de INSERT)', async () => {
    await api.ligarEntregaveis('v1', ['d1', 'd2'])
    const r = chamadas()[0]
    expect(r.tabela).toBe('venda_totalsafety_entregaveis')
    expect(op(r, 'upsert')).toEqual([
      'upsert',
      [
        { venda_id: 'v1', deliverable_id: 'd1' },
        { venda_id: 'v1', deliverable_id: 'd2' },
      ],
      { onConflict: 'venda_id,deliverable_id', ignoreDuplicates: true },
    ])
  })
  it('lista vazia não chama o banco', async () => {
    await api.ligarEntregaveis('v1', [])
    expect(chamadas()).toHaveLength(0)
  })
})
