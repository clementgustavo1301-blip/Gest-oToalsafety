/**
 * Parser PGR/PCMSO no formato **GHER** (planilhas numeradas por função/GHER no PGR —
 * "PLANILHA DE IDENTIFICAÇÃO DE PERIGOS E AVALIAÇÃO DOS RISCOS" / "RECONHECIMENTO E AVALIAÇÃO
 * DOS RISCOS E DA EXPOSIÇÃO" — combinadas com "PROGRAMAÇÃO DE EXAMES" por GHER no PCMSO,
 * padrão Medwork / SESMT-CIPA).
 *
 * Trabalha sobre `Pagina[]` do pdf.js (itens com coordenadas x/x2/y) para separar colunas
 * com precisão mesmo quando rótulos à esquerda ficam centralizados verticalmente na célula.
 */
import type { Ambiente, Cargo, Dados, Empresa, Exame, Risco } from '../types'
import { textoLinha, type Item, type Linha, type Pagina } from './texto'

export const FORMATO_GHER = 'GHER'

interface L {
  t: string
  l: Linha
  p: number
  /** y contínuo no documento (página * 10000 + y) */
  yg: number
}

const colapsa = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

const norm = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()

const normSemArtigos = (s: string | null | undefined) =>
  norm(s)
    .split(' ')
    .filter((w) => !['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM'].includes(w))
    .join(' ')

const textoPagina = (p: Pagina) => p.linhas.map(textoLinha).join('\n')

// ------------------------------------------------------------------ detecção
export function ehPgrGher(paginas: Pagina[]): boolean {
  let temGher = false
  let temFicha = false
  let temRiscos = false
  for (const p of paginas) {
    const t = textoPagina(p)
    if (/\bGHER\b/.test(t)) temGher = true
    if (/PLANILHA\s+DE\s+IDENTIFICA[ÇC][ÃA]O\s+DE\s+PERIGOS|RECONHECIMENTO\s+E\s+AVALIA[ÇC][ÃA]O\s+DOS\s+RISCOS/i.test(t))
      temFicha = true
    if (/6\s*[-–]\s*Riscos\s*\/\s*Agentes/i.test(t)) temRiscos = true
  }
  return temGher && (temFicha || temRiscos)
}

export function ehPcmsoGher(paginas: Pagina[]): boolean {
  let temGher = false
  let temProg = false
  let temCols = false
  for (const p of paginas) {
    const t = textoPagina(p)
    if (/\bGHER\b/.test(t)) temGher = true
    if (/PROGRAMA[ÇC][ÃA]O\s+DE\s+EXAMES/i.test(t)) temProg = true
    if (/ADMISSIONAL/i.test(t) && /PERI[ÓO]DICO/i.test(t) && /DEMISSIONAL/i.test(t)) temCols = true
  }
  return temGher && (temProg || temCols)
}

// ------------------------------------------------------------------ limpeza de cabeçalho/rodapé
function limparPaginacao(paginas: Pagina[]): L[] {
  const chave = (t: string) => t.replace(/\d+/g, '#')
  const naBorda = (p: Pagina, l: Linha) => l.y < p.altura * 0.14 || l.y > p.altura * 0.9
  const contagem = new Map<string, number>()
  for (const p of paginas) {
    for (const k of new Set(p.linhas.filter((l) => naBorda(p, l)).map((l) => chave(textoLinha(l))))) {
      contagem.set(k, (contagem.get(k) ?? 0) + 1)
    }
  }
  const repetida = (k: string) => paginas.length >= 3 && (contagem.get(k) ?? 0) >= Math.max(3, paginas.length * 0.3)
  const out: L[] = []
  for (const p of paginas) {
    for (const l of p.linhas) {
      const t = textoLinha(l)
      if (!t) continue
      if (l.y > p.altura * 0.9 && /^\d{1,3}(?:\s*\/\s*\d{1,3})?$/.test(t)) continue
      if (naBorda(p, l) && repetida(chave(t))) continue
      out.push({ t, l, p: p.n, yg: p.n * 10000 + l.y })
    }
  }
  return out
}

