import { useMemo, useState } from 'react'
import { useCadastro, useSggEstado } from '../api/queries'
import { DataTable } from '../components/DataTable'
import { helper } from '../lib/tabela'
import { AcaoCadastro, Badge, Card, Carregando, ErroBox, ResultadoCel, Resumo } from '../components/ui'
import type { Config } from '../lib/config'
import { planoCargos, type LinhaCargo } from '../lib/plano'
import type { Dados } from '../types'

const h = helper<LinhaCargo>()
type LinhaVinculo = NonNullable<LinhaCargo['vinculo']> & { linha: LinhaCargo }
const hv = helper<LinhaVinculo>()

export function EtapaCargos({ dados, config }: { dados: Dados; config: Config }) {
  const { setores, cargos } = useSggEstado(dados)
  const cad = useCadastro('cargo')
  const vin = useCadastro('cargo', 'PUT')
  const [sel, setSel] = useState<LinhaCargo[]>([])
  const [selV, setSelV] = useState<LinhaVinculo[]>([])
  const linhas = useMemo(
    () => planoCargos(dados, config, setores.data ?? [], cargos.data ?? []),
    [dados, config, setores.data, cargos.data],
  )

  const vinculos = useMemo(
    () => linhas.flatMap((l) => (l.vinculo ? [{ ...l.vinculo, linha: l }] : [])),
    [linhas],
  )

  const colV = useMemo(
    () =>
      hv.columns([
        hv.accessor((r) => (r.linha.sgg ? `${r.linha.sgg.id_cargo} · ${r.linha.sgg.cargo}` : ''), { id: 'cargo', header: 'Cargo no SGG' }),
        hv.accessor((r) => r.linha.sgg?.setor || '—', { id: 'atual', header: 'Setor(es) atuais' }),
        hv.accessor((r) => r.novos.join(', '), { id: 'novos', header: 'Vincular a' }),
        hv.accessor((r) => String(r.payload.id_setor), { id: 'ids', header: 'id_setor enviado' }),
        hv.display({ id: 'res', header: 'Resultado', cell: (i) => <ResultadoCel r={vin.resultados[i.row.original.key]} /> }),
      ]),
    [vin.resultados],
  )

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} titulo={i.row.original.motivo} /> }),
        h.accessor((r) => r.cargo.cargo, { id: 'cargo', header: 'Cargo (PGR)' }),
        h.accessor((r) => r.cargo.cbo, { id: 'cbo', header: 'CBO' }),
        h.accessor((r) => r.setoresAlvo.join(', '), { id: 'setores', header: 'Setor(es) PGR' }),
        h.accessor((r) => (r.sgg ? `${r.sgg.id_cargo} · ${r.sgg.cargo}` : ''), { id: 'sgg', header: 'No SGG' }),
        h.accessor((r) => r.sgg?.setor ?? '', { id: 'setorSgg', header: 'Setor(es) SGG' }),
        h.display({
          id: 'aviso',
          header: 'Atenção',
          cell: (i) => {
            const r = i.row.original
            if (r.motivo) return <span className="aviso">{r.motivo}</span>
            if (r.semVinculo.length)
              return (
                <span className="aviso">
                  Sem vínculo no SGG com: {r.semVinculo.join(', ')}
                  {r.vinculo ? ' (vincule abaixo)' : ' (setor não existe no SGG)'}
                </span>
              )
            return null
          },
        }),
        h.display({ id: 'res', header: 'Resultado', cell: (i) => <ResultadoCel r={cad.resultados[i.row.original.key]} /> }),
      ]),
    [cad.resultados],
  )

  const pend = setores.isPending || cargos.isPending
  const erro = setores.error ?? cargos.error
  const nSemVinculo = linhas.filter((l) => l.semVinculo.length).length

  return (
    <Card titulo="3. Cargos" extra={!pend && !erro ? <Resumo itens={linhas} /> : undefined}>
      {pend ? (
        <Carregando texto="Consultando cargos no SGG…" />
      ) : erro ? (
        <ErroBox erro={erro} />
      ) : (
        <>
          {nSemVinculo > 0 && (
            <p className="aviso-box">
              {nSemVinculo} cargo(s) existem no SGG mas sem vínculo com o setor do PGR. Avaliação de riscos e recomendação
              de exames desses cargos ficam bloqueadas até vincular — use “Vincular setor” abaixo.
            </p>
          )}
          <DataTable
            data={linhas}
            ocultar={Object.keys(cad.resultados).length ? [] : ['res']}
            columns={colunas}
            getRowId={(r) => r.key}
            podeSelecionar={(r) => r.status === 'falta'}
            onSelecao={setSel}
          />
          <AcaoCadastro disponiveis={linhas.filter((l) => l.status === 'falta').length} selecionados={sel} recurso="cargo" executando={cad.isPending} onConfirmar={(i) => cad.mutate(i)} />
          {vinculos.length > 0 && (
            <div className="secao">
              <h3>Vincular setor a cargo existente</h3>
              <p className="muted">
                Usa <code>PUT /cargo/</code> reenviando os dados atuais do cargo no SGG (nada é alterado) e o{' '}
                <code>id_setor</code> com os setores já vinculados + o novo. <code>replicar_para_funcionario: N</code>.
              </p>
              <DataTable
                data={vinculos}
                ocultar={Object.keys(vin.resultados).length ? [] : ['res']}
                columns={colV}
                getRowId={(r) => r.key}
                podeSelecionar={(r) => !vin.resultados[r.key]?.ok}
                onSelecao={setSelV}
              />
              <AcaoCadastro
                disponiveis={vinculos.filter((v) => !vin.resultados[v.key]?.ok).length}
                selecionados={selV}
                recurso="cargo"
                metodo="PUT"
                verbo="vínculo"
                executando={vin.isPending}
                onConfirmar={(i) => vin.mutate(i)}
              />
            </div>
          )}
        </>
      )}
    </Card>
  )
}
