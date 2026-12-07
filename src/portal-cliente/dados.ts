/**
 * Dados do portal, pelo servidor (api/portal.js): nosso banco (grupo, empresas, programas, eventos) e o SGG
 * (cadastro, exames, exames marcados, funcionários). O servidor já filtra pelo grupo/empresa do acesso e
 * descarta registro de outro cadastro do SGG.
 */
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { consultarSgg, lerDados, type TipoSgg } from './api'
import type { Agendamento, Empresa, EmpresaSgg, Exame, Funcionario, Mes, Sistema } from './regras'

/** O portal é sempre a visão do cliente (sem as partes da diretoria). */
export const CLIENTE = true

const MEIA_HORA = 30 * 60_000

export interface DadosPortal extends Sistema {
  cliente: { tipo: 'grupo' | 'empresa'; id: string; nome: string }
  previa: boolean
}

export const useSistema = () =>
  useQuery({
    queryKey: ['portal-cliente', 'dados'],
    queryFn: () => lerDados<DadosPortal>(),
    staleTime: 5 * 60_000,
    retry: false,
  })

export interface Lote<T> { itens: T[]; total: number; prontas: number; erros: number; erro: unknown }

function combinar<T>(r: UseQueryResult<T[]>[]): Lote<T> {
  return {
    itens: r.flatMap((x) => x.data ?? []),
    total: r.length,
    prontas: r.filter((x) => !x.isPending).length,
    erros: r.filter((x) => x.isError).length,
    erro: r.find((x) => x.isError)?.error ?? null,
  }
}
// referências fixas: o combine só roda de novo quando um resultado muda (doc useQueries v5)
const combinarEmpresas = (r: UseQueryResult<EmpresaSgg[]>[]) => combinar(r)
const combinarExames = (r: UseQueryResult<Exame[]>[]) => combinar(r)
const combinarAgenda = (r: UseQueryResult<Agendamento[]>[]) => combinar(r)
const combinarFuncs = (r: UseQueryResult<Funcionario[]>[]) => combinar(r)

/** O SGG repete registros entre páginas (visto no /agendamento/): fica um de cada. */
function unicos<T>(lote: Lote<T>, chave: (t: T) => string): Lote<T> {
  return { ...lote, itens: [...new Map(lote.itens.map((i) => [chave(i), i])).values()] }
}

const consulta = <T,>(tipo: TipoSgg, empresa: string, mes = '') => ({
  queryKey: ['portal-cliente', tipo, empresa, mes],
  queryFn: ({ signal }: { signal: AbortSignal }) => consultarSgg<T>(tipo, empresa, mes, signal),
  staleTime: MEIA_HORA,
  retry: 1,
})

/** Cadastros no SGG de cada empresa (pelo CNPJ, conferido no servidor). */
export function useEmpresasSgg(empresas: Empresa[]) {
  return useQueries({
    queries: empresas.filter((e) => e.cnpj.length === 14).map((e) => consulta<EmpresaSgg>('empresa', e.id)),
    combine: combinarEmpresas,
  })
}

/** `empresas` = ids das NOSSAS empresas com cadastro no SGG (o servidor junta os cadastros de cada uma). */
function useExames(tipo: 'exames' | 'proximos', empresas: string[], janelas: Mes[]) {
  const lote = useQueries({
    queries: empresas.flatMap((id) => janelas.map((m) => consulta<Exame>(tipo, id, m.chave))),
    combine: combinarExames,
  })
  return useMemo(() => unicos(lote, (e) => e.id), [lote])
}
export const useExamesRealizados = (empresas: string[], janelas: Mes[]) => useExames('exames', empresas, janelas)
export const useExamesComProximo = (empresas: string[], janelas: Mes[]) => useExames('proximos', empresas, janelas)

export function useAgendamentos(empresas: string[], janelas: Mes[]) {
  const lote = useQueries({
    queries: empresas.flatMap((id) => janelas.map((m) => consulta<Agendamento>('agenda', id, m.chave))),
    combine: combinarAgenda,
  })
  return useMemo(() => unicos(lote, (a) => a.id), [lote])
}

export function useFuncionarios(empresas: string[]) {
  const lote = useQueries({
    queries: empresas.map((id) => consulta<Funcionario>('funcionarios', id)),
    combine: combinarFuncs,
  })
  return useMemo(() => unicos(lote, (f) => `${f.idSgg}|${f.id}`), [lote])
}
