/**
 * Testes da etapa ASO da Integração SGG, sem rede e sem o SGG de verdade (dados fictícios):
 * tela (src/integracao/api/aso.ts + sgg.ts) → função da Vercel (api/sgg.js, repassar) → SGG simulado.
 * Confere a trava de CNPJ/nome, os formatos do corpo (o SGG só leu o "JSON ASCII" no ASO), o limite de 3 MB
 * e os recursos liberados na função.   npm run test:aso
 */
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
let falhas = 0
const ok = (nome, cond, extra) => {
  if (!cond) falhas++
  console.log(`${cond ? '✓' : '✗'} ${nome}`, cond || extra === undefined ? '' : JSON.stringify(extra).slice(0, 600))
}

// login falso (a tela pede o token ao Supabase)
const falso = {
  name: 'supabase-falso',
  enforce: 'pre',
  resolveId: (id) => (id.endsWith('/lib/supabase') ? '\0supabase-falso' : null),
  load: (id) => (id === '\0supabase-falso' ? "export const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: 'tok-teste' } } }) } }" : null),
}
const vite = await createServer({ root: RAIZ, configFile: false, plugins: [falso], server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const A = await vite.ssrLoadModule('/src/integracao/pdf/aso.ts')
const P = await vite.ssrLoadModule('/src/integracao/lib/aso.ts')
const E = await vite.ssrLoadModule('/src/integracao/api/aso.ts')
const S = await vite.ssrLoadModule('/src/integracao/api/sgg.ts')
process.env.VITE_SUPABASE_URL = ''
const F = await import(new URL('../api/sgg.js', import.meta.url).href)

const folha = ({ nome = 'JOSÉ FICTÍCIO DA SILVA', cpf = '529.982.247-25', data = '15/10/2026' } = {}) => `ECOCLINIC
ASO - ATESTADO DE SAÚDE OCUPACIONAL
CNPJ: 11.222.333/0001-81
Empresa: EMPRESA FICTICIA LTDA
Funcionário: ${nome} Setor: ADMINISTRATIVO
CPF: ${cpf} CBO: 4110-10
Médico Responsável pelo PCMSO
Nome: Coordenador Ficticio
CRM: 3333-RN
(X) Admissional () Periódico () Demissional
[0295] Exame Clinico ${data}
[0281] Audiometria tonal 14/10/2026
(X) Apto () Inapto
Data: ${data}
Examinador Ficticio - CRM: 14444-RN
${nome}`
const a = A.asoDaPagina(folha(), 1)
ok('leu o ASO de exemplo', a?.cpf === '52998224725' && a?.cnpj === '11222333000181', a)
const op = { servico: 'Não', fornecedor: 'CLÍNICA FICTÍCIA', unidade: 'Unidade Fictícia' }
const ex = { id_exames_lancados: '900', id_empresa: '5', id_funcionario: '77', nome_funcionario: 'JOSÉ FICTÍCIO DA SILVA', data_exames_lancados: '2026-10-15', tipo_exame: 'Admissional', exame: 'Clínico', codigo_exame: '0', medico: '14444-RN', resultado_atestado: 'Apto', data_atestado: '2026-10-15' }
const base = { empresas: [{ id_empresa: '5', nome: 'E', CNPJ: '' }], exames: [], solicitacoes: [], funcionarios: [{ id_funcionario: '77', id_empresa: '5', CPF: '529.982.247-25', nome: 'JOSÉ FICTÍCIO DA SILVA', situacao: 'Ativo' }] }
const anexar = P.planoAso('k', 'a.pdf', a, { ...base, exames: [ex] }, op)
const novo = P.planoAso('k', 'a.pdf', a, base, op)
ok('plano: anexar e novo montados', anexar.status === 'falta' && novo.status === 'falta' && novo.envio.lancar.length === 2, [anexar.motivo, novo.motivo])
ok('trava: CNPJ sem cadastro bloqueia exame novo', P.planoAso('k', 'a.pdf', a, { ...base, empresas: [] }, op).status === 'bloqueado')
ok('trava: nome diferente bloqueia exame novo', P.planoAso('k', 'a.pdf', a, { ...base, funcionarios: [{ ...base.funcionarios[0], nome: 'MARIA OUTRA PESSOA' }] }, op).status === 'bloqueado')

// ---- rede simulada: /api/sgg → repassar (função da Vercel) → SGG simulado
globalThis.window = { location: { origin: 'http://localhost' } }
globalThis.FileReader = class { readAsDataURL(b) { b.arrayBuffer().then((x) => { this.result = 'data:;base64,' + Buffer.from(x).toString('base64'); this.onload() }) } }
const guardado = new Map()
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) }
const fetchReal = globalThis.fetch
let tela = [], sgg = [], aceita = () => true, respostas = []
globalThis.fetch = async (url, o = {}) => {
  url = String(url)
  if (url.startsWith('/api/sgg')) {
    const u = new URL(url, 'http://localhost')
    tela.push({ url, auth: o.headers?.Authorization, tipo: o.headers?.['Content-Type'] })
    // a Vercel entrega o JSON já lido (req.body objeto)
    const req = { method: o.method, query: Object.fromEntries(u.searchParams), headers: {}, body: o.body === undefined ? undefined : JSON.parse(o.body) }
    let status = 200, corpo = '', tipo = 'application/json'
    const res = { status(s) { status = s; return res }, setHeader(k, v) { if (k === 'Content-Type') tipo = v }, send(t) { corpo = t; return res }, json(j) { corpo = JSON.stringify(j); return res } }
    await F.repassar(req.query.sgg_recurso, req, res, 'chave-teste')
    return new Response(corpo, { status, headers: { 'Content-Type': tipo } })
  }
  if (url.startsWith('https://app.sgg.net.br/')) {
    const tipo = o.headers?.['Content-Type']
    let texto, forma
    if (o.body instanceof URLSearchParams) { forma = 'formulario'; texto = o.body.get('json') }
    else if (o.body instanceof FormData) { forma = 'multipart'; texto = o.body.get('json') }
    else { texto = o.body; forma = tipo === 'application/json' ? (/^[\u0020-\u007e]*$/.test(texto) ? 'json_ascii' : 'json_ascii_QUEBRADO') : 'json' }
    sgg.push({ url, forma, tipo, auth: o.headers?.Authorization, dados: texto ? JSON.parse(texto) : undefined })
    if (o.method !== 'GET' && !aceita(forma)) return new Response(JSON.stringify({ erro: 'D012', msg: 'JSON informado com formato incorreto' }), { status: 400 })
    const r = respostas.shift() ?? { type: 'SUCESSO', id: 1 }
    return new Response(typeof r === 'string' ? r : JSON.stringify(r), { status: r.erro ? 400 : 200 })
  }
  throw new Error('rede de verdade não: ' + url)
}
const zerar = (ac, resp = []) => { tela = []; sgg = []; aceita = ac; respostas = resp }
const pdf = async () => new TextEncoder().encode('%PDF-ficticio/ç')

