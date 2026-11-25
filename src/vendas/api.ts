/**
 * Acesso a dados da aba Venda Totalsafety. Tabelas novas (vendas_totalsafety e filhas) pelo cliente Supabase;
 * empresa, grupo, entregáveis e arquivos pelas funções que o sistema já usa (services/storageService.js),
 * para manter as mesmas regras (herança do grupo, validade dos programas, compressão de arquivos).
 */
import { supabase } from '../lib/supabase'
import {
  addCompany,
  addContract,
  addDeliverable,
  addGroup,
  getCompanies,
  getDocumentUrl,
  getGroups,
  invalidateStorageCache,
  updateContract,
  uploadDocument,
} from '../services/storageService'
import type { DadosContratoModal } from '../components/AddContractModal'
import { dataBr } from './formato'
import type { Anexo, Comentario, Contrato, Empresa, Entregavel, Grupo, Historico, StatusVenda, Venda } from './tipos'

const falha = (e: { message?: string } | null, padrao: string) => {
  if (e) throw new Error(padrao)
}

// venda + o contrato ligado (para o fim do contrato / renovação)
const COLUNAS_VENDA = '*, contrato:contracts(id, contract_number, description, start_date, end_date, status, value, file_path)'

export async function listarVendas(): Promise<Venda[]> {
  const { data, error } = await supabase.from('vendas_totalsafety').select(COLUNAS_VENDA).order('recebido_em', { ascending: false })
  falha(error, 'Não foi possível carregar as vendas.')
  return (data ?? []) as Venda[]
}

/** Importa a venda pelo link do card do ClickUp (api/clickup-importar.js). Devolve o id da venda. */
export async function importarDoClickup(link: string): Promise<{ id: string; nova: boolean }> {
  const { data } = await supabase.auth.getSession()
  const r = await fetch('/api/clickup-importar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify({ link }),
  })
  const corpo = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string; venda_id?: string; nova?: boolean } | null
  if (!r.ok || !corpo?.ok || !corpo.venda_id) throw new Error(corpo?.erro || `Não foi possível importar (erro ${r.status}).`)
  return { id: corpo.venda_id, nova: !!corpo.nova }
}

export async function lerVenda(id: string): Promise<Venda | null> {
  const { data, error } = await supabase.from('vendas_totalsafety').select(COLUNAS_VENDA).eq('id', id).maybeSingle()
  falha(error, 'Não foi possível carregar a venda.')
  return data as Venda | null
}

// ---------------------------------------------------------------- status da venda (contrato)
/**
 * Muda o status só se ainda estiver em `de` (evita duas mudanças iguais ao mesmo tempo) e registra no histórico.
 * Devolve true se mudou.
 */
export async function mudarStatus(vendaId: string, de: StatusVenda, para: StatusVenda, autor: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('vendas_totalsafety').update({ status: para }).eq('id', vendaId).eq('status', de).select('id')
  falha(error, 'Não foi possível mudar o status da venda.')
  if (!data?.length) return false
  await supabase.from('venda_totalsafety_historico').insert({ venda_id: vendaId, de, para, autor, user_id: userId })
  return true
}

/** Primeira ação na tela (empresa, entregável, contrato, agenda, comentário, anexo): Aguardando iniciar → Em andamento. */
export const iniciarVenda = (vendaId: string, autor: string, userId: string) =>
  mudarStatus(vendaId, 'Aguardando iniciar', 'Em andamento', autor, userId)

// ---------------------------------------------------------------- contrato e renovação
/** Faltando até tantos dias para o fim do contrato, a venda aparece em "A renovar". */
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

/** Precisa renovar (até DIAS_AVISO_RENOVACAO dias ou vencido)? Venda cancelada não entra. */
export const aRenovar = (v: Venda) => v.status !== 'Cancelado' && ['renovar', 'vencido'].includes(renovacao(v.contrato?.end_date).nivel)

/** Contratos da empresa (tabela contracts do sistema), lidos direto do banco. */
export async function contratosDaEmpresa(companyId: string): Promise<Contrato[]> {
  const { data, error } = await supabase
    .from('contracts')
    .select('id, contract_number, description, start_date, end_date, status, value, file_path')
    .eq('company_id', companyId)
    .order('end_date', { ascending: false, nullsFirst: false })
  falha(error, 'Não foi possível carregar os contratos da empresa.')
  return (data ?? []) as Contrato[]
}

