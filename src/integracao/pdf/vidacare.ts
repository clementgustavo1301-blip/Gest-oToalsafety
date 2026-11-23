/**
 * Parser PGR/PCMSO no formato **Vida Care** — porte de integrador/parse_vidacare.py (ver lá a documentação
 * do layout e docs/Projeto/Formato Vida Care.md). Trabalha sobre linhas "em grade" (como `pdftotext -table`)
 * montadas a partir das posições do pdf.js.
 */
import type { Cargo, Dados, Empresa, Exame, Risco } from '../types'
import { linhaGrade, type Pagina } from './texto'

export const FORMATO_VIDACARE = 'Vida Care'
/** largura de uma coluna da grade (pt); fonte do documento ≈ 7,8 pt */
const CW = 4

// ------------------------------------------------------------------ utilidades
export const norm = (s: string) =>
  (s || '').normalize('NFD').replace(/\p{Mn}/gu, '').toUpperCase().split(/\s+/).filter(Boolean).join(' ')
const colapsa = (s: string | null | undefined) => (s || '').split(/\s+/).filter(Boolean).join(' ')
const ehMaiuscula = (t: string) => t === t.toUpperCase() && t !== t.toLowerCase()
const ehDigitos = (t: string) => /^\d+$/.test(t)
const tokens = (l: string, rx = /\S+/g) => [...l.matchAll(rx)].map((m) => [m.index!, m[0]] as const)

export function ehVidaCare(paginas: Pagina[]): boolean {
  return paginas.slice(0, 3).some((p) => p.linhas.some((l) => l.itens.some((i) => i.str.includes('Vida Care'))))
}

/** Linhas em grade sem cabeçalho (PROGRAMA DE… / empresa / unidade) e rodapé (Vida Care… Página N de M). */
export function linhasLimpas(paginas: Pagina[]): string[] {
  const out: string[] = []
  for (const p of paginas) {
    const x0 = Math.min(...p.linhas.flatMap((l) => l.itens.map((i) => i.x)), Infinity)
    let linhas = p.linhas.map((l) => linhaGrade(l, Number.isFinite(x0) ? x0 : 0, CW))
    const fim = linhas.findIndex((l) => l.includes('Vida Care Clínica e Medicina do Trabalho'))
    if (fim >= 0) linhas = linhas.slice(0, fim)
    const nb = linhas.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0)
    if (nb.length && linhas[nb[0]].trim().startsWith('PROGRAMA DE')) linhas = linhas.slice(nb[Math.min(2, nb.length - 1)] + 1)
    out.push(...linhas)
  }
  return out
}

function secao(linhas: string[], inicio: RegExp, fim: RegExp): string[] {
  const ini = linhas.map((l, i) => (inicio.test(l.trim()) ? i : -1)).filter((i) => i >= 0)
  if (!ini.length) return []
  const a = ini[ini.length - 1] + 1
  let b = linhas.length
  for (let i = a; i < linhas.length; i++)
    if (fim.test(linhas[i].trim())) {
      b = i
      break
    }
  return linhas.slice(a, b)
}

function blocosGhe(linhas: string[]): Map<string, string[]> {
  const blocos = new Map<string, string[]>()
  let atual: string | null = null
  for (const l of linhas) {
    const m = l.match(/^\s*GHE\s*(\d+)\s*$/)
    if (m) {
      atual = `GHE ${m[1].padStart(2, '0')}`
      if (!blocos.has(atual)) blocos.set(atual, [])
      continue
    }
    if (atual) blocos.get(atual)!.push(l)
  }
  return blocos
}

