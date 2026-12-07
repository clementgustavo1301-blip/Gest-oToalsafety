// Testes do Portal do cliente (docs/portal-cliente.md): senha, sessão, login com bloqueio, escopo por grupo/empresa,
// SGG só da empresa do acesso, cache e a gestão de acessos pela equipe. Supabase e SGG simulados; dados fictícios.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { baseFicticia, bancoFalso, E1, E2, E3, E4, G1, G2 } from './_banco.js'

const acesso = vi.hoisted(() => ({ resultado: null, sb: null }))
vi.mock('../../api/sgg.js', () => ({ conferirAcesso: vi.fn(async () => acesso.resultado) }))
vi.mock('../../api/_portal.js', async (original) => ({ ...(await original()), supabasePortal: () => acesso.sb }))

const P = await import('../../api/_portal.js')
const portal = await import('../../api/portal.js')
const acessos = await import('../../api/portal-acessos.js')

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres!!'

const pedido = (url, { metodo = 'GET', corpo, cookie, bearer } = {}) =>
  new Request(`https://x${url}`, {
    method: metodo,
    headers: {
      ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie: `portal_sessao=${cookie}` } : {}),
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  })

async function criarAcesso(sb, alvo, email = 'cliente@teste.com', senha = 'SenhaTeste123') {
  const linha = { [alvo.grupo ? 'group_id' : 'company_id']: alvo.grupo ?? alvo.empresa, email, senha_hash: await P.resumirSenha(senha) }
  const { data } = await sb.from('portal_acessos').insert(linha).select().single()
  return data
}

