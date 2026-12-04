/**
 * Plano do ASO: cruza o que foi lido no PDF com o que existe no SGG e monta o que enviar.
 * Docs: "SGG - Exame Realizado", "SGG - ASO", "SGG - Exames Realizados Documento" (docs/API SGG).
 *
 * - exame clínico já lançado (mesmo CPF e data): só anexa o PDF. Se o SGG disser que o exame ainda não tem
 *   ASO (D23012), o ASO é emitido e o PDF é anexado em seguida;
 * - exame clínico não lançado: lança os complementares que faltam e o clínico, emite o ASO e anexa.
 */
import type { AsoLido, ExameAso } from '../pdf/aso'
import { cpfValido, dataValida } from '../pdf/registro'
import type { SggEmpresa, SggExame, SggFuncionario, SggSolicitacao } from '../types'
import { cpfFormatado } from './funcionarios'
import { isoDe, norm, type Status } from './plano'

export interface ConsultaAso {
  empresas: SggEmpresa[]
  exames: SggExame[]
  solicitacoes: SggSolicitacao[]
  funcionarios: SggFuncionario[]
}

/** Só usado quando o exame clínico ainda não existe no SGG. */
export interface OpcoesAso {
  servico: 'Sim' | 'Não'
  fornecedor: string
  unidade: string
}

export interface EnvioAso {
  /** vazio = o clínico ainda será lançado */
  idClinico: string
  documento: Record<string, unknown>
  /** corpo do POST /aso/ (os códigos dos exames entram na hora do envio) */
  aso?: Record<string, unknown>
  /** exames já no SGG que entram no ASO */
  idsExames: string[]
  /** exames a lançar, complementares primeiro e o clínico por último */
  lancar: { nome: string; corpo: Record<string, unknown> }[]
}

export interface LinhaAso {
  key: string
  arquivo: string
  aso: AsoLido
  status: Status
  modo: 'anexar' | 'novo'
  motivo?: string
  avisos: string[]
  exame?: SggExame
  /** clínicos do CPF perto da data, para escolher na tela */
  clinicos: SggExame[]
  /** não há clínico nesse dia: a tela oferece lançar um novo */
  podeLancar?: boolean
  envio?: EnvioAso
  /** resumo mostrado na confirmação */
  payload: Record<string, unknown>
}

export const ehClinico = (e: { exame: string; codigo_exame?: string }) => e.codigo_exame === '0' || norm(e.exame) === 'CLINICO'
const clinicoLido = (e: ExameAso) => e.codigo === '0295' || /CLINIC/.test(norm(e.nome))

