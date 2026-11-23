import { useMemo, useState } from 'react'
import { useCadastro, useSggEstado } from '../api/queries'
import { DataTable } from '../components/DataTable'
import { helper } from '../lib/tabela'
import { Inventario } from '../components/Inventario'
import { AcaoCadastro, Badge, Card, Carregando, ErroBox, ResultadoCel, Resumo } from '../components/ui'
import type { Config } from '../lib/config'
import { planoAvaliacoes, type LinhaAvaliacao } from '../lib/plano'
import { baixarPlanilhaAvaliacao, planilhaAvaliacao } from '../lib/avaliacaoExcel'
import { MATRIZ_ECOSAFETY, PESOS_PROBABILIDADE, PESOS_SEVERIDADE } from '../lib/matriz'
import type { Dados } from '../types'

const h = helper<LinhaAvaliacao>()

export function EtapaAvaliacoes({ dados, config }: { dados: Dados; config: Config }) {
  const { setores, cargos, avaliacoes } = useSggEstado(dados)
  const cad = useCadastro('avaliacao_de_riscos')
  const [sel, setSel] = useState<LinhaAvaliacao[]>([])
  const comRisco = useMemo(() => dados.cargos.filter((c) => c.riscos.length), [dados])
  const [funcao, setFuncao] = useState('')
  const cargoInv = comRisco.find((c) => c.cargo === funcao) ?? comRisco[0]
  const planilha = useMemo(
    () => planilhaAvaliacao(dados, config, setores.data, cargos.data),
    [dados, config, setores.data, cargos.data],
  )
  const nivelExemplo = [...new Set(dados.cargos.flatMap((c) => c.riscos.map((r) => r.nivel_risco)).filter(Boolean))].join(', ')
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
        h.accessor((r) => r.cargo.riscos.length, { id: 'n', header: 'Riscos' }),
        h.accessor((r) => r.cargo.riscos.map((x) => x.agente).join('; '), {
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
  const erro = setores.error ?? cargos.error ?? avaliacoes.error

  return (
    <>
      <Card titulo="5. Inventário de riscos por função (PGR)">
        <p className="muted">
          Cada função vira <b>1 avaliação</b> no SGG com todos os riscos abaixo (setor = ambiente do PGR, exigido pela API).
          Mapeamento automático: datas do PGR ({dados.empresa.pgr_inicio} → {dados.empresa.pgr_validade}), nível e exposição com
          os nomes do PGR (PGR emitido pela Ecosafety usa a matriz {MATRIZ_ECOSAFETY}), tipo Qualitativa (medição do Ruído vai em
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
              {cargoInv.ghe && `${cargoInv.ghe} · `}CBO {cargoInv.cbo || 'não informado'} · setor principal {cargoInv.ambiente_principal}
              {cargoInv.ambientes.length > 1 && ` · também: ${cargoInv.ambientes.filter((a) => a !== cargoInv.ambiente_principal).join(', ')}`}
            </span>
          )}
        </div>
        {cargoInv && <Inventario cargo={cargoInv} config={config} dados={dados} />}
      </Card>
      <Card titulo="Planilha para importar no SGG (Excel)">
        <p className="muted">
          Gera o arquivo no formato do <code>exposicoes_modelo_importacao.xlsx</code> (abas Avaliação, Quantitativa, EPI(s),
          EPC(s), Medidas de Controle, CA(s), Dados Adicionais). Uma avaliação por setor × função; uma linha por risco.
          Importe em <i>SGG › Segurança › Exposição da Empresa - Avaliação de Riscos › Importar de EXCEL</i>, com a empresa{' '}
          <b>#{dados.empresa.id_sgg ?? '—'}</b> e "A primeira linha do arquivo contém os cabeçalhos" marcado.
        </p>
        {dados.emissor_ecosafety ? (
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
            os setores e cargos no SGG com vínculo (etapas 2 e 3) e os níveis de risco (ex.: {nivelExemplo}) cadastrados em
            Segurança › Configurações.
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
                `exposicoes_importacao_${(dados.empresa.id_sgg ?? dados.empresa.cnpj).replace(/\D+/g, '')}.xlsx`,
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
        ) : erro ? (
          <>
            <ErroBox erro={erro} />
            <p className="aviso-box">
              Envio direto bloqueado: a chave da API não tem permissão de <b>Avaliação de Riscos</b> no SGG. Use a{' '}
              <b>planilha de importação</b> acima, ou libere a permissão para o usuário da chave.
            </p>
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