beforeEach(() => {
  acesso.resultado = null
  acesso.sb = bancoFalso(baseFicticia())
  vi.stubEnv('PORTAL_SESSAO_SEGREDO', SEGREDO)
  vi.stubEnv('SGG_API_KEY', 'chave-ficticia')
  vi.stubEnv('SGG_BASE_URL', 'https://sgg.teste/api/v3')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------- senha e sessão
describe('senha', () => {
  it('gerada: 12 caracteres, sem letras que confundem', () => {
    const s = P.gerarSenha()
    expect(s).toHaveLength(12)
    expect(s).not.toMatch(/[Il1O0]/)
  })
  it('resumo não contém a senha e confere só a certa', async () => {
    const r = await P.resumirSenha('MinhaSenha99')
    expect(r).toMatch(/^scrypt\$16384\$8\$1\$/)
    expect(r).not.toContain('MinhaSenha99')
    expect(await P.conferirSenha('MinhaSenha99', r)).toBe(true)
    expect(await P.conferirSenha('minhasenha99', r)).toBe(false)
    expect(await P.conferirSenha('', r)).toBe(false)
    expect(await P.conferirSenha('x', 'lixo')).toBe(false)
  })
  it('mesma senha gera resumos diferentes (sal)', async () => {
    expect(await P.resumirSenha('abc')).not.toBe(await P.resumirSenha('abc'))
  })
})

describe('sessão', () => {
  const a = { id: 'acesso-1', sessao_versao: 3 }
  it('assina e lê', () => {
    expect(P.lerSessao(P.criarSessao(a, SEGREDO), SEGREDO)).toEqual({ a: 'acesso-1', v: 3 })
  })
  it('recusa segredo errado, token alterado e vencido', () => {
    const t = P.criarSessao(a, SEGREDO)
    expect(P.lerSessao(t, 'outro-segredo-qualquer-com-32-caracteres')).toBeNull()
    const [corpo, ass] = t.split('.')
    const falso = Buffer.from(JSON.stringify({ a: 'acesso-2', v: 3, e: 9e9 })).toString('base64url')
    expect(P.lerSessao(`${falso}.${ass}`, SEGREDO)).toBeNull()
    expect(P.lerSessao(`${corpo}.${ass}x`, SEGREDO)).toBeNull()
    expect(P.lerSessao(t, SEGREDO, Date.now() + 13 * 3600_000)).toBeNull()
    expect(P.lerSessao('', SEGREDO)).toBeNull()
  })
  it('cookie: HttpOnly, Secure, SameSite=Strict, só /api/portal', () => {
    const c = P.cookieSessao('tk')
    for (const p of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/portal']) expect(c).toContain(p)
  })
})

// ---------------------------------------------------------------- login
const entrar = (email, senha) => portal.POST(pedido('/api/portal?acao=entrar', { metodo: 'POST', corpo: { email, senha } }))
const cookieDaResposta = (r) => r.headers.get('set-cookie')?.match(/portal_sessao=([^;]*)/)?.[1]

describe('entrar', () => {
  it('certo: grava cookie e zera falhas', async () => {
    const a = await criarAcesso(acesso.sb, { grupo: G1 })
    a.falhas = 2
    const r = await entrar('  Cliente@Teste.com ', 'SenhaTeste123')
    expect(r.status).toBe(200)
    expect(cookieDaResposta(r)).toBeTruthy()
    expect(acesso.sb.tabelas.portal_acessos[0].falhas).toBe(0)
    expect(acesso.sb.tabelas.portal_acessos[0].ultimo_acesso).toBeTruthy()
  })
  it('e-mail inexistente e senha errada dão a mesma mensagem', async () => {
    await criarAcesso(acesso.sb, { grupo: G1 })
    const r1 = await entrar('ninguem@teste.com', 'x')
    const r2 = await entrar('cliente@teste.com', 'errada')
    expect(r1.status).toBe(401)
    expect(r2.status).toBe(401)
    expect((await r1.json()).erro).toBe((await r2.json()).erro)
  })
  it('5 erradas bloqueiam por 15 min, mesmo com a senha certa depois', async () => {
    await criarAcesso(acesso.sb, { grupo: G1 })
    for (let i = 0; i < 4; i++) expect((await entrar('cliente@teste.com', 'errada')).status).toBe(401)
    const quinta = await entrar('cliente@teste.com', 'errada')
    expect((await quinta.json()).erro).toMatch(/15 min/)
    expect((await entrar('cliente@teste.com', 'SenhaTeste123')).status).toBe(429)
  })
  it('desativado não entra', async () => {
    const a = await criarAcesso(acesso.sb, { grupo: G1 })
    a.ativo = false
    acesso.sb.tabelas.portal_acessos[0].ativo = false
    expect((await entrar('cliente@teste.com', 'SenhaTeste123')).status).toBe(403)
  })
  it('sem PORTAL_SESSAO_SEGREDO: erro de configuração, sem consultar nada', async () => {
    vi.stubEnv('PORTAL_SESSAO_SEGREDO', '')
    const r = await entrar('cliente@teste.com', 'x')
    expect(r.status).toBe(500)
    expect(acesso.sb.chamadas).toHaveLength(0)
  })
  it('sair apaga o cookie', async () => {
    const r = await portal.POST(pedido('/api/portal?acao=sair', { metodo: 'POST' }))
    expect(r.headers.get('set-cookie')).toMatch(/Max-Age=0/)
  })
})

// ---------------------------------------------------------------- dados por escopo
async function logar(alvo, email) {
  await criarAcesso(acesso.sb, alvo, email)
  return cookieDaResposta(await entrar(email, 'SenhaTeste123'))
}
const dados = (cookie, extra = '') => portal.GET(pedido(`/api/portal?acao=dados${extra}`, { cookie }))

describe('dados', () => {
  it('sem sessão → 401', async () => {
    expect((await dados('')).status).toBe(401)
  })
  it('acesso do grupo: só as empresas, programas e eventos do grupo', async () => {
    const b = await (await dados(await logar({ grupo: G1 }, 'grupo@teste.com'))).json()
    expect(b.cliente).toMatchObject({ tipo: 'grupo', nome: '01 - GRUPO TESTE' })
    expect(b.empresas.map((e) => e.id).sort()).toEqual([E1, E2].sort())
    expect(b.empresas.find((e) => e.id === E1).cnpj).toBe('11111111000111')
    expect(b.programas.map((p) => p.id)).toEqual(['d1'])
    expect(b.programas[0]).toMatchObject({ titulo: 'PGR', arquivo: true })
    expect(b.eventos.map((e) => e.id)).toEqual(['t1'])
    expect(b.eventos[0].tipo).toBe('Visita')
    expect(b.eventos[0]).not.toHaveProperty('description')
    expect(b.turmas).toEqual([])
    expect(JSON.stringify(b)).not.toContain('OUTRO CLIENTE')
  })
  it('acesso da empresa: só ela', async () => {
    const b = await (await dados(await logar({ empresa: E2 }, 'empresa@teste.com'))).json()
    expect(b.empresas.map((e) => e.id)).toEqual([E2])
    expect(b.programas).toEqual([])
    expect(b.eventos.map((e) => e.id)).toEqual(['t1'])
  })
  it('resetar a senha derruba a sessão aberta', async () => {
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    acesso.sb.tabelas.portal_acessos[0].sessao_versao += 1
    expect((await dados(c)).status).toBe(401)
  })
  it('desativado derruba a sessão aberta', async () => {
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    acesso.sb.tabelas.portal_acessos[0].ativo = false
    expect((await dados(c)).status).toBe(401)
  })
  it('prévia da equipe: com login da equipe vê o grupo pedido', async () => {
    const r = await portal.GET(pedido(`/api/portal?acao=dados&previa=grupo:${G2}`, { bearer: 'tk-equipe' }))
    const b = await r.json()
    expect(b.previa).toBe(true)
    expect(b.empresas.map((e) => e.id)).toEqual([E3])
  })
  it('prévia sem acesso da equipe → recusada', async () => {
    acesso.resultado = [403, 'L403', 'Sem acesso']
    expect((await portal.GET(pedido(`/api/portal?acao=dados&previa=grupo:${G2}`, { bearer: 'tk' }))).status).toBe(403)
  })
})

// ---------------------------------------------------------------- SGG
const respostaSgg = (corpo, status = 200) => ({ status, ok: status < 400, text: async () => JSON.stringify(corpo) })

/** SGG falso: empresa pelo CNPJ e exames que misturam outro cadastro (filtro do SGG "errado"). */
function sggFalso() {
  return vi.fn(async (u) => {
    const url = new URL(u)
    const recurso = url.pathname.split('/').filter(Boolean).pop()
    if (recurso === 'empresa') {
      // devolve todas as empresas (filtro errado): o portal tem que conferir o CNPJ
      return respostaSgg({ resultado: [{ id_empresa: '643', nome: 'UM SGG', CNPJ: '11.111.111/0001-11' }, { id_empresa: '999', nome: 'OUTRA', CNPJ: '33.333.333/0001-33' }], temProximaPagina: false })
    }
    if (recurso === 'exames-realizados') {
      return respostaSgg({
        resultado: [
          { id_exames_lancados: '1', id_empresa: '643', id_funcionario: '7', nome_funcionario: 'FULANO TESTE', data_exames_lancados: '2026-11-05', tipo_exame: 'PERIODICO', exame: 'AVALIACAO CLINICA', codigo_exame: '0', resultado_atestado: 'Apto', data_proximo_exame: '2027-11-05', link_aso: 'https://sgg.teste/aso/1', resultado: 'NORMAL', cpf: '000.000.000-00' },
          { id_exames_lancados: '2', id_empresa: '999', id_funcionario: '8', nome_funcionario: 'DE OUTRO CLIENTE', data_exames_lancados: '2026-11-06', codigo_exame: '0' },
        ],
        temProximaPagina: false,
      })
    }
    return respostaSgg({ statusCode: 'D001', statusMsg: 'vazio' })
  })
}

describe('consultas ao SGG', () => {
  const sgg = (cookie, q) => portal.GET(pedido(`/api/portal?acao=sgg&${q}`, { cookie }))

  it('empresa fora do acesso → 404, sem chamar o SGG', async () => {
    const buscar = sggFalso()
    vi.stubGlobal('fetch', buscar)
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    expect((await sgg(c, `tipo=exames&empresa=${E3}&mes=2026-11`)).status).toBe(404)
    expect(buscar).not.toHaveBeenCalled()
  })
  it('tipo e mês inválidos → 400', async () => {
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    expect((await sgg(c, `tipo=contas&empresa=${E1}&mes=2026-11`)).status).toBe(400)
    expect((await sgg(c, `tipo=exames&empresa=${E1}&mes=1999-01`)).status).toBe(400)
    expect((await sgg(c, `tipo=exames&empresa=${E1}&mes=2026-13`)).status).toBe(400)
  })
  it('cadastro pelo CNPJ: descarta os de outro CNPJ', async () => {
    vi.stubGlobal('fetch', sggFalso())
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    const b = await (await sgg(c, `tipo=empresa&empresa=${E1}`)).json()
    expect(b.itens).toEqual([{ idSgg: '643', nome: 'UM SGG', empresa: E1 }])
  })
  it('exames: só do cadastro da empresa e só os campos da tela (sem resultado e sem CPF)', async () => {
    const buscar = sggFalso()
    vi.stubGlobal('fetch', buscar)
    const mes = new Date().toISOString().slice(0, 7)
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    const b = await (await sgg(c, `tipo=exames&empresa=${E1}&mes=${mes}`)).json()
    expect(b.itens).toHaveLength(1)
    expect(b.itens[0]).toMatchObject({ id: '1', idSgg: '643', apto: 'Apto', clinico: true, link: 'https://sgg.teste/aso/1' })
    expect(JSON.stringify(b)).not.toMatch(/NORMAL|000\.000|DE OUTRO CLIENTE/)
    // só GET, com a chave no Basic
    for (const [, opcoes] of buscar.mock.calls) {
      expect(opcoes?.method ?? 'GET').toBe('GET')
      expect(opcoes.headers.Authorization).toMatch(/^Basic /)
    }
    const urlExames = buscar.mock.calls.map(([u]) => new URL(u)).find((u) => u.pathname.includes('exames-realizados'))
    expect(urlExames.searchParams.get('empresa')).toBe('643')
  })
  it('segunda vez vem do cache, sem chamar o SGG', async () => {
    const buscar = sggFalso()
    vi.stubGlobal('fetch', buscar)
    const mes = new Date().toISOString().slice(0, 7)
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    expect((await (await sgg(c, `tipo=exames&empresa=${E1}&mes=${mes}`)).json()).cache).toBe(false)
    const n = buscar.mock.calls.length
    const b = await (await sgg(c, `tipo=exames&empresa=${E1}&mes=${mes}`)).json()
    expect(b.cache).toBe(true)
    expect(b.itens).toHaveLength(1)
    expect(buscar.mock.calls.length).toBe(n)
  })
  it('limite do SGG → 429 para a tela esperar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respostaSgg({ erro: 'S429', msg: 'limite excedido' }, 429)))
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    expect((await sgg(c, `tipo=empresa&empresa=${E1}`)).status).toBe(429)
  })
  it('empresa com CNPJ inválido: nenhum cadastro, sem chamar o SGG', async () => {
    const buscar = sggFalso()
    vi.stubGlobal('fetch', buscar)
    acesso.sb.tabelas.companies[1].cnpj = '123'
    const c = await logar({ grupo: G1 }, 'grupo@teste.com')
    expect((await (await sgg(c, `tipo=empresa&empresa=${E2}`)).json()).itens).toEqual([])
    expect(buscar).not.toHaveBeenCalled()
  })
})

describe('validade do cache', () => {
  const agora = new Date(2026, 11, 7)
  it('mês atual e anterior: 6 h; mais antigo: 7 dias', () => {
    expect(P.validadeCache('exames', '2026-12', agora)).toBe(6 * 3600_000)
    expect(P.validadeCache('exames', '2026-11', agora)).toBe(6 * 3600_000)
    expect(P.validadeCache('exames', '2026-10', agora)).toBe(7 * 24 * 3600_000)
    expect(P.validadeCache('funcionarios', '', agora)).toBe(6 * 3600_000)
  })
  it('limites do mês', () => {
    expect(P.limitesMes('2026-02')).toEqual({ de: '2026-02-01', ate: '2026-02-28' })
  })
})

// ---------------------------------------------------------------- equipe
const equipe = (metodo, { query = '', corpo } = {}) =>
  metodo === 'GET'
    ? acessos.GET(pedido(`/api/portal-acessos${query}`, { bearer: 'tk-equipe' }))
    : acessos.POST(pedido('/api/portal-acessos', { metodo: 'POST', corpo, bearer: 'tk-equipe' }))

describe('acessos pela equipe', () => {
  it('sem acesso da equipe → 403, sem gravar', async () => {
    acesso.resultado = [403, 'L403', 'Sem acesso']
    const r = await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'a@teste.com' } })
    expect(r.status).toBe(403)
    expect(acesso.sb.tabelas.portal_acessos).toHaveLength(0)
  })
  it('criar: devolve a senha uma vez e guarda só o resumo', async () => {
    const b = await (await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: ' Novo@Teste.com ' } })).json()
    expect(b.senha).toHaveLength(12)
    expect(b.acesso.email).toBe('novo@teste.com')
    expect(b.acesso).not.toHaveProperty('senha_hash')
    const linha = acesso.sb.tabelas.portal_acessos[0]
    expect(linha.senha_hash).not.toContain(b.senha)
    expect(await P.conferirSenha(b.senha, linha.senha_hash)).toBe(true)
    expect(linha.criado_por).toBe('usuario-equipe')
    // o cliente entra com ela
    expect((await entrar('novo@teste.com', b.senha)).status).toBe(200)
  })
  it('e-mail repetido → 409; e-mail inválido e grupo inexistente → recusados', async () => {
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'a@teste.com' } })
    expect((await equipe('POST', { corpo: { acao: 'criar', empresa: E1, email: 'A@teste.com' } })).status).toBe(409)
    expect((await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'sem-arroba' } })).status).toBe(400)
    expect((await equipe('POST', { corpo: { acao: 'criar', grupo: '99999999-9999-4999-8999-999999999999', email: 'b@teste.com' } })).status).toBe(404)
    expect((await equipe('POST', { corpo: { acao: 'criar', email: 'c@teste.com' } })).status).toBe(400)
  })
  it('listar: sem senha nem resumo', async () => {
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'a@teste.com' } })
    const b = await (await equipe('GET', { query: `?grupo=${G1}` })).json()
    expect(b.acessos).toHaveLength(1)
    expect(JSON.stringify(b)).not.toMatch(/senha_hash|scrypt/)
    expect((await (await equipe('GET', { query: `?grupo=${G2}` })).json()).acessos).toHaveLength(0)
  })
  it('resetar: senha nova vale, a antiga não, sessão aberta cai, bloqueio sai', async () => {
    const criado = await (await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'a@teste.com' } })).json()
    const c = cookieDaResposta(await entrar('a@teste.com', criado.senha))
    acesso.sb.tabelas.portal_acessos[0].bloqueado_ate = new Date(Date.now() + 600_000).toISOString()
    const novo = await (await equipe('POST', { corpo: { acao: 'resetar', id: criado.acesso.id } })).json()
    expect(novo.senha).not.toBe(criado.senha)
    expect((await dados(c)).status).toBe(401)
    expect((await entrar('a@teste.com', criado.senha)).status).toBe(401)
    expect((await entrar('a@teste.com', novo.senha)).status).toBe(200)
  })
  it('desativar e ativar', async () => {
    const criado = await (await equipe('POST', { corpo: { acao: 'criar', empresa: E1, email: 'a@teste.com' } })).json()
    await equipe('POST', { corpo: { acao: 'ativo', id: criado.acesso.id, ativo: false } })
    expect((await entrar('a@teste.com', criado.senha)).status).toBe(403)
    await equipe('POST', { corpo: { acao: 'ativo', id: criado.acesso.id, ativo: true } })
    expect((await entrar('a@teste.com', criado.senha)).status).toBe(200)
    expect((await equipe('POST', { corpo: { acao: 'ativo', id: criado.acesso.id } })).status).toBe(400)
  })
})

