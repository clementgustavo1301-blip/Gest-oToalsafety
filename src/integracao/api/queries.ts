import { idEmpresa } from '../lib/plano'
import { dica, JA_EXISTE } from './erros'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { Dados, SggAvaliacao, SggCargo, SggEmpresa, SggFuncionario, SggRecomendacao, SggSetor } from '../types'
import { carregarDados, carregarFichas } from './local'
import { SggErro, sggListar, sggPost, sggPut } from './sgg'

export const chaves = {
  dados: ['local', 'dados'] as const,
  sgg: (recurso: string, emp: string) => ['sgg', recurso, emp] as const,
}

export const useDados = () => useQuery({ queryKey: chaves.dados, queryFn: carregarDados, retry: false })

const listar =
  <T,>(recurso: string, params: Record<string, string>) =>
  () =>
    sggListar<T>(recurso, params)

export function useSggEmpresa(cnpj?: string) {
  return useQuery({
    queryKey: chaves.sgg('empresa', cnpj ?? ''),
    queryFn: listar<SggEmpresa>('empresa', { cnpj_cpf: cnpj ?? '' }),
    enabled: !!cnpj,
    staleTime: 5 * 60_000,
  })
}

/** Lê setores, cargos, avaliações e recomendações da empresa no SGG. */
export function useSggEstado(d?: Dados) {
  const emp = d ? idEmpresa(d) : ''
  const opts = { enabled: !!emp, staleTime: 5 * 60_000 }
  const setores = useQuery({ queryKey: chaves.sgg('setor', emp), queryFn: listar<SggSetor>('setor', { id_empresa: emp }), ...opts })
  const cargos = useQuery({ queryKey: chaves.sgg('cargo', emp), queryFn: listar<SggCargo>('cargo', { id_empresa: emp }), ...opts })
  const avaliacoes = useQuery({
    queryKey: chaves.sgg('avaliacao_de_riscos', emp),
    queryFn: listar<SggAvaliacao>('avaliacao_de_riscos', { id_empresa: emp }),
    ...opts,
  })
  const recomendacoes = useQuery({
    queryKey: chaves.sgg('recomendacao_de_exames', emp),
    queryFn: listar<SggRecomendacao>('recomendacao_de_exames', { id_empresa: emp }),
    ...opts,
  })
  return { setores, cargos, avaliacoes, recomendacoes }
}

export const useFichas = () => useQuery({ queryKey: ['local', 'fichas'], queryFn: carregarFichas, retry: false })

/** Setores, cargos e funcionários de uma empresa do SGG (etapa Funcionários; empresa vem da ficha). */
export function useSggPessoal(emp?: string) {
  const opts = { enabled: !!emp, staleTime: 5 * 60_000 }
  const e = emp ?? ''
  const setores = useQuery({ queryKey: chaves.sgg('setor', e), queryFn: listar<SggSetor>('setor', { id_empresa: e }), ...opts })
  const cargos = useQuery({ queryKey: chaves.sgg('cargo', e), queryFn: listar<SggCargo>('cargo', { id_empresa: e }), ...opts })
  const funcionarios = useQuery({
    queryKey: chaves.sgg('funcionario', e),
    queryFn: listar<SggFuncionario>('funcionario', { id_empresa: e }),
    ...opts,
  })
  return { setores, cargos, funcionarios }
}

export interface Resultado {
  ok: boolean
  msg: string
}

/**
 * Cadastra itens um a um (POST) e guarda o resultado por chave.
 * scope.id = 'sgg' => mutations rodam em série (TanStack Query v5); a fila em sgg.ts garante o intervalo.
 */
export function useCadastro(recurso: string, metodo: 'POST' | 'PUT' = 'POST') {
  const qc = useQueryClient()
  const [resultados, setResultados] = useState<Record<string, Resultado>>({})
  const m = useMutation({
    scope: { id: 'sgg' },
    mutationFn: async (itens: { key: string; payload: unknown }[]) => {
      for (const it of itens) {
        try {
          const r = await (metodo === 'PUT' ? sggPut : sggPost)(recurso, it.payload)
          setResultados((p) => ({ ...p, [it.key]: { ok: true, msg: `${r.msg ?? 'OK'} (id ${r.id ?? r.codigo ?? r.idEmpresa ?? "?"})` } }))
        } catch (e) {
          const cod = e instanceof SggErro ? e.codigo : undefined
          if (cod && JA_EXISTE.has(cod)) {
            // já cadastrado no SGG: não é falha
            setResultados((p) => ({ ...p, [it.key]: { ok: true, msg: `Já existia no SGG (${cod})` } }))
            continue
          }
          const base = e instanceof SggErro ? e.message : String(e)
          const d = dica(cod)
          setResultados((p) => ({ ...p, [it.key]: { ok: false, msg: d ? `${base} — ${d}` : base } }))
        }
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['sgg'] }),
  })
  return { ...m, resultados }
}
