/** Consulta e envio do ASO no SGG (aba ASO). Nada é enviado sem a confirmação na tela. */
import { cpfFormatado } from '../lib/funcionarios'
import { clinicosDoDia, janelas, type ConsultaAso, type EnvioAso, type LinhaAso } from '../lib/aso'
import type { AsoLido } from '../pdf/aso'
import type { SggEmpresa, SggExame, SggFuncionario, SggSolicitacao } from '../types'
import { diag } from './diagnostico'
import { dica } from './erros'
import type { Resultado } from './queries'
import { SggErro, sggListar, sggPost, type SggSucesso } from './sgg'

const cnpjFormatado = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')

const empresasPorCnpj = new Map<string, Promise<SggEmpresa[]>>()
function empresas(cnpj: string): Promise<SggEmpresa[]> {
  const p = empresasPorCnpj.get(cnpj) ?? sggListar<SggEmpresa>('empresa', { cnpj_cpf: cnpjFormatado(cnpj) })
  empresasPorCnpj.set(cnpj, p)
  p.catch(() => empresasPorCnpj.delete(cnpj))
  return p
}

/** O que o SGG tem desse CPF perto da data do ASO (só leitura). */
export async function consultarAso(a: AsoLido, signal?: AbortSignal): Promise<ConsultaAso> {
  const funcionario = `CPF_${cpfFormatado(a.cpf)}`
  const jan = janelas(a)
  const exames: SggExame[] = []
  for (const [de, ate] of jan)
    exames.push(...(await sggListar<SggExame>('exames-realizados', { funcionario, dataExame_aPartirDe: de, dataExame_ate: ate, retornar_arquivos: 'false' }, signal)))
  const unicos = [...new Map(exames.map((e) => [e.id_exames_lancados, e])).values()]
  const emps = a.cnpj ? await empresas(a.cnpj) : []
  // solicitação e cadastro só interessam para lançar um exame novo: com o clínico do dia já achado, não gasta consulta
  if (clinicosDoDia(a, unicos).length) return { empresas: emps, exames: unicos, solicitacoes: [], funcionarios: [] }
  const [de, ate] = jan[0]
  const solicitacoes = await sggListar<SggSolicitacao>('solicitacoes-exames', { funcionario, dataSolicitacao_aPartirDe: de, dataSolicitacao_ate: ate }, signal)
  const funcionarios = await sggListar<SggFuncionario>('funcionario', { cpf: cpfFormatado(a.cpf) }, signal)
  // o filtro do SGG já devolveu registros a mais em outros recursos: confere o CPF aqui também
  return { empresas: emps, exames: unicos, solicitacoes, funcionarios: funcionarios.filter((f) => f.CPF.replace(/\D/g, '') === a.cpf) }
}

async function base64(bytes: Uint8Array): Promise<string> {
  const url = await new Promise<string>((ok, erro) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => erro(r.error ?? new Error('Não foi possível ler o PDF'))
    r.readAsDataURL(new Blob([bytes as Uint8Array<ArrayBuffer>]))
  })
  return url.slice(url.indexOf(',') + 1)
}

const idDe = (r: SggSucesso): string => {
  const x = r as SggSucesso & { returnInfo?: { id?: number | string; codigo?: number | string } }
  const id = x.codigo ?? x.id ?? x.returnInfo?.codigo ?? x.returnInfo?.id
  return id === undefined || id === null ? '' : String(id)
}
/** O SGG confirmou? Resposta vazia ou desconhecida com HTTP 200 não conta como sucesso. */
function confirmado(r: SggSucesso): boolean {
  if (!r || typeof r !== 'object') return false
  const x = r as SggSucesso & { type?: string; returnInfo?: { type?: string } }
  // D000 sozinho não basta: o SGG o devolve até junto de um erro
  return !!idDe(r) || [x.tipo, x.type, x.returnInfo?.type].some((t) => t?.toUpperCase() === 'SUCESSO')
}
const codigoDe = (e: unknown) => (e instanceof SggErro ? e.codigo : undefined)

