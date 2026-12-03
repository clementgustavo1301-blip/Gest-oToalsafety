// Responsáveis do grupo + só da empresa (resolveCompaniesWithHeritage). Dados fictícios; Supabase simulado.
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }))
const { resolveCompaniesWithHeritage, companySupervisors, companyTecnicos } = await import('../../src/services/storageService')

const grupo = { id: 'g1', name: 'GRUPO TESTE', supervisor: 'Sup Grupo', tecnicoResponsavel: 'Tec Grupo', visitasTecnicas: '7' }
const empresa = (mudar = {}) => ({ id: 'e1', groupId: 'g1', name: 'EMPRESA TESTE', supervisor: 'Sup Grupo', tecnicoResponsavel: 'Tec Grupo', visitasTecnicas: '7', supervisorEmpresa: '', tecnicoEmpresa: '', visitasEmpresa: '', ...mudar })
const resolver = (e, grupos = [grupo]) => resolveCompaniesWithHeritage([e], grupos)[0]

describe('resolveCompaniesWithHeritage — responsáveis só da empresa', () => {
  it('sem os da empresa: igual ao de sempre (só os do grupo)', () => {
    const c = resolver(empresa())
    expect(c).toMatchObject({ effSupervisor: 'Sup Grupo', effTecnico: 'Tec Grupo', effVisitas: '7', effSupervisorEmpresa: '', effTecnicoEmpresa: '' })
    expect(companySupervisors(c)).toEqual(['Sup Grupo'])
    expect(companyTecnicos(c)).toEqual(['Tec Grupo'])
  })

  it('com os da empresa: os do grupo continuam e os da empresa aparecem juntos', () => {
    const c = resolver(empresa({ supervisorEmpresa: 'Sup A', tecnicoEmpresa: 'Tec A' }))
    expect(c).toMatchObject({ effSupervisor: 'Sup Grupo', effTecnico: 'Tec Grupo', effSupervisorEmpresa: 'Sup A', effTecnicoEmpresa: 'Tec A' })
    expect(companySupervisors(c)).toEqual(['Sup Grupo', 'Sup A'])
    expect(companyTecnicos(c)).toEqual(['Tec Grupo', 'Tec A'])
  })

  it('visitas da empresa valem no lugar das do grupo (e guardam a do grupo à parte)', () => {
    const c = resolver(empresa({ visitasEmpresa: '15' }))
    expect(c.effVisitas).toBe('15')
    expect(c.effVisitasGrupo).toBe('7')
    expect(resolver(empresa({ visitasEmpresa: 'N/A' })).effVisitas).toBe('N/A')
  })

  it('empresa sem grupo: os campos "da empresa" não contam (ela já tem os próprios)', () => {
    const c = resolver(empresa({ groupId: null, supervisor: 'Sup Própria', supervisorEmpresa: 'Sobra', visitasEmpresa: '60' }), [])
    expect(c.effSupervisor).toBe('Sup Própria')
    expect(c.effSupervisorEmpresa).toBe('')
    expect(c.effVisitas).toBe('7')
  })

  it('"Não definido" e vazio ficam fora das listas', () => {
    const c = resolver(empresa({ groupId: null, supervisor: '', tecnicoResponsavel: '' }), [])
    expect(companySupervisors(c)).toEqual([])
    expect(companyTecnicos(c)).toEqual([])
  })
})
