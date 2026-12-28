/**
 * Matriz de Risco "ECOSAFETY (PADRÃO)" do SGG: 5x5, critério 1 = probabilidade, critério 2 = severidade.
 * Só vale para PGR emitido pela própria Ecosafety (decisão do usuário, 2026-11-18). Os demais, mesmo no Sistema ESO,
 * seguem com o "Nível do Risco" escrito no documento: a Vida Care, por exemplo, usa outra matriz
 * (Desprezível…Catastrófica; níveis Menor/Substancial/Crítico) e aplicar a nossa mudaria o nível do PGR.
 * O SGG não aceita Nível/Classificação junto com a Matriz: ele calcula o nível pelos pesos (doc: nivel_risco).
 */
import type { NivelPadraoConfig } from './config'
import type { Dados, Risco } from '../types'

export const MATRIZ_ECOSAFETY = 'ECOSAFETY (PADRÃO)'

/** Significados exatos cadastrados na matriz do SGG; a posição + 1 é o grau do PGR. */
export const PESOS_PROBABILIDADE = ['Rara', 'Pouco provável', 'Possível', 'Provável', 'Muito provável']
export const PESOS_SEVERIDADE = ['Leve', 'Baixo', 'Moderado', 'Alto', 'Extremo']

const chave = (s: string | null | undefined) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

/** Grafias do PGR (feminino/masculino) → grau. */
const GRAU_PROBABILIDADE: Record<string, number> = {
  rara: 1,
  raro: 1,
  'pouco provavel': 2,
  possivel: 3,
  provavel: 4,
  'muito provavel': 5,
}
const GRAU_SEVERIDADE: Record<string, number> = {
  leve: 1,
  baixa: 2,
  baixo: 2,
  moderada: 3,
  moderado: 3,
  alta: 4,
  alto: 4,
  extrema: 5,
  extremo: 5,
}

function peso(texto: string | null, n: number | null, graus: Record<string, number>, pesos: string[]) {
  const grau = texto ? graus[chave(texto)] : undefined
  if (!grau || (n != null && n !== grau)) return null
  return pesos[grau - 1]
}

export interface MatrizRisco {
  matriz: string
  probabilidade: string
  severidade: string
}

/** Pesos do risco na matriz ECOSAFETY, ou null quando o PGR não é da Ecosafety ou o risco está fora da escala. */
export function matrizDoRisco(d: Pick<Dados, 'emissor_ecosafety'>, r: Risco): MatrizRisco | null {
  if (!d.emissor_ecosafety) return null
  const probabilidade = peso(r.probabilidade, r.probabilidade_n, GRAU_PROBABILIDADE, PESOS_PROBABILIDADE)
  const severidade = peso(r.severidade, r.severidade_n, GRAU_SEVERIDADE, PESOS_SEVERIDADE)
  return probabilidade && severidade ? { matriz: MATRIZ_ECOSAFETY, probabilidade, severidade } : null
}

export interface ClassificacaoRisco {
  matriz: MatrizRisco | null
  nivel: string | null
  origem: 'pdf' | 'padrao' | 'vazio'
}

/**
 * Resolve como enviar o risco ao SGG (ou matriz + pesos, ou Nível do Risco — nunca ambos).
 * Prioriza sempre o que veio no PDF; só usa `nivelPadrao` quando o documento não trouxe gradação.
 */
export function resolverClassificacaoRisco(
  d: Pick<Dados, 'emissor_ecosafety'>,
  r: Risco,
  nivelPadrao?: NivelPadraoConfig,
): ClassificacaoRisco {
  const m = matrizDoRisco(d, r)
  if (m) return { matriz: m, nivel: null, origem: 'pdf' }

  const nivelPdf = r.nivel_risco?.trim()
  if (nivelPdf) return { matriz: null, nivel: nivelPdf, origem: 'pdf' }

  if (
    nivelPadrao?.modo === 'matriz' &&
    PESOS_PROBABILIDADE.includes(nivelPadrao.probabilidade) &&
    PESOS_SEVERIDADE.includes(nivelPadrao.severidade)
  ) {
    return {
      matriz: {
        matriz: MATRIZ_ECOSAFETY,
        probabilidade: nivelPadrao.probabilidade,
        severidade: nivelPadrao.severidade,
      },
      nivel: null,
      origem: 'padrao',
    }
  }

  const nivelCfg = nivelPadrao?.modo === 'nivel' ? nivelPadrao.nivel.trim() : ''
  if (nivelCfg) return { matriz: null, nivel: nivelCfg, origem: 'padrao' }

  return { matriz: null, nivel: null, origem: 'vazio' }
}
