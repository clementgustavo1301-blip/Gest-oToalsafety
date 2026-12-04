/**
 * Leitor do ASO (Atestado de Saúde Ocupacional) assinado e digitalizado. Um PDF pode ter vários ASOs
 * (em geral um por página). O texto vem da camada do digitalizador (ex.: Adobe Scan) ou do OCR, com erros
 * de leitura: CPF e CNPJ são conferidos pelo dígito verificador e o que não confere vai em `alertas`.
 * O que vale para achar o exame no SGG é CPF + data; tipo, resultado e médico servem de conferência.
 */
import { cpfValido, data as dataOcr, dataValida, digitosOcr } from './registro'

export type TipoAso = 'Admissional' | 'Demissional' | 'Periódico' | 'Mudança de Função' | 'Retorno ao Trabalho'
export type ResultadoAso = 'Apto' | 'Inapto' | 'Apto com Restrições' | 'Inapto Temporário'

export interface ExameAso {
  /** código eSocial (Tabela 27) impresso entre colchetes */
  codigo: string
  nome: string
  /** dd/mm/aaaa */
  data?: string
}

export interface AsoLido {
  /** páginas do PDF (a partir de 1) que formam este ASO */
  paginas: number[]
  nome: string
  /** só dígitos */
  cpf: string
  empresa: string
  /** só dígitos; vazio quando não foi lido direito */
  cnpj: string
  /** data de emissão, dd/mm/aaaa */
  data?: string
  tipo?: TipoAso
  resultado?: ResultadoAso
  exames: ExameAso[]
  /** CRM no formato 00000-UF */
  examinador?: string
  coordenador?: string
  origem?: 'texto' | 'ocr'
}

const limpa = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export function cnpjValido(c: string): boolean {
  if (!/^\d{14}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false
  const dv = (n: number) => {
    let s = 0
    for (let i = 0, p = n - 7; i < n; i++, p = p === 2 ? 9 : p - 1) s += Number(c[i]) * p
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13])
}

export const ehAso = (texto: string) =>
  /ATESTADO\s+DE\s+SAUDE\s+OCUPACIONAL|\bASO\s*-\s*ATESTAD/i.test(semAcento(texto))

/** valor depois do rótulo, até o próximo rótulo da mesma linha */
const FIM = String.raw`(?=\s+(?:Setor|CNPJ|CBO|CPF|Fun[çc][ãa]o|Cargo|Data Nasc\.?|C[óo]digo|Matr[íi]cula|RG)\s*:|$)`
const campo = (t: string, rotulo: string) => limpa(t.match(new RegExp(`(?:^|\\s)${rotulo}\\s*:\\s*(.+?)${FIM}`, 'im'))?.[1])

const TIPOS: [RegExp, TipoAso][] = [
  [/^admission/, 'Admissional'],
  [/^demission/, 'Demissional'],
  [/^periodic/, 'Periódico'],
  [/^mudanca/, 'Mudança de Função'],
  // "Retomo": o OCR troca "rn" por "m"
  [/^reto(rn|m)o/, 'Retorno ao Trabalho'],
]

/** Textos logo depois de um "(X)" marcado. "Apto para trabalho em altura" não é o resultado. */
function marcados(t: string): string[] {
  return [...semAcento(t).matchAll(/[([]\s*[xX×]\s*[)\]]\s*([^\n()[\]]+)/g)].map((m) => m[1].trim().toLowerCase())
}

function resultadoDe(m: string[]): ResultadoAso | undefined {
  for (const s of m) {
    if (/^apto\s+com\s+restric/.test(s)) return 'Apto com Restrições'
    if (/^inapto\s+tempor/.test(s)) return 'Inapto Temporário'
    if (/^inapto/.test(s)) return 'Inapto'
    if (/^apto(?!\s+para)/.test(s)) return 'Apto'
  }
  return undefined
}

function crm(s: string | undefined): string | undefined {
  const m = s?.match(/(\d{2,6})\s*[-/ ]\s*([A-Z]{2})\b/)
  return m ? `${m[1]}-${m[2]}` : undefined
}

function examesDe(t: string): ExameAso[] {
  const out: ExameAso[] = []
  for (const m of t.matchAll(/\[\s*(\d{4})\s*\]\s*([^[\]\n]+)/g)) {
    const d = dataOcr(m[2])
    const nome = limpa(m[2].replace(/\s*[\dOolI|]{2}\s*\/.*$/, ''))
    if (!out.some((e) => e.codigo === m[1] && e.nome === nome)) out.push({ codigo: m[1], nome, data: dataValida(d) ? d : undefined })
  }
  return out
}