/** limite da função da Vercel (4,5 MB por chamada; o PDF vai em base64, que cresce 1/3). O SGG aceita até 50 MB. */
const MAX_MB = 3

/** Envia um ASO. A mensagem traz tudo que já foi gravado, para o usuário saber onde parou se der erro. */
export async function enviarAso(l: LinhaAso, pdf: () => Promise<Uint8Array>): Promise<Resultado> {
  const inicio = Date.now()
  // só códigos do SGG: o nome do exame fica na tela, não no diagnóstico
  const passos: string[] = []
  const info: Record<string, unknown> = { linha: l.key, modo: l.modo, empresa: l.envio?.documento.id_empresa, funcionario: l.envio?.documento.id_funcionario, clinico: l.envio?.idClinico }
  const r = await enviar(l, pdf, passos, info)
  diag('aso_envio', { ...info, ok: r.ok, passos, ms: Date.now() - inicio })
  return r
}

async function enviar(l: LinhaAso, pdf: () => Promise<Uint8Array>, passos: string[], info: Record<string, unknown>): Promise<Resultado> {
  const env = l.envio
  if (!env) return { ok: false, msg: 'Nada a enviar' }
  const feito: string[] = []
  try {
    const bytes = await pdf()
    info.kb = Math.round(bytes.length / 1024)
    if (bytes.length > MAX_MB * 1024 * 1024) return { ok: false, msg: `PDF deste ASO maior que ${MAX_MB} MB (limite do sistema): diminua o PDF ou anexe direto no SGG` }
    const arquivo = await base64(bytes)
    const ids = [...env.idsExames]
    let clinico = env.idClinico

    for (const x of env.lancar) {
      const id = idDe(await sggPost('exames-realizados', x.corpo))
      // sem o código não dá para emitir o ASO: para aqui e a próxima consulta acha o exame
      if (!id) throw new Error(`${x.nome} lançado, mas o SGG não devolveu o código: clique em Consultar de novo`)
      feito.push(`${x.nome} #${id}`)
      passos.push(`exame #${id}`)
      ids.push(id)
      if (x.corpo.exame === 'Clínico') clinico = id
    }
    const emitir = async (e: EnvioAso) => {
      if (!e.aso) throw new Error('Este exame ainda não tem ASO e falta algum exame dele no SGG: emita o ASO no SGG e tente de novo')
      const ra = await sggPost('aso', { ...e.aso, codigos_exames_realizados: ids.join(',') })
      if (!confirmado(ra)) throw new Error('O SGG respondeu, mas não confirmou o ASO. Veja no SGG antes de enviar de novo')
      const id = idDe(ra)
      feito.push(`ASO ${id ? `#${id}` : 'emitido'}`)
      passos.push(`aso #${id}`)
    }
    if (env.lancar.length) await emitir(env)

    const corpo = { ...env.documento, id_exame: clinico, arquivo }
    let r: SggSucesso
    try {
      r = await sggPost('exames-realizados-documento', corpo)
    } catch (e) {
      if (codigoDe(e) !== 'D23012' || env.lancar.length) throw e
      await emitir(env) // o exame existe, mas sem ASO
      r = await sggPost('exames-realizados-documento', corpo)
    }
    if (!confirmado(r)) throw new Error('O SGG respondeu, mas não confirmou o anexo. Veja em Documentos/Anexos no SGG antes de enviar de novo')
    passos.push(`anexo #${idDe(r)}`)
    feito.push(`PDF anexado${idDe(r) ? ` #${idDe(r)}` : ''}`)
    return { ok: true, msg: feito.join(' · ') }
  } catch (e) {
    const cod = codigoDe(e)
    info.codigo = cod ?? (e instanceof Error ? e.name : 'erro')
    if (!cod && e instanceof Error && e.name !== 'Error') info.msg = e.message.slice(0, 200)
    if (cod === 'D23015') return { ok: true, msg: [...feito, 'já havia um arquivo nesse ASO (D23015); não foi trocado'].join(' · ') }
    const txt = e instanceof Error ? e.message : String(e)
    const d = dica(cod)
    return { ok: false, msg: [...feito, d ? `${txt} — ${d}` : txt].join(' · ') }
  }
}
