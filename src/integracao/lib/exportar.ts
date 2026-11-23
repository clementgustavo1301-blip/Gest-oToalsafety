import { utils, writeFile } from 'xlsx'
import { mapear, type Config, type TipoExame } from './config'
import type { Dados, Exame, Risco } from '../types'

/**
 * Exporta para os modelos de importação do SGG (arquivos na raiz do projeto):
 *  - modelo_riscos.xls               → Segurança › Configurações › Exposição - Agente › Importar Excel
 *  - modelo_exames_complementares.xls → Medicina › Exames complementares › Importar Excel
 * Cabeçalhos copiados literalmente dos modelos (inclusive espaços duplos).
 * Gera BIFF8 (Excel 97-2004), mesmo formato dos modelos. Doc: docs.sheetjs.com (write-options, utilities/array).
 */

export const CAB_RISCOS = [
  'Código', 'Agente', 'Tipo', 'Código esocial', 'CAS', 'Classificação', 'L.T. ou Máximo', 'N.A. ou Mínimo',
  'LT valor teto(Sim ou Não)', 'Itensidade aumenta negativamente?(Sim ou Não)', 'Descrição', 'Sugestão', 'Riscos',
  'Legislação aposentadoria', 'Legislação insalubridade', 'Legislação periculosidade', 'PPP (Sim|Não)',
  'ASO? (Sim|Não)', 'PPRA? (Sim|Não)', 'PPR?  (Sim|Não)', 'PCMSO?  (Sim|Não)', 'PCV? (Sim|Não)', 'AET?  (Sim|Não)',
  'AEP?  (Sim|Não)', 'PCA?  (Sim|Não)', 'LTCAT?  (Sim|Não)', 'PGR NR 22?  (Sim|Não)', 'LTIP ? (Sim|Não)',
  'LI ? (Sim|Não)', 'LP ? (Sim|Não)', 'PGR ? (Sim|Não)', 'PAE ? (Sim|Não)', 'PGSSMATR ? (Sim|Não)',
  'OS? (Sim|Não)', 'Solicitação exame? (Sim|Não)', 'Envia esocial? (Sim|Não)', 'Perigo(s)',
  'Atividade(s)/Processo(s)',
]

export const CAB_EXAMES = [
  'Código', 'Nome', 'Sigla', 'Sigla de Integração', 'Código eSocial', 'Código CBHPM', 'Código TUUS',
  'Audiometria(Sim|Não)', 'Laboratorial(Sim|Não)', 'Acuidade Visual(Sim|Não)', 'PCMSO?  (Sim|Não)',
  'Relatório Analítico? (Sim|Não)', 'ASO? (Sim|Não)', 'PCA? (Sim|Não)', 'Mostra no PPR?  (Sim|Não)',
  'PGSSMTR? (Sim|Não)', 'PCV? (Sim|Não)', 'AET? (Sim|Não)', 'AEP? (Sim|Não)',
  'Questionário\nPersonalizado? (Sim|Não)', 'Aproveita admissional?  (Sim|Não)', 'Interpretação do Exame',
  'Descrição', 'Recomendação',
]

/** Tipos aceitos pelo modelo (nota da célula C1): Físico, Químico, Biológico, Ergonômico, Acidentes, Não especificado */
const TIPO_SGG: Record<string, string> = {
  Físico: 'Físico',
  Químico: 'Químico',
  Biológico: 'Biológico',
  Ergonômico: 'Ergonômico',
  Acidente: 'Acidentes',
  Acidentes: 'Acidentes',
}

const sn = (b: boolean) => (b ? 'Sim' : 'Não')

const numero = (s: string | null) => {
  const m = s?.match(/\d+(?:[.,]\d+)?/)
  return m ? Number(m[0].replace(',', '.')) : null
}

export interface AgenteExport {
  tipo: string
  agente: string
  ocorrencias: Risco[]
}

export function agentesParaExportar(d: Dados): AgenteExport[] {
  const m = new Map<string, AgenteExport>()
  for (const c of d.cargos)
    for (const r of c.riscos) {
      const k = `${r.tipo}|${r.agente}`
      const it = m.get(k) ?? { tipo: r.tipo, agente: r.agente, ocorrencias: [] }
      it.ocorrencias.push(r)
      m.set(k, it)
    }
  return [...m.values()]
}

