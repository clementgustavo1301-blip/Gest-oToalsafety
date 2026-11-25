/** Tabelas de supabase/venda_totalsafety.sql */

/** É um contrato: não "conclui" — chega aguardando, anda, e só sai pelo cancelamento (o fim do contrato avisa a renovação). */
export const STATUS_VENDA = ['Aguardando iniciar', 'Em andamento', 'Cancelado'] as const
export type StatusVenda = (typeof STATUS_VENDA)[number]

export interface Venda {
  id: string
  clickup_task_id: string
  clickup_url: string | null
  titulo: string
  empresa_nome: string | null
  cnpj: string | null
  cidade: string | null
  uf: string | null
  grau_risco: string | null
  qtd_funcionarios: number | null
  valor: number | null
  vendedores: { nome?: string; email?: string }[]
  escopo: string | null
  agendor_id: string | null
  whatsapp: string | null
  anexos_clickup: { id: string; nome: string; url: string | null; tamanho: number | null; data: string | null }[]
  /** card completo como chegou do ClickUp */
  dados_clickup: Record<string, unknown> | null
  company_id: string | null
  contract_id: string | null
  /** contrato do sistema (tabela contracts), quando ligado */
  contrato: Contrato | null
  status: StatusVenda
  em_andamento_em: string | null
  cancelado_em: string | null
  recebido_em: string
  atualizado_em: string
}

/** Linha da tabela contracts do sistema (só o que a venda usa). */
export interface Contrato {
  id: string
  contract_number: string
  description: string | null
  start_date: string | null
  end_date: string | null
  status: string | null
  value: string | null
  file_path: string | null
}

export interface Comentario {
  id: string
  venda_id: string
  user_id: string | null
  autor: string | null
  texto: string
  created_at: string
}

export interface Anexo {
  id: string
  venda_id: string
  nome: string
  caminho: string
  tamanho: number | null
  tipo: string | null
  autor: string | null
  created_at: string
}

/** Auditoria: mudança de status da venda. */
export interface Historico {
  id: string
  venda_id: string
  de: string | null
  para: string
  autor: string | null
  created_at: string
}

/** Entregável do sistema, como o storageService devolve (getDeliverablesByCompany). */
export type { EntregavelSistema as Entregavel } from '../services/storageService'

export interface Empresa {
  id: string
  name: string
  cnpj: string
  groupId?: string
  groupName?: string
}

export interface Grupo {
  id: string
  name: string
}
