/**
 * Acesso a dados da aba Venda Totalsafety. Tabelas novas (vendas_totalsafety e filhas) pelo cliente Supabase;
 * empresa, grupo, entregáveis e arquivos pelas funções que o sistema já usa (services/storageService.js),
 * para manter as mesmas regras (herança do grupo, validade dos programas, compressão de arquivos).
 */
import { supabase } from '../lib/supabase'
import {
  addCompany,
  addDeliverable,
  addGroup,
  getCompanies,
  getDocumentUrl,
  getGroups,
  invalidateStorageCache,
  uploadDocument,
} from '../services/storageService'
import type { Anexo, Comentario, Empresa, Entregavel, Grupo, Historico, StatusVenda, Venda } from './tipos'

const falha = (e: { message?: string } | null, padrao: string) => {
  if (e) throw new Error(padrao)
}

export async function listarVendas(): Promise<Venda[]> {
  const { data, error } = await supabase.from('vendas_totalsafety').select('*').order('recebido_em', { ascending: false })
  falha(error, 'Não foi possível carregar as vendas.')
  return (data ?? []) as Venda[]
}

export async function lerVenda(id: string): Promise<Venda | null> {
  const { data, error } = await supabase.from('vendas_totalsafety').select('*').eq('id', id).maybeSingle()
  falha(error, 'Não foi possível carregar a venda.')
  return data as Venda | null
}

// ---------------------------------------------------------------- status (é de cada entregável)
/** Os 3 status da tela ↔ status real do entregável no sistema (tela Entregáveis, relatórios). */
export const STATUS_SISTEMA: Record<StatusVenda, string> = {
  'A fazer': 'pendente',
  'Em andamento': 'em_elaboracao',
  Concluído: 'entregue',
}

/** Status do sistema → um dos 3 da tela (os demais contam como "a fazer" ou "concluído"). */
export function statusDaTela(statusSistema: string): StatusVenda {
  if (statusSistema === 'em_elaboracao') return 'Em andamento'
  if (['entregue', 'nao_se_aplica', 'cancelado'].includes(statusSistema)) return 'Concluído'
  return 'A fazer' // pendente, agendado, adiado
}

/** Status da venda a partir dos entregáveis dela. */
export function statusDaVenda(entregaveis: { status: string }[]): StatusVenda {
  if (!entregaveis.length) return 'A fazer'
  const s = entregaveis.map((e) => statusDaTela(e.status))
  if (s.every((x) => x === 'Concluído')) return 'Concluído'
  if (s.every((x) => x === 'A fazer')) return 'A fazer'
  return 'Em andamento'
}

/**
 * Muda o status de um entregável (status real do sistema) e registra no histórico da venda.
 * Só altera status e data de entrega — de propósito não usa o updateDeliverable do sistema, que também
 * zera a validade de laudos a cada atualização. Depois recalcula o status da venda.
 */
export async function mudarStatusEntregavel(
  venda: Venda,
  entregavel: Entregavel,
  para: StatusVenda,
  todos: Entregavel[],
  autor: string,
  userId: string,
) {
  const mudancas: Record<string, string> = { status: STATUS_SISTEMA[para] }
  if (para === 'Concluído' && !entregavel.deliveredDate) mudancas.delivered_date = new Date().toISOString().slice(0, 10)
  const { error } = await supabase.from('deliverables').update(mudancas).eq('id', entregavel.id)
  falha(error, 'Não foi possível mudar o status do entregável.')
  invalidateStorageCache(['deliverables'])
  await supabase.from('venda_totalsafety_historico').insert({
    venda_id: venda.id,
    deliverable_id: entregavel.id,
    entregavel: entregavel.title,
    de: statusDaTela(entregavel.status),
    para,
    autor,
    user_id: userId,
  })
  const novo = statusDaVenda(todos.map((e) => (e.id === entregavel.id ? { status: STATUS_SISTEMA[para] } : e)))
  if (novo !== venda.status) await supabase.from('vendas_totalsafety').update({ status: novo }).eq('id', venda.id)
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
