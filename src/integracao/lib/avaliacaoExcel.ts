/**
 * Planilha de importação da Avaliação de Riscos do SGG (Segurança › Exposição da Empresa - Avaliação de Riscos
 * da Empresa › Importar de EXCEL). Modelo: exposicoes_modelo_importacao.xlsx (raiz do projeto).
 *
 * Aba "Avaliação": uma linha por risco (setor × cargos × agente). As demais abas ligam-se pela coluna
 * "LINHA DA AVALIAÇÃO" (nº da linha na aba Avaliação) e vão só com o cabeçalho: o PGR não traz instrumento,
 * EPC, CA, e os nomes de EPI/medidas teriam de existir nos cadastros do SGG.
 * Alternativa à API (POST /avaliacao_de_riscos/), que está sem permissão (S006) para a chave.
 */
import { utils, writeFile } from 'xlsx'
import { mapear, type Config } from './config'
import { acharCargo, isoDe, norm, setoresDoCargo, setoresSgg } from './plano'
import type { Dados, Risco, SggCargo, SggSetor } from '../types'
import { tempoExposicao } from './exposicao'
import { MATRIZ_ECOSAFETY, resolverClassificacaoRisco } from './matriz'
export { TEMPOS_EXPOSICAO, tempoExposicao } from './exposicao'

export const ABAS_AVALIACAO: Record<string, string[]> = {
  'Avaliação': [
    'Setor*', 'Data*', 'Data Validade*', 'Cargos ou Função (Separados por |)*', 'Risco-Agente*', 'Matriz de Risco',
    'Nível do Risco', 'Classificação do Risco', 'Fontes Geradoras (Separados por |)', 'Tipo (Quant. ou Quali.)',
    'Meios de propagação/Trajetória (Separados por |)', 'Situação da Avaliação', '[Tempo de Exposição] Tipo',
    '[Tempo de Exposição] Detalhes', '[Dados adicionais] Descrição', '[Dados adicionais] Sugestões',
    '[Dados adicionais] Riscos', '[Dados adicionais] Observações Complementares', '[Previdenciário] GFIP',
    '[Previdenciário] FAE', '[Previdenciário] Insalubridade', '[Previdenciário] Periculosidade',
    '[Previdenciário] Aposentadoria Especial', 'Perigo(s)', 'Atividade(s)/Processo(s)', 'Peso Critério 1 (Nível)',
    'Peso Critério 2 (Nível)', 'Peso Critério 3 (Nível)', 'Peso Critério 4 (Nível)', 'Peso Critério 5 (Nível)',
    'Peso Critério 1 (Classificação)', 'Peso Critério 2 (Classificação)', 'Peso Critério 3 (Classificação)',
    'Peso Critério 4 (Classificação)', 'Peso Critério 5 (Classificação)', 'Eficacia de EPI', 'Eficacia de EPC',
  ],
  Quantitativa: [
    'LINHA DA AVALIAÇÃO*', 'Fonte Geradora', 'Nome do Instrumento', 'Marca do Instrumento', 'Modelo do Instrumento',
    'Técnica Utilizada', 'Unidade de Medida', 'Nivel de Ação', 'Limite de Tolerância', 'Intensidade/Concentração',
    '[Tempo de Exposição] Tipo', '[Tempo de Exposição] Detalhes',
  ],
  'EPI(s)': ['LINHA DA AVALIAÇÃO*', 'Recomendado(s)', 'Utilizado(s)'],
  'EPC(s)': ['LINHA DA AVALIAÇÃO*', 'Recomendado(s)', 'Utilizado(s)'],
  'Medidas de Controle': ['LINHA DA AVALIAÇÃO*', 'Recomendada(s)', 'Utilizada(s)'],
  'CA(s)': ['LINHA DA AVALIAÇÃO*', 'Utilizado(s) [Código]'],
  'Dados Adicionais': ['LINHA DA AVALIAÇÃO*', 'Ação(ões)'],
}

function observacoes(r: Risco): string {
  return [
    r.metodologia && `Metodologia: ${r.metodologia}`,
    r.tolerancia && `Tolerância: ${r.tolerancia}`,
    r.encontrado && `Encontrado: ${r.encontrado}`,
    r.probabilidade && `Probabilidade: ${r.probabilidade}${r.probabilidade_n != null && !String(r.probabilidade).includes(String(r.probabilidade_n)) ? ` (${r.probabilidade_n})` : ''}`,
    r.severidade && `Severidade: ${r.severidade}${r.severidade_n != null && !String(r.severidade).includes(String(r.severidade_n)) ? ` (${r.severidade_n})` : ''}`,
    r.estimativa && `Estimativa: ${r.estimativa}`,
    r.observacoes,
  ]
    .filter(Boolean)
    .join(' | ')
}