// ---------------------------------------------------------------- isolamento entre clientes (crítico)
/** SGG falso por empresa: cada CNPJ tem um cadastro; toda lista ainda mistura um registro do cadastro 999 (outro cliente). */
function sggPorEmpresa({ semIdEmpresa = false } = {}) {
  const cadastros = { '11.111.111/0001-11': '643', '22.222.222/0001-22': '644', '33.333.333/0001-33': '999' }
  return vi.fn(async (u) => {
    const url = new URL(u)
    const recurso = url.pathname.split('/').filter(Boolean).pop()
    if (recurso === 'empresa') {
      const cnpj = url.searchParams.get('cnpj_cpf')
      const id = cadastros[cnpj]
      return respostaSgg({ resultado: id ? [{ id_empresa: semIdEmpresa ? '' : id, nome: `CAD ${id}`, CNPJ: cnpj }] : [], temProximaPagina: false })
    }
    const pedida = url.searchParams.get('empresa') ?? url.searchParams.get('id_empresa')
    const reg = (id, n) => ({
      id_exames_lancados: `${id}-${n}`, id_agendamento: `${id}-${n}`, id_funcionario: `${id}-${n}`, id_empresa: id,
      nome_funcionario: `PESSOA DO ${id}`, nome: `PESSOA DO ${id}`, data_exames_lancados: '2026-11-05', data_agendamento: '2026-11-05', codigo_exame: '0', situacao: 'Ativo',
    })
    return respostaSgg({
      resultado: [reg(pedida, 1), reg('999', 2), { ...reg(pedida, 3), id_empresa: undefined }],
      temProximaPagina: false,
    })
  })
}

