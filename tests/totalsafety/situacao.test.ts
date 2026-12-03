// A etiqueta do Acompanhamento tem que ser a MESMA dos cartões do sistema (DeliverablesViewer).
import { describe, expect, it, vi } from 'vitest'

// o DeliverablesViewer importa o storageService (que cria o cliente Supabase): aqui só a tabela de status importa
vi.mock('../../src/services/storageService', () => ({}))
vi.mock('../../src/lib/supabase', () => ({ supabase: {} }))

const { situacao } = await import('../../src/totalsafety/situacao')
const { STATUS_CONFIG } = await import('../../src/components/DeliverablesViewer')

const hoje = new Date(2026, 10, 25)
const item = (title: string, type: string, status: string, extra: Record<string, unknown> = {}) => ({ id: title, title, type, status, ...extra })

describe('situacao (mesmas regras dos cartões)', () => {
  it('PCA pendente conta como "Não Se Aplica", concluído e sem validade', () => {
    const s = situacao(item('PCA', 'programa', 'pendente', { validityDate: '2027-11-25' }), hoje)
    expect(s.label).toBe(STATUS_CONFIG.nao_se_aplica.label)
    expect(s.concluido).toBe(true)
    expect(s.validade).toBe('')
  })
  it('PGR entregue com validade futura: Entregue, concluído, mostra a validade', () => {
    const s = situacao(item('PGR', 'programa', 'entregue', { validityDate: '2028-11-25', dataEmissao: '2026-11-25' }), hoje)
    expect(s.label).toBe(STATUS_CONFIG.entregue.label)
    expect(s.concluido).toBe(true)
    expect(s.validade).toBe('25/11/2028')
  })
  it('PGR entregue com validade passada: Vencido e NÃO concluído', () => {
    const s = situacao(item('PGR', 'programa', 'entregue', { validityDate: '2026-01-01', dataEmissao: '2024-01-01' }), hoje)
    expect(s.label).toBe(STATUS_CONFIG.vencido.label)
    expect(s.concluido).toBe(false)
  })
  it('documento sem validade: pendente continua pendente; "vencido" vira pendente (regra dos cartões)', () => {
    expect(situacao(item('Ordem de Serviço', 'documento', 'pendente'), hoje).label).toBe(STATUS_CONFIG.pendente.label)
    expect(situacao(item('Ordem de Serviço', 'documento', 'vencido'), hoje).label).toBe(STATUS_CONFIG.pendente.label)
    expect(situacao(item('Ordem de Serviço', 'documento', 'pendente'), hoje).validade).toBe('')
  })
  it('em elaboração não é concluído; cancelado e não se aplica são', () => {
    expect(situacao(item('PCMSO', 'programa', 'em_elaboracao'), hoje).concluido).toBe(false)
    expect(situacao(item('LTCAT', 'laudo', 'cancelado'), hoje).concluido).toBe(true)
    expect(situacao(item('LTCAT', 'laudo', 'nao_se_aplica'), hoje).concluido).toBe(true)
  })
  it('status desconhecido cai em Pendente', () => expect(situacao(item('X', 'documento', 'qualquer'), hoje).label).toBe(STATUS_CONFIG.pendente.label))
})
