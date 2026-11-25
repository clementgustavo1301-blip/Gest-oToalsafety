/**
 * Dados lidos dos PDFs, guardados no próprio navegador (localStorage). Não há servidor para os PDFs:
 * a leitura é feita no navegador (src/pdf) e só as chamadas ao SGG passam pelo servidor.
 */
import type { Dados, FichaFuncionario } from '../types'

const CHAVE_DADOS = 'ipaplus.dados.v1'
const CHAVE_META = 'ipaplus.meta.v1'

export interface StatusLocal {
  temDados: boolean
  lidoEm: string | null
  meta: { pgr: string; pcmso: string } | null
}

function ler<T>(chave: string): T | null {
  try {
    const raw = localStorage.getItem(chave)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export async function carregarDados(): Promise<Dados | null> {
  return ler<Dados>(CHAVE_DADOS)
}

export async function statusLocal(): Promise<StatusLocal> {
  const meta = ler<{ pgr: string; pcmso: string; lidoEm: string }>(CHAVE_META)
  return { temDados: !!ler(CHAVE_DADOS), lidoEm: meta?.lidoEm ?? null, meta: meta && { pgr: meta.pgr, pcmso: meta.pcmso } }
}

/** Lê os dois PDFs no navegador e guarda o resultado. */
export async function processarPdfs(pgr: File, pcmso: File): Promise<Dados> {
  const { lerDocumentos } = await import('../pdf') // pdf.js só é baixado quando precisa
  const dados = await lerDocumentos(pgr, pcmso)
  try {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify(dados))
    localStorage.setItem(CHAVE_META, JSON.stringify({ pgr: pgr.name, pcmso: pcmso.name, lidoEm: new Date().toISOString() }))
  } catch {
    throw new Error('Não foi possível guardar os dados no navegador (armazenamento cheio ou bloqueado).')
  }
  return dados
}

// ---- Ficha de registro dos empregados (etapa Funcionários). Dados pessoais: ficam só neste navegador.
const CHAVE_FICHAS = 'ipaplus.fichas.v1'

export interface FichasSalvas {
  arquivo: string
  lidoEm: string
  fichas: FichaFuncionario[]
}

export async function carregarFichas(): Promise<FichasSalvas | null> {
  return ler<FichasSalvas>(CHAVE_FICHAS)
}

/** onProgresso: páginas já lidas pelo OCR (só quando o PDF é imagem). */
export async function processarFicha(arquivo: File, onProgresso?: (feitas: number, total: number) => void): Promise<FichasSalvas> {
  const { lerFichaRegistro } = await import('../pdf')
  const salvo = { arquivo: arquivo.name, lidoEm: new Date().toISOString(), fichas: await lerFichaRegistro(arquivo, onProgresso) }
  try {
    localStorage.setItem(CHAVE_FICHAS, JSON.stringify(salvo))
  } catch {
    throw new Error('Não foi possível guardar a ficha no navegador (armazenamento cheio ou bloqueado).')
  }
  return salvo
}

export async function limparFichas() {
  try {
    localStorage.removeItem(CHAVE_FICHAS)
  } catch {
    /* armazenamento indisponível */
  }
}

export async function limparImportacao() {
  try {
    localStorage.removeItem(CHAVE_DADOS)
    localStorage.removeItem(CHAVE_META)
  } catch {
    /* armazenamento indisponível */
  }
}
