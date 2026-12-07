/**
 * Novidades do sistema: tipos e filtro do changelog.json (a fonte; o CHANGELOG.md é gerado dele por `npm run changelog`).
 * Ver docs/versoes.md.
 */
import bruto from './changelog.json?raw'

export const TIPOS = {
  novidade: 'Novidade',
  mudanca: 'Mudança',
  correcao: 'Correção',
  desempenho: 'Desempenho',
  removido: 'Removido',
} as const
export type Tipo = keyof typeof TIPOS

export type Item = { tipo: Tipo; area: string; titulo?: string; texto: string }
export type Versao = { versao: string; data: string; resumo?: string; itens: Item[] }
export type Changelog = { naoLancado: Item[]; versoes: Versao[] }

/** Versão "Ainda não lançado" na lista (só aparece se tiver item). */
export const NAO_LANCADO = 'nao-lancado'

export const changelog: Changelog = JSON.parse(bruto)

/** "2026-12-07" → "07/12/2026" */
export const dataBr = (d: string) => d.split('-').reverse().join('/')

/** Sem acento e minúsculo, para a busca achar "correcao" em "Correção". */
const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export type Filtro = { busca: string; tipos: Tipo[]; area: string; versao: string }
export const FILTRO_VAZIO: Filtro = { busca: '', tipos: [], area: '', versao: '' }

/** Versões na ordem do arquivo (mais nova primeiro), com "Ainda não lançado" no topo se tiver item. */
export function todasVersoes(c: Changelog): Versao[] {
  const nl = c.naoLancado.length ? [{ versao: NAO_LANCADO, data: '', itens: c.naoLancado }] : []
  return [...nl, ...c.versoes]
}

/** Áreas que aparecem no changelog, em ordem alfabética. */
export const areasDe = (c: Changelog) =>
  [...new Set(todasVersoes(c).flatMap((v) => v.itens.map((i) => i.area)))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

/** Versões com só os itens que passam no filtro (versão sem item some). */
export function filtrar(c: Changelog, f: Filtro): Versao[] {
  const termos = simples(f.busca).split(/\s+/).filter(Boolean)
  return todasVersoes(c)
    .filter((v) => !f.versao || v.versao === f.versao)
    .map((v) => ({
      ...v,
      itens: v.itens.filter((i) => {
        if (f.tipos.length && !f.tipos.includes(i.tipo)) return false
        if (f.area && i.area !== f.area) return false
        const texto = simples([i.titulo, i.texto, i.area, TIPOS[i.tipo], v.versao].join(' '))
        return termos.every((t) => texto.includes(t))
      }),
    }))
    .filter((v) => v.itens.length)
}
