/** Tabelas de supabase/totalsafety.sql */

/** É um contrato: não "conclui" — chega aguardando, anda, e só sai pelo cancelamento (o fim do contrato avisa a renovação). */
export const STATUS_TOTALSAFETY = ['Aguardando iniciar', 'Em andamento', 'Cancelado'] as const
export type StatusTotalsafety = (typeof STATUS_TOTALSAFETY)[number]

export interface Totalsafety {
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
  /**
   * Valor do Totalsafety (tabela totalsafety_restrito). `verValor` = o banco liberou (Admin da Diretoria / IPA);
   * para os outros a RLS não devolve a linha e a tela não mostra valor nenhum.
   */
  valor: number | null
  verValor: boolean
  vendedores: { nome?: string; email?: string }[]
  escopo: string | null
  /** descrição do card em markdown */
  descricao_md: string | null
  agendor_id: string | null
  whatsapp: string | null
  anexos_clickup: { id: string; nome: string; url: string | null; tamanho: number | null; data: string | null }[]
  /** grupo econômico do Totalsafety (escolhido na tela) */
  group_id: string | null
  grupo: { id: string; name: string } | null
  /** o contrato vale para todo o grupo? true = um só (contrato); false = um por empresa; null = não definido */
  contrato_grupo: boolean | null
  contract_id: string | null
  /** contrato do grupo (tabela contracts do sistema), quando ligado */
  contrato: Contrato | null
  /** empresas do grupo cobertas pelo Totalsafety, cada uma com o seu contrato (quando não é do grupo) */
  empresas: EmpresaTotalsafety[]
  status: StatusTotalsafety
  em_andamento_em: string | null
  cancelado_em: string | null
  recebido_em: string
  atualizado_em: string
}

/** Empresa do Totalsafety (totalsafety_empresas). */
export interface EmpresaTotalsafety {
  company_id: string
  contract_id: string | null
  empresa: { id: string; name: string; cnpj: string | null } | null
  /** contrato só desta empresa (quando o contrato não vale para todo o grupo) */
  contrato: Contrato | null
}

/** Linha da tabela contracts do sistema (só o que o Totalsafety usa). */
export interface Contrato {
  id: string
  /** empresa onde o contrato está registrado */
  company_id?: string | null
  /** preenchido = contrato vale para o grupo inteiro */
  group_id?: string | null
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
  totalsafety_id: string
  user_id: string | null
  autor: string | null
  texto: string
  created_at: string
}

export interface Anexo {
  id: string
  totalsafety_id: string
  nome: string
  caminho: string
  tamanho: number | null
  tipo: string | null
  autor: string | null
  created_at: string
}

/** Auditoria: mudança de status do Totalsafety. */
export interface Historico {
  id: string
  totalsafety_id: string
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