const data = (br: string | undefined) => {
  const iso = isoDe(typeof br === 'string' ? br : undefined)
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export interface PlanilhaAvaliacao {
  linhas: (string | number | Date)[][]
  avisos: string[]
  avaliacoes: number
}

/** Monta a aba "Avaliação": uma avaliação por setor × função (cargo), uma linha por risco. */
/** setores/cargos = dados do SGG; undefined = ainda não consultado (não confere existência) */
export function planilhaAvaliacao(d: Dados, cfg: Config, setores?: SggSetor[], cargos?: SggCargo[]): PlanilhaAvaliacao {
  const linhas: (string | number | Date)[][] = []
  const avisos = new Set<string>()
  let avaliacoes = 0
  let semMatriz = 0
  let semNivel = 0
  const niveisSemMatriz = new Set<string>()
  const ini = data(d?.empresa?.pgr_inicio)
  const fim = data(d?.empresa?.pgr_validade)
  if (!ini || !fim) avisos.add('Datas do PGR não encontradas — preencha Data/Data Validade na planilha.')
  for (const c of Array.isArray(d?.cargos) ? d.cargos : []) {
    if (!Array.isArray(c?.riscos) || !c.riscos.length) continue
    const sggCargo = cargos ? acharCargo(cargos, c) : undefined
    for (const s of setoresDoCargo(c, cfg)) {
      const sggSetor = setores?.find((x) => norm(x.setor) === norm(s))
      if (setores && !sggSetor) avisos.add(`Setor "${s}" não existe no SGG (etapa 2).`)
      if (cargos && !sggCargo) avisos.add(`Cargo "${c.cargo}" não existe no SGG (etapa 3).`)
      else if (sggCargo && sggSetor && !setoresSgg(sggCargo).includes(norm(s)))
        avisos.add(`Cargo "${sggCargo.cargo}" não está vinculado ao setor "${s}" no SGG (etapa 3).`)
      avaliacoes++
      for (const r of c.riscos) {
        const tempo = tempoExposicao(r.exposicao)
        if (tempo === null) avisos.add(`Exposição "${r.exposicao}" sem correspondência na lista do SGG — ficou em branco.`)
        const cls = resolverClassificacaoRisco(d, r, cfg.nivelPadrao)
        const m = cls.matriz
        if (cls.origem === 'vazio') {
          semNivel++
        } else if (!m && cls.nivel) {
          semMatriz++
          niveisSemMatriz.add(cls.nivel)
        }
        linhas.push([
          sggSetor?.setor ?? s,
          ini,
          fim,
          sggCargo?.cargo ?? c.cargo,
          mapear(cfg.mapAgente, r.agente),
          m?.matriz ?? '',
          m ? '' : (cls.nivel ?? ''), // com matriz o SGG calcula o nível
          '', // Classificação do Risco
          '', // Fontes Geradoras
          'Qualitativa', // PGR sem instrumento/marca/modelo; medição vai nas observações
          '', // Meios de propagação
          '', // Situação da Avaliação
          tempo ?? '',
          '', // Tempo de exposição - detalhes
          r.perigos ?? '',
          r.medidas ?? '',
          r.danos ?? '',
          observacoes(r),
          '', '', '', '', '', // Previdenciário
          r.perigos ?? '',
          '', // Atividade(s)/Processo(s)
          m?.probabilidade ?? '', // Peso Critério 1 (Nível)
          m?.severidade ?? '', // Peso Critério 2 (Nível)
          '', '', '', // Peso Critério 3 a 5 (Nível)
          '', '', '', '', '', // Peso Critério 1 a 5 (Classificação)
          '', '', // eficácia EPI/EPC
        ])
      }
    }
  }
  if (d.emissor_ecosafety === undefined && d.formato === 'Sistema ESO')
    avisos.add(`PDFs lidos antes da regra da matriz: limpe e importe de novo para aplicar a ${MATRIZ_ECOSAFETY} se o PGR for da Ecosafety.`)
  if (semNivel)
    avisos.add(
      `${semNivel} risco${semNivel > 1 ? 's' : ''} sem Nível do Risco nem Matriz de Risco — o SGG exige preencher um dos dois. Defina o padrão no card "Nível do Risco (obrigatório no SGG)" acima antes de baixar a planilha.`,
    )
  if (semMatriz)
    avisos.add(
      `${semMatriz} risco${semMatriz > 1 ? 's' : ''} sem a matriz ${MATRIZ_ECOSAFETY} (${d.emissor_ecosafety ? 'fora da escala da matriz' : d.emissor_ecosafety === undefined && d.formato === 'Sistema ESO' ? 'emissor ainda não verificado' : 'PGR não emitido pela Ecosafety'}). Vai o Nível do Risco (${[...niveisSemMatriz].join(', ')}), que precisa existir no SGG.`,
    )
  return { linhas, avisos: [...avisos], avaliacoes }
}

/** Gera o .xlsx com as 7 abas do modelo (só a "Avaliação" preenchida). */
export function baixarPlanilhaAvaliacao(nome: string, p: PlanilhaAvaliacao) {
  const wb = utils.book_new()
  for (const [aba, cab] of Object.entries(ABAS_AVALIACAO)) {
    const linhas = aba === 'Avaliação' ? p.linhas : []
    const ws = utils.aoa_to_sheet([cab, ...linhas], { dateNF: 'dd/mm/yyyy' })
    ws['!cols'] = cab.map((h, i) => ({
      wch: Math.min(50, Math.max(h.length, ...linhas.map((l) => (l[i] instanceof Date ? 10 : String(l[i] ?? '').length))) + 2),
    }))
    utils.book_append_sheet(wb, ws, aba)
  }
  writeFile(wb, nome, { bookType: 'xlsx', cellStyles: true })
}