// ------------------------------------------------------------------ datas e empresa
function normalizarData(raw?: string | null): string {
  if (!raw) return ''
  const s = raw.trim()
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/)
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3]
    return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${ano}`
  }
  m = s.match(/^(\d{1,2})[./-](\d{4})$/)
  if (m) return `01/${m[1].padStart(2, '0')}/${m[2]}`
  return ''
}

function somarUmAno(br: string): string {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return ''
  return `${m[1]}/${m[2]}/${Number(m[3]) + 1}`
}

function dataParaNum(br: string): number {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  return m ? Number(`${m[3]}${m[2]}${m[1]}`) : 0
}

function parseEmpresa(paginas: Pagina[], doc: 'pgr' | 'pcmso'): Record<string, string> {
  const primeiras = paginas.slice(0, 6)
  const texto = primeiras.map(textoPagina).join('\n')
  const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean)
  const emp: Record<string, string> = {}

  const cnpjM = texto.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/)
  if (cnpjM) emp.cnpj = cnpjM[0]

  // Vigência no PGR ("Início da vigência: 01/2026 Fim da vigência: 01/2026")
  const mIni = texto.match(/In[ií]cio\s+da\s+vig[êe]ncia\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}[./-]\d{4})/i)
  const mFim = texto.match(/Fim\s+da\s+vig[êe]ncia\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}[./-]\d{4})/i)
  if (mIni) emp[`${doc}_inicio`] = normalizarData(mIni[1])
  if (mFim) emp[`${doc}_validade`] = normalizarData(mFim[1])

  // Validade no cabeçalho/capa do PCMSO ("Validade:" ... "1.2026 a 1.2027")
  if (!emp[`${doc}_inicio`] || !emp[`${doc}_validade`]) {
    const mVal = texto.match(
      /(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}[./-]\d{4})\s+a\s+(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}[./-]\d{4})/i,
    )
    if (mVal) {
      emp[`${doc}_inicio`] ||= normalizarData(mVal[1])
      emp[`${doc}_validade`] ||= normalizarData(mVal[2])
    }
  }

  // Bloco de identificação (PGR p.4 / PCMSO p.2)
  const idIdx = linhas.findIndex((l) => /IDENTIFICA[ÇC][ÃA]O\s+DA\s+EMPRE+SA/i.test(l))
  const blocoId = idIdx >= 0 ? linhas.slice(idIdx, idIdx + 45) : linhas.slice(0, 80)
  const textoId = blocoId.join('\n')

  // Razão social (mesma linha ou linhas seguintes até próximo rótulo)
  for (let i = 0; i < blocoId.length; i++) {
    const l = blocoId[i]
    const mRs = l.match(/^Raz[ãa]o\s+Social\s*:?\s*(.*)$/i)
    if (mRs) {
      const partes: string[] = []
      if (mRs[1].trim()) partes.push(mRs[1].trim())
      for (let j = i + 1; j < Math.min(i + 4, blocoId.length); j++) {
        if (/^(Nome(?:\s+Fantasia)?|Endere[çc]o|Bairro|CNPJ|CNAE|Grau|Atividade|Contatos)/i.test(blocoId[j])) break
        if (mRs[1].trim() && !/^(Ltda|S\/?A|S\/?C|ME|EPP|EIRELI)\b/i.test(blocoId[j])) break
        partes.push(blocoId[j])
      }
      if (partes.length) emp.razao_social = colapsa(partes.join(' ')).replace(/\.$/, '')
      break
    }
  }

  // Nome fantasia -> unidade
  for (let i = 0; i < blocoId.length; i++) {
    const mNf = blocoId[i].match(/^Nome\s+Fantasia\s*:?\s*(.*)$/i)
    if (mNf) {
      const v = mNf[1].trim() || (blocoId[i + 1] && !/^Raz[ãa]o|^Endere/i.test(blocoId[i + 1]) ? blocoId[i + 1].trim() : '')
      if (v) emp.unidade = v
      break
    }
    if (/^NOME$/i.test(blocoId[i]) && /^FANTASIA$/i.test(blocoId[i + 1] ?? '') && blocoId[i + 2]) {
      emp.unidade = blocoId[i + 2].trim()
      break
    }
  }

  // CNAE + Atividade ("86.40-2-02 - Laboratórios clínicos" ou "8640-2/02 – ...")
  const mCnae = textoId.match(/(\d{2}\.?\d{2}-\d[-/]\d{2})\s*[-–]\s*([^\n]+)/)
  if (mCnae) {
    emp.cnae = mCnae[1].trim()
    emp.atividade = mCnae[2].trim()
  }

  // Grau de risco ("Grau de Riscos: 3" ou "GRAU DE\nRISCO: 03")
  const mGr = textoId.match(/Grau\s+de\s+Riscos?\s*:?\s*0?([1-4])\b/i)
  if (mGr) emp.grau_risco = mGr[1]

  return emp
}

// ------------------------------------------------------------------ tabela resumo (Seção 8 PGR / Seção 6 PCMSO)
interface ResumoFuncao {
  numero: number | null
  cargo: string
  cbo: string
  setor: string
  gher: string | null
}

function parseTabelaResumo(linhas: L[]): ResumoFuncao[] {
  const ini = linhas.findIndex(
    (x) =>
      /\bCBO\b/.test(x.t) &&
      /\bSetor\b/i.test(x.t) &&
      /\b(Cargos?|Fun[çc][ãaõo]es?)\b/i.test(x.t),
  )
  if (ini < 0) return []

  const cab = linhas[ini].l
  const itemCab = (rx: RegExp) => cab.itens.find((i) => rx.test(i.str.trim()))
  const itNum = itemCab(/^N[º°o.]*$/i)
  const itCbo = itemCab(/^CBO$/i)
  const itSetor = itemCab(/^Setor$/i)
  const itQtd = itemCab(/^Qtd\.?$/i)
  const itGher = itemCab(/^GHER$/i)
  if (!itCbo || !itSetor) return []

  // Coleta linhas da tabela até a próxima seção numerada ("9. AVALIAÇÃO...", "7. DESENVOLVIMENTO...")
  const tabela: L[] = []
  for (const x of linhas.slice(ini + 1)) {
    if (/^\d{1,2}\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(x.t)) break
    if (/^(?:FICHA\s+)?N[º°o.]*\s*\d+\b/i.test(x.t)) break
    tabela.push(x)
  }

  // Encontra âncoras de CBO (\d{4}-\d{2}) — cada linha de cargo tem exatamente 1 CBO
  const rxCbo = /^\d{4}-\d{2}$/
  const ancoras: { item: Item; yg: number; p: number }[] = []
  for (const x of tabela) {
    const it = x.l.itens.find((i) => rxCbo.test(i.str.trim()) && Math.abs(i.x - itCbo.x) < 60)
    if (it) ancoras.push({ item: it, yg: x.yg, p: x.p })
  }
  if (!ancoras.length) return []

  const xCargoMin = itNum ? itNum.x2 + 2 : 0
  const xCboMin = Math.min(...ancoras.map((a) => a.item.x)) - 6
  const xSetorMin = Math.max(...ancoras.map((a) => a.item.x2)) + 2
  const xQtdMin = itQtd ? itQtd.x - 10 : itGher ? itGher.x - 35 : Infinity
  const xGherMin = itGher ? itGher.x - 10 : Infinity

  const out: ResumoFuncao[] = []
  ancoras.forEach((anc, k) => {
    const prox = ancoras[k + 1]
    const yMin = anc.yg - 4
    const yMax = prox && prox.p === anc.p ? prox.yg - 2 : anc.yg + 26
    const faixa = tabela.filter((x) => x.p === anc.p && x.yg >= yMin && x.yg <= yMax)

    let numero: number | null = null
    const cargoPartes: string[] = []
    const setorPartes: string[] = []
    let gher: string | null = null

    for (const x of faixa) {
      const esqNum = x.l.itens.filter((i) => i.x < xCargoMin)
      if (numero === null && esqNum.length) {
        const m = textoLinha({ y: x.l.y, itens: esqNum }).match(/^(\d{1,3})$/)
        if (m) numero = Number(m[1])
      }
      const cargoIts = x.l.itens.filter((i) => i.x >= xCargoMin && i.x < xCboMin)
      if (cargoIts.length) cargoPartes.push(textoLinha({ y: x.l.y, itens: cargoIts }))

      const setorIts = x.l.itens.filter((i) => i.x >= xSetorMin && i.x < xQtdMin)
      if (setorIts.length) setorPartes.push(textoLinha({ y: x.l.y, itens: setorIts }))

      if (Number.isFinite(xGherMin)) {
        const gherIts = x.l.itens.filter((i) => i.x >= xGherMin)
        if (gherIts.length) {
          const g = textoLinha({ y: x.l.y, itens: gherIts }).match(/^([IVXLC]+|\d+)$/i)
          if (g) gher = `GHER ${g[1].toUpperCase()}`
        }
      }
    }

    const cargo = colapsa(cargoPartes.join(' '))
    const setor = colapsa(setorPartes.join(' '))
    if (cargo) out.push({ numero, cargo, cbo: anc.item.str.trim(), setor, gher })
  })
  return out
}

// ------------------------------------------------------------------ fichas do PGR (Seção 9.1)
interface FichaBruta {
  numero: number
  setor: string
  gher: string
  cargo: string
  cbo: string
  campos: Record<number, string>
  camposColunas14: string[]
}

const RX_INICIO_FICHA =
  /^(?:FICHA\s+)?N[º°o.]*\s*(\d+)\b.*?(?:PLANILHA\s+DE\s+IDENTIFICA|RECONHECIMENTO\s+E\s+AVALIA)/i

function separarFichas(linhas: L[]): [number, L[]][] {
  const res: [number, L[]][] = []
  let atual: [number, L[]] | null = null
  for (const ln of linhas) {
    // Fim da seção de fichas (ex.: "10. AVALIAÇÕES QUNTITAVAS...", "11. QUADRO...")
    if (atual && /^(?:1[0-9]|2\d)\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(ln.t)) {
      atual = null
      continue
    }
    const m = ln.t.match(RX_INICIO_FICHA)
    if (m) {
      atual = [Number(m[1]), []]
      res.push(atual)
    } else if (atual) {
      atual[1].push(ln)
    }
  }
  return res
}

/** Dicas semânticas para desempatar fronteira entre duas linhas adjacentes da ficha. */
function bonusInicioCampo(numCampo: number, texto: string): number {
  const s = texto.trim()
  if (numCampo === 6 && /^F[ií]sico\s*:/i.test(s)) return 18
  if ((numCampo === 7 || numCampo === 9 || numCampo === 14) && /^(?:F[ií]sicos?|Qu[ií]micos?|Biol[oó]gicos?|Ergon[oô]micos?|Psicossociais|Acidentes?)\b[^:]{0,20}:/i.test(s))
    return 10
  if (numCampo === 10 && /^\d+\s*horas/i.test(s)) return 18
  if (numCampo === 11 && /^(Habitual|Eventual|Ocasional|Permanente|Intermitente)/i.test(s)) return 18
  if (numCampo === 12 && /mensur[áa]ve/i.test(s)) return 12
  if (numCampo === 13 && /(Qualitativ|Quantitativ|Avalia[çc])/i.test(s)) return 14
  if (numCampo === 15 && /^Sem\s+registro/i.test(s)) return 18
  if ((numCampo === 16 || numCampo === 17) && /^Administrativa\s*:/i.test(s)) return 18
  if (numCampo === 19 && /^Cont[ií]nuo/i.test(s)) return 18
  return 0
}

/** Detecta se um conjunto de linhas da célula direita tem 2 subcolunas lado a lado (ex.: item 14 da Ficha 25). */
function juntarCelulaDireita(linhas: { y: number; itens: Item[] }[]): string[] {
  if (!linhas.length) return []
  let xCorte: number | null = null
  let linhasComDuas = 0
  for (const l of linhas) {
    for (let i = 1; i < l.itens.length; i++) {
      const gap = l.itens[i].x - l.itens[i - 1].x2
      if (gap > Math.max(16, l.itens[i].tam * 2.2)) {
        const meio = (l.itens[i - 1].x2 + l.itens[i].x) / 2
        if (xCorte === null) xCorte = meio
        if (Math.abs(meio - xCorte) < 35) linhasComDuas++
        break
      }
    }
  }
  if (xCorte !== null && linhasComDuas >= 2) {
    const col1: string[] = []
    const col2: string[] = []
    for (const l of linhas) {
      const a = l.itens.filter((i) => i.x < xCorte!)
      const b = l.itens.filter((i) => i.x >= xCorte!)
      if (a.length) col1.push(textoLinha({ y: l.y, itens: a }))
      if (b.length) col2.push(textoLinha({ y: l.y, itens: b }))
    }
    return [...col1, ...col2]
  }
  return linhas.map((l) => textoLinha({ y: l.y, itens: l.itens }))
}

const RX_ANCORA_DIREITA_CAMPOS =
  /^(?:F[ií]sico\s*:|\d+\s*horas|Habitual\b|Eventual\b|Ocasional\b|Permanente\b|Intermitente\b|Sem\s+registro|Administrativa\s*:|Cont[ií]nuo\b)/i

function parseFicha(numero: number, corpo: L[], largurasPagina: Map<number, number>): FichaBruta | null {
  let setor = ''
  let gher = ''
  let cargo = ''
  let cbo = ''
  let inicioCampos = 0

  for (let i = 0; i < Math.min(corpo.length, 8); i++) {
    const x = corpo[i]
    const mSetor = x.t.match(/^(?:Setor|Local)\s+de\s+trabalho\s+(.+?)\s+GHER\s+([IVXLC]+|\d+)\s*$/i)
    if (mSetor) {
      setor = colapsa(mSetor[1])
      gher = `GHER ${mSetor[2].toUpperCase()}`
      inicioCampos = Math.max(inicioCampos, i + 1)
      continue
    }
    const mCargo = x.t.match(/^1\s*[-–]\s*Cargo\s+(.+?)\s+2\s*[-–]\s*CBO\s*([\d-]+)?\s*(?:3\s*[-–]\s*Qtd\b.*)?$/i)
    if (mCargo) {
      cargo = colapsa(mCargo[1])
      cbo = (mCargo[2] ?? '').trim()
      inicioCampos = Math.max(inicioCampos, i + 1)
      continue
    }
  }
  if (!cargo) return null

  const linhasCampos = corpo.slice(inicioCampos)
  const larguraBase = largurasPagina.get(corpo[0]?.p ?? 1) ?? 595

  // CRÍTICO: calcula xSplit exclusivamente pelas âncoras da coluna direita das linhas 4..19
  // (nas linhas de cabeçalho Setor/Cargo a divisória fica mais à esquerda, ~28%, vs ~35% nas linhas 4..19).
  const xCandidatos: number[] = []
  for (const x of linhasCampos) {
    for (const it of x.l.itens) {
      if (it.x > 130 && RX_ANCORA_DIREITA_CAMPOS.test(it.str.trim())) {
        xCandidatos.push(it.x)
      }
    }
  }
  const xSplit = xCandidatos.length ? Math.min(...xCandidatos) - 6 : larguraBase * 0.34

  // Agrupa por página porque cada ficha pode quebrar em 2 páginas
  const paginasFicha = new Map<number, L[]>()
  for (const x of linhasCampos) {
    const l = paginasFicha.get(x.p) ?? []
    l.push(x)
    paginasFicha.set(x.p, l)
  }

  const acum = new Map<number, { y: number; itens: Item[] }[]>()
  for (const [, lns] of paginasFicha) {
    const rotulos: { num: number; yMin: number; yMax: number }[] = []
    const dirLinhas: { y: number; itens: Item[]; texto: string }[] = []

    for (const x of lns) {
      const esq = x.l.itens.filter((i) => i.x < xSplit)
      const dir = x.l.itens.filter((i) => i.x >= xSplit)
      if (esq.length) {
        const te = textoLinha({ y: x.l.y, itens: esq })
        const mNum = te.match(/^(4|5|6|7|8|9|1\d)\s*[-–]/)
        if (mNum) {
          rotulos.push({ num: Number(mNum[1]), yMin: x.l.y, yMax: x.l.y })
        } else if (rotulos.length) {
          rotulos[rotulos.length - 1].yMax = x.l.y
        }
      }
      if (dir.length) {
        dirLinhas.push({ y: x.l.y, itens: dir, texto: textoLinha({ y: x.l.y, itens: dir }) })
      }
    }
    if (!rotulos.length) continue

    // Fronteira exata entre cada par de rótulos consecutivos: maior gap vertical + bônus semântico
    const cortes: number[] = []
    let minIdx = 0
    for (let k = 0; k < rotulos.length - 1; k++) {
      const a = rotulos[k]
      const b = rotulos[k + 1]
      let melhorJ = dirLinhas.findIndex((d, idx) => idx >= minIdx && d.y >= b.yMin - 2)
      if (melhorJ < 0) melhorJ = dirLinhas.length
      let melhorScore = -Infinity

      for (let j = minIdx; j <= dirLinhas.length; j++) {
        const prev = j > minIdx ? dirLinhas[j - 1] : null
        const curr = j < dirLinhas.length ? dirLinhas[j] : null
        if (prev && prev.y > b.yMax + 2) break
        if (curr && curr.y < a.yMin - 2) continue
        const gap = prev && curr ? curr.y - prev.y : 14
        const bonus = curr ? bonusInicioCampo(b.num, curr.texto) : 0
        // Uma linha já na altura do rótulo B (prev.y >= b.yMin - 2) pertence a B, não a A
        const invadiuB = prev && prev.y >= b.yMin - 2 ? 100 : 0
        // Uma linha ainda na altura do rótulo A (curr.y <= a.yMax + 2) pertence a A, não a B
        const invadiuA = curr && curr.y <= a.yMax + 2 ? 100 : 0
        const acimaB = curr && curr.y < b.yMin - 2 ? (b.yMin - curr.y) * 0.08 : 0
        const abaixoA = prev && prev.y > a.yMax + 2 ? (prev.y - a.yMax) * 0.08 : 0
        const score = gap + bonus - invadiuB - invadiuA - Math.min(acimaB, 4) - Math.min(abaixoA, 4)
        if (score > melhorScore) {
          melhorScore = score
          melhorJ = j
        }
      }
      cortes.push(melhorJ)
      minIdx = melhorJ
    }

    let inicio = 0
    for (let k = 0; k < rotulos.length; k++) {
      const fim = k < cortes.length ? cortes[k] : dirLinhas.length
      const num = rotulos[k].num
      const lista = acum.get(num) ?? []
      lista.push(...dirLinhas.slice(inicio, fim).map(({ y, itens }) => ({ y, itens })))
      acum.set(num, lista)
      inicio = fim
    }
  }

  const campos: Record<number, string> = {}
  let camposColunas14: string[] = []
  for (const [num, itensLinhas] of acum) {
    const textos = juntarCelulaDireita(itensLinhas)
    if (num === 14) camposColunas14 = textos
    campos[num] = textos.join('\n')
  }

  return { numero, setor, gher, cargo, cbo, campos, camposColunas14 }
}

// ------------------------------------------------------------------ riscos de uma ficha
type BucketRisco = 'fisico' | 'quimico' | 'biologico' | 'ergonomico' | 'psicossocial' | 'acidente'

const BUCKET_TIPO_SGG: Record<BucketRisco, string> = {
  fisico: 'Físico',
  quimico: 'Químico',
  biologico: 'Biológico',
  ergonomico: 'Ergonômico',
  // No SGG e na NR-01/NR-17, fatores psicossociais entram no grupo Ergonômico
  psicossocial: 'Ergonômico',
  acidente: 'Acidente',
}

const RX_CAT_PREFIXO =
  /^(F[ií]sicos?|Qu[ií]micos?|Biol[oó]gicos?|Ergon[oô]micos?|Psicossociais(?:\s+Ass[eé]dio[^:]*)?|Acidentes?)\s*:?\s*(.*)$/i

function bucketDe(rotulo: string): BucketRisco | null {
  const n = norm(rotulo)
  if (n.startsWith('FISIC')) return 'fisico'
  if (n.startsWith('QUIMIC')) return 'quimico'
  if (n.startsWith('BIOLOGIC')) return 'biologico'
  if (n.startsWith('ERGONOMIC')) return 'ergonomico'
  if (n.startsWith('PSICOSSOCI')) return 'psicossocial'
  if (n.startsWith('ACIDENT')) return 'acidente'
  return null
}

/** Divide um campo categorizado ("Químico: ...\nBiológico: ...") em mapa por categoria (suporta "Químicos e Biológico: ..."). */
function parsePorCategoria(linhas: string[]): Map<BucketRisco, string[]> {
  const mapa = new Map<BucketRisco, string[]>()
  let atuais: BucketRisco[] = []

  const add = (buckets: BucketRisco[], txt: string) => {
    const v = colapsa(txt)
    if (!v) return
    for (const b of buckets) {
      const l = mapa.get(b) ?? []
      l.push(v)
      mapa.set(b, l)
    }
  }

  for (const raw of linhas) {
    const l = raw.trim()
    if (!l) continue

    // Cabeçalho composto: "Químicos e Biológico: ..."
    const mComp = l.match(
      /^((?:(?:F[ií]sicos?|Qu[ií]micos?|Biol[oó]gicos?|Ergon[oô]micos?|Psicossociais|Acidentes?)\s*(?:,|;|e|\/)\s*)+(?:F[ií]sicos?|Qu[ií]micos?|Biol[oó]gicos?|Ergon[oô]micos?|Psicossociais|Acidentes?))\s*:\s*(.*)$/i,
    )
    if (mComp) {
      const bs = mComp[1]
        .split(/\s*(?:,|;|\/|\be\b)\s*/i)
        .map((p) => bucketDe(p))
        .filter((x): x is BucketRisco => x !== null)
      if (bs.length) {
        atuais = bs
        add(atuais, mComp[2])
        continue
      }
    }

    const m = l.match(RX_CAT_PREFIXO)
    // Aceita sem ":" somente quando começa com a palavra exata + "Não há" (typo da Ficha 26: "Ergonômico Não há evidencia...")
    const temDoisPontos = l.includes(':')
    if (m && (temDoisPontos || /^N[ãa]o\s+h[áa]\b/i.test(m[2]))) {
      const b = bucketDe(m[1])
      if (b) {
        atuais = [b]
        const resto = m[2].trim()
        if (resto) add(atuais, resto)
        continue
      }
    }

    if (atuais.length) {
      for (const b of atuais) {
        const arr = mapa.get(b)
        if (arr && arr.length) arr[arr.length - 1] = colapsa(`${arr[arr.length - 1]} ${l}`)
        else add([b], l)
      }
    }
  }
  return mapa
}

const EH_AUSENCIA =
  /^(?:n[ãa]o\s+h[áa]\s+evid[êe]ncia\s+de\s+exposi[çc][ãa]o|n[ãa]o\s+identificad[oa]s?|aus[êe]ncia\s+de\s+(?:risco|exposi[çc][ãa]o)|sem\s+(?:risco|exposi[çc][ãa]o)|n\/a|-)\.?$/i

const limpaPonto = (s: string) => colapsa(s).replace(/\.+$/, '').trim()

function montarRiscosFicha(f: FichaBruta): Risco[] {
  const agentes = parsePorCategoria((f.campos[6] ?? '').split('\n'))
  const vias = parsePorCategoria((f.campos[7] ?? '').split('\n'))
  const fontes = parsePorCategoria((f.campos[9] ?? '').split('\n'))
  const danos = parsePorCategoria(f.camposColunas14.length ? f.camposColunas14 : (f.campos[14] ?? '').split('\n'))

  const exposicao = limpaPonto(f.campos[11] ?? '') || null
  const intensidade = limpaPonto(f.campos[12] ?? '')
  const encontrado = intensidade && !/n[ãa]o\s+mensur[áa]ve/i.test(intensidade) ? intensidade : null
  const metodologia = limpaPonto(f.campos[13] ?? '') || 'Avaliação Qualitativa'
  const tipoAvaliacao: 'Qualitativa' | 'Quantitativa' = /quantitativ/i.test(metodologia) ? 'Quantitativa' : 'Qualitativa'
  const medidas = colapsa(f.campos[16] ?? '') || null
  const acoes = colapsa(f.campos[17] ?? '')
  const localizacao = colapsa(f.campos[8] ?? '')
  const mon = colapsa(f.campos[19] ?? '')
  const obsBase = [acoes && `Ações necessárias: ${acoes}`, mon && `Monitoramento: ${mon}`].filter(Boolean).join(' | ') || null

  const riscos: Risco[] = []
  for (const [bucket, entradas] of agentes) {
    for (const rawAgente of entradas) {
      const agente = limpaPonto(rawAgente)
      if (!agente || EH_AUSENCIA.test(agente)) continue

      const fonteTxt = (fontes.get(bucket) ?? []).map(limpaPonto).filter(Boolean).join('; ')
      const viaTxt = (vias.get(bucket) ?? []).map(limpaPonto).filter(Boolean).join('; ')
      const danoTxt = (danos.get(bucket) ?? []).map(limpaPonto).filter(Boolean).join('; ')

      const perigosPartes = [
        fonteTxt,
        viaTxt && `Via: ${viaTxt}`,
        !fonteTxt && !viaTxt && localizacao ? `Localização: ${localizacao}` : '',
      ].filter(Boolean)

      riscos.push({
        tipo: BUCKET_TIPO_SGG[bucket],
        agente,
        exposicao,
        perigos: perigosPartes.join(' | ') || null,
        metodologia,
        tipo_avaliacao: tipoAvaliacao,
        tolerancia: null,
        encontrado,
        medidas,
        danos: danoTxt || null,
        probabilidade: null,
        probabilidade_n: null,
        severidade: null,
        severidade_n: null,
        nivel_risco: null,
        estimativa: null,
        observacoes: obsBase,
      })
    }
  }
  return riscos
}

// ------------------------------------------------------------------ EPIs (Seção 11 do PGR)
interface EpiLinha {
  descricao: string
  funcoes: string[]
}

function parseEpisPgr(linhas: L[]): EpiLinha[] {
  const ini = linhas.findIndex((x) => /QUADRO\s+DEMONSTRATIVO\s+COM\s+DESCRI[ÇC][ÃA]O\s+EPI/i.test(x.t))
  if (ini < 0) return []
  const cabIdx = linhas.findIndex((x, i) => i > ini && /\bDescri[çc][ãa]o\s+EPI/i.test(x.t) && /\bFun[çc][õo]es\b/i.test(x.t))
  if (cabIdx < 0) return []

  const cab = linhas[cabIdx].l
  const itDesc = cab.itens.find((i) => /Descri[çc][ãa]o/i.test(i.str))
  const itCa = cab.itens.find((i) => /^CA\b/i.test(i.str.trim()))
  const itFun = cab.itens.find((i) => /Fun[çc][õo]es/i.test(i.str))
  if (!itDesc || !itFun) return []

  const xDesc = itDesc.x - 10
  const xCa = itCa ? itCa.x - 14 : itFun.x - 65
  const xFun = itFun.x - 24

  const rows: { desc: string[]; funs: string[] }[] = []
  for (const x of linhas.slice(cabIdx + 1)) {
    if (/^\d{1,2}\.\d+\s+/.test(x.t) || /^1[2-9]\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(x.t)) break
    const esq = x.l.itens.filter((i) => i.x < xDesc)
    const descIts = x.l.itens.filter((i) => i.x >= xDesc && i.x < xCa)
    const funIts = x.l.itens.filter((i) => i.x >= xFun)
    const nStr = esq.length ? textoLinha({ y: x.l.y, itens: esq }) : ''
    if (/^\d{1,2}$/.test(nStr)) rows.push({ desc: [], funs: [] })
    const atual = rows[rows.length - 1]
    if (!atual) continue
    if (descIts.length) atual.desc.push(textoLinha({ y: x.l.y, itens: descIts }))
    if (funIts.length) atual.funs.push(textoLinha({ y: x.l.y, itens: funIts }))
  }

  return rows
    .map((r) => {
      const fullDesc = colapsa(r.desc.join(' '))
      const curto = fullDesc.split(/\.\s+/)[0].replace(/\.$/, '').trim()
      return { descricao: curto || fullDesc, funcoes: r.funs.map((f) => colapsa(f)).filter(Boolean) }
    })
    .filter((e) => e.descricao && e.funcoes.length)
}

function epiServeParaCargo(epiFunc: string, cargo: string): boolean {
  const ef = normSemArtigos(epiFunc.replace(/\([^)]*\)/g, ''))
  const cg = normSemArtigos(cargo.replace(/\([^)]*\)/g, ''))
  if (!ef || !cg) return false
  if (ef === cg) return true
  const raiz = (s: string) =>
    s
      .split(' ')
      .map((w) => w.replace(/(?:AS|OS|ES|S)$/, '').replace(/[OA]$/, ''))
      .join(' ')
  if (raiz(ef) === raiz(cg)) return true
  if (cg.includes(ef) || ef.includes(cg)) return true
  if (ef === 'ASG' && cg.includes('SERVICOS GERAIS')) return true
  if (ef.includes('MANUTENCAO') && cg.includes('MANUTENCAO')) return true
  return false
}

// ------------------------------------------------------------------ PCMSO: Programação de Exames por GHER
const CONECTORES_FIM = new Set([
  'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'OU', 'COM', 'EM', 'PARA',
  '-', '–', '+', '/', 'FATOR', 'AVALIACAO', 'AVALICAO', 'GRUPO', 'SUMARIO', 'EXAME', 'TESTE', 'ANTI',
])

const EXAME_CORRECOES: [RegExp, string][] = [
  [/^Avalia?[çc][ãa]o\s+Cl[ií]nica$/i, 'Avaliação Clínica'],
  [/^Avalia?[çc][ãa]o\s+Oftalmol[oó]gica$/i, 'Avaliação Oftalmológica'],
  [/^Avalia?[çc][ãa]o\s+Cardiol[oó]gica$/i, 'Avaliação Cardiológica'],
  [/^Eletroencefalogram$/i, 'Eletroencefalograma'],
  [/^Parasitol[oó]gico\s+de\s+fezes$/i, 'Parasitológico de Fezes'],
  [/^EAS\s*[-–]\s*Sum[áa]rio\s+de\s+Urina$/i, 'EAS - Sumário de Urina'],
  [/^Grupo\s+sangu[ií]neo\s+fator\s+RH$/i, 'Grupo Sanguíneo + Fator RH'],
  [/^Hemograma\s*\+\s*Plaquetas$/i, 'Hemograma + Plaquetas'],
]

const PREPOSICOES_CURTAS = new Set(['de', 'da', 'do', 'em', 'na', 'no', 'ou', 'ao', 'as', 'os', 'um', 'se'])

function normalizarNomeExame(raw: string): string {
  let s = colapsa(raw).replace(/[,;.\s]+$/, '').trim()
  s = s.replace(/\bAvalia?[çc][ãa]?o\b/gi, 'Avaliação').replace(/\bAvaliacao\b/gi, 'Avaliação')
  for (const [rx, rep] of EXAME_CORRECOES) if (rx.test(s)) return rep
  return s
}

/** Reconstrói nomes de exames quebrados em várias linhas dentro de uma única célula vertical. */
function juntarLinhasExames(linhas: string[]): string[] {
  const out: string[] = []
  for (const raw of linhas) {
    const t = raw.trim()
    if (!t) continue
    const ult = out[out.length - 1]
    if (ult) {
      // Quebra no meio da palavra: "Parasitológic" + "o de fezes" (evita colar preposições como "de")
      const primeiraPal = t.split(/\s+/)[0]
      const quebraPalavra =
        /\p{L}$/u.test(ult) &&
        !ult.endsWith(',') &&
        !PREPOSICOES_CURTAS.has(primeiraPal.toLowerCase()) &&
        /^[a-záéíóúâêôãõç]{1,2}$/u.test(primeiraPal) &&
        (primeiraPal.length === 2 || !/^(a|e)$/i.test(primeiraPal) || /[bcdfghjklmnpqrstvwxzç]$/iu.test(ult))
      if (quebraPalavra) {
        out[out.length - 1] = `${ult}${t}`
        continue
      }
      const ultLimpo = ult.replace(/[,;]+$/, '')
      const ultPalavra = norm(ultLimpo.split(/\s+/).pop() ?? '')
      const ultTerminaSinal = /[-–+/]$/.test(ult)
      const comecaMinuscula = /^[a-záéíóúâêôãõç]/u.test(t)
      const comecaSinal = /^[+\-/]/.test(t)
      const ehRh = /^RH$/i.test(t) && /FATOR$/i.test(ultPalavra)
      const ehClinica = /^CL[IÍ]NICA$/i.test(t) && /^AVALI/.test(ultPalavra)
      if (!ult.endsWith(',') && (ultTerminaSinal || CONECTORES_FIM.has(ultPalavra) || comecaMinuscula || comecaSinal || ehRh || ehClinica)) {
        out[out.length - 1] = colapsa(`${ult} ${t}`)
        continue
      }
    }
    out.push(t)
  }
  return out.map(normalizarNomeExame).filter(Boolean)
}

interface BlocoExamesGher {
  gher: string
  cargosTexto: string
  exames: Exame[]
}

const COL_KEYS = ['riscos', 'admissional', 'periodico', 'mudanca_risco', 'retorno', 'demissional'] as const
type ColKey = (typeof COL_KEYS)[number]

function detectarCabecalhoExames(
  linhas: L[],
  idx: number,
): { fimCab: number; centros: number[]; removePrev: boolean } | null {
  const l0 = linhas[idx]
  if (!/\bADMISSIONAL\b/i.test(l0.t) || !/\bDEMISSIONAL\b/i.test(l0.t)) return null

  const lPrev = idx > 0 ? linhas[idx - 1] : undefined
  const lNext = linhas[idx + 1]
  const removePrev = Boolean(lPrev && /^MUD\.?$/i.test(lPrev.t))
  const temNextRisco = Boolean(lNext && /^RISCO$/i.test(lNext.t))

  const itensCab = [
    ...(removePrev && lPrev ? lPrev.l.itens : []),
    ...l0.l.itens,
    ...(temNextRisco && lNext ? lNext.l.itens : []),
  ]
  const fimCab = temNextRisco ? idx + 2 : idx + 1

  const achar = (rx: RegExp) => itensCab.find((i) => rx.test(i.str.trim()))
  const cols = [
    achar(/^RISCOS$/i),
    achar(/^ADMISSIONAL$/i),
    achar(/^PERI[ÓO]DICO$/i),
    achar(/^MUD\.?/i),
    achar(/^RETORNO$/i),
    achar(/^DEMISSIONAL$/i),
  ]
  if (cols.some((c) => !c)) return null
  return { fimCab, centros: cols.map((c) => (c!.x + c!.x2) / 2), removePrev }
}

/** Encontra a borda esquerda exata das 6 colunas usando o alinhamento à esquerda dos itens do corpo. */
function bordasColunasExames(corpo: L[], centrosCab: number[]): number[] {
  for (const linha of corpo.slice(0, 3)) {
    const avs = linha.l.itens
      .filter((i) => /^Avali/i.test(i.str.trim()))
      .sort((a, b) => a.x - b.x)
    if (avs.length === 5) {
      return [0, avs[0].x - 4, avs[1].x - 4, avs[2].x - 4, avs[3].x - 4, avs[4].x - 4]
    }
  }

  const xs = corpo.flatMap((l) => l.l.itens.map((i) => i.x)).sort((a, b) => a - b)
  const clusters: { x: number; n: number }[] = []
  for (const x of xs) {
    const c = clusters[clusters.length - 1]
    if (c && Math.abs(x - c.x) <= 5) {
      c.x = (c.x * c.n + x) / (c.n + 1)
      c.n++
    } else clusters.push({ x, n: 1 })
  }
  const fortes = clusters.filter((c) => c.n >= 2)
  const bordas: number[] = [0]
  for (let k = 1; k < 6; k++) {
    const limEsq = (centrosCab[k - 1] + centrosCab[k]) / 2 - 22
    const limDir = k < 5 ? (centrosCab[k] + centrosCab[k + 1]) / 2 : Infinity
    const candidatos = fortes.filter((c) => c.x >= limEsq && c.x <= limDir)
    const melhor = candidatos.sort((a, b) => b.n - a.n)[0]
    bordas.push(melhor ? melhor.x - 4 : (centrosCab[k - 1] + centrosCab[k]) / 2)
  }
  return bordas
}

function parseProgramacaoExames(linhas: L[]): Map<string, BlocoExamesGher> {
  const iniSec = linhas.findIndex((x) => /PROGRAMA[ÇC][ÃA]O\s+DE\s+EXAMES/i.test(x.t))
  const trecho = iniSec >= 0 ? linhas.slice(iniSec + 1) : linhas
  const res = new Map<string, BlocoExamesGher>()

  let i = 0
  while (i < trecho.length) {
    const mGher = trecho[i].t.match(/^GHER\s+([IVXLC]+|\d+)\s*$/i)
    if (!mGher) {
      i++
      continue
    }
    const gher = `GHER ${mGher[1].toUpperCase()}`
    i++
    const cargosLinhas: string[] = []
    let cab: { fimCab: number; centros: number[]; removePrev: boolean } | null = null
    while (i < trecho.length) {
      if (/^GHER\s+([IVXLC]+|\d+)\s*$/i.test(trecho[i].t)) break
      const det = detectarCabecalhoExames(trecho, i)
      if (det) {
        if (det.removePrev) cargosLinhas.pop()
        cab = det
        i = det.fimCab
        break
      }
      cargosLinhas.push(trecho[i].t)
      i++
    }
    if (!cab) continue

    const corpo: L[] = []
    while (i < trecho.length) {
      if (/^GHER\s+([IVXLC]+|\d+)\s*$/i.test(trecho[i].t)) break
      if (/^\d{1,2}\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/.test(trecho[i].t)) break
      corpo.push(trecho[i])
      i++
    }
    if (!corpo.length) continue

    const bordas = bordasColunasExames(corpo, cab.centros)
    const porCol: Record<ColKey, string[]> = {
      riscos: [],
      admissional: [],
      periodico: [],
      mudanca_risco: [],
      retorno: [],
      demissional: [],
    }

    for (const x of corpo) {
      if (x.l.itens.length === 1 && x.l.itens[0].x2 > bordas[3] && x.l.itens[0].x < bordas[2]) continue
      if (/^O\s+coordenador|^Obs\.?:|^Nota\b/i.test(x.t)) continue

      const grupos: Item[][] = [[], [], [], [], [], []]
      for (const it of x.l.itens) {
        let col = 5
        for (let k = 0; k < 5; k++) {
          if (it.x < bordas[k + 1]) {
            col = k
            break
          }
        }
        grupos[col].push(it)
      }
      COL_KEYS.forEach((key, k) => {
        if (grupos[k].length) porCol[key].push(textoLinha({ y: x.l.y, itens: grupos[k] }))
      })
    }

    const examesMap = new Map<string, Exame>()
    const registrar = (campo: Exclude<ColKey, 'riscos'>, nomes: string[]) => {
      for (const nome of nomes) {
        const k = norm(nome)
        if (!k) continue
        let ex = examesMap.get(k)
        if (!ex) {
          ex = {
            exame: nome,
            codigo_esocial: '',
            admissional: false,
            demissional: false,
            retorno: false,
            mudanca_risco: false,
            periodico: false,
            periodicidade_meses: null,
            observacoes: null,
          }
          examesMap.set(k, ex)
        }
        ex[campo] = true
        if (campo === 'periodico') ex.periodicidade_meses = 12
      }
    }

    registrar('admissional', juntarLinhasExames(porCol.admissional))
    registrar('periodico', juntarLinhasExames(porCol.periodico))
    registrar('mudanca_risco', juntarLinhasExames(porCol.mudanca_risco))
    registrar('retorno', juntarLinhasExames(porCol.retorno))
    registrar('demissional', juntarLinhasExames(porCol.demissional))

    res.set(gher, {
      gher,
      cargosTexto: colapsa(cargosLinhas.join(' ')),
      exames: [...examesMap.values()],
    })
  }
  return res
}

// ------------------------------------------------------------------ principal
export function gerarGher(pgrPags: Pagina[], pcmsoPags: Pagina[]): Dados {
  const avisos: string[] = []
  const empPgr = parseEmpresa(pgrPags, 'pgr')
  const empPc = parseEmpresa(pcmsoPags, 'pcmso')

  const empresa: Record<string, string> = { ...empPc }
  for (const [k, v] of Object.entries(empPgr)) if (v) empresa[k] = v
  for (const [k, v] of Object.entries(empPc)) if (k.startsWith('pcmso_') && v) empresa[k] = v

  if (empPgr.cnpj && empPc.cnpj && empPgr.cnpj !== empPc.cnpj) {
    avisos.push(`CNPJ diverge: PGR ${empPgr.cnpj} x PCMSO ${empPc.cnpj}`)
  }

  // Trata erro de digitação comum em vigência (ex.: "01/2026" a "01/2026")
  if (empresa.pgr_inicio && (!empresa.pgr_validade || dataParaNum(empresa.pgr_validade) <= dataParaNum(empresa.pgr_inicio))) {
    const ajustada =
      empresa.pcmso_validade && dataParaNum(empresa.pcmso_validade) > dataParaNum(empresa.pgr_inicio)
        ? empresa.pcmso_validade
        : somarUmAno(empresa.pgr_inicio)
    avisos.push(
      `Vigência do PGR está com início e fim iguais no documento (${empresa.pgr_inicio}); validade ajustada para ${ajustada} — confira antes de importar.`,
    )
    empresa.pgr_validade = ajustada
  }

  const pgrLinhas = limparPaginacao(pgrPags)
  const pcmsoLinhas = limparPaginacao(pcmsoPags)
  const largurasPgr = new Map(pgrPags.map((p) => [p.n, p.largura]))

  const resumoPgr = parseTabelaResumo(pgrLinhas)
  const resumoPcmso = parseTabelaResumo(pcmsoLinhas)
  const resumo = resumoPgr.length ? resumoPgr : resumoPcmso
  const resumoPorNum = new Map<number, ResumoFuncao>()
  const resumoPorNome = new Map<string, ResumoFuncao>()
  for (const r of resumo) {
    if (r.numero !== null) resumoPorNum.set(r.numero, r)
    resumoPorNome.set(normSemArtigos(r.cargo), r)
  }

  const episTabela = parseEpisPgr(pgrLinhas)
  const examesPorGher = parseProgramacaoExames(pcmsoLinhas)

  const fichasBrutas = separarFichas(pgrLinhas)
    .map(([n, corpo]) => parseFicha(n, corpo, largurasPgr))
    .filter((f): f is FichaBruta => f !== null)

  const ambDesc = new Map<string, string[]>()
  const cargos: Cargo[] = []
  const ghersUsados = new Set<string>()

  for (const f of fichasBrutas) {
    const ref = resumoPorNum.get(f.numero) ?? resumoPorNome.get(normSemArtigos(f.cargo))
    const nomeCargo = ref?.cargo || f.cargo
    const cbo = ref?.cbo || f.cbo
    if (ref?.cbo && f.cbo && ref.cbo !== f.cbo) {
      avisos.push(`CBO diverge em "${nomeCargo}": tabela resumo ${ref.cbo} x ficha ${f.cbo} (usado ${ref.cbo})`)
    }
    const setor = ref?.setor || f.setor || 'Geral'
    const gher = f.gher || ref?.gher || undefined
    if (gher) ghersUsados.add(gher)

    const descAmb = colapsa(f.campos[18] ?? '')
    if (descAmb) {
      const lista = ambDesc.get(setor) ?? []
      if (!lista.includes(descAmb)) lista.push(descAmb)
      ambDesc.set(setor, lista)
    }

    const blocoEx = gher ? examesPorGher.get(gher) : undefined
    if (gher && !blocoEx) {
      avisos.push(`${gher} (${nomeCargo}): está no PGR mas não foi encontrado na Programação de Exames do PCMSO`)
    }

    const episCargo = episTabela
      .filter((e) => e.funcoes.some((fn) => epiServeParaCargo(fn, nomeCargo) || epiServeParaCargo(fn, f.cargo)))
      .map((e) => e.descricao)

    cargos.push({
      cargo: nomeCargo,
      cbo,
      ghe: gher,
      ambientes: [setor],
      ambiente_principal: setor,
      atividades: colapsa(f.campos[4] ?? '') || null,
      jornada: colapsa(f.campos[10] ?? '') || null,
      recomendacoes: colapsa(f.campos[17] ?? '') || null,
      riscos: montarRiscosFicha(f),
      epis: [...new Set(episCargo)],
      exames: blocoEx ? blocoEx.exames.map((e) => ({ ...e })) : [],
    })
  }

  for (const g of examesPorGher.keys()) {
    if (!ghersUsados.has(g)) avisos.push(`${g}: está na Programação de Exames do PCMSO mas não aparece nas fichas do PGR`)
  }

  const setoresUnicos = [...new Set(cargos.flatMap((c) => c.ambientes))]
  const ambientes: Ambiente[] = setoresUnicos.map((nome) => ({
    nome,
    descricao: (ambDesc.get(nome) ?? []).join(' / ') || nome,
  }))

  return {
    formato: FORMATO_GHER,
    empresa: empresa as unknown as Empresa,
    ambientes,
    cargos,
    avisos,
  }
}