/** Data de emissão: a última "Data: dd/mm/aaaa" da página (a de cima é a do nascimento, "Data Nasc."). */
function emissao(t: string): string | undefined {
  const re = /\bData(?:\s+(?:d[aeo]\s+)?(?:emiss[ãa]o|ASO|exame|atestado))?\s*:\s*([\dOolI|]{2}\s*\/\s*[\dOolI|]{2}\s*\/\s*[\dOolI|]{4})/gi
  return [...t.matchAll(re)].map((m) => dataOcr(m[1])).filter(dataValida).at(-1)
}

export function asoDaPagina(texto: string, pagina: number): AsoLido | null {
  const t = texto.replace(/\r/g, '')
  if (!ehAso(t)) return null
  const m = marcados(t)
  const cpfs = [campo(t, 'CPF'), ...[...t.matchAll(/\d{3}\.\d{3}\.\d{3}-\d{2}/g)].map((x) => x[0])].map((c) => digitosOcr(c).slice(0, 11))
  const cnpj = digitosOcr(campo(t, 'CNPJ')).slice(0, 14)
  const medicos = [...t.matchAll(/CRM[\s:-]*([A-Z]{2}\s*)?(\d{2,6}\s*[-/ ]?\s*[A-Z]{2}\b)/g)]
  const coord = t.match(/PCMSO[\s\S]{0,160}?CRM\s*:\s*(\d{2,6}\s*[-/ ]\s*[A-Z]{2})/i)
  const exam = medicos.map((x) => ({ i: x.index, crm: crm(x[2]) })).filter((x) => x.crm && x.crm !== crm(coord?.[1]))
  return {
    paginas: [pagina],
    nome: campo(t, 'Funcion[áa]rio') || campo(t, 'Nome do (?:funcion[áa]rio|trabalhador)'),
    cpf: cpfs.find(cpfValido) ?? cpfs[0] ?? '',
    empresa: campo(t, 'Empresa'),
    cnpj: cnpjValido(cnpj) ? cnpj : '',
    data: emissao(t),
    tipo: TIPOS.find(([re]) => m.some((s) => re.test(s)))?.[1],
    resultado: resultadoDe(m),
    exames: examesDe(t),
    // um só médico na folha = ele mesmo é coordenador e examinador
    examinador: exam.at(-1)?.crm ?? (medicos.length > 1 ? crm(coord?.[1]) : undefined),
    coordenador: crm(coord?.[1]),
  }
}

/** Tem o que precisa para achar o exame no SGG? (senão vale reler a página com o OCR) */
export const asoCompleto = (a: AsoLido | null): boolean => !!a && cpfValido(a.cpf) && !!a.data

/** Junta leituras da mesma página: vale a 1ª, e o que faltar (ou não conferir) vem da 2ª. */
export function combinarAsos(a: AsoLido | null, b: AsoLido | null): AsoLido | null {
  if (!a || !b) return a ?? b
  return {
    ...a,
    nome: a.nome || b.nome,
    cpf: cpfValido(a.cpf) ? a.cpf : b.cpf || a.cpf,
    empresa: a.empresa || b.empresa,
    cnpj: a.cnpj || b.cnpj,
    data: a.data ?? b.data,
    tipo: a.tipo ?? b.tipo,
    resultado: a.resultado ?? b.resultado,
    exames: a.exames.length ? a.exames : b.exames,
    examinador: a.examinador ?? b.examinador,
    coordenador: a.coordenador ?? b.coordenador,
  }
}

/** Páginas seguidas do mesmo CPF e data (2 vias, frente e verso) viram um documento só. */
export function agruparAsos(lidos: AsoLido[]): AsoLido[] {
  const out: AsoLido[] = []
  for (const a of lidos) {
    const ant = out.at(-1)
    if (ant && a.cpf && ant.cpf === a.cpf && ant.data === a.data && ant.paginas.at(-1) === a.paginas[0] - 1)
      out[out.length - 1] = { ...combinarAsos(ant, a)!, paginas: [...ant.paginas, ...a.paginas] }
    else out.push(a)
  }
  return out
}