// 1) SGG como o de verdade: só lê o JSON ASCII nos recursos do ASO
zerar((f) => f === 'json_ascii', [{ type: 'SUCESSO', id: 55 }])
let r = await E.enviarAso(anexar, pdf)
ok('anexar: enviado e confirmado', r.ok && r.msg.includes('#55'), r)
ok('tela → /api/sgg com token e sgg_formato=json_ascii', tela.length === 1 && tela[0].auth === 'Bearer tok-teste' && tela[0].url.includes('sgg_recurso=exames-realizados-documento') && tela[0].url.includes('sgg_formato=json_ascii'), tela)
ok('função → SGG: JSON ASCII, chave Basic, sem sgg_formato/sgg_recurso na URL', sgg[0].forma === 'json_ascii' && sgg[0].tipo === 'application/json' && sgg[0].auth.startsWith('Basic ') && sgg[0].url === 'https://app.sgg.net.br/api/v3/exames-realizados-documento/', sgg[0])
ok('o PDF chega inteiro ao SGG', Buffer.from(sgg[0].dados.arquivo, 'base64').toString() === '%PDF-ficticio/ç' && sgg[0].dados.id_exame === '900')

// 2) exame novo: lança audiometria e clínico, emite ASO e anexa — tudo em JSON ASCII
zerar((f) => f === 'json_ascii', [{ codigo: 11 }, { codigo: 12 }, { id: 13 }, { id: 14 }])
r = await E.enviarAso(novo, pdf)
ok('novo: lança, emite e anexa na ordem', r.ok && sgg.map((x) => x.url.split('/v3/')[1]).join(' > ') === 'exames-realizados/ > exames-realizados/ > aso/ > exames-realizados-documento/', [r, sgg.map((x) => x.url)])
ok('novo: acentos chegam certos ao SGG', sgg[0].dados.fornecedor === 'CLÍNICA FICTÍCIA' && sgg[2].dados.codigos_exames_realizados === '11,12', sgg.map((x) => x.dados))