// ------------------------------------------------------------------ empresa
function parseEmpresa(linhas: string[], doc: 'pgr' | 'pcmso'): Partial<Empresa> & Record<string, string> {
  const nb = linhas.slice(0, 400).map((l) => l.trim()).filter(Boolean)
  const emp: Record<string, string> = {}
  const depois = (rotulo: string, apos = 0) => {
    for (let i = apos; i < nb.length - 1; i++) if (nb[i] === rotulo) return nb[i + 1]
    return null
  }
  for (const l of nb.slice(0, 40)) {
    let m = l.match(/^Validade:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/)
    if (m) [emp[`${doc}_inicio`], emp[`${doc}_validade`]] = [m[1], m[2]]
    m = l.match(/^Empresa:\s*(.+)/)
    if (m) emp.unidade = m[1].trim()
  }
  const ini = Math.max(0, nb.findIndex((l) => l.includes('EMPRESA CONTRATADA')))
  const rs = depois('Razão Social', ini)
  if (rs) emp.razao_social = rs
  const cnpj = depois('CNPJ', ini)
  if (cnpj && /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(cnpj)) emp.cnpj = cnpj
  const cnae = depois('CNAE Principal', ini)
  if (cnae) {
    const m = cnae.match(/^([\d.]+-\d\/\d{2})\s*-\s*(.+)/)
    ;[emp.cnae, emp.atividade] = m ? [m[1], m[2]] : [cnae, '']
  }
  const gr = depois('Grau de Risco', ini)
  if (gr && ehDigitos(gr.split(/\s+/)[0])) emp.grau_risco = gr.split(/\s+/)[0]
  return emp
}

