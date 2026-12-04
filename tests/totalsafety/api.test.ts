// Testes das regras da aba (src/totalsafety/api.ts): status do contrato, auditoria, renovação, contrato e importação.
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
  getTrainingsByCompany: vi.fn(),
}))

const api = await import('../../src/totalsafety/api')
import type { Contrato, Totalsafety } from '../../src/totalsafety/tipos'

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
    banco.responder = (r) => (r.tabela === 'totalsafety' ? { data: [{ id: 'v1' }], error: null } : { data: null, error: null })
    expect(await api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).toBe(true)
    const [upd, aud] = chamadas()
    expect(op(upd, 'update')).toEqual(['update', { status: 'Cancelado' }])
    expect(upd.ops.filter((o) => o[0] === 'eq')).toEqual([
      ['eq', 'id', 'v1'],
      ['eq', 'status', 'Em andamento'],
    ])
    expect(aud.tabela).toBe('totalsafety_historico')
    expect(op(aud, 'insert')?.[1]).toEqual({ totalsafety_id: 'v1', de: 'Em andamento', para: 'Cancelado', autor: 'Ana', user_id: 'u1' })
  })
  it('se outra pessoa já mudou (0 linhas), devolve false e não grava auditoria', async () => {
    banco.responder = () => ({ data: [], error: null })
    expect(await api.mudarStatus('v1', 'Aguardando iniciar', 'Em andamento', 'Ana', 'u1')).toBe(false)
    expect(chamadas().some((r) => r.tabela === 'totalsafety_historico')).toBe(false)
  })
  it('erro ao mudar → exceção', async () => {
    banco.responder = () => ({ data: null, error: { message: 'x' } })
    await expect(api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).rejects.toThrow('Não foi possível mudar o status')
  })
  it('status mudou mas a auditoria falhou → exceção (não fica mudo)', async () => {
    banco.responder = (r) => (r.tabela === 'totalsafety' ? { data: [{ id: 'v1' }], error: null } : { data: null, error: { message: 'rls' } })
    await expect(api.mudarStatus('v1', 'Em andamento', 'Cancelado', 'Ana', 'u1')).rejects.toThrow('auditoria')
  })
  it('iniciarTotalsafety = Aguardando iniciar → Em andamento', async () => {
    banco.responder = () => ({ data: [{ id: 'v1' }], error: null })
    await api.iniciarTotalsafety('v1', 'Ana', 'u1')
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

// Totalsafety fictício: contrato do grupo (contrato_grupo true) ou um por empresa (false)
const contrato = (fim: string | null, id = 'ct') => ({ id, contract_number: id, end_date: fim }) as unknown as Contrato
const totalsafetyGrupo = (status: Totalsafety['status'], fim: string | null) =>
  ({ status, contrato_grupo: true, contrato: fim ? contrato(fim) : null, empresas: [] }) as unknown as Totalsafety
const totalsafetyPorEmpresa = (status: Totalsafety['status'], fins: (string | null)[]) =>
  ({
    status,
    contrato_grupo: false,
    contrato: null,
    empresas: fins.map((f, i) => ({ company_id: `e${i}`, contract_id: f ? `ct${i}` : null, empresa: { id: `e${i}`, name: `EMPRESA ${i}`, cnpj: null }, contrato: f ? contrato(f, `ct${i}`) : null })),
  }) as unknown as Totalsafety

describe('aRenovar', () => {
  const em30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)
  it('contrato do grupo vencido ou vencendo em até 60 dias entra', () => {
    expect(api.aRenovar(totalsafetyGrupo('Em andamento', '2000-01-01'))).toBe(true)
    expect(api.aRenovar(totalsafetyGrupo('Aguardando iniciar', em30))).toBe(true)
  })
  it('cancelada, sem contrato ou vigente não entra', () => {
    expect(api.aRenovar(totalsafetyGrupo('Cancelado', '2000-01-01'))).toBe(false)
    expect(api.aRenovar(totalsafetyGrupo('Em andamento', null))).toBe(false)
    expect(api.aRenovar(totalsafetyGrupo('Em andamento', '2999-01-01'))).toBe(false)
  })
  it('um contrato por empresa: basta UM a renovar para o Totalsafety entrar', () => {
    expect(api.aRenovar(totalsafetyPorEmpresa('Em andamento', ['2999-01-01', em30]))).toBe(true)
    expect(api.aRenovar(totalsafetyPorEmpresa('Em andamento', ['2999-01-01', null]))).toBe(false)
  })
  it('tipo de contrato não definido: não entra', () => {
    expect(api.aRenovar({ status: 'Em andamento', contrato_grupo: null, contrato: contrato('2000-01-01'), empresas: [] } as unknown as Totalsafety)).toBe(false)
  })
})

describe('contratosDoTotalsafety / renovacaoDoTotalsafety', () => {
  const hoje = new Date(2026, 5, 1)
  it('do grupo: só o contrato do grupo (os das empresas não contam)', () => {
    const v = { ...totalsafetyGrupo('Em andamento', '2027-01-01'), empresas: totalsafetyPorEmpresa('Em andamento', ['2000-01-01']).empresas } as Totalsafety
    expect(api.contratosDoTotalsafety(v).map((c) => c.id)).toEqual(['ct'])
  })
  it('por empresa: o de cada empresa (as sem contrato ficam de fora)', () => {
    expect(api.contratosDoTotalsafety(totalsafetyPorEmpresa('Em andamento', ['2027-01-01', null, '2026-07-01'])).map((c) => c.id)).toEqual(['ct0', 'ct2'])
  })
  it('o Totalsafety mostra o contrato mais urgente: vencido > renovar > vigente; entre iguais, o que vence antes', () => {
    expect(api.renovacaoDoTotalsafety(totalsafetyPorEmpresa('Em andamento', ['2027-01-01', '2026-01-01', '2026-07-01']), hoje).nivel).toBe('vencido')
    expect(api.renovacaoDoTotalsafety(totalsafetyPorEmpresa('Em andamento', ['2027-01-01', '2026-07-01']), hoje).dias).toBe(30)
    expect(api.renovacaoDoTotalsafety(totalsafetyPorEmpresa('Em andamento', ['2027-06-01', '2027-01-01']), hoje).texto).toContain('01/01/2027')
    expect(api.renovacaoDoTotalsafety(totalsafetyPorEmpresa('Em andamento', []), hoje).nivel).toBe('sem-data')
  })
})

// ---------------------------------------------------------------- contrato (funções do sistema)
const dados = { contractNumber: 'CT-1', description: 'd', startDate: '2026-01-01', endDate: '2027-01-01', status: 'ativo', value: '10,00', file: null as File | null }

describe('cadastrarContrato', () => {
  const daEmpresa = { totalsafetyId: 'v1', companyId: 'emp-1', groupId: null }
  const doGrupo = { totalsafetyId: 'v1', companyId: 'emp-1', groupId: 'g1' }
  it('contrato da empresa: addContract do sistema (sem grupo) e liga na empresa do Totalsafety', async () => {
    sistema.addContract.mockResolvedValue({ id: 'ct-1' })
    banco.responder = () => ({ data: [{ company_id: 'emp-1' }], error: null })
    await api.cadastrarContrato(daEmpresa, dados)
    expect(sistema.uploadDocument).not.toHaveBeenCalled()
    expect(sistema.addContract).toHaveBeenCalledWith({ ...dados, file: undefined, companyId: 'emp-1', groupId: null, filePath: null })
    const ligar = chamadas().find((r) => r.tabela === 'totalsafety_empresas')!
    expect(op(ligar, 'update')?.[1]).toEqual({ contract_id: 'ct-1' })
    expect(ligar.ops.filter((o) => o[0] === 'eq')).toEqual([
      ['eq', 'totalsafety_id', 'v1'],
      ['eq', 'company_id', 'emp-1'],
    ])
    expect(chamadas().some((r) => r.tabela === 'totalsafety')).toBe(false)
  })
  it('contrato do grupo: addContract com o grupo (registrado na empresa) e liga no Totalsafety', async () => {
    sistema.addContract.mockResolvedValue({ id: 'ct-g' })
    await api.cadastrarContrato(doGrupo, dados)
    expect(sistema.addContract.mock.calls[0][0]).toMatchObject({ companyId: 'emp-1', groupId: 'g1' })
    const ligar = chamadas().find((r) => r.tabela === 'totalsafety')!
    expect(op(ligar, 'update')?.[1]).toEqual({ contract_id: 'ct-g' })
  })
  it('com arquivo: envia em contracts/<empresa> antes', async () => {
    sistema.uploadDocument.mockResolvedValue('contracts/emp-1/a.pdf')
    sistema.addContract.mockResolvedValue({ id: 'ct-1' })
    banco.responder = () => ({ data: [{ company_id: 'emp-1' }], error: null })
    const f = new File(['x'], 'a.pdf')
    await api.cadastrarContrato(daEmpresa, { ...dados, file: f })
    expect(sistema.uploadDocument).toHaveBeenCalledWith(f, 'contracts/emp-1')
    expect(sistema.addContract.mock.calls[0][0].filePath).toBe('contracts/emp-1/a.pdf')
  })
  it('upload falhou → não cadastra contrato', async () => {
    sistema.uploadDocument.mockResolvedValue(null)
    await expect(api.cadastrarContrato(daEmpresa, { ...dados, file: new File(['x'], 'a.pdf') })).rejects.toThrow('arquivo')
    expect(sistema.addContract).not.toHaveBeenCalled()
  })
  it('addContract falhou → não liga ao Totalsafety', async () => {
    sistema.addContract.mockResolvedValue(null)
    await expect(api.cadastrarContrato(daEmpresa, dados)).rejects.toThrow('cadastrar o contrato')
    expect(chamadas()).toHaveLength(0)
  })
  it('empresa saiu do Totalsafety no meio (0 linhas): avisa', async () => {
    sistema.addContract.mockResolvedValue({ id: 'ct-1' })
    banco.responder = () => ({ data: [], error: null })
    await expect(api.cadastrarContrato(daEmpresa, dados)).rejects.toThrow('não está mais neste contrato')
  })
})

// ---------------------------------------------------------------- grupo e empresas do Totalsafety
describe('definirGrupo', () => {
  it('primeira vez: só grava o grupo (não apaga nada)', async () => {
    await api.definirGrupo('v1', 'g1', null)
    expect(chamadas().map((r) => r.tabela)).toEqual(['totalsafety'])
    expect(op(chamadas()[0], 'update')?.[1]).toEqual({ group_id: 'g1' })
  })
  it('trocar de grupo: tira as empresas marcadas e o contrato do grupo', async () => {
    await api.definirGrupo('v1', 'g2', 'g1')
    const [apagar, gravar] = chamadas()
    expect(apagar.tabela).toBe('totalsafety_empresas')
    expect(op(apagar, 'delete')).toBeTruthy()
    expect(op(apagar, 'eq')).toEqual(['eq', 'totalsafety_id', 'v1'])
    expect(op(gravar, 'update')?.[1]).toEqual({ group_id: 'g2', contract_id: null })
  })
  it('mesmo grupo de novo: não apaga nada', async () => {
    await api.definirGrupo('v1', 'g1', 'g1')
    expect(chamadas().some((r) => op(r, 'delete'))).toBe(false)
  })
})

describe('marcar / desmarcar empresa', () => {
  it('marcar não duplica (já marcada é ignorada)', async () => {
    await api.marcarEmpresa('v1', 'e1')
    const r = chamadas()[0]
    expect(r.tabela).toBe('totalsafety_empresas')
    expect(op(r, 'upsert')).toEqual(['upsert', { totalsafety_id: 'v1', company_id: 'e1' }, { onConflict: 'totalsafety_id,company_id', ignoreDuplicates: true }])
  })
  it('desmarcar apaga só o vínculo daquela empresa neste Totalsafety', async () => {
    await api.desmarcarEmpresa('v1', 'e1')
    const r = chamadas()[0]
    expect(r.tabela).toBe('totalsafety_empresas')
    expect(r.ops.filter((o) => o[0] === 'eq')).toEqual([
      ['eq', 'totalsafety_id', 'v1'],
      ['eq', 'company_id', 'e1'],
    ])
  })
  it('cadastrar empresa: no grupo do Totalsafety, pela função do sistema', async () => {
    const add = (await import('../../src/services/storageService')).addCompany as unknown as ReturnType<typeof vi.fn>
    add.mockResolvedValue({ id: 'e9', name: 'NOVA' })
    await api.cadastrarEmpresa({ nome: ' NOVA ', cnpj: '00.000.000/0001-91', grupoId: 'g1', regiao: 'Natal' })
    expect(add).toHaveBeenCalledWith({ name: 'NOVA', cnpj: '00.000.000/0001-91', groupId: 'g1', category: 'TotalSafety', region: 'Natal', phone: undefined })
  })
})

describe('contratosDisponiveis', () => {
  it('do grupo: só os contratos marcados com o grupo', async () => {
    await api.contratosDisponiveis([], 'g1', true)
    expect(chamadas()[0].ops.find((o) => o[0] === 'eq')).toEqual(['eq', 'group_id', 'g1'])
  })
  it('da empresa: os registrados nela, sem os do grupo', async () => {
    await api.contratosDisponiveis(['e1'], null, false)
    const ops = chamadas()[0].ops
    expect(ops.find((o) => o[0] === 'in')).toEqual(['in', 'company_id', ['e1']])
    expect(ops.find((o) => o[0] === 'is')).toEqual(['is', 'group_id', null])
  })
  it('sem grupo / sem empresa: nem consulta', async () => {
    expect(await api.contratosDisponiveis([], null, true)).toEqual([])
    expect(await api.contratosDisponiveis([], 'g1', false)).toEqual([])
    expect(chamadas()).toHaveLength(0)
  })
  it('do grupo com empresas marcadas: os do grupo e os que ainda são só dessas empresas', async () => {
    await api.contratosDisponiveis(['e1', 'e2'], 'g1', true)
    expect(chamadas()[0].ops.find((o) => o[0] === 'or')).toEqual(['or', 'group_id.eq.g1,and(company_id.in.(e1,e2),group_id.is.null)'])
  })
})

describe('ligarContratoGrupo', () => {
  it('contrato que já é do grupo: só liga ao Totalsafety (não mexe no contrato)', async () => {
    await api.ligarContratoGrupo('v1', 'c1')
    expect(sistema.updateContract).not.toHaveBeenCalled()
    expect(op(chamadas()[0], 'update')).toEqual(['update', { contract_id: 'c1' }])
  })
  it('contrato da empresa: passa a valer para o grupo (função do sistema) e liga', async () => {
    sistema.updateContract.mockResolvedValue({ id: 'c1' })
    await api.ligarContratoGrupo('v1', 'c1', 'g1')
    expect(sistema.updateContract).toHaveBeenCalledWith('c1', { groupId: 'g1' })
    expect(op(chamadas()[0], 'update')).toEqual(['update', { contract_id: 'c1' }])
  })
  it('se não conseguir marcar o grupo, não liga ao Totalsafety', async () => {
    sistema.updateContract.mockResolvedValue(null)
    await expect(api.ligarContratoGrupo('v1', 'c1', 'g1')).rejects.toThrow('marcar o contrato como do grupo')
    expect(chamadas()).toHaveLength(0)
  })
})

describe('empresaRegistroGrupo / qtdEmpresas', () => {
  const emp = (id: string, cnpj: string) => ({ company_id: id, contract_id: null, empresa: { id, name: id, cnpj }, contrato: null })
  const empresas = [emp('alfa', '00.000.000/0001-01'), emp('card', '00.000.000/0001-91')]
  it('sem contrato ligado: a empresa do card (mesmo CNPJ), não a primeira', () => {
    expect(api.empresaRegistroGrupo({ contrato: null, cnpj: '00000000000191', empresas })).toBe('card')
  })
  it('com contrato ligado: a empresa do contrato', () => {
    expect(api.empresaRegistroGrupo({ contrato: { company_id: 'alfa' } as Contrato, cnpj: '00.000.000/0001-91', empresas })).toBe('alfa')
  })
  it('card de empresa que não está marcada: a primeira do Totalsafety; sem empresas: nenhuma', () => {
    expect(api.empresaRegistroGrupo({ contrato: null, cnpj: '11.111.111/0001-11', empresas })).toBe('alfa')
    expect(api.empresaRegistroGrupo({ contrato: null, cnpj: null, empresas: [] })).toBeNull()
  })
  it('plural certo', () => {
    expect(api.qtdEmpresas(1)).toBe('1 empresa')
    expect(api.qtdEmpresas(2)).toBe('2 empresas')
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
    const buscar = vi.fn(async () => new Response(JSON.stringify({ ok: true, totalsafety_id: 'v9', nova: true }), { status: 200 }))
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
    expect(r.tabela).toBe('totalsafety_entregaveis')
    expect(op(r, 'upsert')).toEqual([
      'upsert',
      [
        { totalsafety_id: 'v1', deliverable_id: 'd1' },
        { totalsafety_id: 'v1', deliverable_id: 'd2' },
      ],
      { onConflict: 'totalsafety_id,deliverable_id', ignoreDuplicates: true },
    ])
  })
  it('lista vazia não chama o banco', async () => {
    await api.ligarEntregaveis('v1', [])
    expect(chamadas()).toHaveLength(0)
  })
})

// ---------------------------------------------------------------- escopo do contrato (gravado no banco)
describe('carregarEscopo', () => {
  const ESCOPO = { titulo: 'DO OBJETO', paragrafos: [], grupos: [{ numero: '1.1.1', titulo: 'Programas', itens: [] }], observacoes: [] }
  const tabelaEscopo = (r: { tabela: string }) => r.tabela === 'totalsafety_escopo_contrato'

  it('já gravado deste mesmo arquivo: vem do banco e não lê o PDF', async () => {
    banco.responder = () => ({ data: { escopo: ESCOPO, arquivo: 'contracts/c1/a.pdf', lido_em: '2026-01-01T10:00:00Z' }, error: null })
    const ler = vi.fn()
    const r = await api.carregarEscopo('c1', 'contracts/c1/a.pdf', 'u1', ler)
    expect(r).toMatchObject({ escopo: ESCOPO, arquivo: 'contracts/c1/a.pdf' })
    expect(ler).not.toHaveBeenCalled()
    expect(chamadas().some((c) => op(c, 'upsert'))).toBe(false)
  })

  it('arquivo trocado: lê o PDF novo e grava por cima (upsert por contrato, em nome do usuário)', async () => {
    banco.responder = (r) => {
      if (op(r as never, 'upsert')) return { data: { escopo: ESCOPO, arquivo: 'contracts/c1/novo.pdf', lido_em: 'x' }, error: null }
      return { data: { escopo: ESCOPO, arquivo: 'contracts/c1/velho.pdf', lido_em: 'x' }, error: null }
    }
    const ler = vi.fn(async () => ({ escopo: ESCOPO }))
    const r = await api.carregarEscopo('c1', 'contracts/c1/novo.pdf', 'u1', ler)
    expect(ler).toHaveBeenCalledOnce()
    const up = chamadas().find((c) => op(c, 'upsert'))!
    expect(tabelaEscopo(up)).toBe(true)
    expect(op(up, 'upsert')?.[1]).toMatchObject({ contract_id: 'c1', arquivo: 'contracts/c1/novo.pdf', escopo: ESCOPO, user_id: 'u1' })
    expect(op(up, 'upsert')?.[2]).toEqual({ onConflict: 'contract_id' })
    expect(r).toMatchObject({ arquivo: 'contracts/c1/novo.pdf' })
  })

  it('nada gravado: lê e grava', async () => {
    banco.responder = (r) => (op(r as never, 'upsert') ? { data: { escopo: ESCOPO, arquivo: 'a.pdf', lido_em: 'x' }, error: null } : { data: null, error: null })
    await api.carregarEscopo('c1', 'a.pdf', 'u1', async () => ({ escopo: ESCOPO }))
    expect(chamadas().filter((c) => op(c, 'upsert'))).toHaveLength(1)
  })

  it('PDF sem a Cláusula 1: devolve o aviso e não grava', async () => {
    const r = await api.carregarEscopo('c1', 'a.pdf', 'u1', async () => ({ erro: 'sem cláusula' }))
    expect(r).toEqual({ erro: 'sem cláusula' })
    expect(chamadas().some((c) => op(c, 'upsert'))).toBe(false)
  })

  it('falha ao gravar aparece (não some calado)', async () => {
    banco.responder = (r) => (op(r as never, 'upsert') ? { data: null, error: { message: 'rls' } } : { data: null, error: null })
    await expect(api.carregarEscopo('c1', 'a.pdf', 'u1', async () => ({ escopo: ESCOPO }))).rejects.toThrow('não consegui gravar')
  })
})

// ---------------------------------------------------------------- valor: só Admin da Diretoria / IPA
describe('totalsafetyDaLinha (valor restrito)', () => {
  const contrato = { id: 'c1', contract_number: 'CT-1', description: null, start_date: null, end_date: null, status: null, value: '1000.00', file_path: null }
  const linha = (restrito: { valor: number | string | null } | null) =>
    ({ id: 'v1', titulo: 'Contrato teste', contrato, restrito }) as unknown as Parameters<typeof api.totalsafetyDaLinha>[0]

  it('com permissão (o banco devolveu a linha restrita): valor do Totalsafety e do contrato', () => {
    const v = api.totalsafetyDaLinha(linha({ valor: '12345.50' }))
    expect(v).toMatchObject({ verValor: true, valor: 12345.5 })
    expect(v.contrato?.value).toBe('1000.00')
    expect(v).not.toHaveProperty('restrito')
  })
  it('sem permissão (RLS não devolve): sem valor nenhum, nem o do contrato', () => {
    const v = api.totalsafetyDaLinha(linha(null))
    expect(v).toMatchObject({ verValor: false, valor: null })
    expect(v.contrato?.value).toBeNull()
  })
  it('sem permissão: apaga também o valor do contrato de cada empresa; empresas em ordem de nome', () => {
    const l = {
      ...linha(null),
      empresas: [
        { company_id: 'e2', contract_id: 'c2', empresa: { id: 'e2', name: 'ZETA TESTE', cnpj: null }, contrato: { ...contrato, id: 'c2', value: '500.00' } },
        { company_id: 'e1', contract_id: null, empresa: { id: 'e1', name: 'ALFA TESTE', cnpj: null }, contrato: null },
      ],
    } as unknown as Parameters<typeof api.totalsafetyDaLinha>[0]
    const v = api.totalsafetyDaLinha(l)
    expect(v.empresas.map((e) => e.empresa?.name)).toEqual(['ALFA TESTE', 'ZETA TESTE'])
    expect(v.empresas[1].contrato?.value).toBeNull()
  })
  it('com permissão e Totalsafety sem valor: mostra vazio, mas continua liberado', () => {
    expect(api.totalsafetyDaLinha(linha({ valor: null }))).toMatchObject({ verValor: true, valor: null })
  })
  it('a consulta pede o valor pela tabela restrita', async () => {
    banco.responder = () => ({ data: [], error: null })
    await api.listarTotalsafety()
    expect(op(chamadas()[0], 'select')?.[1]).toContain('restrito:totalsafety_restrito(valor)')
  })
})