export async function ligarContrato(vendaId: string, contractId: string) {
  const { error } = await supabase.from('vendas_totalsafety').update({ contract_id: contractId }).eq('id', vendaId)
  falha(error, 'Não foi possível ligar o contrato à venda.')
}

/** Cadastra o contrato com a função do sistema (addContract) e liga à venda. */
export async function cadastrarContrato(vendaId: string, companyId: string, d: DadosContratoModal) {
  const filePath = d.file ? await uploadDocument(d.file, `contracts/${companyId}`) : null
  if (d.file && !filePath) throw new Error('Não foi possível enviar o arquivo do contrato.')
  const c = await addContract({
    companyId,
    contractNumber: d.contractNumber,
    description: d.description,
    startDate: d.startDate,
    endDate: d.endDate,
    status: d.status,
    value: d.value,
    filePath,
  })
  if (!c) throw new Error('Não foi possível cadastrar o contrato.')
  await ligarContrato(vendaId, c.id)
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

export async function ligarEmpresa(vendaId: string, companyId: string) {
  const { error } = await supabase.from('vendas_totalsafety').update({ company_id: companyId }).eq('id', vendaId)
  falha(error, 'Não foi possível ligar a empresa à venda.')
}

// ---------------------------------------------------------------- empresa / grupo
const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

export async function empresas(): Promise<Empresa[]> {
  return ((await getCompanies()) ?? []) as Empresa[]
}

export async function grupos(): Promise<Grupo[]> {
  return ((await getGroups()) ?? []) as Grupo[]
}

/** Empresa do sistema com o mesmo CNPJ (comparando só os dígitos). */
export const empresaPorCnpj = (lista: Empresa[], cnpj: string | null) =>
  soDigitos(cnpj) ? lista.find((e) => soDigitos(e.cnpj) === soDigitos(cnpj)) : undefined

export interface NovaEmpresa {
  nome: string
  cnpj: string
  grupoId?: string
  novoGrupo?: string
  regiao: 'Natal' | 'Mossoró'
  telefone?: string
}

/** Cadastra a empresa (e o grupo, se for novo) com as funções do sistema. */
export async function cadastrarEmpresa(d: NovaEmpresa): Promise<Empresa> {
  let groupId = d.grupoId
  if (!groupId) {
    const g = await addGroup({ name: d.novoGrupo?.trim() || d.nome })
    if (!g) throw new Error('Não foi possível cadastrar o grupo.')
    groupId = g.id
  }
  const e = await addCompany({ name: d.nome.trim(), cnpj: d.cnpj.trim(), groupId, category: 'TotalSafety', region: d.regiao, phone: d.telefone })
  if (!e) throw new Error('Não foi possível cadastrar a empresa (o CNPJ já pode estar cadastrado).')
  return e as Empresa
}

// ---------------------------------------------------------------- entregáveis
/**
 * Entregáveis da empresa lidos direto do banco. (O getDeliverablesByCompany do sistema usa um cache "janelado"
 * da sessão e pode não trazer todos — aqui precisamos da lista completa para não duplicar nem sobrescrever.)
 */
export async function entregaveisDaEmpresa(companyId: string): Promise<Entregavel[]> {
  const { data, error } = await supabase
    .from('deliverables')
    .select('id, title, type, status, due_date, data_emissao, validity_date, delivered_date')
    .eq('company_id', companyId)
    .order('title')
  falha(error, 'Não foi possível carregar os entregáveis da empresa.')
  return (data ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    type: d.type,
    status: d.status,
    dueDate: d.due_date,
    dataEmissao: d.data_emissao,
    validityDate: d.validity_date,
    deliveredDate: d.delivered_date,
  }))
}

export async function entregaveisDaVenda(vendaId: string): Promise<string[]> {
  const { data, error } = await supabase.from('venda_totalsafety_entregaveis').select('deliverable_id').eq('venda_id', vendaId)
  falha(error, 'Não foi possível carregar os entregáveis da venda.')
  return (data ?? []).map((x) => x.deliverable_id as string)
}

