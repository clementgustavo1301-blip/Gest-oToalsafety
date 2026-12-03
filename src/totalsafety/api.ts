/**
 * Acesso a dados da aba Totalsafety. Tabelas novas (totalsafety e filhas) pelo cliente Supabase;
 * empresa, grupo, entregáveis e arquivos pelas funções que o sistema já usa (services/storageService.js),
 * para manter as mesmas regras (herança do grupo, validade dos programas, compressão de arquivos).
 */
import { supabase } from '../lib/supabase'
import {
  addCompany,
  addContract,
  addGroup,
  getCompanies,
  getDeliverablesByCompany,
  getDocumentUrl,
  getGroups,
  getTrainingsByCompany,
  invalidateStorageCache,
  resolveCompaniesWithHeritage,
  updateCompany,
  updateContract,
  uploadDocument,
  type EmpresaSistema,
  type GrupoSistema,
  type TreinamentoSistema,
} from '../services/storageService'
import type { DadosContratoModal } from '../components/AddContractModal'
import type { Escopo, LeituraEscopo } from './escopo'
import { dataBr } from './formato'
import type { Anexo, Comentario, Contrato, Empresa, EmpresaTotalsafety, Entregavel, Grupo, Historico, StatusTotalsafety, Totalsafety } from './tipos'

const falha = (e: { message?: string } | null, padrao: string) => {
  if (e) throw new Error(padrao)
}

const COLUNAS_CONTRATO = 'id, company_id, group_id, contract_number, description, start_date, end_date, status, value, file_path'
// Totalsafety + grupo + contrato do grupo + empresas (cada uma com o seu contrato) + o valor (tabela restrita: a RLS só
// devolve para Admin da Diretoria / IPA; para os outros "restrito" vem null)
const COLUNAS_TOTALSAFETY =
  `*, grupo:groups!group_id(id, name), contrato:contracts(${COLUNAS_CONTRATO}), ` +
  `empresas:totalsafety_empresas(company_id, contract_id, empresa:companies(id, name, cnpj), contrato:contracts(${COLUNAS_CONTRATO})), ` +
  'restrito:totalsafety_restrito(valor)'

type LinhaTotalsafety = Omit<Totalsafety, 'valor' | 'verValor'> & { restrito: { valor: number | string | null } | null }

const porNome = (a: EmpresaTotalsafety, b: EmpresaTotalsafety) => (a.empresa?.name ?? '').localeCompare(b.empresa?.name ?? '', 'pt-BR')

/** Linha do banco → Totalsafety. Sem permissão de valor, apaga também o valor dos contratos (a tela não mostra). */
export function totalsafetyDaLinha({ restrito, ...l }: LinhaTotalsafety): Totalsafety {
  const verValor = restrito != null
  const semValor = (c: Contrato | null) => (c && !verValor ? { ...c, value: null } : c)
  return {
    ...l,
    valor: verValor && restrito.valor != null ? Number(restrito.valor) : null,
    verValor,
    contrato: semValor(l.contrato),
    empresas: (l.empresas ?? []).map((e) => ({ ...e, contrato: semValor(e.contrato) })).sort(porNome),
  }
}

export async function listarTotalsafety(): Promise<Totalsafety[]> {
  const { data, error } = await supabase.from('totalsafety').select(COLUNAS_TOTALSAFETY).order('recebido_em', { ascending: false })
  falha(error, 'Não foi possível carregar os contratos Totalsafety.')
  return ((data ?? []) as unknown as LinhaTotalsafety[]).map(totalsafetyDaLinha)
}

/** Importa o Totalsafety pelo link do card do ClickUp (api/clickup-importar.js). Devolve o id do Totalsafety. */
export async function importarDoClickup(link: string): Promise<{ id: string; nova: boolean }> {
  const { data } = await supabase.auth.getSession()
  const r = await fetch('/api/clickup-importar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ link }),
  })
  const corpo = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string; totalsafety_id?: string; nova?: boolean } | null
  if (!r.ok || !corpo?.ok || !corpo.totalsafety_id) throw new Error(corpo?.erro || `Não foi possível importar (erro ${r.status}).`)
  return { id: corpo.totalsafety_id, nova: !!corpo.nova }
}