describe('isolamento entre clientes', () => {
  const sgg = (cookie, q, extra = {}) => portal.GET(pedido(`/api/portal?acao=sgg&${q}`, { cookie, ...extra }))
  const mes = new Date().toISOString().slice(0, 7)
  const TIPOS_SGG = ['empresa', 'exames', 'proximos', 'agenda', 'funcionarios']
  const consulta = (tipo, empresa) => `tipo=${tipo}&empresa=${empresa}${tipo === 'empresa' || tipo === 'funcionarios' ? '' : `&mes=${mes}`}`

  it('dois clientes logados ao mesmo tempo: cada um só vê o seu', async () => {
    const c1 = await logar({ grupo: G1 }, 'um@teste.com')
    const c2 = await logar({ grupo: G2 }, 'dois@teste.com')
    const b1 = await (await dados(c1)).json()
    const b2 = await (await dados(c2)).json()
    expect(b1.empresas.map((e) => e.id).sort()).toEqual([E1, E2].sort())
    expect(b2.empresas.map((e) => e.id)).toEqual([E3])
    const t1 = JSON.stringify(b1)
    const t2 = JSON.stringify(b2)
    for (const x of [E3, G2, 'OUTRO CLIENTE', '33333333000133', '"d3"', '"t2"', 'NR-35']) expect(t1).not.toContain(x)
    for (const x of [E1, E2, G1, 'GRUPO TESTE', 'EMPRESA TESTE', '11111111000111', '22222222000122', '"d1"', '"t1"']) expect(t2).not.toContain(x)
  })

  it('acesso de uma empresa não vê a empresa irmã do mesmo grupo', async () => {
    const buscar = sggPorEmpresa()
    vi.stubGlobal('fetch', buscar)
    const c = await logar({ empresa: E2 }, 'empresa@teste.com')
    const b = await (await dados(c)).json()
    expect(b.cliente).toMatchObject({ tipo: 'empresa', id: E2 })
    expect(b.grupos).toEqual([])
    const t = JSON.stringify(b)
    for (const x of [E1, 'EMPRESA TESTE UM', 'GRUPO TESTE', '"d1"']) expect(t).not.toContain(x)
    for (const tipo of TIPOS_SGG) expect((await sgg(c, consulta(tipo, E1))).status).toBe(404)
    expect(buscar).not.toHaveBeenCalled()
  })

  it('consultas ao SGG com empresa de outro cliente → 404 em todos os tipos e formas, sem chamar o SGG', async () => {
    const buscar = sggPorEmpresa()
    vi.stubGlobal('fetch', buscar)
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    for (const tipo of TIPOS_SGG) {
      for (const emp of [E3, E3.toUpperCase(), `${E1},${E3}`, `${E3}%00`, '', 'undefined', '*']) {
        const r = await sgg(c, consulta(tipo, emp))
        expect([400, 404]).toContain(r.status)
        expect(JSON.stringify(await r.json())).not.toMatch(/999|OUTRO/)
      }
      // parâmetro repetido: vale o primeiro (E3) → 404
      expect((await sgg(c, `${consulta(tipo, E3)}&empresa=${E1}`)).status).toBe(404)
    }
    expect(buscar).not.toHaveBeenCalled()
  })

  it('cache não mistura clientes: o que um cliente buscou não aparece para o outro', async () => {
    vi.stubGlobal('fetch', sggPorEmpresa())
    const c1 = await logar({ grupo: G1 }, 'um@teste.com')
    const c2 = await logar({ grupo: G2 }, 'dois@teste.com')
    for (const tipo of TIPOS_SGG) {
      const b2 = await (await sgg(c2, consulta(tipo, E3))).json()
      expect(b2.itens.length).toBeGreaterThan(0)
      expect(b2.itens.every((x) => x.idSgg === '999')).toBe(true)
      const b1 = await (await sgg(c1, consulta(tipo, E1))).json()
      expect(b1.itens.length).toBeGreaterThan(0)
      expect(b1.itens.every((x) => x.idSgg === '643')).toBe(true)
      expect(JSON.stringify(b1)).not.toMatch(/999|PESSOA DO 999|CAD 999/)
    }
    // de novo, agora tudo do cache: continua separado
    for (const tipo of TIPOS_SGG) {
      const b1 = await (await sgg(c1, consulta(tipo, E1))).json()
      expect(b1.cache).toBe(true)
      expect(JSON.stringify(b1)).not.toMatch(/999/)
    }
    // nada de outro cadastro foi guardado no cache de um cadastro
    for (const l of acesso.sb.tabelas.portal_cache) {
      const id = l.chave.split('|')[1]
      if (l.chave.startsWith('empresa|')) continue
      expect(l.dados.every((x) => x.idSgg === id)).toBe(true)
    }
  })

  it('registro do SGG sem empresa é descartado; cadastro sem id não gera consulta sem filtro', async () => {
    vi.stubGlobal('fetch', sggPorEmpresa())
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    const b = await (await sgg(c, consulta('exames', E1))).json()
    expect(b.itens.map((x) => x.id)).toEqual(['643-1'])

    acesso.sb.tabelas.portal_cache.length = 0
    const buscar = sggPorEmpresa({ semIdEmpresa: true })
    vi.stubGlobal('fetch', buscar)
    const b2 = await (await sgg(c, consulta('exames', E1))).json()
    expect(b2.itens).toEqual([])
    const recursos = buscar.mock.calls.map(([u]) => new URL(u).pathname)
    expect(recursos.every((p) => p.endsWith('/empresa/'))).toBe(true)
  })

  it('prévia sem login da equipe é ignorada: o cookie do cliente continua vendo só o seu', async () => {
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    for (const previa of [`grupo:${G2}`, `empresa:${E3}`]) {
      const b = await (await dados(c, `&previa=${previa}`)).json()
      expect(b.previa).toBe(false)
      expect(b.empresas.map((e) => e.id).sort()).toEqual([E1, E2].sort())
      expect((await sgg(c, `${consulta('exames', E3)}&previa=${previa}`)).status).toBe(404)
    }
  })

  it('prévia com token de equipe inválido → recusada, sem dados de ninguém', async () => {
    acesso.resultado = [401, 'L401', 'Token inválido']
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    const r = await portal.GET(pedido(`/api/portal?acao=dados&previa=grupo:${G2}`, { cookie: c, bearer: 'falso' }))
    expect(r.status).toBe(401)
    const t = JSON.stringify(await r.json())
    for (const x of [E1, E2, E3, 'GRUPO', 'EMPRESA']) expect(t).not.toContain(x)
  })

  it('cookie forjado, trocado ou de acesso apagado não serve', async () => {
    const c1 = await logar({ grupo: G1 }, 'um@teste.com')
    await logar({ grupo: G2 }, 'dois@teste.com')
    const id2 = acesso.sb.tabelas.portal_acessos.find((a) => a.email === 'dois@teste.com').id
    const [, ass1] = c1.split('.')
    const corpo2 = Buffer.from(JSON.stringify({ a: id2, v: 1, e: 9e9 })).toString('base64url')
    // corpo de outro acesso com a assinatura do meu
    expect((await dados(`${corpo2}.${ass1}`)).status).toBe(401)
    // assinado com outro segredo
    expect((await dados(P.criarSessao({ id: id2, sessao_versao: 1 }, 'segredo-errado-com-mais-de-32-caracteres!!'))).status).toBe(401)
    // sem assinatura
    expect((await dados(corpo2)).status).toBe(401)
    // acesso que não existe mais
    acesso.sb.tabelas.portal_acessos = acesso.sb.tabelas.portal_acessos.filter((a) => a.email !== 'um@teste.com')
    expect((await dados(c1)).status).toBe(401)
  })

  it('empresa que muda de grupo sai na hora do acesso do grupo antigo', async () => {
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    acesso.sb.tabelas.companies.find((e) => e.id === E2).group_id = G2
    const b = await (await dados(c)).json()
    expect(b.empresas.map((e) => e.id)).toEqual([E1])
    expect(JSON.stringify(b)).not.toContain('"t1"')
    expect((await sgg(c, consulta('exames', E2))).status).toBe(404)
  })

  it('CNPJ repetido em empresa de outro cliente: não consulta o SGG para nenhum dos dois', async () => {
    const buscar = sggPorEmpresa()
    vi.stubGlobal('fetch', buscar)
    // cadastro errado: empresa do G2 com o CNPJ da E1 (com outra formatação)
    acesso.sb.tabelas.companies.push({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'DIGITADA ERRADO', cnpj: '11111111000111', group_id: G2 })
    const c1 = await logar({ grupo: G1 }, 'um@teste.com')
    const c2 = await logar({ grupo: G2 }, 'dois@teste.com')
    for (const tipo of TIPOS_SGG) {
      const r1 = await sgg(c1, consulta(tipo, E1))
      expect(r1.status).toBe(409)
      expect((await r1.json()).codigo).toBe('P409')
      expect((await sgg(c2, consulta(tipo, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'))).status).toBe(409)
    }
    expect(buscar).not.toHaveBeenCalled()
    // as outras empresas seguem normais
    expect((await sgg(c1, consulta('exames', E2))).status).toBe(200)
  })

  it('nenhuma resposta fica guardada em cache do navegador ou da Vercel', async () => {
    vi.stubGlobal('fetch', sggPorEmpresa())
    const c = await logar({ grupo: G1 }, 'um@teste.com')
    for (const r of [await dados(c), await sgg(c, consulta('exames', E1)), await sgg(c, consulta('exames', E3)), await dados('')]) {
      expect(r.headers.get('cache-control')).toBe('no-store')
    }
  })
})

describe('acessos pela equipe: grupo e empresas na mesma tela', () => {
  it('no grupo: nome do grupo, empresas dele e acessos do grupo e de cada empresa (nada de outro grupo)', async () => {
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'grupo@teste.com' } })
    await equipe('POST', { corpo: { acao: 'criar', empresa: E1, email: 'emp1@teste.com' } })
    await equipe('POST', { corpo: { acao: 'criar', empresa: E3, email: 'outro@teste.com' } })
    await equipe('POST', { corpo: { acao: 'criar', grupo: G2, email: 'outrogrupo@teste.com' } })
    const b = await (await equipe('GET', { query: `?grupo=${G1}` })).json()
    expect(b.grupo).toEqual({ id: G1, nome: '01 - GRUPO TESTE' })
    expect(b.empresas.map((e) => e.id).sort()).toEqual([E1, E2].sort())
    expect(b.acessos.map((a) => a.email).sort()).toEqual(['emp1@teste.com', 'grupo@teste.com'])
    expect(b.acessos.find((a) => a.email === 'emp1@teste.com')).toMatchObject({ company_id: E1 })
    expect(JSON.stringify(b)).not.toMatch(/outro@|outrogrupo@|OUTRO CLIENTE|senha_hash|scrypt/)
  })
  it('na empresa: os acessos dela, o grupo e quantos acessos ativos do grupo também a veem', async () => {
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'grupo@teste.com' } })
    const g2 = await (await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'grupo2@teste.com' } })).json()
    await equipe('POST', { corpo: { acao: 'ativo', id: g2.acesso.id, ativo: false } })
    await equipe('POST', { corpo: { acao: 'criar', empresa: E2, email: 'emp2@teste.com' } })
    const b = await (await equipe('GET', { query: `?empresa=${E2}` })).json()
    expect(b.empresa).toEqual({ id: E2, nome: 'EMPRESA TESTE DOIS' })
    expect(b.grupo).toEqual({ id: G1, nome: '01 - GRUPO TESTE' })
    expect(b.acessosDoGrupo).toBe(1)
    expect(b.acessos.map((a) => a.email)).toEqual(['emp2@teste.com'])
  })
  it('acesso criado para uma empresa pela tela do grupo vê só ela', async () => {
    const criado = await (await equipe('POST', { corpo: { acao: 'criar', empresa: E1, email: 'emp1@teste.com' } })).json()
    const c = cookieDaResposta(await entrar('emp1@teste.com', criado.senha))
    const b = await (await dados(c)).json()
    expect(b.empresas.map((e) => e.id)).toEqual([E1])
  })
})

