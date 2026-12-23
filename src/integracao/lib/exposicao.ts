/**
 * Tempo de exposição do PGR → valores aceitos pelo SGG (lista de validação do modelo de importação da
 * avaliação; a API valida o mesmo cadastro — erro D40036).
 */

/** valores aceitos em "[Tempo de Exposição] Tipo" (lista de validação do modelo) */
export const TEMPOS_EXPOSICAO = [
  'N.A.', 'Habitual/Permanente', 'Habitual/Intermitente', 'Ocasional/Intermitente', 'Ocasional/Permanente',
  'Habitual', 'Ocasional', 'Permanente', 'Intermitente',
]

/** Exposição do PGR → lista do modelo ("Eventual" do PGR = "Ocasional" no SGG). */
const chaveTempo = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toUpperCase()
    .replace(/\s+E\s+/g, '/')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()

export function tempoExposicao(exp: string | null | undefined): string | null {
  const raw = exp == null ? '' : String(exp)
  if (!raw.trim()) return ''
  const n = chaveTempo(raw)
  const achar = (k: string) => TEMPOS_EXPOSICAO.find((t) => chaveTempo(t) === k)
  return (
    achar(n) ??
    // "Eventual" do PGR = "Ocasional" no SGG ("Eventual/Ocasional" → "Ocasional")
    achar(n.replace(/EVENTUAL\/OCASIONAL|OCASIONAL\/EVENTUAL/g, 'OCASIONAL').replace(/EVENTUAL/g, 'OCASIONAL')) ??
    null // sem correspondência
  )
}