export async function lerTotalsafety(id: string): Promise<Totalsafety | null> {
  const { data, error } = await supabase.from('totalsafety').select(COLUNAS_TOTALSAFETY).eq('id', id).maybeSingle()
  falha(error, 'Não foi possível carregar o contrato.')
  return data ? totalsafetyDaLinha(data as unknown as LinhaTotalsafety) : null
}

// ---------------------------------------------------------------- status do Totalsafety (contrato)
/**
 * Muda o status só se ainda estiver em `de` (evita duas mudanças iguais ao mesmo tempo) e registra no histórico.
 * Devolve true se mudou.
 */
export async function mudarStatus(totalsafetyId: string, de: StatusTotalsafety, para: StatusTotalsafety, autor: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('totalsafety').update({ status: para }).eq('id', totalsafetyId).eq('status', de).select('id')
  falha(error, 'Não foi possível mudar o status do contrato.')
  if (!data?.length) return false
  const { error: e2 } = await supabase.from('totalsafety_historico').insert({ totalsafety_id: totalsafetyId, de, para, autor, user_id: userId })
  falha(e2, `O status mudou para "${para}", mas não foi possível registrar na auditoria.`)
  return true
}

/** Primeira ação na tela (empresa, entregável, contrato, agenda, comentário, anexo): Aguardando iniciar → Em andamento. */
export const iniciarTotalsafety = (totalsafetyId: string, autor: string, userId: string) =>
  mudarStatus(totalsafetyId, 'Aguardando iniciar', 'Em andamento', autor, userId)

// ---------------------------------------------------------------- contrato e renovação
/** Faltando até tantos dias para o fim do contrato, o Totalsafety aparece em "A renovar". */
export const DIAS_AVISO_RENOVACAO = 60

export interface Renovacao {
  nivel: 'sem-data' | 'vigente' | 'renovar' | 'vencido'
  texto: string
  dias: number | null
}

const diaUtc = (s: string) => {
  const [a, m, d] = s.slice(0, 10).split('-').map(Number)
  return Date.UTC(a, m - 1, d)
}