describe('acesso com algumas empresas do grupo (restrito)', () => {
  const sgg = (cookie, q) => portal.GET(pedido(`/api/portal?acao=sgg&${q}`, { cookie }))
  const criar = (corpo) => equipe('POST', { corpo: { acao: 'criar', email: 'parte@teste.com', ...corpo } })
  beforeEach(() => {
    acesso.sb.tabelas.companies.push({ id: E4, name: 'EMPRESA TESTE QUATRO', cnpj: '44.444.444/0001-44', group_id: G1 })
  })

  it('vê só as empresas escolhidas; a outra do grupo e as de outro cliente → 404', async () => {
    vi.stubGlobal('fetch', sggFalso())
    const b = await (await criar({ grupo: G1, empresas: [E1, E4] })).json()
    expect(b.acesso).toMatchObject({ group_id: G1, restrito: true })
    expect(b.acesso.empresas.sort()).toEqual([E1, E4].sort())
    const c = cookieDaResposta(await entrar('parte@teste.com', b.senha))
    const d = await (await dados(c)).json()
    expect(d.empresas.map((e) => e.id).sort()).toEqual([E1, E4].sort())
    // E2 é do mesmo grupo mas não foi escolhida: nem programas/eventos dela
    expect(JSON.stringify(d)).not.toMatch(/EMPRESA TESTE DOIS|"t1"|OUTRO CLIENTE/)
    expect((await sgg(c, `tipo=empresa&empresa=${E2}`)).status).toBe(404)
    expect((await sgg(c, `tipo=empresa&empresa=${E3}`)).status).toBe(404)
    expect((await sgg(c, `tipo=empresa&empresa=${E1}`)).status).toBe(200)
  })
  it('empresa escolhida apagada/movida: some do acesso; sem nenhuma, não vê nada (nunca o grupo todo)', async () => {
    const b = await (await criar({ grupo: G1, empresas: [E1, E4] })).json()
    const c = cookieDaResposta(await entrar('parte@teste.com', b.senha))
    acesso.sb.tabelas.companies.find((e) => e.id === E4).group_id = G2
    expect((await (await dados(c)).json()).empresas.map((e) => e.id)).toEqual([E1])
    acesso.sb.tabelas.portal_acesso_empresas.length = 0
    const d = await (await dados(c)).json()
    expect(d.empresas).toEqual([])
    expect(d.programas).toEqual([])
    expect(d.eventos).toEqual([])
  })
  it('uma empresa só vira acesso da empresa', async () => {
    const b = await (await criar({ grupo: G1, empresas: [E2] })).json()
    expect(b.acesso).toMatchObject({ company_id: E2 })
    expect(b.acesso.group_id ?? null).toBeNull()
  })
  it('recusa empresa de outro grupo, lista vazia, id inválido e empresas sem grupo', async () => {
    expect((await criar({ grupo: G1, empresas: [E1, E3] })).status).toBe(400)
    expect((await criar({ grupo: G1, empresas: [] })).status).toBe(400)
    expect((await criar({ grupo: G1, empresas: ['x', E1] })).status).toBe(400)
    expect((await criar({ grupo: G1, empresas: 'tudo' })).status).toBe(400)
    expect((await criar({ empresa: E1, empresas: [E1, E4] })).status).toBe(400)
    expect(acesso.sb.tabelas.portal_acessos).toHaveLength(0)
  })
  it('lista: o acesso restrito traz as empresas; na empresa conta só quem a vê', async () => {
    await criar({ grupo: G1, empresas: [E1, E4] })
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'todo@teste.com' } })
    const g = await (await equipe('GET', { query: `?grupo=${G1}` })).json()
    expect(g.acessos.find((a) => a.email === 'parte@teste.com').empresas.sort()).toEqual([E1, E4].sort())
    expect(g.acessos.find((a) => a.email === 'todo@teste.com')).not.toHaveProperty('empresas')
    expect((await (await equipe('GET', { query: `?empresa=${E1}` })).json()).acessosDoGrupo).toBe(2)
    expect((await (await equipe('GET', { query: `?empresa=${E2}` })).json()).acessosDoGrupo).toBe(1)
  })
})

