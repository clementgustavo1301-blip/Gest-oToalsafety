import { useMemo, useState } from 'react'
import { DataTable } from '../components/DataTable'
import { helper } from '../lib/tabela'
import { Card } from '../components/ui'
import type { Config, TipoExame } from '../lib/config'
import { examesDistintos } from '../lib/plano'
import { baixarCsv } from '../lib/csv'
import { agentesParaExportar, baixarXls, CAB_EXAMES, CAB_RISCOS, linhaExame, linhaRisco, linhaRiscoPgr, textosAgente, tipoDoExame, TIPOS_EXAME, type AgenteExport } from '../lib/exportar'
import type { Dados } from '../types'

type ExameD = ReturnType<typeof examesDistintos>[number]
const he = helper<ExameD>()

const chaveA = (a: AgenteExport) => `${a.tipo}|${a.agente}`

/** grupos de colunas do modelo_riscos.xls (índices em CAB_RISCOS) */
const GRUPOS_MODELO: { titulo: string; cols: number[]; largo?: boolean }[] = [
  { titulo: 'Identificação', cols: [0, 1, 2, 3, 4, 5] },
  { titulo: 'Limites', cols: [6, 7, 8, 9] },
  { titulo: 'Textos', cols: [12, 11, 10, 36, 37, 13, 14, 15], largo: true },
  { titulo: 'Onde aparece (Sim/Não)', cols: [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35] },
]

const opcoesColuna = (col: string): string[] | null =>
  col === 'Tipo'
    ? ['Físico', 'Químico', 'Biológico', 'Ergonômico', 'Acidentes', 'Não especificado']
    : col === 'Classificação'
      ? ['Qualitativo', 'Quantitativo LT e NA', 'Quantitativo Faixa de conforto', 'Quantitativo Mínimo e Máximo']
      : /Sim\s*(\||ou)\s*Não/.test(col)
        ? ['Sim', 'Não']
        : null

/** rótulo curto: tira o "(Sim|Não)" e explica as colunas de texto */
const rotuloColuna = (col: string) =>
  ({ Riscos: 'Riscos (possíveis danos à saúde)', Sugestão: 'Sugestão (medidas de controle)', Descrição: 'Descrição (perigos, fontes e circunstâncias)' })[
    col
  ] ?? col.replace(/\s*\(?(Sim\s*(\||ou)\s*Não)\)?\s*/g, '').replace(/\s*\?\s*$/, '?').trim()