/** "1.1 DA EMPRESA CONTRATANTE" (Razão Social / CNPJ) + "Nome - CNPJ: x" nas observações da identificação. */
function parseContratantes(linhas: string[], cnpjPropria?: string): { razao_social: string; cnpj: string }[] {
  const nb = linhas.slice(0, 400).map((l) => l.trim()).filter(Boolean)
  const out: { razao_social: string; cnpj: string }[] = []
  const add = (razao: string, cnpj: string) => {
    if (cnpj === cnpjPropria || out.some((c) => c.cnpj === cnpj)) return
    out.push({ razao_social: razao.trim(), cnpj })
  }
  const ini = nb.findIndex((l) => /EMPRESA CONTRATANTE/.test(l))
  const fimId = nb.findIndex((l, i) => i > ini && /^\d+\.?\s+(INTRODUÇÃO|ÍNDICE)/i.test(l))
  if (ini >= 0) {
    const iRs = nb.findIndex((l, i) => i > ini && l === 'Razão Social')
    const iCnpj = nb.findIndex((l, i) => i > ini && l === 'CNPJ')
    const cnpj = nb[iCnpj + 1]
    if (iRs > 0 && iCnpj > 0 && /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(cnpj ?? '')) add(nb[iRs + 1], cnpj)
    for (const l of nb.slice(ini, fimId > ini ? fimId : ini + 60)) {
      const m = l.match(/^(.+?) - CNPJ: (\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/)
      if (m && !/Vida Care/i.test(m[1])) add(m[1], m[2])
    }
  }
  return out
}

// ------------------------------------------------------------------ PGR: inventário
const TIPOS: Record<string, string> = {
  ERGONOMICOS: 'Ergonômico',
  'MECANICO / ACIDENTES': 'Acidente',
  'MECANICOS / ACIDENTES': 'Acidente',
  ACIDENTES: 'Acidente',
  FISICOS: 'Físico',
  QUIMICOS: 'Químico',
  BIOLOGICOS: 'Biológico',
}
/** coluna esquerda (valores curtos) começa antes disso; a direita começa bem depois */
const LEFT_MAX = 24

function dividir(linha: string): [string, string] {
  if (!linha.trim()) return ['', '']
  const pos = linha.length - linha.trimStart().length
  if (pos >= LEFT_MAX) return ['', linha.trim()]
  const m = linha.trim().match(/^(\S.*?)(?:\s{3,}(.*))?$/)!
  return [m[1].trim(), (m[2] ?? '').trim()]
}

/** rótulos da coluna direita; o pdf.js pode separá-los do rótulo da esquerda (linha de base diferente) */
const ROTULOS_DIREITA = [
  'POSSÍVEIS LESÕES/AGRAVOS À SAÚDE',
  'MEDIDAS DE CONTROLE EXISTENTES',
  'SEVERIDADE DAS POSSÍVEIS LESÕES/AGRAVOS',
  'AÇÕES NECESSÁRIAS',
  'RESULTADO / ANÁLISE PRELIMINAR (MG/M3)',
  'LIMITE DE TOLERÂNCIA',
]
function semRotulosDireita(linha: string): string {
  let l = linha
  for (const r of ROTULOS_DIREITA) {
    const i = l.indexOf(r)
    if (i >= 0) l = l.slice(0, i) + ' '.repeat(r.length) + l.slice(i + r.length)
  }
  return l.replace(/\s+$/, '')
}

type Modo = string | [string, string] | null
interface RiscoBruto {
  tipo: string
  agente: string[]
  c: Record<string, string[]>
}

function parseRiscosGhe(bloco: string[]): [string[], string | null, Risco[]] {
  const funcoes: string[] = []
  const amb: string[] = []
  const brutos: RiscoBruto[] = []
  let tipo: string | null = null
  let r: RiscoBruto | null = null
  let modo: Modo = null
  let fase: 'funcoes' | 'ambiente' | 'riscos' = 'funcoes'
  let pend: string | null = null
  let ultCol0: 'sem_n' | 'com_n' | null = null
  let centroAgente = 0
  const centro = (l: string) => (l.length - l.trimStart().length + l.trimEnd().length) / 2
  const add = (k: string, v: string) => (r!.c[k] ??= []).push(v)

  for (const linha of bloco) {
    const s = linha.trim()
    const n = norm(s)
    if (!s) continue
    if (fase === 'funcoes') {
      if (n.startsWith('DESCRICAO DO') && !n.startsWith('DESCRICAO DA ATIVIDADE')) {
        fase = 'ambiente'
        continue
      }
      if (/^\s/.test(linha) || n.startsWith('FUNCAO')) {
        ultCol0 = null
        continue
      }
      const partes = s.split(/\s{3,}/)
      let nome = partes[0]
      const temN = partes.length > 1 && ehDigitos(partes[1])
      if (ultCol0 === 'sem_n' && pend) nome = pend + ' ' + nome
      else if (ultCol0 === 'com_n' && !temN && funcoes.length) {
        funcoes[funcoes.length - 1] = colapsa(funcoes[funcoes.length - 1] + ' ' + nome)
        continue
      }
      if (temN) {
        funcoes.push(colapsa(nome))
        pend = null
        ultCol0 = 'com_n'
      } else {
        pend = nome
        ultCol0 = 'sem_n'
      }
      continue
    }
    if (fase === 'ambiente') {
      if (n.startsWith('MAQUINAS E') || n in TIPOS) fase = 'riscos'
      else {
        const rotulo = new Set(['DESCRICAO DO AMBIENTE', 'DESCRICAO DO', 'AMBIENTE DE', 'DE', 'TRABALHO', 'AMBIENTE DE TRABALHO'])
        const txt = s
          .split(/\s{3,}/)
          .filter((pt) => !rotulo.has(norm(pt)))
          .join(' ')
          .trim()
        if (txt) amb.push(txt)
        continue
      }
    }
    // ---- riscos
    if (n in TIPOS) {
      tipo = TIPOS[n]
      modo = null
      continue
    }
    if (n === 'PERIGO/AGENTE') {
      centroAgente = centro(linha)
      if (r) brutos.push(r)
      r = { tipo: tipo ?? 'Não especificado', agente: [], c: {} }
      modo = 'agente'
      continue
    }
    if (!r) continue
    let rot: string | null = null
    if (n.startsWith('FONTES/CIRCUNSTANCIAS')) [modo, rot] = ['fontes', 'FONTES/CIRCUNSTÂNCIAS'] // acumula
    else if (n.startsWith('CARACTERIZACAO DA EXPOSICAO')) modo = ['exposicao', 'danos']
    else if (n.startsWith('RESULTADO / ANALISE PRELIMINAR'))
      modo = n.includes('(MG/M3)') ? ['encontrado', 'encontrado_mg'] : ['encontrado', 'tolerancia']
    else if (n.startsWith('LIMITE DE TOLERANCIA PPM')) [modo, rot] = ['lt_ppm', 'LIMITE DE TOLERÂNCIA PPM']
    else if (n.startsWith('LIMITE DE TOLERANCIA MG/M3')) [modo, rot] = ['lt_mg', 'LIMITE DE TOLERÂNCIA MG/M3']
    else if (n.startsWith('METODOLOGIA EMPREGADA')) modo = ['metodologia', 'medidas']
    else if (n.startsWith('PROBABILIDADE/CHANCE DE')) modo = ['prob', 'sev']
    else if (n.startsWith('CLASSIFICACAO E NIVEL DE RISCO')) modo = ['classif', 'acoes']
    else if (n === 'OCORRENCIA' || n === 'OCUPACIONAL' || n === '(PPM)') continue
    else {
      // linha de valor (sem os rótulos da coluna direita, que às vezes caem numa linha própria)
      const limpa = semRotulosDireita(linha)
      if (!limpa.trim()) continue
      const s = limpa.trim()
      if (modo === 'agente') {
        // nome do agente é centralizado como o rótulo PERIGO/AGENTE; texto de FONTES começa à esquerda
        // da coluna de valores e às vezes vem antes do próprio rótulo (célula centralizada em 2+ linhas)
        if (!r.agente.length || Math.abs(centro(limpa) - centroAgente) <= 10) r.agente.push(s)
        else add('fontes', s)
      }
      else if (typeof modo === 'string') add(modo, s)
      else if (Array.isArray(modo)) {
        const [e, d] = dividir(limpa)
        if (e) add(modo[0], e)
        if (d) add(modo[1], d)
      }
      continue
    }
    if (rot) {
      // valor na mesma linha do rótulo simples
      const resto = s.toUpperCase().startsWith(rot.toUpperCase())
        ? s.slice(rot.length).trim()
        : s.replace(/^\S+(\s\S+)*?\s{2,}/, '')
      if (resto && resto !== s) add(modo as string, resto)
    }
  }
  if (r) brutos.push(r)
  return [funcoes, colapsa(amb.join(' ')) || null, brutos.map(montarRisco)]
}

function montarRisco(r: RiscoBruto): Risco {
  const c: Record<string, string> = Object.fromEntries(Object.entries(r.c).map(([k, v]) => [k, colapsa(v.join(' '))]))
  const met = c.metodologia || ''
  const classif = c.classif || ''
  const m = classif.match(/^(\d+)\s*(.*)$/)
  const [estN, nivel] = m ? [m[1], m[2].trim()] : [null, classif || null]
  const prob = (c.prob || '').match(/\d+/)
  const sev = (c.sev || '').match(/\d+/)
  const qual = (v?: string) => (v && !v.toLowerCase().includes('qualitativ') ? v : null)
  const tol = [qual(c.tolerancia), c.lt_ppm && `${c.lt_ppm} (ppm)`, c.lt_mg && `${c.lt_mg} (mg/m³)`].filter(Boolean)
  const enc = [qual(c.encontrado), qual(c.encontrado_mg)].filter(Boolean)
  return {
    tipo: r.tipo,
    agente: colapsa(r.agente.join(' ')),
    exposicao: c.exposicao ?? null,
    perigos: c.fontes ?? null,
    metodologia: met || null,
    tipo_avaliacao: met.toLowerCase().includes('quantitativ') ? 'Quantitativa' : 'Qualitativa',
    tolerancia: tol.join('; ') || null,
    encontrado: enc.join('; ') || null,
    medidas: c.medidas ?? null,
    danos: c.danos ?? null,
    probabilidade: prob ? prob[0] : null,
    probabilidade_n: prob ? Number(prob[0]) : null,
    severidade: sev ? sev[0] : null,
    severidade_n: sev ? Number(sev[0]) : null,
    nivel_risco: nivel || null,
    estimativa: estN ? `Classificação ${estN}` : null,
    observacoes: c.acoes ? `Ações necessárias: ${c.acoes}` : null,
  }
}

// ------------------------------------------------------------------ PCMSO
interface Descricao {
  departamento: string
  funcao: string
  descricao: string | null
}

function parseDescricoes(linhas: string[]): Descricao[] {
  const rows: { departamento: string[]; funcao: string[]; descricao: string[] }[] = []
  let cf: number | null = null
  let cd: number | null = null
  for (const l of linhas) {
    if (!l.trim()) continue
    if (/^\s*DEPARTAMENTO\s+FUNÇÃO\s+DESCRIÇÃO/.test(l)) {
      cf = l.indexOf('FUNÇÃO')
      cd = l.indexOf('DESCRIÇÃO')
      continue
    }
    if (cf === null || cd === null) continue
    if (ehMaiuscula(l.slice(0, 1))) rows.push({ departamento: [], funcao: [], descricao: [] })
    if (!rows.length) continue
    for (const [pos, tok] of tokens(l)) {
      const col = pos < cf - 1 ? 'departamento' : pos < cd - 1 ? 'funcao' : 'descricao'
      rows[rows.length - 1][col].push(tok)
    }
  }
  return rows.map((r) => {
    const desc = colapsa(r.descricao.join(' ')).replace(/^"+|"+$/g, '').trim()
    return {
      departamento: colapsa(r.departamento.join(' ')),
      funcao: colapsa(r.funcao.join(' ')),
      descricao: desc === '' || desc === 'Null' ? null : desc.replaceAll('""', '"'),
    }
  })
}

const CONECT = new Set(['+', 'PELO', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', '-', ':', ',', '/'])

function parsePlanilhaExames(bloco: string[]): [string[], (string | null)[], Exame[]] {
  const funcoes: string[] = []
  const deps: (string | null)[] = []
  const exames: Exame[] = []
  let fase: 'funcoes' | 'cab_exames' | 'exames' | null = null
  let colEx: number | null = null
  let colNome: number | null = null
  let pend: string | null = null
  let clin: [number, number] | null = null
  let colDep = 0
  let colFun = 0
  let colExames: number | null = null
  const linhaFun: number[] = []
  const depLinhas: [number, string][] = []
  const contagens: number[] = []
  const pedacos: [number, string][] = []
  let iLinha = 0
  const rxFim = /\s{2,}(\d+)\s+([X-])\s+([X-])\s+([X-])\s+([X-])\s+([X-])\s*$/
  const rxTrecho = /\S+(?:\s{1,2}\S+)*/g

  for (const l of bloco) {
    const s = l.trim()
    if (!s) continue
    iLinha++
    if (s.startsWith('DEPARTAMENTOS') && s.includes('FUNÇÕES')) {
      fase = 'funcoes'
      colDep = l.indexOf('DEPARTAMENTOS')
      colFun = l.indexOf('FUNÇÕES')
      continue
    }
    if (fase === 'cab_exames' && /\bEXAMES\b/.test(s) && colExames === null) colExames = l.indexOf('EXAMES')
    if (s.includes('Periodicidade dos exames')) {
      fase = 'cab_exames'
      continue
    }
    if (fase === 'cab_exames' && /\bP\s+AD\s+DM\s+PR\s+RT\s+MR\b/.test(s)) {
      colEx = s.includes('EXAMES') ? l.indexOf('EXAMES') : (colExames ?? Math.max(0, l.search(/\bP\s+AD\b/) - 40))
      fase = 'exames'
      continue
    }
    if (fase === 'funcoes') {
      // cada trecho (separado por 3+ espaços) é departamento, nome de função ou nº de funcionários
      for (const [pos, t] of tokens(l, /\S+(?:\s{1,2}\S+)*/g)) {
        if (ehDigitos(t)) contagens.push(iLinha)
        else if (pos < (colDep + colFun) / 2) depLinhas.push([iLinha, colapsa(t)])
        else pedacos.push([iLinha, colapsa(t)])
      }
    } else if (fase === 'exames' && colEx !== null) {
      const m = l.match(rxFim)
      if (m) {
        const trechos = tokens(l.slice(0, m.index), rxTrecho).filter(([pos]) => pos >= (colEx ?? 0) - 12)
        let nome = trechos.length ? trechos[trechos.length - 1][1] : ''
        colNome = trechos.length ? trechos[trechos.length - 1][0] : null
        const [, p, ad, dm, pr, rt, mr] = m
        if (pend) {
          nome = pend + ' ' + nome
          pend = null
        }
        exames.push({
          exame: colapsa(nome),
          codigo_esocial: '',
          admissional: ad === 'X',
          demissional: dm === 'X',
          periodico: pr === 'X',
          retorno: rt === 'X',
          mudanca_risco: mr === 'X',
          periodicidade_meses: pr === 'X' && Number(p) > 0 ? Number(p) : null,
          observacoes: null,
        })
      } else {
        const ref = colNome ?? colEx
        for (const [pos, t] of tokens(l, rxTrecho)) {
          if (Math.abs(pos - ref) <= 12 && ehMaiuscula(t) && !/\d/.test(t) && t !== 'COMPLEMENTARES' && t !== 'EXAMES') {
            const ult = exames[exames.length - 1]
            if (ult && CONECT.has(ult.exame.split(' ').pop()!) && !pend) ult.exame = colapsa(ult.exame + ' ' + t)
            else pend = colapsa((pend ? pend + ' ' : '') + t)
          }
        }
      }
      if (clin === null) {
        const mc = l.slice(0, Math.max(0, (colEx || 60) - 4)).match(/(?<!\S)(\d{1,2})\s{5,}(\d{1,2})(?!\S)/)
        if (mc) clin = [Number(mc[1]), Number(mc[2])]
      }
    }
  }
  // uma função por nº de funcionários; pedaço em minúscula continua o anterior,
  // os demais vão para o nº mais próximo (empate: o de baixo — nome centralizado em 2 linhas)
  const nomes: string[][] = contagens.map(() => [])
  let ultimo = -1
  for (const [li, t] of pedacos) {
    let alvo: number
    if (/^\p{Ll}/u.test(t) && ultimo >= 0) alvo = ultimo
    else {
      alvo = 0
      contagens.forEach((c, k) => {
        const d = Math.abs(c - li)
        const dm = Math.abs(contagens[alvo] - li)
        if (d < dm || (d === dm && c > contagens[alvo])) alvo = k
      })
    }
    if (contagens.length) {
      nomes[alvo].push(t)
      ultimo = alvo
    }
  }
  contagens.forEach((c, k) => {
    funcoes.push(colapsa(nomes[k].join(' ')))
    deps.push(null)
    linhaFun.push(c)
  })
  if (clin && !exames.some((e) => norm(e.exame).includes('CLINICO')))
    exames.unshift({
      exame: 'EXAME CLÍNICO',
      codigo_esocial: '',
      admissional: true,
      demissional: true,
      periodico: true,
      retorno: true,
      mudanca_risco: true,
      periodicidade_meses: clin[1],
      observacoes: `Periodicidade dos exames clínicos do GHE: ${clin[1]} meses (expostos); ${clin[0]} meses (ausência de riscos)`,
    })
  // departamento em linha própria: vale para a função mais próxima
  deps.forEach((d, i) => {
    if (d !== null || !depLinhas.length) return
    const li = linhaFun[i]
    deps[i] = depLinhas.reduce((m, x) => (Math.abs(x[0] - li) < Math.abs(m[0] - li) ? x : m))[1]
  })
  // célula de departamento centralizada: linha sem departamento herda a mais próxima
  deps.forEach((d, i) => {
    if (d !== null) return
    let melhor: [number, string] | null = null
    deps.forEach((dj, j) => {
      if (dj && (!melhor || Math.abs(j - i) < melhor[0] || (Math.abs(j - i) === melhor[0] && dj < melhor[1])))
        melhor = [Math.abs(j - i), dj]
    })
    deps[i] = melhor ? (melhor as [number, string])[1] : null
  })
  return [funcoes, deps, exames]
}

// ------------------------------------------------------------------ principal
export function gerarVidaCare(pgrPags: Pagina[], pcmsoPags: Pagina[]): Dados {
  const pgr = linhasLimpas(pgrPags)
  const pcmso = linhasLimpas(pcmsoPags)
  const avisos: string[] = []

  const empresa = parseEmpresa(pgr, 'pgr') as Record<string, string>
  const empPc = parseEmpresa(pcmso, 'pcmso') as Record<string, string>
  for (const [k, v] of Object.entries(empPc)) if (k.startsWith('pcmso_')) empresa[k] = v
  if (empPc.cnpj && empPc.cnpj !== empresa.cnpj) avisos.push(`CNPJ diverge: PGR ${empresa.cnpj} x PCMSO ${empPc.cnpj}`)
  const contratantes = parseContratantes(pgr, empresa.cnpj)

  const titulo = /^\d+(\.\d+)*\.?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3}/
  const inv = secao(pgr, /^\d+(\.\d+)*\s+INVENTÁRIO DE RISCOS\s*$/, titulo)
  const ghePgr = new Map([...blocosGhe(inv)].map(([g, b]) => [g, parseRiscosGhe(b)] as const))
  const desc = parseDescricoes(secao(pcmso, /^\d+\.\s+DESCRIÇÕES?\s+DAS\s+FUNÇÕES/, titulo))
  const plan = secao(pcmso, /^\d+\.\s+PLANILHA DE AMBIENTES/, titulo)
  const ghePc = new Map([...blocosGhe(plan)].map(([g, b]) => [g, parsePlanilhaExames(b)] as const))

  const porFuncao = new Map<string, Descricao[]>()
  for (const d of desc) porFuncao.set(norm(d.funcao), [...(porFuncao.get(norm(d.funcao)) ?? []), d])
  const semart = (x: string) => norm(x).split(' ').filter((w) => !['DE', 'DA', 'DO', 'E'].includes(w)).join(' ')

  const cargos = new Map<string, Cargo>()
  const ambDesc = new Map<string, string[]>()
  for (const [g, [funcoes, deps13, exames]] of ghePc) {
    const [fPgr, ambiente, riscos] = ghePgr.get(g) ?? [[], null, []]
    if (!ghePgr.has(g)) avisos.push(`${g}: está no PCMSO mas não no inventário do PGR`)
    const doPc = new Set(funcoes.map(semart))
    const soPgr = [...new Set(fPgr.map(semart))].filter((x) => !doPc.has(x)).sort()
    if (soPgr.length) avisos.push(`${g}: funções só no PGR: ${soPgr.join(', ')}`)
    funcoes.forEach((f, i) => {
      const dep13 = deps13[i]
      const k = norm(f)
      const ds = porFuncao.get(k) ?? []
      if (!ds.length) avisos.push(`${g}: função '${f}' sem descrição na seção 12 do PCMSO (departamento pela planilha: ${dep13})`)
      const deps = [...new Set(ds.map((d) => d.departamento).filter(Boolean))]
      if (!deps.length) deps.push(dep13 || 'Sem departamento')
      const nome = ds.length ? ds[0].funcao : f
      const c = cargos.get(k)
      if (!c)
        cargos.set(k, {
          cargo: nome,
          cbo: '',
          ghe: g,
          ambientes: deps,
          ambiente_principal: deps[0],
          atividades: ds.find((d) => d.descricao)?.descricao ?? null,
          jornada: null,
          iqct: null,
          metodologia_erg: null,
          recomendacoes: null,
          riscos: riscos.map((r) => ({ ...r })),
          epis: [],
          exames,
        } as Cargo)
      else if (c.ghe !== g) avisos.push(`função '${nome}' aparece em ${c.ghe} e ${g}; mantido ${c.ghe}`)
      for (const dep of deps)
        if (ambiente) {
          const l = ambDesc.get(dep) ?? []
          if (!l.includes(ambiente)) l.push(ambiente)
          ambDesc.set(dep, l)
        }
    })
  }
  for (const g of ghePgr.keys()) if (!ghePc.has(g)) avisos.push(`${g}: está no PGR mas não na planilha de exames do PCMSO`)

  const depsTodos = [...new Set([...cargos.values()].flatMap((c) => c.ambientes))]
  return {
    formato: FORMATO_VIDACARE,
    empresa: { ...(empresa as unknown as Empresa), ...(contratantes.length ? { contratantes } : {}) },
    ambientes: depsTodos.map((d) => ({ nome: d, descricao: (ambDesc.get(d) ?? []).join(' / ') || d })),
    cargos: [...cargos.values()],
    avisos,
  }
}