describe('editar acesso', () => {
  beforeEach(() => {
    acesso.sb.tabelas.companies.push({ id: E4, name: 'EMPRESA TESTE QUATRO', cnpj: '44.444.444/0001-44', group_id: G1 })
  })
  const editar = (corpo) => equipe('POST', { corpo: { acao: 'editar', ...corpo } })
  const ve = async (c) => (await (await dados(c)).json()).empresas.map((e) => e.id).sort()
  async function criarEEntrar(corpo) {
    const b = await (await equipe('POST', { corpo: { acao: 'criar', email: 'ed@teste.com', ...corpo } })).json()
    return { id: b.acesso.id, senha: b.senha, c: cookieDaResposta(await entrar('ed@teste.com', b.senha)) }
  }

  it('grupo todo → empresas escolhidas → uma empresa → grupo todo, valendo na sessão aberta', async () => {
    const { id, c } = await criarEEntrar({ grupo: G1 })
    expect(await ve(c)).toEqual([E1, E2, E4].sort())
    expect((await editar({ id, grupo: G1, empresas: [E1, E4] })).status).toBe(200)
    expect(await ve(c)).toEqual([E1, E4].sort())
    expect((await editar({ id, grupo: G1, empresas: [E2] })).status).toBe(200)
    expect(await ve(c)).toEqual([E2])
    expect(acesso.sb.tabelas.portal_acesso_empresas).toHaveLength(0)
    expect((await editar({ id, grupo: G1, empresas: [E1, E2] })).status).toBe(200)
    expect(await ve(c)).toEqual([E1, E2].sort())
    expect((await editar({ id, grupo: G1 })).status).toBe(200)
    expect(await ve(c)).toEqual([E1, E2, E4].sort())
    expect(acesso.sb.tabelas.portal_acesso_empresas).toHaveLength(0)
  })
  it('não passa o acesso para outro grupo nem escolhe empresa de outro cliente', async () => {
    const { id, c } = await criarEEntrar({ grupo: G1 })
    expect((await editar({ id, grupo: G2 })).status).toBe(400)
    expect((await editar({ id, grupo: G2, empresas: [E3] })).status).toBe(400)
    expect((await editar({ id, grupo: G1, empresas: [E1, E3] })).status).toBe(400)
    expect(await ve(c)).toEqual([E1, E2, E4].sort())
    // acesso de empresa do G1 também não vai para o G2
    const emp = await (await equipe('POST', { corpo: { acao: 'criar', empresa: E1, email: 'emp@teste.com' } })).json()
    expect((await editar({ id: emp.acesso.id, grupo: G2, empresas: [E3] })).status).toBe(400)
    expect(JSON.stringify(acesso.sb.tabelas.portal_acessos)).not.toContain(G2)
  })
  it('acesso de empresa vira grupo todo do próprio grupo', async () => {
    const { id, c } = await criarEEntrar({ empresa: E2 })
    expect((await editar({ id, grupo: G1 })).status).toBe(200)
    expect(await ve(c)).toEqual([E1, E2, E4].sort())
  })
  it('muda o e-mail: o novo entra, o antigo não; e-mail repetido → 409', async () => {
    const { id, senha, c } = await criarEEntrar({ grupo: G1 })
    await equipe('POST', { corpo: { acao: 'criar', grupo: G1, email: 'outro@teste.com' } })
    expect((await editar({ id, email: 'Outro@teste.com' })).status).toBe(409)
    expect((await editar({ id, email: 'sem-arroba' })).status).toBe(400)
    const b = await (await editar({ id, email: ' Novo@Teste.com ' })).json()
    expect(b.acesso.email).toBe('novo@teste.com')
    expect(b.acesso).not.toHaveProperty('senha_hash')
    expect((await entrar('ed@teste.com', senha)).status).toBe(401)
    expect((await entrar('novo@teste.com', senha)).status).toBe(200)
    expect((await dados(c)).status).toBe(200)
  })
  it('sem acesso da equipe → 403, nada muda', async () => {
    const { id } = await criarEEntrar({ grupo: G1 })
    acesso.resultado = [403, 'L403', 'Sem acesso']
    expect((await editar({ id, grupo: G1, empresas: [E1, E2] })).status).toBe(403)
    expect(acesso.sb.tabelas.portal_acessos[0].restrito).toBe(false)
  })
  it('nada para mudar ou acesso inexistente', async () => {
    const { id } = await criarEEntrar({ grupo: G1 })
    expect((await editar({ id })).status).toBe(400)
    expect((await editar({ id: '99999999-9999-4999-8999-999999999999', email: 'a@b.com' })).status).toBe(404)
  })
})
