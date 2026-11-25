/** Tabelas de supabase/venda_totalsafety.sql */

export const STATUS_VENDA = ['A fazer', 'Em andamento', 'Concluído'] as const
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
  data_prevista: string | null
  anexos_clickup: { id: string; nome: string; url: string | null; tamanho: number | null; data: string | null }[]
  /** card completo como chegou do ClickUp */
  dados_clickup: Record<string, unknown> | null
  company_id: string | null
  status: StatusVenda
  em_andamento_em: string | null
  concluido_em: string | null
  recebido_em: string
  atualizado_em: string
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

export interface Historico {
  id: string
  venda_id: string
  /** entregável que mudou de status */
  deliverable_id: string | null
  entregavel: string | null
  de: string | null
  para: string
  autor: string | null
  created_at: string
}

/** Entregável do sistema (tabela deliverables), no formato do storageService (camelCase). */
export interface Entregavel {
  id: string
  title: string
  type: string
  status: string
  dataEmissao?: string | null
  dueDate?: string | null
  validityDate?: string | null
  deliveredDate?: string | null
}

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