/** Situação do contrato pela data de fim. */
export function renovacao(fim: string | null | undefined, hoje: Date = new Date()): Renovacao {
  if (!fim) return { nivel: 'sem-data', texto: 'Fim do contrato não informado', dias: null }
  const dias = Math.round((diaUtc(fim) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86_400_000)
  const data = dataBr(fim)
  if (dias < 0) return { nivel: 'vencido', texto: `Contrato vencido em ${data} — renovar`, dias }
  if (dias === 0) return { nivel: 'renovar', texto: `Contrato vence hoje (${data}) — renovar`, dias }
  if (dias <= DIAS_AVISO_RENOVACAO) return { nivel: 'renovar', texto: `Renovar: vence em ${dias} dia${dias === 1 ? '' : 's'} (${data})`, dias }
  return { nivel: 'vigente', texto: `Contrato até ${data}`, dias }
}

/** Contratos do Totalsafety: o do grupo (quando vale para todo o grupo) ou o de cada empresa. */
export function contratosDoTotalsafety(v: Totalsafety): Contrato[] {
  if (v.contrato_grupo) return v.contrato ? [v.contrato] : []
  if (v.contrato_grupo === false) return v.empresas.map((e) => e.contrato).filter((c): c is Contrato => !!c)
  return []
}

const GRAVIDADE: Record<Renovacao['nivel'], number> = { vencido: 3, renovar: 2, vigente: 1, 'sem-data': 0 }

/**
 * Situação do contrato para a lista: a do contrato mais urgente (vencido > renovar > vigente; entre iguais, o que
 * vence primeiro). Sem contrato: "sem-data".
 */
export function renovacaoDoTotalsafety(v: Totalsafety, hoje: Date = new Date()): Renovacao {
  const rs = contratosDoTotalsafety(v).map((c) => renovacao(c.end_date, hoje))
  if (!rs.length) return renovacao(null, hoje)
  return rs.reduce((a, b) =>
    GRAVIDADE[b.nivel] > GRAVIDADE[a.nivel] || (GRAVIDADE[b.nivel] === GRAVIDADE[a.nivel] && (b.dias ?? Infinity) < (a.dias ?? Infinity)) ? b : a,
  )
}

/** Precisa renovar (até DIAS_AVISO_RENOVACAO dias ou vencido) algum contrato? Contrato cancelado não entra. */
export const aRenovar = (v: Totalsafety) => v.status !== 'Cancelado' && ['renovar', 'vencido'].includes(renovacaoDoTotalsafety(v).nivel)

/**
 * Contratos que podem ser ligados (tabela contracts do sistema). `doGrupo`: os que já valem para o grupo e, das
 * empresas indicadas, os que ainda são só da empresa (ao ligar, passam a valer para o grupo — ligarContratoGrupo);
 * senão, os registrados nas empresas indicadas (sem os do grupo).
 */
export async function contratosDisponiveis(companyIds: string[], groupId: string | null, doGrupo: boolean): Promise<Contrato[]> {
  if (doGrupo && !groupId) return []
  if (!doGrupo && !companyIds.length) return []
  const base = supabase.from('contracts').select(COLUNAS_CONTRATO)
  const q = doGrupo
    ? companyIds.length
      ? base.or(`group_id.eq.${groupId},and(company_id.in.(${companyIds.join(',')}),group_id.is.null)`)
      : base.eq('group_id', groupId!)
    : base.in('company_id', companyIds).is('group_id', null)
  const { data, error } = await q.order('end_date', { ascending: false, nullsFirst: false })
  falha(error, 'Não foi possível carregar os contratos.')
  return (data ?? []) as Contrato[]
}

/**
 * Liga o contrato do grupo ao Totalsafety. Com `marcarGrupo`, um contrato que era só da empresa passa a valer para o grupo
 * (contracts.group_id, pela função do sistema updateContract) — aparece em todas as empresas do grupo.
 */
export async function ligarContratoGrupo(totalsafetyId: string, contractId: string, marcarGrupo?: string) {
  if (marcarGrupo) {
    const c = await updateContract(contractId, { groupId: marcarGrupo })
    if (!c) throw new Error('Não foi possível marcar o contrato como do grupo.')
  }
  const { error } = await supabase.from('totalsafety').update({ contract_id: contractId }).eq('id', totalsafetyId)
  falha(error, 'Não foi possível ligar o contrato.')
}

/** Liga o contrato de uma empresa do Totalsafety. */
export async function ligarContratoEmpresa(totalsafetyId: string, companyId: string, contractId: string) {
  const { data, error } = await supabase
    .from('totalsafety_empresas')
    .update({ contract_id: contractId })
    .eq('totalsafety_id', totalsafetyId)
    .eq('company_id', companyId)
    .select('company_id')
  falha(error, 'Não foi possível ligar o contrato à empresa.')
  if (!data?.length) throw new Error('A empresa não está mais neste contrato.')
}

/** O contrato vale para todo o grupo (um só) ou é um por empresa. */
export async function definirContratoGrupo(totalsafetyId: string, doGrupo: boolean) {
  const { error } = await supabase.from('totalsafety').update({ contrato_grupo: doGrupo }).eq('id', totalsafetyId)
  falha(error, 'Não foi possível salvar o tipo de contrato.')
}

/** Onde o contrato novo é cadastrado: na empresa (contrato dela) ou no grupo (registrado numa empresa do grupo). */
export type AlvoContrato = { totalsafetyId: string; companyId: string; groupId: string | null }

/** Cadastra o contrato com a função do sistema (addContract) e liga ao Totalsafety (no grupo ou na empresa). */
export async function cadastrarContrato(alvo: AlvoContrato, d: DadosContratoModal) {
  const filePath = d.file ? await uploadDocument(d.file, `contracts/${alvo.companyId}`) : null
  if (d.file && !filePath) throw new Error('Não foi possível enviar o arquivo do contrato.')
  const c = await addContract({
    companyId: alvo.companyId,
    groupId: alvo.groupId,
    contractNumber: d.contractNumber,
    description: d.description,
    startDate: d.startDate,
    endDate: d.endDate,
    status: d.status,
    value: d.value,
    filePath,
  })
  if (!c) throw new Error('Não foi possível cadastrar o contrato.')
  if (alvo.groupId) await ligarContratoGrupo(alvo.totalsafetyId, c.id)
  else await ligarContratoEmpresa(alvo.totalsafetyId, alvo.companyId, c.id)
}

/** Corrige início/fim do contrato (ex.: renovado) pela função do sistema. */
export async function mudarDatasContrato(contractId: string, startDate: string | null, endDate: string | null) {
  const c = await updateContract(contractId, { startDate, endDate })
  if (!c) throw new Error('Não foi possível salvar as datas do contrato.')
  invalidateStorageCache(['contracts'])
}

/** Anexa (ou troca) o arquivo do contrato: upload do sistema (uploadDocument) + updateContract({ filePath }). */
export async function anexarArquivoContrato(contractId: string, companyId: string, arquivo: File) {
  const filePath = await uploadDocument(arquivo, `contracts/${companyId}`)
  if (!filePath) throw new Error('Não foi possível enviar o arquivo do contrato.')
  const c = await updateContract(contractId, { filePath })
  if (!c) throw new Error('O arquivo foi enviado, mas não foi possível ligá-lo ao contrato.')
  invalidateStorageCache(['contracts'])
}

// ---------------------------------------------------------------- grupo e empresas do Totalsafety
/**
 * Escolhe (ou troca) o grupo do Totalsafety. Trocar de grupo tira as empresas marcadas (eram do outro grupo) e o
 * contrato do grupo.
 */
export async function definirGrupo(totalsafetyId: string, groupId: string, grupoAtual: string | null) {
  const trocou = !!grupoAtual && grupoAtual !== groupId
  if (trocou) {
    const { error: e1 } = await supabase.from('totalsafety_empresas').delete().eq('totalsafety_id', totalsafetyId)
    falha(e1, 'Não foi possível trocar o grupo.')
  }
  const { error } = await supabase
    .from('totalsafety')
    .update(trocou ? { group_id: groupId, contract_id: null } : { group_id: groupId })
    .eq('id', totalsafetyId)
  falha(error, 'Não foi possível salvar o grupo.')
}

/** Marca uma empresa do grupo como coberta pelo Totalsafety (já marcada é ignorada). */
export async function marcarEmpresa(totalsafetyId: string, companyId: string) {
  const { error } = await supabase
    .from('totalsafety_empresas')
    .upsert({ totalsafety_id: totalsafetyId, company_id: companyId }, { onConflict: 'totalsafety_id,company_id', ignoreDuplicates: true })
  falha(error, 'Não foi possível marcar a empresa.')
}

/** Tira a empresa do Totalsafety (a empresa e os dados dela no sistema não mudam). */
export async function desmarcarEmpresa(totalsafetyId: string, companyId: string) {
  const { error } = await supabase.from('totalsafety_empresas').delete().eq('totalsafety_id', totalsafetyId).eq('company_id', companyId)
  falha(error, 'Não foi possível tirar a empresa.')
}

/** Cria o grupo pela função do sistema (addGroup). */
export async function cadastrarGrupo(nome: string): Promise<Grupo> {
  const g = await addGroup({ name: nome.trim() })
  if (!g) throw new Error('Não foi possível cadastrar o grupo.')
  return g as Grupo
}

// ---------------------------------------------------------------- empresa / grupo
const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

export async function empresas(): Promise<Empresa[]> {
  return ((await getCompanies()) ?? []) as Empresa[]
}

export async function grupos(): Promise<Grupo[]> {
  return ((await getGroups()) ?? []) as Grupo[]
}

// ---------------------------------------------------------------- equipe da empresa (grupo + só da empresa)
export interface EquipeEmpresa {
  grupo: string | null
  /** do grupo (ou da própria empresa, quando ela não é de grupo) */
  supervisor: string | null
  tecnico: string | null
  visitasGrupo: string | null
  /** só desta empresa, além dos do grupo */
  supervisorEmpresa: string | null
  tecnicoEmpresa: string | null
  visitasEmpresa: string | null
}

const nomeOuNulo = (s: string | undefined) => (s && s !== 'Não definido' ? s : null)
const visitasOuNulo = (s: string | undefined) => (s && s !== 'N/A' ? s : null)

/**
 * Equipe da empresa pela mesma regra do sistema (resolveCompaniesWithHeritage): supervisor, técnico e visitas do
 * grupo e, separados, os só desta empresa. Precisa da lista inteira (a herança olha as outras empresas do grupo).
 */
export function equipeDaEmpresa(lista: EmpresaSistema[], gruposLista: GrupoSistema[], companyId: string): EquipeEmpresa | null {
  const c = resolveCompaniesWithHeritage(lista, gruposLista).find((x) => x.id === companyId)
  if (!c) return null
  const deGrupo = !!c.groupId
  return {
    grupo: deGrupo ? c.groupName : null,
    supervisor: nomeOuNulo(c.effSupervisor),
    tecnico: nomeOuNulo(c.effTecnico),
    visitasGrupo: visitasOuNulo(deGrupo ? c.effVisitasGrupo : c.effVisitas),
    supervisorEmpresa: nomeOuNulo(c.effSupervisorEmpresa),
    tecnicoEmpresa: nomeOuNulo(c.effTecnicoEmpresa),
    // só quando a empresa tem a sua (N/A da empresa = "não se aplica nesta empresa")
    visitasEmpresa: deGrupo && c.visitasEmpresa ? String(c.visitasEmpresa) : null,
  }
}

/** Salva pelo "Editar empresa" do sistema (updateCompany); avisa se não salvou. */
export async function salvarEmpresa(companyId: string, updates: Record<string, unknown>) {
  if (!(await updateCompany(companyId, updates))) throw new Error('Não foi possível salvar a empresa.')
}

/** Empresa do sistema com o mesmo CNPJ (comparando só os dígitos). */
export const empresaPorCnpj = (lista: Empresa[], cnpj: string | null) =>
  soDigitos(cnpj) ? lista.find((e) => soDigitos(e.cnpj) === soDigitos(cnpj)) : undefined

/**
 * Onde o contrato do grupo é registrado no sistema: a empresa do contrato já ligado; senão a empresa do card
 * (mesmo CNPJ), se estiver marcada; senão a primeira do Totalsafety.
 */
export function empresaRegistroGrupo(v: Pick<Totalsafety, 'contrato' | 'cnpj' | 'empresas'>): string | null {
  if (v.contrato?.company_id) return v.contrato.company_id
  const doCard = soDigitos(v.cnpj) ? v.empresas.find((e) => soDigitos(e.empresa?.cnpj) === soDigitos(v.cnpj)) : undefined
  return doCard?.company_id ?? v.empresas[0]?.company_id ?? null
}

/** "1 empresa" / "2 empresas". */
export const qtdEmpresas = (n: number) => `${n} empresa${n === 1 ? '' : 's'}`

export interface NovaEmpresa {
  nome: string
  cnpj: string
  /** grupo do Totalsafety (a empresa é cadastrada nele) */
  grupoId: string
  regiao: 'Natal' | 'Mossoró'
  telefone?: string
}

/** Cadastra a empresa no grupo do Totalsafety com a função do sistema (addCompany: herda a equipe do grupo). */
export async function cadastrarEmpresa(d: NovaEmpresa): Promise<Empresa> {
  const e = await addCompany({ name: d.nome.trim(), cnpj: d.cnpj.trim(), groupId: d.grupoId, category: 'TotalSafety', region: d.regiao, phone: d.telefone })
  if (!e) throw new Error('Não foi possível cadastrar a empresa (o CNPJ já pode estar cadastrado).')
  return e as Empresa
}

// ---------------------------------------------------------------- entregáveis
/**
 * Entregáveis da empresa pela função do sistema (getDeliverablesByCompany): mesmo formato dos cartões, para
 * usar as mesmas regras de status/validade (utils/deliverableTiming.js).
 */
export async function entregaveisDaEmpresa(companyId: string): Promise<Entregavel[]> {
  return (await getDeliverablesByCompany(companyId)) ?? []
}

/** Treinamentos/palestras da empresa (agenda do sistema, getTrainingsByCompany). */
export async function treinamentosDaEmpresa(companyId: string): Promise<TreinamentoSistema[]> {
  return (await getTrainingsByCompany(companyId)) ?? []
}

export async function entregaveisDoTotalsafety(totalsafetyId: string): Promise<string[]> {
  const { data, error } = await supabase.from('totalsafety_entregaveis').select('deliverable_id').eq('totalsafety_id', totalsafetyId)
  falha(error, 'Não foi possível carregar os entregáveis do contrato.')
  return (data ?? []).map((x) => x.deliverable_id as string)
}

/**
 * Liga entregáveis (já existentes ou recém-cadastrados) ao Totalsafety, sem alterar nada neles. Já ligado é ignorado
 * (ON CONFLICT DO NOTHING): só precisa de INSERT — a tela não tem UPDATE nessa tabela.
 */
export async function ligarEntregaveis(totalsafetyId: string, ids: string[]) {
  if (!ids.length) return
  const { error } = await supabase
    .from('totalsafety_entregaveis')
    .upsert(ids.map((deliverable_id) => ({ totalsafety_id: totalsafetyId, deliverable_id })), { onConflict: 'totalsafety_id,deliverable_id', ignoreDuplicates: true })
  falha(error, 'Não foi possível ligar os entregáveis ao contrato.')
}

// ---------------------------------------------------------------- escopo do contrato (Cláusula 1, lida do PDF e gravada)
export interface EscopoGravado {
  escopo: Escopo
  /** file_path do contrato de onde o escopo foi lido */
  arquivo: string
  lido_em: string
}

export async function escopoGravado(contractId: string): Promise<EscopoGravado | null> {
  const { data, error } = await supabase
    .from('totalsafety_escopo_contrato')
    .select('escopo, arquivo, lido_em')
    .eq('contract_id', contractId)
    .maybeSingle()
  falha(error, 'Não foi possível carregar o escopo do contrato.')
  return (data as EscopoGravado | null) ?? null
}

export async function gravarEscopo(contractId: string, arquivo: string, escopo: Escopo, userId: string): Promise<EscopoGravado> {
  const { data, error } = await supabase
    .from('totalsafety_escopo_contrato')
    .upsert({ contract_id: contractId, arquivo, escopo, user_id: userId, lido_em: new Date().toISOString() }, { onConflict: 'contract_id' })
    .select('escopo, arquivo, lido_em')
    .single()
  falha(error, 'Li o escopo do contrato, mas não consegui gravar no banco.')
  return data as EscopoGravado
}

/**
 * Escopo do contrato: o gravado no banco, se foi lido deste mesmo arquivo; senão lê o PDF (`ler`) e grava
 * (arquivo trocado = lê e grava de novo). PDF sem texto/sem Cláusula 1 devolve o aviso e não grava.
 */
export async function carregarEscopo(
  contractId: string,
  arquivo: string,
  userId: string,
  ler: () => Promise<LeituraEscopo>,
): Promise<EscopoGravado | { erro: string }> {
  const g = await escopoGravado(contractId)
  if (g && g.arquivo === arquivo) return g
  const r = await ler()
  if ('erro' in r) return r
  return gravarEscopo(contractId, arquivo, r.escopo, userId)
}

// ---------------------------------------------------------------- mini ClickUp: comentários, anexos, auditoria
/** Comentários por página. */
export const COMENTARIOS_POR_PAGINA = 20

/** Posição na lista (último comentário já mostrado): a próxima página começa depois dele. */
export type CursorComentario = { created_at: string; id: string } | null

/**
 * Uma página de comentários, do mais novo para o mais antigo, por cursor (created_at, id) — não por OFFSET:
 * a consulta usa o índice (totalsafety_id, created_at desc, id desc) em qualquer página e um comentário novo não
 * empurra a lista. Pede um a mais para saber se há outra página (sem contar a tabela toda).
 */
export async function comentarios(totalsafetyId: string, depoisDe: CursorComentario = null): Promise<{ itens: Comentario[]; proximo: CursorComentario }> {
  let consulta = supabase.from('totalsafety_comentarios').select('*').eq('totalsafety_id', totalsafetyId)
  if (depoisDe) {
    // (created_at, id) < cursor — valores entre aspas por causa de ":" e "+" da data
    const c = `"${depoisDe.created_at}"`
    consulta = consulta.or(`created_at.lt.${c},and(created_at.eq.${c},id.lt.${depoisDe.id})`)
  }
  const { data, error } = await consulta
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(COMENTARIOS_POR_PAGINA + 1)
  falha(error, 'Não foi possível carregar os comentários.')
  const linhas = (data ?? []) as Comentario[]
  const itens = linhas.slice(0, COMENTARIOS_POR_PAGINA)
  const ultimo = itens[itens.length - 1]
  return { itens, proximo: linhas.length > COMENTARIOS_POR_PAGINA && ultimo ? { created_at: ultimo.created_at, id: ultimo.id } : null }
}

export async function comentar(totalsafetyId: string, texto: string, autor: string, userId: string) {
  const { error } = await supabase.from('totalsafety_comentarios').insert({ totalsafety_id: totalsafetyId, texto: texto.trim(), autor, user_id: userId })
  falha(error, 'Não foi possível salvar o comentário.')
}

export async function anexos(totalsafetyId: string): Promise<Anexo[]> {
  const { data, error } = await supabase.from('totalsafety_anexos').select('*').eq('totalsafety_id', totalsafetyId).order('created_at')
  falha(error, 'Não foi possível carregar os anexos.')
  return (data ?? []) as Anexo[]
}

export async function anexar(totalsafetyId: string, arquivo: File, autor: string, userId: string) {
  // mesmas regras do sistema: até 25 MB, extensões permitidas, compressão
  const caminho = await uploadDocument(arquivo, `totalsafety/${totalsafetyId}`)
  if (!caminho) throw new Error('Não foi possível enviar o arquivo.')
  const { error } = await supabase
    .from('totalsafety_anexos')
    .insert({ totalsafety_id: totalsafetyId, nome: arquivo.name, caminho, tamanho: arquivo.size, tipo: arquivo.type || null, autor, user_id: userId })
  falha(error, 'O arquivo foi enviado, mas não foi possível registrá-lo no contrato.')
}

export const urlArquivo = (caminho: string): string => getDocumentUrl(caminho)

export async function historico(totalsafetyId: string): Promise<Historico[]> {
  const { data, error } = await supabase.from('totalsafety_historico').select('*').eq('totalsafety_id', totalsafetyId).order('created_at')
  falha(error, 'Não foi possível carregar a auditoria.')
  return (data ?? []) as Historico[]
}
