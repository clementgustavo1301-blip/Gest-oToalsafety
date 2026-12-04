export const moeda = (v: number | null | undefined) =>
  v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

/** "2026-11-25" ou ISO com hora → "25/11/2026" (datas sem hora não sofrem fuso) */
export function dataBr(s: string | null | undefined): string {
  if (!s) return ''
  const so = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (so) return `${so[3]}/${so[2]}/${so[1]}`
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('pt-BR')
}

export function dataHora(s: string | null | undefined): string {
  if (!s) return ''
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export const tamanho = (b: number | null | undefined) =>
  b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`

/** "Aguardando iniciar" → "st-aguardando-iniciar" (classe da etiqueta de status) */
export const classeStatus = (s: string) =>
  'st-' + s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-').toLowerCase()
