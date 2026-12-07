/** Tipos e regras da prévia do Portal do cliente (sem React, sem rede). Datas em 'aaaa-mm-dd'. */

// ---- sistema (banco local do Gest-oToalsafety) ----
export interface Grupo { id: string; nome: string }
export interface Empresa { id: string; grupo: string | null; nome: string; cnpj: string }
export interface Programa {
  id: string; empresa: string; titulo: string; status: string
  validade: string | null; vencimento: string | null; entregue: string | null
  emissao: string | null; envio: string | null; revisao: string | null; arquivo: boolean
}
export interface Evento { id: string; empresa: string; titulo: string; data: string | null; hora: string | null; status: string; tipo?: string | null }
export interface Turma {
  id: string; curso: string; empresa: string | null; data: string | null; status: string
  inscritos: { nome: string; empresa: string | null; status: string }[]
}
export interface Sistema { grupos: Grupo[]; empresas: Empresa[]; programas: Programa[]; eventos: Evento[]; turmas: Turma[] }

// ---- SGG (só os campos que o cliente pode ver: resultado de exame é sigilo médico e nem é guardado) ----
export interface EmpresaSgg { idSgg: string; empresa: string; nome: string }
export interface Exame {
  id: string; idSgg: string; func: string; nome: string; data: string; tipo: string
  exame: string; codigo: string; clinico: boolean; apto: string; proximo: string; link: string
  /** só na versão em arquivo (custos) */
  forn?: string; cobra?: boolean
}
export interface Agendamento { id: string; idSgg: string; func: string; data: string; hora: string; agenda: string; tipo: string; situacao: string }
export interface Funcionario { id: string; idSgg: string; nome: string; setor: string; cargo: string; ativo: boolean }