// 3) SGG que só aceita formulário: a tela troca de formato e a função monta o formulário
zerar((f) => f === 'formulario', [{ type: 'SUCESSO', id: 66 }])
r = await E.enviarAso(anexar, pdf)
ok('formulário: tenta na ordem e chega como formulário', r.ok && sgg.map((x) => x.forma).join() === 'json,formulario' || sgg.map((x) => x.forma).join() === 'json_ascii,json,formulario', sgg.map((x) => x.forma))
// 4) só multipart
zerar((f) => f === 'multipart', [{ type: 'SUCESSO', id: 67 }])
r = await E.enviarAso(anexar, pdf)
ok('multipart: chega como multipart', r.ok && sgg.at(-1).forma === 'multipart', sgg.map((x) => x.forma))

// 5) PDF grande demais para a Vercel: não chama nada
zerar(() => true)
r = await E.enviarAso(anexar, async () => new Uint8Array(3 * 1024 * 1024 + 1))
ok('PDF acima de 3 MB: recusa antes de enviar', !r.ok && /3 MB/.test(r.msg) && !tela.length, r)

// 6) as outras etapas seguem iguais: setor vai em JSON comum, sem sgg_formato
zerar(() => true, ['{"returnInfo":"{"type":"SUCESSO","msg":"ok","id":"9"}","statusCode":"D000"}'])
const rs = await S.sggPost('setor', { id_empresa: '5', nome: 'SETOR ÚNICO' })
ok('setor: JSON comum com charset, sem sgg_formato', rs.id === 9 && !tela[0].url.includes('sgg_formato') && sgg[0].forma === 'json' && sgg[0].tipo === 'application/json; charset=utf-8' && sgg[0].dados.nome === 'SETOR ÚNICO', [tela, sgg])

// 7) consulta (GET) pelo CPF passa pela função
zerar(() => true, [{ resultado: [ex], temProximaPagina: false }, { resultado: [{ id_empresa: '5' }], temProximaPagina: false }])
const c = await E.consultarAso(a)
ok('consulta: exames do CPF e empresa do CNPJ', c.exames.length === 1 && c.empresas.length === 1 && sgg.every((x) => x.url.startsWith('https://app.sgg.net.br/api/v3/')), [c, sgg.map((x) => x.url)])

// ---- lista de liberados da função
const chamar = async (method, recurso) => { let st; const res = { status(s) { st = s; return res }, json() { return res }, setHeader() {}, send() { return res } }; await F.default({ method, query: { sgg_recurso: recurso }, headers: {} }, res); return st }
for (const [m, rec] of [['DELETE', 'exames-realizados'], ['DELETE', 'aso'], ['PUT', 'aso'], ['GET', 'aso'], ['GET', 'exames-realizados-documento'], ['POST', 'solicitacoes-exames'], ['GET', 'agendamento']])
  ok(`função recusa ${m} ${rec}`, (await chamar(m, rec)) === 400)
ok('função: urlSgg ignora sgg_formato', F.urlSgg('aso', { sgg_recurso: 'aso', sgg_formato: 'json_ascii', x: '1' }).href === 'https://app.sgg.net.br/api/v3/aso/?x=1')
ok('função: JSON ASCII igual ao do IpaPlus', F.corpoSgg('json_ascii', { a: 'São/Paulo' }).corpo === '{"a":"S\\u00e3o\\/Paulo"}')

globalThis.fetch = fetchReal
await vite.close()
console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo')
process.exit(falhas ? 1 : 0)
