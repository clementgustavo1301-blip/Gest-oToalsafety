// Resumo do acompanhamento (src/totalsafety/resumo.ts): contagens e o que falta em cada passo. Dados fictícios.
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }))
vi.mock('../../src/services/storageService', () => ({}))

const { checklistDoTotalsafety, ehVisita, resumoEntregaveis, resumoTreinamentos } = await import('../../src/totalsafety/resumo')
import type { Contrato, Totalsafety } from '../../src/totalsafety/tipos'

const hoje = new Date(2026, 10, 30) // 30/11/2026
const contrato = (fim: string) => ({ id: 'c1', contract_number: 'CT-TESTE', end_date: fim }) as Contrato
const registro = (mudar: Partial<Totalsafety> = {}) =>
  ({
    group_id: 'g1',
    grupo: { id: 'g1', name: 'GRUPO TESTE' },
    contrato_grupo: false,
    contrato: null,
    empresas: [{ company_id: 'e1', contract_id: 'c1', empresa: { id: 'e1', name: 'EMPRESA TESTE', cnpj: null }, contrato: contrato('2027-06-30') }],
    ...mudar,
  }) as unknown as Totalsafety

describe('resumoEntregaveis', () => {
  it('separa entregue, não se aplica, pendente e vencido; progresso sem os "não se aplica"', () => {
    const r = resumoEntregaveis(['entregue', 'nao_se_aplica', 'pendente', 'vencido', 'entregue'])
    expect(r).toEqual({ total: 5, entregue: 2, nao_se_aplica: 1, pendente: 1, vencido: 1, aplicaveis: 4 })
  })
})

describe('resumoTreinamentos', () => {
  const t = (date: string, status: string) => ({ title: `T ${date}`, date, status, empresa: 'EMPRESA TESTE' })
  it('conta por status, acha o próximo e os agendados que já passaram', () => {
    const r = resumoTreinamentos([t('2026-12-20', 'agendado'), t('2026-12-10', 'agendado'), t('2026-11-01', 'agendado'), t('2026-10-01', 'concluido'), t('2026-09-01', 'nao_feito')], hoje)
    expect(r).toMatchObject({ total: 5, agendados: 3, concluidos: 1, naoFeitos: 1, atrasados: 1 })
    expect(r.proximo?.date).toBe('2026-12-10')
  })
  it('hoje conta como próximo, não como atrasado', () => {
    const r = resumoTreinamentos([t('2026-11-30', 'agendado')], hoje)
    expect(r.atrasados).toBe(0)
    expect(r.proximo?.date).toBe('2026-11-30')
  })
})

describe('ehVisita', () => {
  it('visita pelo título (maiúscula, acento, junto com DDS); o resto é palestra/treinamento', () => {
    expect(['Visita', 'VISITA', 'visita', 'Visita / DDS / Inspeção', 'Visíta técnica'].every(ehVisita)).toBe(true)
    expect(['DDS ONLINE', 'PALESTRAS', 'NR-35', '', null].some(ehVisita)).toBe(false)
  })
})

describe('checklistDoTotalsafety', () => {
  const e = resumoEntregaveis
  const sem = resumoTreinamentos([], hoje)
  const nivel = (itens: ReturnType<typeof checklistDoTotalsafety>, nome: string) => itens.find((i) => i.nome === nome)
  it('Totalsafety sem grupo: falta escolher o grupo; sem empresa não cobra contrato', () => {
    const c = checklistDoTotalsafety(registro({ group_id: null, grupo: null, empresas: [] }), null, null, null, hoje)
    expect(nivel(c, 'Grupo e empresas')).toMatchObject({ nivel: 'falta', texto: 'Escolha o grupo' })
    expect(nivel(c, 'Contrato')).toBeUndefined()
  })
  it('tudo em dia', () => {
    const vis = resumoTreinamentos([{ title: 'Visita', date: '2026-12-03', status: 'agendado', empresa: '' }], hoje)
    const c = checklistDoTotalsafety(registro(), e(['entregue', 'nao_se_aplica']), resumoTreinamentos([{ title: 'NR', date: '2026-12-10', status: 'agendado', empresa: '' }], hoje), vis, hoje)
    expect(c.map((i) => i.nivel)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'info'])
    expect(nivel(c, 'Palestras/Treinamentos')?.texto).toBe('Próximo em 10/12/2026')
    expect(nivel(c, 'Visitas')?.texto).toBe('Próxima em 03/12/2026')
  })
  it('contrato: tipo não definido, empresa sem contrato, a renovar e vencido', () => {
    expect(nivel(checklistDoTotalsafety(registro({ contrato_grupo: null }), null, null, null, hoje), 'Contrato')?.texto).toBe('Defina se vale para todo o grupo')
    expect(nivel(checklistDoTotalsafety(registro({ contrato_grupo: true }), null, null, null, hoje), 'Contrato')?.texto).toBe('Cadastre o contrato do grupo')
    const semCt = registro({ empresas: [{ company_id: 'e1', contract_id: null, empresa: null, contrato: null }] } as Partial<Totalsafety>)
    expect(nivel(checklistDoTotalsafety(semCt, null, null, null, hoje), 'Contrato')).toMatchObject({ nivel: 'falta', texto: '1 empresa sem contrato' })
    const renovar = registro({ contrato_grupo: true, contrato: contrato('2026-12-20') })
    expect(nivel(checklistDoTotalsafety(renovar, null, null, null, hoje), 'Contrato')?.nivel).toBe('aviso')
    const vencido = registro({ contrato_grupo: true, contrato: contrato('2026-11-01') })
    expect(nivel(checklistDoTotalsafety(vencido, null, null, null, hoje), 'Contrato')?.nivel).toBe('falta')
  })
  it('entregáveis: nenhum, vencido, pendente; treinamentos: nenhum e atrasado', () => {
    expect(nivel(checklistDoTotalsafety(registro(), e([]), sem, sem, hoje), 'Entregáveis')?.nivel).toBe('falta')
    expect(nivel(checklistDoTotalsafety(registro(), e(['vencido', 'pendente']), sem, sem, hoje), 'Entregáveis')?.texto).toBe('1 vencido · 1 pendente')
    expect(nivel(checklistDoTotalsafety(registro(), e(['pendente', 'pendente']), sem, sem, hoje), 'Entregáveis')).toMatchObject({ nivel: 'aviso', texto: '2 pendentes' })
    expect(nivel(checklistDoTotalsafety(registro(), null, sem, sem, hoje), 'Palestras/Treinamentos')?.texto).toBe('Nenhum agendado')
    expect(nivel(checklistDoTotalsafety(registro(), null, sem, sem, hoje), 'Visitas')?.texto).toBe('Nenhuma agendada')
    const atrasado = resumoTreinamentos([{ title: 'NR', date: '2026-11-01', status: 'agendado', empresa: '' }], hoje)
    expect(nivel(checklistDoTotalsafety(registro(), null, atrasado, null, hoje), 'Palestras/Treinamentos')?.nivel).toBe('aviso')
    const visAtrasada = resumoTreinamentos([{ title: 'Visita / DDS', date: '2026-11-01', status: 'agendado', empresa: '' }], hoje)
    expect(nivel(checklistDoTotalsafety(registro(), null, null, visAtrasada, hoje), 'Visitas')?.texto).toBe('1 agendada já passou da data')
  })
  it('enquanto carrega, não mostra entregáveis/treinamentos (null)', () => {
    const c = checklistDoTotalsafety(registro(), null, null, null, hoje)
    expect(c.map((i) => i.nome)).toEqual(['Grupo e empresas', 'Contrato', 'Integração SGG'])
  })
})
