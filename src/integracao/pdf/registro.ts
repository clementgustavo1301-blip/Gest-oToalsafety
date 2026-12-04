/**
 * Leitor do modelo "REGISTRO DE EMPREGADO" (sistema de RH com Empregador / Dados Pessoais / Documentos /
 * Dados Contratuais / Histórico de Cargos). Uma página por funcionário. O arquivo recebido veio
 * "impresso para PDF" como imagem (sem texto), então normalmente o texto vem do OCR (pdf/ocr.ts);
 * se um dia vier com texto, a mesma função lê as linhas.
 *
 * Diferente da outra ficha, este modelo TRAZ sexo e setor (o setor é o do RH, só referência).
 * Cuidado com o OCR: a seção de dependentes também tem "Nome:" e "CPF:" — vale a 1ª ocorrência;
 * CPF e datas são conferidos (dígito verificador / data válida) e o erro vai em `alertas`.
 * Cada modo do OCR erra em lugares diferentes: fichaCompleta() decide se vale reler a página e
 * combinarFichas() junta as duas leituras.
 */
import type { FichaFuncionario } from '../types'

/** espaços + erro comum do OCR em nomes: "lItaiçaba" → "Itaiçaba" */
const limpa = (s: string | undefined) =>
  (s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/\blI(?=[a-zà-ú])/g, 'I')
    .trim()

/** OCR troca letras parecidas com dígitos: O→0, l/I/|→1, S→5, B→8 (só em campos numéricos). */
export const digitosOcr = (s: string | undefined) =>
  (s ?? '')
    .replace(/[Oo]/g, '0')
    .replace(/[lI|!]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/\D/g, '')

export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false
  const dv = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(cpf[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10])
}

export function dataValida(br: string | undefined): boolean {
  const m = br?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return false
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && Number(m[3]) > 1900
}

/** dd/mm/aaaa a partir de um trecho com possíveis erros de OCR ("2O/08/2025!") */
export function data(s: string | undefined): string | undefined {
  const m = (s ?? '').match(/([\dOolI|]{2})\s*\/\s*([\dOolI|]{2})\s*\/\s*([\dOolI|]{4})/)
  if (!m) return undefined
  return `${digitosOcr(m[1])}/${digitosOcr(m[2])}/${digitosOcr(m[3])}`
}

export const ehRegistroEmpregado = (texto: string) => /REGISTRO\s+DE\s+EMPREGADO/i.test(texto) && /Dados\s+Pessoais/i.test(texto)

/** Texto a partir de um marcador (vazio se não houver). */
const depois = (t: string, re: RegExp) => {
  const m = t.match(re)
  return m?.index !== undefined ? t.slice(m.index + m[0].length) : ''
}