/**
 * Gera os entregáveis da venda na empresa. NUNCA altera um entregável que já existe: o addDeliverable do
 * sistema, ao achar o mesmo título na empresa, ATUALIZA o registro (zerando datas) — por isso a lista atual
 * é lida do banco na hora e os que já existem só são ligados à venda.
 */
export async function gerarEntregaveis(
  vendaId: string,
  companyId: string,
  itens: { title: string; type: string; status: string }[],
): Promise<{ criados: number; ligados: number; falhas: string[] }> {
  const { data: atuais, error } = await supabase.from('deliverables').select('id, title').eq('company_id', companyId)
  falha(error, 'Não foi possível conferir os entregáveis da empresa.')
  const porTitulo = new Map((atuais ?? []).map((d) => [d.title as string, d.id as string]))
  const falhas: string[] = []
  const ids: string[] = []
  let criados = 0
  for (const it of itens) {
    const existente = porTitulo.get(it.title)
    if (existente) {
      ids.push(existente) // já existe: só liga à venda, sem mexer no registro
      continue
    }
    const d = await addDeliverable({ companyId, title: it.title, type: it.type, status: it.status })
    if (d?.id) {
      ids.push(d.id)
      criados++
    } else falhas.push(it.title)
  }
  if (ids.length) {
    const { error } = await supabase
      .from('venda_totalsafety_entregaveis')
      .upsert(ids.map((deliverable_id) => ({ venda_id: vendaId, deliverable_id })), { onConflict: 'venda_id,deliverable_id' })
    if (error) throw new Error('Os entregáveis foram criados, mas não foi possível ligá-los à venda.')
  }
  return { criados, ligados: ids.length - criados, falhas }
}

/** Liga entregáveis (já existentes ou recém-cadastrados) à venda, sem alterar nada neles. */
export async function ligarEntregaveis(vendaId: string, ids: string[]) {
  if (!ids.length) return
  const { error } = await supabase
    .from('venda_totalsafety_entregaveis')
    .upsert(ids.map((deliverable_id) => ({ venda_id: vendaId, deliverable_id })), { onConflict: 'venda_id,deliverable_id' })
  falha(error, 'Não foi possível ligar os entregáveis à venda.')
}

// ---------------------------------------------------------------- mini ClickUp: comentários, anexos, histórico
export async function comentarios(vendaId: string): Promise<Comentario[]> {
  const { data, error } = await supabase.from('venda_totalsafety_comentarios').select('*').eq('venda_id', vendaId).order('created_at')
  falha(error, 'Não foi possível carregar os comentários.')
  return (data ?? []) as Comentario[]
}

export async function comentar(vendaId: string, texto: string, autor: string, userId: string) {
  const { error } = await supabase.from('venda_totalsafety_comentarios').insert({ venda_id: vendaId, texto: texto.trim(), autor, user_id: userId })
  falha(error, 'Não foi possível salvar o comentário.')
}

export async function anexos(vendaId: string): Promise<Anexo[]> {
  const { data, error } = await supabase.from('venda_totalsafety_anexos').select('*').eq('venda_id', vendaId).order('created_at')
  falha(error, 'Não foi possível carregar os anexos.')
  return (data ?? []) as Anexo[]
}

export async function anexar(vendaId: string, arquivo: File, autor: string, userId: string) {
  // mesmas regras do sistema: até 25 MB, extensões permitidas, compressão
  const caminho = await uploadDocument(arquivo, `vendas-totalsafety/${vendaId}`)
  if (!caminho) throw new Error('Não foi possível enviar o arquivo.')
  const { error } = await supabase
    .from('venda_totalsafety_anexos')
    .insert({ venda_id: vendaId, nome: arquivo.name, caminho, tamanho: arquivo.size, tipo: arquivo.type || null, autor, user_id: userId })
  falha(error, 'O arquivo foi enviado, mas não foi possível registrá-lo na venda.')
}

export const urlArquivo = (caminho: string): string => getDocumentUrl(caminho)

export async function historico(vendaId: string): Promise<Historico[]> {
  const { data, error } = await supabase.from('venda_totalsafety_historico').select('*').eq('venda_id', vendaId).order('created_at')
  falha(error, 'Não foi possível carregar o histórico.')
  return (data ?? []) as Historico[]
}