export function EtapaCatalogos({
  parte,
  dados,
  config,
  setConfig,
}: {
  /** riscos = modelo_riscos.xls (etapa 4); exames = modelo_exames_complementares.xls (etapa 6) */
  parte: 'riscos' | 'exames'
  dados: Dados
  config: Config
  setConfig: (f: (c: Config) => Config) => void
}) {
  const exames = useMemo(() => examesDistintos(dados), [dados])

  const [selR, setSelR] = useState<Set<string>>(new Set())
  const [selE, setSelE] = useState<ExameD[]>([])
  const paraExportar = useMemo(() => agentesParaExportar(dados), [dados])

  const exportarRiscos = () => {
    const alvo = selR.size ? paraExportar.filter((a) => selR.has(chaveA(a))) : paraExportar
    baixarXls('modelo_riscos.xls', CAB_RISCOS, alvo.map((a) => linhaRisco(a, config)))
  }

  /** ajuste de uma coluna do modelo; a coluna Agente também vale para o nome usado na avaliação */
  const setColuna = (agente: string, col: string, v: string) =>
    setConfig((c) => ({
      ...c,
      modeloAgente: { ...c.modeloAgente, [agente]: { ...c.modeloAgente[agente], [col]: v } },
      ...(col === 'Agente' ? { mapAgente: { ...c.mapAgente, [agente]: v.trim() === agente ? '' : v } } : {}),
      ...(col === 'Código esocial' ? { esocialAgente: { ...c.esocialAgente, [agente]: v } } : {}),
    }))
  const limparAjustes = (agente: string) =>
    setConfig((c) => {
      const m = { ...c.modeloAgente }
      delete m[agente]
      const t = { ...c.textoAgente }
      delete t[agente]
      return { ...c, modeloAgente: m, textoAgente: t, mapAgente: { ...c.mapAgente, [agente]: '' }, esocialAgente: { ...c.esocialAgente, [agente]: '' } }
    })
  const exportarExames = () => {
    const alvo = selE.length ? selE : exames
    baixarXls('modelo_exames_complementares.xls', CAB_EXAMES, alvo.map((e) => linhaExame(e, config)))
  }

  const setTipoExame = (exame: string, tipo: TipoExame) =>
    setConfig((c) => ({ ...c, tipoExame: { ...c.tipoExame, [exame]: tipo } }))

  const setMap = (campo: 'mapAgente' | 'mapExame' | 'esocialAgente', k: string, v: string) =>
    setConfig((c) => ({ ...c, [campo]: { ...c[campo], [k]: v } }))

  const colE = useMemo(
    () =>
      he.columns([
        he.accessor('exame', { header: 'Exame (PCMSO)' }),
        he.accessor((e) => tipoDoExame(e.exame, config), {
          id: 'tipo',
          header: 'Tipo',
          cell: (i) => (
            <select
              className="inp"
              style={{ minWidth: 140 }}
              aria-label={`Tipo do exame ${i.row.original.exame}`}
              value={i.getValue()}
              onChange={(e) => setTipoExame(i.row.original.exame, e.target.value as TipoExame)}
            >
              {TIPOS_EXAME.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          ),
        }),
        he.accessor('codigo_esocial', { header: 'eSocial' }),
        he.accessor('cargos', { header: 'Cargos' }),
        he.display({
          id: 'sgg',
          header: 'Exame no SGG (nome, código, TUSS, CBHPM ou "Clínico")',
          cell: (i) => (
            <input
              className="inp"
              placeholder={i.row.original.exame}
              value={config.mapExame[i.row.original.exame] ?? ''}
              onChange={(e) => setMap('mapExame', i.row.original.exame, e.target.value)}
            />
          ),
        }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.mapExame, config.tipoExame],
  )


  return (
    <>
      {parte === 'riscos' && (
      <Card titulo="4. Riscos — modelo_riscos.xls">
        <p className="aviso-box">
          Cada agente é uma linha do <code>modelo_riscos.xls</code> (catálogo <i>Segurança › Configurações › Exposição -
          Agente › Importar Excel</i>). A API do SGG <b>não tem</b> endpoint para agentes. Os valores vêm do PGR; abra o agente
          para conferir/editar as 38 colunas (campo vazio = valor do PGR). Agente inexistente no SGG faz a avaliação falhar
          (D40027).
        </p>
        <div className="tabela-topo">
          <label className="check">
            <input
              type="checkbox"
              checked={selR.size === paraExportar.length}
              ref={(el) => {
                if (el) el.indeterminate = selR.size > 0 && selR.size < paraExportar.length
              }}
              onChange={(e) => setSelR(e.target.checked ? new Set(paraExportar.map(chaveA)) : new Set())}
            />
            Marcar todos
          </label>
          <span className="muted pequeno">
            {paraExportar.length} agentes · {selR.size} marcado{selR.size === 1 ? '' : 's'} (sem marcar = exporta todos)
          </span>
        </div>
        <div className="riscos-agentes">
          {paraExportar.map((a) => {
            const k = chaveA(a)
            const linha = linhaRisco(a, config)
            const doPgr = linhaRiscoPgr(a, config)
            const aj = config.modeloAgente[a.agente] ?? {}
            const nEditadas = Object.values(aj).filter((v) => v?.trim()).length
            const t = textosAgente(a, config)
            return (
              <details key={k} className="risco-agente">
                <summary>
                  <input
                    type="checkbox"
                    aria-label={`Exportar ${a.agente}`}
                    checked={selR.has(k)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      setSelR((s) => {
                        const n = new Set(s)
                        if (e.target.checked) n.add(k)
                        else n.delete(k)
                        return n
                      })
                    }
                  />
                  <span className="badge badge-existe">{String(linha[2])}</span> <b>{String(linha[1])}</b>
                  {nEditadas > 0 && <span className="tag-formato">{nEditadas} ajuste{nEditadas > 1 ? 's' : ''}</span>}
                  <span className="muted pequeno">
                    {' '}
                    — {String(linha[12]).slice(0, 100)}
                    {String(linha[12]).length > 100 ? '…' : ''}
                  </span>
                </summary>
                {GRUPOS_MODELO.map((g) => (
                  <fieldset key={g.titulo} className="grupo-modelo">
                    <legend>{g.titulo}</legend>
                    <div className={g.largo ? 'campos-modelo largo' : 'campos-modelo'}>
                      {g.cols.map((i) => {
                        const col = CAB_RISCOS[i]
                        const valor = aj[col] ?? String(doPgr[i] ?? '')
                        const variacoes = col === 'Riscos' ? t.variacoes.riscos : col === 'Sugestão' ? t.variacoes.sugestao : col === 'Descrição' ? t.variacoes.descricao : 0
                        return (
                          <label key={col} className="campo">
                            <span>
                              {rotuloColuna(col)}
                              {variacoes > 1 && <span className="muted pequeno"> · {variacoes} versões no PGR</span>}
                            </span>
                            {i === 0 ? (
                              <input className="inp" value="gerado pelo SGG" readOnly />
                            ) : opcoesColuna(col) ? (
                              <select className="inp" value={valor} onChange={(e) => setColuna(a.agente, col, e.target.value)}>
                                {!opcoesColuna(col)!.includes(valor) && <option value={valor}>{valor || '—'}</option>}
                                {opcoesColuna(col)!.map((o) => (
                                  <option key={o} value={o}>
                                    {o}
                                  </option>
                                ))}
                              </select>
                            ) : g.largo ? (
                              <textarea className="inp" rows={2} value={valor} onChange={(e) => setColuna(a.agente, col, e.target.value)} />
                            ) : (
                              <input className="inp" value={valor} onChange={(e) => setColuna(a.agente, col, e.target.value)} />
                            )}
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>
                ))}
                {nEditadas > 0 && (
                  <button type="button" className="btn btn-ghost btn-pequeno" onClick={() => limparAjustes(a.agente)}>
                    Voltar tudo ao PGR
                  </button>
                )}
              </details>
            )
          })}
        </div>
        <div className="acao">
          <button className="btn btn-primary" onClick={exportarRiscos}>
            Baixar modelo_riscos.xls ({selR.size || paraExportar.length})
          </button>
        </div>
      </Card>

      )}
      {parte === 'exames' && (
      <Card titulo="6. Exames complementares — modelo_exames_complementares.xls">
        <p className="aviso-box">
          Sem endpoint de cadastro de exames. Confira os nomes no SGG (Medicina). “Avaliação Clínica Ocupacional” = <code>Clínico</code>.
          Exame inexistente faz a recomendação falhar (D29009).
        </p>
        <DataTable
          data={exames}
          columns={colE}
          getRowId={(r) => r.exame}
          podeSelecionar={() => true}
          onSelecao={setSelE}
        />
        <p className="dica">Marque só os exames que não existem no SGG (sem marcar = exporta todos). O tipo vem sugerido pelo nome; troque na coluna Tipo se precisar.</p>
        <div className="acao">
          <button className="btn btn-primary" onClick={exportarExames}>
            Baixar modelo_exames_complementares.xls ({selE.length || exames.length})
          </button>
          <button
            className="btn btn-ghost"
            onClick={() =>
              baixarCsv('exames_pcmso.csv', [['Nome', 'Código eSocial'], ...exames.map((e) => [e.exame, e.codigo_esocial])])
            }
          >
            Baixar lista (CSV)
          </button>
        </div>
      </Card>
      )}
    </>
  )
}