export function fichaDeRegistro(texto: string, pagina: number): FichaFuncionario | null {
  const t = texto.replace(/\r/g, '')
  if (!ehRegistroEmpregado(t)) return null
  const pessoais = depois(t, /Dados\s+Pessoais/i) || t
  const documentos = depois(t, /\bDocumentos\b/) || pessoais
  const linha = (base: string, re: RegExp) => base.match(re)?.[1]?.trim()

  const nome = limpa(linha(pessoais, /^\s*Nome:\s*(.+)$/im))
  const cpf = digitosOcr(linha(documentos, /CPF:\s*([\dOolI|.\-\s]{11,18})/i))
  if (!nome || !cpf) return null

  // "Masculi"/"Femin": o OCR às vezes corta a palavra
  const sexoTxt = linha(pessoais, /Sexo:\s*(Masc|Fem)/i)
  const civil = limpa(linha(pessoais, /Estado Civil:\s*(\S+)/i))
  const paiMae = pessoais.match(/^\s*Pai:\s*(.*?)\s*M[ãa]e:\s*(.*)$/im)
  const end = pessoais.match(/^\s*Endere[çc]o:\s*(.*?)\s*Bairro:\s*(.*)$/im)
  const ruaNum = limpa(end?.[1])
  const [logradouro, numero] = ruaNum.includes(',') ? [ruaNum.slice(0, ruaNum.indexOf(',')), ruaNum.slice(ruaNum.indexOf(',') + 1)] : [ruaNum, '']
  const ctps = pessoais.match(/CTPS\s+N[úu]mero:\s*([\dOolI|]+)\s*S[ée]rie:\s*([\dOolI|]*)/i)
  const pis = digitosOcr(linha(documentos, /PIS\/PASEP:\s*([\dOolI|.\-\s]*)/i))
  // histórico de cargos: o último é o atual ("Mês/Ano:08/2025 CBO/Cargo: 414215-Conferente")
  const cargos = [...t.matchAll(/CBO\/Cargo:\s*(\d{6})\s*-\s*([^\n|]+)/gi)]
  const cargo = cargos.at(-1)

  const ficha: FichaFuncionario = {
    pagina,
    numero_ficha: linha(pessoais, /C[óo]digo:\s*(\d+)/i),
    empresa: limpa(linha(t, /Raz[ãa]o Social:\s*(.+?)\s+CNPJ:/i)),
    empresa_cnpj: linha(t, /CNPJ:\s*([\d./-]{14,18})/i) ?? '',
    nome,
    cpf,
    ctps: ctps ? limpa(`${digitosOcr(ctps[1])} ${digitosOcr(ctps[2])}`) : undefined,
    nit: pis.length === 11 ? pis : undefined,
    matricula: linha(pessoais, /Matr[íi]cula eSocial:\s*(\S+)/i),
    data_admissao: data(linha(t, /Admiss[ãa]o:\s*([^\n]{8,14})/i)),
    data_nascimento: data(linha(pessoais, /Nascimento:\s*([^\n]{8,14})/i)),
    naturalidade: limpa(linha(pessoais, /Naturalidade:\s*(.+?)\s+UF:/i)) || undefined,
    funcao: limpa(cargo?.[2]),
    cbo: cargo?.[1] ?? '',
    nome_mae: limpa(paiMae?.[2]) || undefined,
    nome_pai: limpa(paiMae?.[1]) || undefined,
    // palavra cortada pelo OCR ("Sol") conta como não lida, para a 2ª leitura completar
    estado_civil: civil.length >= 4 ? civil : undefined,
    logradouro: limpa(logradouro) || undefined,
    numero: limpa(numero) || undefined,
    bairro: limpa(end?.[2]) || undefined,
    cidade: limpa(linha(pessoais, /^\s*Cidade:\s*(.+?)\s+UF:/im)) || undefined,
    cep: linha(pessoais, /CEP:\s*(\d{5}-?\d{3})/i),
    data_rescisao: data(linha(t, /Desligamento:\s*([^\n]{8,14})/i)),
    sexo: sexoTxt ? (/^f/i.test(sexoTxt) ? 'F' : 'M') : undefined,
    setor_ficha: limpa(linha(t, /Setor:\s*(.+?)\s+Desligamento/i)) || undefined,
  }
  return { ...ficha, alertas: alertasDe(ficha) }
}

/** CPF e datas que não conferem (a linha fica bloqueada para conferir na ficha). */
function alertasDe(f: FichaFuncionario): string[] | undefined {
  const a: string[] = []
  if (!cpfValido(f.cpf)) a.push('CPF lido não confere (dígito verificador) — confira na ficha')
  for (const [rot, v] of [['nascimento', f.data_nascimento], ['admissão', f.data_admissao]] as const)
    if (v && !dataValida(v)) a.push(`Data de ${rot} lida (${v}) inválida — confira na ficha`)
  return a.length ? a : undefined
}

/** Tem o essencial para o SGG? (senão vale reler a página com outro modo do OCR) */
export function fichaCompleta(f: FichaFuncionario | null): boolean {
  return !!f && !f.alertas && !!(f.sexo && f.data_admissao && f.data_nascimento && f.cbo && f.estado_civil)
}

/** Junta duas leituras da mesma página: vale a 1ª, e o que faltar (ou não conferir) vem da 2ª. */
export function combinarFichas(a: FichaFuncionario | null, b: FichaFuncionario | null): FichaFuncionario | null {
  if (!a || !b) return a ?? b
  const f: Record<string, unknown> = { ...a }
  for (const [k, v] of Object.entries(b)) if ((f[k] === undefined || f[k] === '') && v !== undefined) f[k] = v
  const r = f as unknown as FichaFuncionario
  if (!cpfValido(r.cpf) && cpfValido(b.cpf)) r.cpf = b.cpf
  for (const k of ['data_nascimento', 'data_admissao'] as const) if (!dataValida(r[k]) && dataValida(b[k])) r[k] = b[k]
  return { ...r, alertas: alertasDe(r) }
}
