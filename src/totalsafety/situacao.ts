import { STATUS_CONFIG } from '../components/DeliverablesViewer'
import { getEffectiveValidityDate, isDelivered, isItemExpired, isPcaPprAet, isProgram } from '../utils/deliverableTiming'
import type { Entregavel } from './tipos'

export type GrupoEntregavel = 'entregue' | 'nao_se_aplica' | 'pendente' | 'vencido'

/**
 * Situação do entregável com as MESMAS regras dos cartões do DeliverablesViewer (utils/deliverableTiming.js):
 * PCA/PPR/AET contam como "Não Se Aplica", vencido pela validade efetiva do programa, validade só de programas.
 */
export function situacao(d: Entregavel, hoje: Date = new Date()) {
  const pcaPprAet = isPcaPprAet(d)
  const entregue = isDelivered(d)
  const vencido = isItemExpired(d, hoje)
  const status = pcaPprAet && !entregue && d.status !== 'cancelado' ? 'nao_se_aplica' : !isProgram(d) && d.status === 'vencido' ? 'pendente' : d.status
  const conf = vencido ? STATUS_CONFIG.vencido : (STATUS_CONFIG[status] ?? STATUS_CONFIG.pendente)
  const val = !pcaPprAet && isProgram(d) ? getEffectiveValidityDate(d) : null
  return {
    ...conf,
    concluido: !vencido && (entregue || ['nao_se_aplica', 'cancelado'].includes(status)),
    /** para o resumo: entregue, não se aplica (inclui cancelado), vencido ou pendente (o resto) */
    grupo: (vencido ? 'vencido' : entregue ? 'entregue' : ['nao_se_aplica', 'cancelado'].includes(status) ? 'nao_se_aplica' : 'pendente') as GrupoEntregavel,
    validade: val ? val.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '',
  }
}