// ---- datas ----
const p2 = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
let fixo: Date | undefined
/** versão em arquivo: o "hoje" é o dia em que os dados foram baixados */
export const fixarAgora = (d: Date) => { fixo = d }
const agora = () => fixo ?? new Date()
export const hojeIso = () => iso(agora())
export const deIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
export const dataBr = (s?: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—')
export function somarDias(s: string, n: number) {
  const d = deIso(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export interface Mes { chave: string; de: string; ate: string; rotulo: string }
/** Mês a `desloc` meses de `base`. O SGG só aceita consultas de até 1 mês. */
export function mes(desloc: number, base = agora()): Mes {
  const a = new Date(base.getFullYear(), base.getMonth() + desloc, 1)
  const b = new Date(a.getFullYear(), a.getMonth() + 1, 0)
  return { chave: iso(a).slice(0, 7), de: iso(a), ate: iso(b), rotulo: `${MESES[a.getMonth()]}/${String(a.getFullYear()).slice(2)}` }
}
export const meses = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => mes(de + i))

export const norm = (s?: string | null) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

// ---- exames ----
export type Categoria = 'Ocupacional' | 'Laboratorial' | 'Imagem' | 'Complementar'
export const CATEGORIAS: { id: Categoria; cor: string }[] = [
  { id: 'Ocupacional', cor: '#3d7fe0' },
  { id: 'Laboratorial', cor: '#eea32f' },
  { id: 'Imagem', cor: '#17966a' },
  { id: 'Complementar', cor: '#7c5cd6' },
]
const IMAGEM = /radiogra|\brx\b|raios? ?-?x|ultrass|tomogra|ressonan/
const LABORATORIO =
  /hemogr|hemoglob|glic|sangu|\babo\b|parasit|fezes|copro|urin|urocult|\beas\b|acido|\btgo\b|\btgp\b|gama|\bggt\b|colinest|creatin|ureia|colester|lipidogr|triglic|\bige\b|hepatite|hbs|hcv|hav\b|vdrl|\bpsa\b|plaquet|chumbo|cromo|mangan|mercur|toxicol|reticul|ferr|sodio|potass|calcio|albumin|bilirrub|fosfatase|micolog|baar|metanol|fenol|cetona|acetona/
/** O SGG não informa a categoria no exame realizado: sai do nome (mesmos grupos do orçamento de exames do sistema). */
export function categoria(e: Pick<Exame, 'exame' | 'clinico'>): Categoria {
  const n = norm(e.exame)
  if (e.clinico || /avaliacao clinica|consulta ocupacional/.test(n)) return 'Ocupacional'
  if (IMAGEM.test(n)) return 'Imagem'
  if (LABORATORIO.test(n)) return 'Laboratorial'
  return 'Complementar'
}

export interface Pendencia { chave: string; exame: Exame; situacao: 'vencido' | 'vencer' | 'previsto' }
/**
 * Exames a fazer, pela data do próximo exame. É estimativa: a consulta própria do SGG (exames-a-realizar) está
 * bloqueada para a nossa chave. Sai da lista quem já refez o exame, não é funcionário ativo ou fez o demissional por último.
 * Próximo exame no mesmo dia (ou antes) do exame é erro de digitação no SGG: não conta.
 */
export function pendencias(comProximo: Exame[], realizados: Exame[], funcs: Funcionario[], hoje: string): Pendencia[] {
  const ativos = new Set(funcs.filter((f) => f.ativo).map((f) => `${f.idSgg}|${f.id}`))
  const k = (e: Exame) => `${e.idSgg}|${e.func}|${e.codigo || norm(e.exame)}`
  const ultimo = new Map<string, string>()
  for (const e of [...realizados, ...comProximo]) if (e.data > (ultimo.get(k(e)) ?? '')) ultimo.set(k(e), e.data)
  const clinico = new Map<string, Exame>()
  for (const e of [...realizados, ...comProximo]) if (e.clinico && e.data >= (clinico.get(`${e.idSgg}|${e.func}`)?.data ?? '')) clinico.set(`${e.idSgg}|${e.func}`, e)
  const saiu = (e: Exame) => norm(clinico.get(`${e.idSgg}|${e.func}`)?.tipo) === 'demissional'
  const em30 = somarDias(hoje, 30)
  return comProximo
    .filter((e) => e.proximo > e.data && !saiu(e) && e.data === ultimo.get(k(e)) && ativos.has(`${e.idSgg}|${e.func}`))
    .map((e) => ({
      chave: k(e),
      exame: e,
      situacao: e.proximo < hoje ? ('vencido' as const) : e.proximo <= em30 ? ('vencer' as const) : ('previsto' as const),
    }))
    .sort((a, b) => a.exame.proximo.localeCompare(b.exame.proximo))
}

// ---- treinamentos ----
export const TIPOS_EVENTO = [
  'Visita', 'DDS', 'Palestra', 'Treinamento', 'Monitoramento', 'Mês em Cores', 'Campanha / SIPAT', 'ASO na empresa', 'Exames na empresa', 'Perícia Judicial', 'Outro',
] as const
type TipoEvento = (typeof TIPOS_EVENTO)[number]
/** Campo "tipo" do sistema, criado em 2026-12-03 (utils/activityTypes.js do Gest-oToalsafety). */
const TIPO_SISTEMA: Record<string, TipoEvento> = {
  treinamento: 'Treinamento', pericia_judicial: 'Perícia Judicial', monitoramento: 'Monitoramento', visita: 'Visita',
  atendimento_exames: 'Exames na empresa', atendimento_aso: 'ASO na empresa', dds: 'DDS', mes_em_cores: 'Mês em Cores',
}
const MES_EM_CORES = /(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) (branco|roxo|laranja|lilas|azul|marinho|verde|amarelo|vermelho|dourado|rosa)/
/** Usa o tipo escolhido no sistema; os antigos não têm, então sai do título. Pode ser mais de um ("Visita e DDS"). */
export function tiposEvento(e: Pick<Evento, 'titulo' | 'tipo'>): TipoEvento[] {
  const n = norm(e.titulo)
  const t: TipoEvento[] = []
  const escolhido = TIPO_SISTEMA[e.tipo ?? '']
  if (escolhido) t.push(escolhido)
  if (/visita/.test(n)) t.push('Visita')
  if (/\bdds\b|\bddd\b|\bdss\b|dialogo (diario|de seguranca)/.test(n)) t.push('DDS')
  if (/palestra/.test(n)) t.push('Palestra')
  if (/\bnr ?-?\d|treinamento|curso|reciclagem|brigada/.test(n)) t.push('Treinamento')
  if (/monitoramento/.test(n)) t.push('Monitoramento')
  if (MES_EM_CORES.test(n)) t.push('Mês em Cores')
  if (/sipat|campanha/.test(n)) t.push('Campanha / SIPAT')
  if (/(realizacao|atendimento).*\basos?\b/.test(n)) t.push('ASO na empresa')
  if (/(realizacao|atendimento).*\bexames?\b/.test(n)) t.push('Exames na empresa')
  if (/pericia/.test(n)) t.push('Perícia Judicial')
  return t.length ? [...new Set(t)] : ['Outro']
}
export type SitEvento = 'concluido' | 'agendado' | 'atrasado' | 'nao_feito'
export const SITS_EVENTO: { id: SitEvento; nome: string; cor: string }[] = [
  { id: 'concluido', nome: 'Realizado', cor: '#34b27b' },
  { id: 'agendado', nome: 'Agendado', cor: '#8db8f0' },
  { id: 'atrasado', nome: 'Aguardando confirmação', cor: '#f0b040' },
  { id: 'nao_feito', nome: 'Não feito ou adiado', cor: '#c3ccc7' },
]
export const sitEvento = (e: Evento, hoje: string): SitEvento =>
  e.status === 'concluido' ? 'concluido' : e.status !== 'agendado' ? 'nao_feito' : e.data && e.data < hoje ? 'atrasado' : 'agendado'

// ---- programas legais ----
export const PROGRAMAS: { id: string; nome: string; titulos: string[] }[] = [
  { id: 'PGR', nome: 'PGR', titulos: ['PGR', 'PGRTR'] },
  { id: 'PCMSO', nome: 'PCMSO', titulos: ['PCMSO'] },
  { id: 'LTCAT', nome: 'LTCAT', titulos: ['LTCAT'] },
  { id: 'LI', nome: 'LI (insalubridade)', titulos: ['LI', 'LTIP'] },
  { id: 'LP', nome: 'LP (periculosidade)', titulos: ['LP'] },
]
export type SitPrograma = 'em_dia' | 'vencer' | 'vencido' | 'pendente' | 'nao_se_aplica'
export const SITS_PROGRAMA: { id: SitPrograma; nome: string; cor: string; tinta: string; icone: string }[] = [
  { id: 'em_dia', nome: 'Em dia', cor: '#34b27b', tinta: '#0b2a1b', icone: '✓' },
  { id: 'vencer', nome: 'Vence em 60 dias', cor: '#f0b040', tinta: '#3b2600', icone: '!' },
  { id: 'vencido', nome: 'Vencido', cor: '#cf4a48', tinta: '#ffffff', icone: '✕' },
  { id: 'pendente', nome: 'Pendente', cor: '#f3a27a', tinta: '#0b0b0b', icone: '…' },
  { id: 'nao_se_aplica', nome: 'Não se aplica', cor: '#c3ccc7', tinta: '#2b3a31', icone: '–' },
]
export const O_QUE_E_PENDENTE = 'ainda não foi marcado como entregue no sistema. Pode não ter sido feito, ou já estar pronto e faltar só essa marcação.'
/** Validade como no sistema (utils/deliverableTiming.js): só PROGRAMA vence; laudo (LTCAT, LI, LP) não tem validade. */
export function validadePrograma(p: Programa): string | null {
  if (!['PGR', 'PGRTR', 'PCMSO'].includes(p.titulo)) return null
  if (p.validade) return p.validade.slice(0, 10)
  const base = p.emissao || p.envio || p.entregue
  if (!base) return null
  const d = deIso(base)
  d.setMonth(d.getMonth() + (p.titulo === 'PCMSO' ? 12 : 24))
  return iso(d)
}
export function sitPrograma(p: Programa, hoje: string): SitPrograma {
  if (p.status === 'cancelado' || p.status === 'nao_se_aplica') return 'nao_se_aplica'
  // item padrão gerado em lote, ainda sem data real (isUnconfiguredSeedItem)
  const alvo = p.vencimento || p.envio || p.emissao
  const semente = !p.validade && p.status === 'pendente' && alvo === '2026-11-15' && !p.entregue && !p.arquivo && !p.revisao
  const val = semente ? null : validadePrograma(p)
  if (val && val < hoje) return 'vencido'
  // não entregue nunca é "em dia", nem com a validade perto
  if (!['entregue', 'feito', 'concluido'].includes(p.status)) return 'pendente'
  return val && val <= somarDias(hoje, 60) ? 'vencer' : 'em_dia'
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
/** "ERLANIO ARAUJO" → "Erlanio" */
export const primeiroNome = (s: string) => s.split(' ')[0].toLowerCase().replace(/^./, (c) => c.toUpperCase())

// ---- agenda do cliente ----
export interface ItemAgenda {
  id: string; data: string; hora: string; titulo: string; empresa: string; situacao: string; feito: boolean; tipos: string[]
  exame: boolean
  /** chave da pessoa (para contar), nome completo e motivo (admissional, periódico…), só nos exames */
  pessoa?: string; nome?: string; motivo?: string
}
/** Ordem validada para daltonismo; o nome do tipo sempre aparece ao lado da cor. */
const CORES_AGENDA: Record<string, string> = {
  Visita: '#17966a', DDS: '#eea32f', Exame: '#3d7fe0', Palestra: '#d9629b', Treinamento: '#7c5cd6', 'Campanha / SIPAT': '#5f7a8a',
  Monitoramento: '#0d9488', 'Mês em Cores': '#be185d', 'ASO na empresa': '#0e7490', 'Exames na empresa': '#b45309', 'Perícia Judicial': '#4c1d95', Outro: '#9aa8a0',
}
export const TIPOS_AGENDA = Object.keys(CORES_AGENDA)
export const corTipo = (t: string) => CORES_AGENDA[t] ?? CORES_AGENDA.Outro
/** O SGG dá uma situação por sala; para o cliente é uma palavra só (sem falar de salas). */
export function sitExames(sits: string[], passou: boolean) {
  const n = sits.filter((s) => s === 'Atendido').length
  if (n === sits.length) return 'Feito'
  if (n || sits.includes('Em Atendimento')) return passou ? 'Feito em parte' : 'Em andamento'
  if (sits.includes('Faltou')) return 'Faltou'
  if (sits.includes('Aguardando')) return passou ? 'Sem confirmação' : 'Em andamento'
  return passou ? 'Sem confirmação' : 'Agendado'
}
/** "ELTON DE ARAUJO" → "Elton de Araujo" */
export const nomeProprio = (s: string) =>
  s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/(^|\s)(\p{L})/gu, (_m, a: string, c: string) => a + c.toUpperCase())
    .replace(/ (D[aeo]s?|E) /g, (m) => m.toLowerCase())