/** POST usa nomes diferentes dos que o GET devolve. */
const TIPO_POST: Record<string, string> = {
  Admissional: 'Admissional',
  Demissional: 'Demissional',
  Periódico: 'Periódico',
  'Mudança de Função': 'Mudança de Riscos Ocupacionais',
  'Retorno ao Trabalho': 'Retorno ao trabalho',
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
function somar(dia: string, n: number) {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}

/** Períodos (até 27 dias, o SGG aceita 1 mês) que cobrem a data do ASO e as dos exames listados nele. */
export function janelas(a: AsoLido): [string, string][] {
  const dia = isoDe(a.data)
  const out: [string, string][] = [[somar(dia, -24), somar(dia, 3)]]
  const datas = a.exames.map((e) => isoDe(e.data)).filter((d) => d && d > somar(dia, -400) && d <= dia).sort()
  for (const d of datas) if (!out.some(([x, y]) => d >= x && d <= y)) out.push([d, somar(d, 27)])
  return out
}

/** Exames clínicos do SGG na data do ASO. */
export function clinicosDoDia(a: AsoLido, exames: SggExame[]): SggExame[] {
  const dia = isoDe(a.data)
  return exames.filter((e) => ehClinico(e) && (e.data_exames_lancados === dia || e.data_atestado === dia))
}

/** Motivo para não dar nem para consultar o SGG. */
export function faltaLer(a: AsoLido): string | undefined {
  if (!cpfValido(a.cpf)) return 'CPF não lido direito: confira e digite'
  if (!dataValida(a.data)) return 'Data do ASO não lida: confira e digite'
  return undefined
}

function base(key: string, arquivo: string, aso: AsoLido): LinhaAso {
  return { key, arquivo, aso, status: 'bloqueado', modo: 'anexar', avisos: [], clinicos: [], payload: {} }
}

/** Exame complementar do ASO que já está no SGG (mesmo código eSocial ou nome; a data desempata). */
function acharComplementar(e: ExameAso, exames: SggExame[], dia: string): SggExame | undefined {
  const cand = exames.filter(
    (x) => !ehClinico(x) && x.data_exames_lancados <= dia && (norm(x.exame) === norm(e.nome) || (!!x.procRealizado && x.procRealizado === e.codigo)),
  )
  const d = isoDe(e.data)
  const naData = d ? cand.filter((x) => x.data_exames_lancados === d) : cand
  // mesmo código com nomes diferentes (ex.: Hemograma × Hemograma Completo): o nome igual vale mais
  return naData.find((x) => norm(x.exame) === norm(e.nome)) ?? naData.sort((p, q) => q.data_exames_lancados.localeCompare(p.data_exames_lancados))[0]
}

/** Quantas letras trocar, pôr ou tirar para um nome virar o outro (Levenshtein). */
export function distancia(a: string, b: string): number {
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const at = [i]
    for (let j = 1; j <= b.length; j++) at[j] = Math.min(ant[j] + 1, at[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    ant = at
  }
  return ant[b.length]
}

export function planoAso(
  key: string,
  arquivo: string,
  aso: AsoLido,
  c: ConsultaAso | undefined,
  op: OpcoesAso,
  /** exame escolhido na tela: código do exame clínico ou 'novo' */
  escolha?: string,
): LinhaAso {
  const l = base(key, arquivo, aso)
  const ruim = faltaLer(aso)
  if (ruim) return { ...l, motivo: ruim }
  if (!c) return { ...l, motivo: 'Consultando o SGG…' }

  const dia = isoDe(aso.data)
  const emps = new Set(c.empresas.map((e) => String(e.id_empresa)))
  l.clinicos = c.exames.filter(ehClinico)
  const doDia = clinicosDoDia(aso, c.exames)
  l.podeLancar = !doDia.length
  // mesmo CPF em duas empresas no mesmo dia: vale a do CNPJ do ASO
  const daEmpresa = doDia.filter((e) => emps.has(String(e.id_empresa)))
  const auto = daEmpresa.length === 1 ? daEmpresa[0] : doDia.length === 1 ? doDia[0] : undefined
  const manual = l.clinicos.find((e) => e.id_exames_lancados === escolha)
  const ex = escolha === 'novo' && l.podeLancar ? undefined : (manual ?? auto)

  const documento: Record<string, unknown> = {
    descricao: `ASO ${aso.tipo ?? ex?.tipo_exame ?? ''} ${aso.data}`.replace(/\s+/g, ' '),
    tipo: 'Público',
  }

  if (ex) {
    l.exame = ex
    if (!manual && emps.size && !emps.has(String(ex.id_empresa)))
      return { ...l, motivo: 'A empresa do ASO não é a empresa do exame no SGG: confira e escolha o exame' }
    if (aso.nome && norm(aso.nome) !== norm(ex.nome_funcionario)) l.avisos.push(`nome no SGG: ${ex.nome_funcionario}`)
    if (ex.data_exames_lancados !== dia && ex.data_atestado !== dia) l.avisos.push('data diferente da do exame no SGG')
    if (aso.tipo && ex.tipo_exame && aso.tipo !== ex.tipo_exame) l.avisos.push(`tipo no SGG: ${ex.tipo_exame}`)
    if (aso.resultado && ex.resultado_atestado && aso.resultado !== ex.resultado_atestado) l.avisos.push(`resultado no SGG: ${ex.resultado_atestado}`)
    if (aso.examinador && ex.medico && aso.examinador !== ex.medico) l.avisos.push(`médico no SGG: ${ex.medico}`)
    if (!emps.size) l.avisos.push('CNPJ não lido: confira a empresa')
    const ids = { id_empresa: String(ex.id_empresa), id_funcionario: String(ex.id_funcionario) }
    const medico = ex.medico || aso.examinador || ''
    const comp = aso.exames
      .filter((e) => !clinicoLido(e))
      .map((e) => acharComplementar(e, c.exames.filter((x) => String(x.id_funcionario) === ids.id_funcionario), dia)?.id_exames_lancados)
      .filter((x): x is string => !!x)
    const faltam = aso.exames.filter((e) => !clinicoLido(e)).length - comp.length
    return {
      ...l,
      status: 'falta',
      envio: {
        idClinico: ex.id_exames_lancados,
        documento: { ...ids, id_exame: ex.id_exames_lancados, ...documento },
        // ASO incompleto não é emitido: se faltar exame, o usuário resolve no SGG
        aso: faltam || !medico ? undefined : { ...ids, data_emissao_aso: dia, medico, ...(aso.coordenador ? { medico_coordenador: aso.coordenador } : {}) },
        idsExames: [ex.id_exames_lancados, ...new Set(comp)],
        lancar: [],
      },
      payload: {
        acao: 'Anexar o PDF ao ASO que já está no SGG',
        funcionario: ex.nome_funcionario,
        exame: `#${ex.id_exames_lancados} · Clínico · ${ex.tipo_exame} · ${aso.data}`,
        documento: `${arquivo} · página(s) ${aso.paginas.join(', ')}`,
      },
    }
  }

  l.modo = 'novo'
  if (l.clinicos.length && !(escolha === 'novo' && l.podeLancar))
    return { ...l, motivo: doDia.length > 1 ? 'Há mais de um exame clínico nesse dia: escolha' : 'Não há exame clínico nesse dia, mas há em data próxima: escolha' }
  // lançar exame novo cria registro de saúde: a empresa tem que vir do CNPJ do ASO, não do cadastro achado pelo CPF
  if (!emps.size)
    return { ...l, motivo: aso.cnpj ? 'O CNPJ do ASO não tem cadastro no SGG: confira o CNPJ ou lance o exame no SGG' : 'CNPJ não lido: lance o exame no SGG' }

  const sol = c.solicitacoes.find(
    (s) =>
      ['Aberto', 'Pendente'].includes(s.situacao) && s.data_solicitacao_de_exame <= dia &&
      s.exames_detalhados?.some((e) => String(e.codigo) === '0') && (!aso.tipo || s.tipo_exame === aso.tipo) &&
      (!emps.size || emps.has(String(s.id_empresa))),
  )
  const funcs = c.funcionarios.filter((f) => !emps.size || emps.has(String(f.id_empresa)))
  const ativos = funcs.filter((f) => f.situacao === 'Ativo')
  const func = funcs.find((f) => sol && String(f.id_funcionario) === String(sol.id_funcionario)) ?? (ativos.length === 1 ? ativos[0] : funcs.length === 1 ? funcs[0] : undefined)
  const tipo = aso.tipo ?? sol?.tipo_exame
  const medico = aso.examinador
  if (!func) l.motivo = funcs.length ? 'Há mais de um cadastro desse funcionário: lance o exame no SGG' : 'Funcionário não encontrado nessa empresa no SGG: cadastre antes'
  else if (!tipo || !TIPO_POST[tipo]) l.motivo = 'Tipo do exame não lido: lance o exame no SGG'
  else if (!medico) l.motivo = 'CRM do médico não lido: lance o exame no SGG'
  else if (aso.resultado !== 'Apto' && aso.resultado !== 'Inapto')
    l.motivo = aso.resultado ? `A API não aceita "${aso.resultado}": lance o exame no SGG` : 'Resultado (apto/inapto) não lido: lance o exame no SGG'
  if (l.motivo || !func || !tipo || !medico) return l
  if (aso.nome && norm(aso.nome) !== norm(func.nome)) {
    // até 2 letras de diferença = erro de leitura (OCR); mais que isso pode ser outra pessoa
    if (distancia(norm(aso.nome), norm(func.nome)) > 2)
      return { ...l, motivo: `Nome no ASO diferente do SGG (${func.nome}): confira o CPF ou lance o exame no SGG` }
    l.avisos.push(`nome no SGG: ${func.nome}`)
  }

  const ids = { id_empresa: String(func.id_empresa), id_funcionario: String(func.id_funcionario) }
  const comum = {
    ...ids,
    tipo_exame: TIPO_POST[tipo],
    medico,
    ...(op.fornecedor ? { fornecedor: op.fornecedor } : {}),
    ...(op.unidade ? { unidade_atend: op.unidade } : {}),
    servico_realizado: op.servico,
  }
  const doFunc = c.exames.filter((x) => String(x.id_funcionario) === ids.id_funcionario)
  const prontos: string[] = []
  const lancar: EnvioAso['lancar'] = []
  for (const e of aso.exames.filter((x) => !clinicoLido(x))) {
    const ja = acharComplementar(e, doFunc, dia)
    if (ja) prontos.push(ja.id_exames_lancados)
    else lancar.push({ nome: e.nome, corpo: { ...comum, data_exames_lancados: isoDe(e.data) || dia, exame: e.nome } })
  }
  lancar.push({
    nome: 'Clínico',
    corpo: {
      ...comum,
      data_exames_lancados: dia,
      exame: 'Clínico',
      resultado_atestado: aso.resultado,
      data_atestado: dia,
      ...(sol ? { id_solicitacao: Number(sol.id_solicitacao) } : {}),
    },
  })
  return {
    ...l,
    status: 'falta',
    envio: {
      idClinico: '',
      documento: { ...ids, ...documento },
      aso: { ...ids, data_emissao_aso: dia, medico, ...(aso.coordenador ? { medico_coordenador: aso.coordenador } : {}) },
      idsExames: [...new Set(prontos)],
      lancar,
    },
    payload: {
      acao: 'Lançar o exame, emitir o ASO e anexar o PDF',
      funcionario: `${func.nome} · ${cpfFormatado(aso.cpf)}`,
      lancar: lancar.map((x) => `${x.nome} · ${x.corpo.data_exames_lancados as string}`),
      tipo: TIPO_POST[tipo],
      resultado: aso.resultado,
      medico,
      solicitacao: sol ? `#${sol.id_solicitacao}` : 'sem solicitação aberta',
      vai_para_o_financeiro: op.servico,
      documento: `${arquivo} · página(s) ${aso.paginas.join(', ')}`,
    },
  }
}
