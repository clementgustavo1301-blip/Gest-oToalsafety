import { useMemo, useState } from 'react'
import { useCadastro, useSggEstado } from '../api/queries'
import { SggErro } from '../api/sgg'
import { DataTable } from '../components/DataTable'
import { helper } from '../lib/tabela'
import { Inventario } from '../components/Inventario'
import { AcaoCadastro, Badge, Card, Carregando, ErroBox, ResultadoCel, Resumo } from '../components/ui'
import type { Config, NivelPadraoConfig } from '../lib/config'
import { planoAvaliacoes, type LinhaAvaliacao } from '../lib/plano'
import { baixarPlanilhaAvaliacao, planilhaAvaliacao } from '../lib/avaliacaoExcel'
import {
  MATRIZ_ECOSAFETY,
  matrizDoRisco,
  PESOS_PROBABILIDADE,
  PESOS_SEVERIDADE,
  resolverClassificacaoRisco,
} from '../lib/matriz'
import type { Dados } from '../types'

const h = helper<LinhaAvaliacao>()

export function EtapaAvaliacoes({
  dados,
  config,
  setConfig,
}: {
  dados: Dados
  config: Config
  setConfig: (f: (c: Config) => Config) => void
}) {
  const { setores, cargos, avaliacoes } = useSggEstado(dados)
  const cad = useCadastro('avaliacao_de_riscos')
  const [sel, setSel] = useState<LinhaAvaliacao[]>([])
  const comRisco = useMemo(
    () => (Array.isArray(dados?.cargos) ? dados.cargos : []).filter((c) => Array.isArray(c?.riscos) && c.riscos.length > 0),
    [dados],
  )
  const [funcao, setFuncao] = useState('')
  const cargoInv = comRisco.find((c) => c.cargo === funcao) ?? comRisco[0]
  const ambientesCargoInv = Array.isArray(cargoInv?.ambientes) ? cargoInv.ambientes : []
  const planilha = useMemo(
    () => planilhaAvaliacao(dados, config, setores.data, cargos.data),
    [dados, config, setores.data, cargos.data],
  )
  const nivelPadrao = config.nivelPadrao
  const setNivelPadrao = (parcial: Partial<NivelPadraoConfig>) =>
    setConfig((c) => ({ ...c, nivelPadrao: { ...c.nivelPadrao, ...parcial, v: 2 } }))
  const semNivelPdf = useMemo(
    () =>
      comRisco.reduce(
        (acc, c) => acc + c.riscos.filter((r) => !matrizDoRisco(dados, r)).length,
        0,
      ),
    [comRisco, dados],
  )
  const usaMatriz = useMemo(
    () =>
      comRisco.some((c) =>
        c.riscos.some((r) => resolverClassificacaoRisco(dados, r, nivelPadrao).matriz != null),
      ),
    [comRisco, dados, nivelPadrao],
  )
  const nivelExemplo = useMemo(
    () =>
      [
        ...new Set(
          comRisco
            .flatMap((c) => c.riscos.map((r) => resolverClassificacaoRisco(dados, r, nivelPadrao).nivel))
            .filter((x): x is string => Boolean(x)),
        ),
      ].join(', '),
    [comRisco, dados, nivelPadrao],
  )
  const linhas = useMemo(
    () => planoAvaliacoes(dados, config, setores.data ?? [], cargos.data ?? [], avaliacoes.data ?? []),
    [dados, config, setores.data, cargos.data, avaliacoes.data],
  )

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} titulo={i.row.original.motivo} /> }),
        h.accessor('setor', { header: 'Setor' }),
        h.accessor((r) => r.cargo.cargo, { id: 'cargo', header: 'Cargo' }),
        h.accessor((r) => (Array.isArray(r.cargo?.riscos) ? r.cargo.riscos.length : 0), { id: 'n', header: 'Riscos' }),
        h.accessor((r) => (Array.isArray(r.cargo?.riscos) ? r.cargo.riscos.map((x) => x.agente).filter(Boolean).join('; ') : ''), {
          id: 'agentes',
          header: 'Agentes',
          cell: (i) => <span className="texto-longo">{i.getValue()}</span>,
        }),
        h.accessor((r) => r.motivo ?? (r.existente ? `#${r.existente.id_avaliacao_de_riscos}` : ''), {
          id: 'obs',
          header: 'Obs.',
          cell: (i) => <span className={i.row.original.motivo ? 'aviso' : 'muted'}>{i.getValue()}</span>,
        }),
        h.display({ id: 'res', header: 'Resultado', cell: (i) => <ResultadoCel r={cad.resultados[i.row.original.key]} /> }),
      ]),
    [cad.resultados],
  )

  const pend = setores.isPending || cargos.isPending || avaliacoes.isPending
  const erroBase = setores.error ?? cargos.error
  const erroAvaliacoesS006 = avaliacoes.error instanceof SggErro && avaliacoes.error.codigo === 'S006'
  const erro = erroBase ?? avaliacoes.error

  return (
    <>
      <Card titulo="5. Inventário de riscos por função (PGR)">
        <p className="muted">
          Cada função vira <b>1 avaliação</b> no SGG com todos os riscos abaixo (setor = ambiente do PGR, exigido pela API).
          Mapeamento automático: datas do PGR ({dados.empresa.pgr_inicio} → {dados.empresa.pgr_validade}), nível e exposição com
          os nomes do PGR (usa sempre a matriz {MATRIZ_ECOSAFETY}), tipo Qualitativa (medição do Ruído vai em
          observações).
        </p>
        <div className="linha-campos">
          <label className="campo">
            Função
            <select value={cargoInv?.cargo ?? ''} onChange={(e) => setFuncao(e.target.value)}>
              {comRisco.map((c) => (
                <option key={c.cargo} value={c.cargo}>
                  {c.cargo} ({c.riscos.length} riscos)
                </option>
              ))}
            </select>
          </label>
          {cargoInv && (
            <span className="muted">
              {cargoInv.ghe && `${cargoInv.ghe} · `}CBO {cargoInv.cbo || 'não informado'} · setor principal {cargoInv.ambiente_principal || '—'}
              {ambientesCargoInv.length > 1 && ` · também: ${ambientesCargoInv.filter((a) => a !== cargoInv.ambiente_principal).join(', ')}`}
            </span>
          )}
        </div>
        {cargoInv && <Inventario cargo={cargoInv} config={config} dados={dados} />}
      </Card>
      {semNivelPdf > 0 && (
        <Card titulo="Nível do Risco (obrigatório no SGG)">
          <p className="muted">
            Este documento tem{' '}
            <b>
              {semNivelPdf} risco{semNivelPdf > 1 ? 's' : ''}
            </b>{' '}
            sem Nível do Risco nem Probabilidade/Severidade no PDF. O SGG exige preencher <b>um dos dois</b> (nunca ambos)
            tanto na planilha Excel quanto no envio pela API.
          </p>
          <label className="check">
            <input
              type="radio"
              name="nivel-padrao-modo"
              checked={nivelPadrao.modo === 'matriz'}
              onChange={() => setNivelPadrao({ modo: 'matriz' })}
            />
            Usar Matriz {MATRIZ_ECOSAFETY}
          </label>
          {nivelPadrao.modo === 'matriz' && (
            <div className="linha-campos">
              <label className="campo">
                Probabilidade (Critério 1)
                <select
                  value={nivelPadrao.probabilidade}
                  onChange={(e) => setNivelPadrao({ probabilidade: e.target.value })}
                >
                  {PESOS_PROBABILIDADE.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="campo">
                Severidade (Critério 2)
                <select
                  value={nivelPadrao.severidade}
                  onChange={(e) => setNivelPadrao({ severidade: e.target.value })}
                >
                  {PESOS_SEVERIDADE.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <label className="check">
            <input
              type="radio"
              name="nivel-padrao-modo"
              checked={nivelPadrao.modo === 'nivel'}
              onChange={() => setNivelPadrao({ modo: 'nivel' })}
            />
            Informar Nível do Risco (texto cadastrado no SGG)
          </label>
          {nivelPadrao.modo === 'nivel' && (
            <div className="linha-campos">
              <label className="campo">
                Nível do Risco
                <input
                  className="inp"
                  placeholder="Ex.: Tolerável, Baixo, Moderado, Não aplicável"
                  value={nivelPadrao.nivel}
                  onChange={(e) => setNivelPadrao({ nivel: e.target.value })}
                />
              </label>
              <span className="muted pequeno">
                Use o nome exato cadastrado em SGG › Segurança › Configurações › Nível/Gravidade.
              </span>
            </div>
          )}
          <label className="check">
            <input
              type="radio"
              name="nivel-padrao-modo"
              checked={nivelPadrao.modo === 'documento'}
              onChange={() => setNivelPadrao({ modo: 'documento' })}
            />
            Manter em branco (preencher manualmente na planilha)
          </label>
          <div className="alerta">
            {nivelPadrao.modo === 'matriz' ? (
              <span className="ok">
                Os {semNivelPdf} risco{semNivelPdf > 1 ? 's' : ''} sem gradação no PDF vão com{' '}
                <b>{MATRIZ_ECOSAFETY}</b> ({nivelPadrao.probabilidade} × {nivelPadrao.severidade}).
              </span>
            ) : nivelPadrao.modo === 'nivel' && nivelPadrao.nivel.trim() ? (
              <span className="ok">
                Os {semNivelPdf} risco{semNivelPdf > 1 ? 's' : ''} sem gradação no PDF vão com Nível do Risco{' '}
                <b>{nivelPadrao.nivel.trim()}</b>.
              </span>
            ) : (
              <span className="aviso">
                Ainda em branco: preencha acima ou informe manualmente na planilha antes de importar no SGG.
              </span>
            )}
          </div>
        </Card>
      )}
      <Card titulo="Planilha para importar no SGG (Excel)">
        <p className="muted">
          Gera o arquivo no formato do <code>exposicoes_modelo_importacao.xlsx</code> (abas Avaliação, Quantitativa, EPI(s),
          EPC(s), Medidas de Controle, CA(s), Dados Adicionais). Uma avaliação por setor × função; uma linha por risco.
          Importe em <i>SGG › Segurança › Exposição da Empresa - Avaliação de Riscos › Importar de EXCEL</i>, com a empresa{' '}
          <b>#{dados.empresa.id_sgg ?? '—'}</b> e "A primeira linha do arquivo contém os cabeçalhos" marcado.
        </p>
        {usaMatriz ? (
          <div className="alerta alerta-aviso">
            <div>
              <b>Matriz de Risco:</b> {MATRIZ_ECOSAFETY}
            </div>
            <div>
              <b>Peso Critério 1 (Nível):</b> {PESOS_PROBABILIDADE.join(', ')}
            </div>
            <div>
              <b>Peso Critério 2 (Nível):</b> {PESOS_SEVERIDADE.join(', ')}
            </div>
          </div>
        ) : (
          <div className="alerta alerta-aviso">
            <b>Antes de importar:</b> os agentes precisam existir no catálogo do SGG (etapa 4 → <code>modelo_riscos.xls</code>),
            os setores e cargos no SGG com vínculo (etapas 2 e 3) e os níveis de risco
            {nivelExemplo ? ` (ex.: ${nivelExemplo})` : ''} cadastrados em Segurança › Configurações.
          </div>
        )}
        {planilha.avisos.length > 0 && (
          <details className="avisos-leitura" open>
            <summary>
              ⚠ {planilha.avisos.length} aviso{planilha.avisos.length > 1 ? 's' : ''}
            </summary>
            <ul>
              {planilha.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="acao">
          <button
            className="btn btn-primary"
            disabled={!planilha.linhas.length}
            onClick={() =>
              baixarPlanilhaAvaliacao(
                `exposicoes_importacao_${String(dados.empresa?.id_sgg ?? dados.empresa?.cnpj ?? '').replace(/\D+/g, '')}.xlsx`,
                planilha,
              )
            }
          >
            Baixar planilha de avaliação (.xlsx)
          </button>
          <span className="muted pequeno">
            {planilha.avaliacoes} avaliações · {planilha.linhas.length} riscos
          </span>
        </div>
      </Card>

      <Card titulo="Envio para o SGG (API)" extra={!pend && !erro ? <Resumo itens={linhas} /> : undefined}>
        {pend ? (
          <Carregando texto="Consultando avaliações no SGG…" />
        ) : !erroBase && erroAvaliacoesS006 ? (
          <div className="alerta alerta-aviso">
            <div>
              <b>Acesso restrito pela API do SGG (S006):</b> a chave configurada em <code>SGG_API_KEY</code> ainda não
              possui permissão de <b>Avaliação de Riscos</b> no SGG. Isso não impede seu trabalho: use o botão{' '}
              <b>Baixar planilha de avaliação (.xlsx)</b> no card acima para importar em{' '}
              <i>SGG › Segurança › Exposição da Empresa - Avaliação de Riscos › Importar de EXCEL</i>, ou peça ao
              administrador do SGG para liberar o módulo para o usuário da chave.
            </div>
            <div className="acao">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={avaliacoes.isFetching}
                onClick={() => avaliacoes.refetch()}
              >
                {avaliacoes.isFetching ? 'Testando permissão…' : 'Testar permissão novamente'}
              </button>
            </div>
          </div>
        ) : erro ? (
          <>
            <ErroBox erro={erro} />
            {erro instanceof SggErro && erro.codigo === 'S006' && (
              <p className="aviso-box">
                Envio direto bloqueado: a chave da API não tem permissão de <b>Avaliação de Riscos</b> no SGG. Use a{' '}
                <b>planilha de importação</b> acima, ou libere a permissão para o usuário da chave.
              </p>
            )}
          </>
        ) : (
          <>
            <DataTable
              data={linhas}
            ocultar={Object.keys(cad.resultados).length ? [] : ['res']}
              columns={colunas}
              getRowId={(r) => r.key}
              podeSelecionar={(r) => r.status === 'falta'}
              onSelecao={setSel}
            />
            <AcaoCadastro
              disponiveis={linhas.filter((l) => l.status === 'falta').length}
              selecionados={sel}
              recurso="avaliacao_de_riscos"
              executando={cad.isPending}
              onConfirmar={(i) => cad.mutate(i)}
            />
          </>
        )}
      </Card>
    </>
  )
}
