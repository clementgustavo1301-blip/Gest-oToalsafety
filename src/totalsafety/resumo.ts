// Resumo do acompanhamento do Totalsafety (passo 5): entregáveis por situação, treinamentos e o que falta em cada passo.
// Funções puras (testadas em tests/totalsafety/resumo.test.ts); a tela só mostra.
import { contratosDoTotalsafety, qtdEmpresas, renovacaoDoTotalsafety } from './api'
import { dataBr } from './formato'
import type { GrupoEntregavel } from './situacao'
import type { Totalsafety } from './tipos'

export interface ResumoEntregaveis {
  total: number
  entregue: number
  nao_se_aplica: number
  pendente: number
  vencido: number
  /** os que contam para o progresso (sem os "não se aplica") */
  aplicaveis: number
}

export function resumoEntregaveis(grupos: GrupoEntregavel[]): ResumoEntregaveis {
  const r = { total: grupos.length, entregue: 0, nao_se_aplica: 0, pendente: 0, vencido: 0, aplicaveis: 0 }
  for (const g of grupos) r[g]++
  r.aplicaveis = r.total - r.nao_se_aplica
  return r
}

/** Ordem da lista: o que precisa de atenção primeiro. */
export const ORDEM_GRUPO: Record<GrupoEntregavel, number> = { vencido: 0, pendente: 1, entregue: 2, nao_se_aplica: 3 }

export interface TreinamentoResumo {
  title: string
  date: string | null
  status: string
  empresa: string
}

export interface ResumoTreinamentos {
  total: number
  agendados: number
  concluidos: number
  adiados: number
  naoFeitos: number
  /** agendados com data que já passou (ninguém marcou concluído / não feito) */
  atrasados: number
  /** próximo agendado a partir de hoje */
  proximo: TreinamentoResumo | null
}

/** A agenda (tabela trainings) guarda palestras, treinamentos e visitas: visita é a que tem "visita" no título. */
export const ehVisita = (titulo: string | null | undefined) => /visita/i.test((titulo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))

const diaIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function resumoTreinamentos(lista: TreinamentoResumo[], hoje: Date = new Date()): ResumoTreinamentos {
  const h = diaIso(hoje)
  const agendados = lista.filter((t) => t.status === 'agendado')
  const futuros = agendados.filter((t) => t.date && t.date.slice(0, 10) >= h).sort((a, b) => a.date!.localeCompare(b.date!))
  return {
    total: lista.length,
    agendados: agendados.length,
    concluidos: lista.filter((t) => t.status === 'concluido').length,
    adiados: lista.filter((t) => t.status === 'adiado').length,
    naoFeitos: lista.filter((t) => t.status === 'nao_feito').length,
    atrasados: agendados.filter((t) => t.date && t.date.slice(0, 10) < h).length,
    proximo: futuros[0] ?? null,
  }
}

export type NivelPasso = 'ok' | 'aviso' | 'falta' | 'info'

export interface ItemChecklist {
  passo: 'empresa' | 'entregaveis' | 'treinamento' | 'sgg'
  nome: string
  nivel: NivelPasso
  texto: string
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Linha da agenda no checklist (palestras/treinamentos no masculino, visitas no feminino). */
function itemAgenda(nome: string, r: ResumoTreinamentos, fem: boolean): ItemChecklist {
  const a = fem ? 'a' : 'o'
  if (!r.total) return { passo: 'treinamento', nome, nivel: 'falta', texto: `Nenhum${fem ? 'a' : ''} agendad${a}` }
  if (r.atrasados)
    return { passo: 'treinamento', nome, nivel: 'aviso', texto: `${plural(r.atrasados, `agendad${a} já passou`, `agendad${a}s já passaram`)} da data` }
  if (r.proximo) return { passo: 'treinamento', nome, nivel: 'ok', texto: `Próxim${a} em ${dataBr(r.proximo.date)}` }
  return { passo: 'treinamento', nome, nivel: 'ok', texto: plural(r.concluidos, `concluíd${a}`, `concluíd${a}s`) }
}

/** O que já está feito e o que falta em cada passo do Totalsafety. */
export function checklistDoTotalsafety(
  v: Totalsafety,
  e: ResumoEntregaveis | null,
  t: ResumoTreinamentos | null,
  visitas: ResumoTreinamentos | null,
  hoje: Date = new Date(),
): ItemChecklist[] {
  const itens: ItemChecklist[] = []

  // grupo e empresas
  itens.push(
    !v.group_id
      ? { passo: 'empresa', nome: 'Grupo e empresas', nivel: 'falta', texto: 'Escolha o grupo' }
      : !v.empresas.length
        ? { passo: 'empresa', nome: 'Grupo e empresas', nivel: 'falta', texto: 'Marque as empresas do grupo' }
        : { passo: 'empresa', nome: 'Grupo e empresas', nivel: 'ok', texto: `${v.grupo?.name ?? 'Grupo'} · ${qtdEmpresas(v.empresas.length)}` },
  )

  // contrato
  if (v.empresas.length) {
    const semContrato = v.contrato_grupo === false ? v.empresas.filter((x) => !x.contrato).length : 0
    const r = renovacaoDoTotalsafety(v, hoje)
    itens.push(
      v.contrato_grupo == null
        ? { passo: 'empresa', nome: 'Contrato', nivel: 'falta', texto: 'Defina se vale para todo o grupo' }
        : v.contrato_grupo && !v.contrato
          ? { passo: 'empresa', nome: 'Contrato', nivel: 'falta', texto: 'Cadastre o contrato do grupo' }
          : semContrato
            ? { passo: 'empresa', nome: 'Contrato', nivel: 'falta', texto: `${plural(semContrato, 'empresa', 'empresas')} sem contrato` }
            : r.nivel === 'vencido'
              ? { passo: 'empresa', nome: 'Contrato', nivel: 'falta', texto: r.texto }
              : r.nivel === 'renovar' || r.nivel === 'sem-data'
                ? { passo: 'empresa', nome: 'Contrato', nivel: 'aviso', texto: r.texto }
                : {
                    passo: 'empresa',
                    nome: 'Contrato',
                    nivel: 'ok',
                    texto: contratosDoTotalsafety(v).length > 1 ? `${contratosDoTotalsafety(v).length} contratos · ${r.texto.toLowerCase()}` : r.texto,
                  },
    )
  }

  // entregáveis
  if (e)
    itens.push(
      !e.total
        ? { passo: 'entregaveis', nome: 'Entregáveis', nivel: 'falta', texto: 'Nenhum entregável ligado' }
        : e.vencido
          ? { passo: 'entregaveis', nome: 'Entregáveis', nivel: 'falta', texto: `${plural(e.vencido, 'vencido', 'vencidos')}${e.pendente ? ` · ${plural(e.pendente, 'pendente', 'pendentes')}` : ''}` }
          : e.pendente
            ? { passo: 'entregaveis', nome: 'Entregáveis', nivel: 'aviso', texto: plural(e.pendente, 'pendente', 'pendentes') }
            : { passo: 'entregaveis', nome: 'Entregáveis', nivel: 'ok', texto: e.aplicaveis ? 'Todos entregues' : 'Nenhum se aplica' },
    )

  // palestras / treinamentos e visitas (mesma agenda, passo 3)
  if (t) itens.push(itemAgenda('Palestras/Treinamentos', t, false))
  if (visitas) itens.push(itemAgenda('Visitas', visitas, true))

  // integração SGG: o sistema não guarda o que foi enviado; só lembra de conferir
  itens.push({ passo: 'sgg', nome: 'Integração SGG', nivel: 'info', texto: 'Confira no passo 4' })
  return itens
}