/** Uma linha do modelo_riscos.xls. Regras: ver docs/Projeto/Exportação Excel SGG.md */
/** valores distintos (com contagem) de um campo do PGR para o agente, mais frequente primeiro */
function variacoes(vals: (string | null)[]): { texto: string; n: number }[] {
  const cont = new Map<string, number>()
  for (const v of vals) if (v) cont.set(v, (cont.get(v) ?? 0) + 1)
  return [...cont.entries()].sort((a, b) => b[1] - a[1]).map(([texto, n]) => ({ texto, n }))
}

export interface TextosAgente {
  descricao: string
  sugestao: string
  riscos: string
  /** quantos textos diferentes o PGR tem para cada campo (cargos diferentes podem divergir) */
  variacoes: { descricao: number; sugestao: number; riscos: number }
}

/**
 * Textos do catálogo do agente (colunas Descrição / Sugestão / Riscos do modelo_riscos.xls):
 * Descrição = perigos/fontes, Sugestão = medidas, Riscos = possíveis danos à saúde — o mais frequente no PGR,
 * ou o editado na etapa 4 (Riscos).
 */
export function textosAgente(a: AgenteExport, config: Config): TextosAgente {
  const oc = a.ocorrencias
  const ed = config.textoAgente?.[a.agente] ?? {}
  const d = variacoes(oc.map((r) => r.perigos))
  const s = variacoes(oc.map((r) => r.medidas))
  const r = variacoes(oc.map((r) => r.danos))
  return {
    descricao: ed.descricao?.trim() || d[0]?.texto || '',
    sugestao: ed.sugestao?.trim() || s[0]?.texto || '',
    riscos: ed.riscos?.trim() || r[0]?.texto || '',
    variacoes: { descricao: d.length, sugestao: s.length, riscos: r.length },
  }
}

/** Linha do modelo_riscos.xls com os ajustes da etapa 4 (Riscos) (por nome de coluna). */
export function linhaRisco(a: AgenteExport, config: Config): (string | number)[] {
  const linha = linhaRiscoPgr(a, config)
  const ajustes = config.modeloAgente?.[a.agente] ?? {}
  CAB_RISCOS.forEach((col, i) => {
    const v = ajustes[col]
    if (v !== undefined && v.trim() !== '' && i > 0) linha[i] = v.trim() // coluna 0 (Código) é do SGG
  })
  return linha
}

/** Linha gerada só a partir do PGR (antes dos ajustes). */
export function linhaRiscoPgr(a: AgenteExport, config: Config): (string | number)[] {
  const txt = textosAgente(a, config)
  const oc = a.ocorrencias
  const tipo = TIPO_SGG[a.tipo] ?? 'Não especificado'
  const nocivo = ['Físico', 'Químico', 'Biológico'].includes(tipo)
  const quanti = oc.find((r) => r.tipo_avaliacao === 'Quantitativa')
  const lt = quanti ? numero(quanti.tolerancia) : null
  const ruido = /ru[ií]do/i.test(a.agente)
  const perigos = [...new Set(oc.map((r) => r.perigos).filter((p): p is string => !!p))]
  return [
    '', // Código: gerado pelo SGG
    mapear(config.mapAgente, a.agente),
    tipo,
    config.esocialAgente[a.agente]?.trim() ?? '',
    '', // CAS
    quanti && lt != null ? 'Quantitativo LT e NA' : 'Qualitativo',
    lt ?? '',
    lt != null ? lt / 2 : '', // NA = metade do LT (NR-09; ruído: dose 0,5)
    'Não',
    'Não',
    txt.descricao, // Descrição (perigos/fontes)
    txt.sugestao, // Sugestão (medidas)
    txt.riscos, // Riscos (possíveis danos à saúde)
    '', '', '', // legislações
    sn(nocivo), // PPP
    'Sim', // ASO
    'Não', // PPRA (substituído pelo PGR)
    'Não', // PPR
    'Sim', // PCMSO
    'Não', // PCV
    'Não', // AET
    'Não', // AEP
    sn(ruido), // PCA
    sn(nocivo), // LTCAT
    'Não', // PGR NR 22
    'Não', // LTIP
    'Não', // LI
    'Não', // LP
    'Sim', // PGR
    'Não', // PAE
    'Não', // PGSSMATR
    'Sim', // OS
    'Não', // Solicitação exame
    sn(nocivo), // Envia esocial (S-2240 só agentes nocivos)
    perigos.join('|'),
    '', // Atividade(s)/Processo(s)
  ]
}

export interface ExameExport {
  exame: string
  codigo_esocial: string
  cargos: number
}

export const TIPOS_EXAME: TipoExame[] = ['Normal', 'Audiometria', 'Acuidade', 'Laboratório']

/** Exames de laboratório: trechos do nome (sem acento, minúsculo) e siglas (palavra inteira). */
const LAB_TRECHOS = [
  'laborat', 'hemograma', 'plaqueta', 'reticulocit', 'coagulograma', 'sangue', 'sanguineo', 'tipagem',
  'glicemia', 'glicose', 'hemoglobina', 'colesterol', 'lipidograma', 'triglicer',
  'gama ?gt', 'transaminase', 'bilirrubina', 'fosfatase', 'creatinina', 'ureia', 'acido urico',
  'urina', 'fezes', 'parasitologico', 'coprocultura', 'cultura', 'micologico', 'baciloscopia', 'sorologia',
  'hbsag', 'anti.?hb', 'anti.?hcv', 'hepatite', 'beta.?hcg', 'ferritina', 'vitamina', 'colinesterase',
  'hipurico', 'mandelico', 'fenilglioxilico', 'chumbo', 'protoporfirina', 'metahemoglobina', 'carboxihemoglobina', 'toxicologico',
]
const LAB_SIGLAS = ['tgo', 'tgp', 'ggt', 'eas', 'vdrl', 'hiv', 'tsh', 't3', 't4', 'psa', 'hdl', 'ldl', 'vldl', 'fator rh', 'ala.?u']
const LABORATORIO = new RegExp(LAB_TRECHOS.join('|') + '|\\b(?:' + LAB_SIGLAS.join('|') + ')\\b')

/** Tipo sugerido pelo nome: Audiometria, Acuidade, Laboratório ou Normal (nenhum dos três, ex.: raio X). */
export function tipoExame(...nomes: string[]): TipoExame {
  const t = nomes
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
  if (/audiometri/.test(t)) return 'Audiometria'
  if (/acuidade/.test(t)) return 'Acuidade'
  return LABORATORIO.test(t) ? 'Laboratório' : 'Normal'
}

/** Tipo escolhido na etapa 6 ou, sem escolha, o sugerido pelo nome. */
export function tipoDoExame(exame: string, config: Pick<Config, 'mapExame' | 'tipoExame'>): TipoExame {
  return config.tipoExame[exame] ?? tipoExame(config.mapExame[exame] ?? '', exame)
}

export function linhaExame(e: ExameExport | Exame, config: Config): (string | number)[] {
  const nome = mapear(config.mapExame, e.exame)
  const tipo = tipoDoExame(e.exame, config)
  return [
    '', // Código
    nome,
    '', // Sigla
    '', // Sigla de Integração
    e.codigo_esocial ?? '',
    '', // CBHPM
    '', // TUUS
    sn(tipo === 'Audiometria'),
    sn(tipo === 'Laboratório'),
    sn(tipo === 'Acuidade'),
    'Sim', // PCMSO
    'Não', // Relatório Analítico
    'Sim', // ASO
    sn(tipo === 'Audiometria'), // PCA
    'Não', // PPR
    'Não', // PGSSMTR
    'Não', // PCV
    'Não', // AET
    'Não', // AEP
    'Não', // Questionário
    'Não', // Aproveita admissional
    '', '', '',
  ]
}

/** Gera e baixa o .xls (BIFF8). Planilha "Planilha1" como nos modelos. */
export function baixarXls(nome: string, cabecalho: string[], linhas: (string | number)[][]) {
  const ws = utils.aoa_to_sheet([cabecalho, ...linhas])
  ws['!cols'] = cabecalho.map((h, i) => ({
    wch: Math.min(60, Math.max(h.length, ...linhas.map((l) => String(l[i] ?? '').length)) + 2),
  }))
  const wb = utils.book_new(ws, 'Planilha1')
  writeFile(wb, nome, { bookType: 'biff8', cellStyles: true })
}
