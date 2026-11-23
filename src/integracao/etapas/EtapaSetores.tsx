import { useMemo, useState } from 'react'
import { useCadastro, useSggEstado } from '../api/queries'
import { DataTable } from '../components/DataTable'
import { helper } from '../lib/tabela'
import { AcaoCadastro, Badge, Card, Carregando, ErroBox, ResultadoCel, Resumo } from '../components/ui'
import type { Config, LocalSetor } from '../lib/config'
import { planoSetores, type LinhaSetor } from '../lib/plano'
import type { Dados } from '../types'

const LOCAIS: { v: LocalSetor['local']; rotulo: string; dica: string }[] = [
  { v: 1, rotulo: '1 · Próprio empregador', dica: 'Estabelecimento do próprio empregador' },
  { v: 2, rotulo: '2 · Estabelecimento de terceiros', dica: 'Estabelecimento de terceiros' },
  { v: 3, rotulo: '3 · Serviço em instalações de terceiros', dica: 'Prestação de serviços em instalações de terceiros' },
]

const h = helper<LinhaSetor>()

export function EtapaSetores({
  dados,
  config,
  setConfig,
}: {
  dados: Dados
  config: Config
  setConfig: (f: (c: Config) => Config) => void
}) {
  const { setores } = useSggEstado(dados)
  const cad = useCadastro('setor')
  const [sel, setSel] = useState<LinhaSetor[]>([])
  const linhas = useMemo(() => planoSetores(dados, setores.data ?? [], config), [dados, setores.data, config])
  const contratantes = dados.empresa.contratantes ?? []
  const setLocal = (setor: string, f: (l: LocalSetor) => LocalSetor) =>
    setConfig((c) => ({ ...c, localSetor: { ...c.localSetor, [setor]: f(c.localSetor[setor] ?? { local: 1 }) } }))

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor('status', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
        h.accessor('nome', { header: 'Setor (PGR)' }),
        h.accessor((r) => r.sgg?.id_setor ?? '', { id: 'id', header: 'Código SGG' }),
        h.accessor('descricao', { header: 'Descrição', cell: (i) => <span className="texto-longo">{i.getValue()}</span> }),
        h.display({
          id: 'local',
          header: 'Local do ambiente',
          cell: (i) => {
            const r = i.row.original
            if (r.sgg) return <span className="muted pequeno">já cadastrado</span>
            const terceiro = r.local.local !== 1
            return (
              <div className="local-setor">
                <select
                  className="inp"
                  value={r.local.local}
                  title={LOCAIS.find((l) => l.v === r.local.local)?.dica}
                  onChange={(e) => {
                    const v = Number(e.target.value) as LocalSetor['local']
                    setLocal(r.nome, (l) => ({
                      ...l,
                      local: v,
                      // 1ª vez em terceiros: sugere a contratante do PGR
                      ...(v !== 1 && !l.cnpj && contratantes[0] ? { razao: contratantes[0].razao_social, cnpj: contratantes[0].cnpj } : {}),
                    }))
                  }}
                >
                  {LOCAIS.map((l) => (
                    <option key={l.v} value={l.v}>
                      {l.rotulo}
                    </option>
                  ))}
                </select>
                {terceiro && (
                  <>
                    {contratantes.length > 0 && (
                      <select
                        className="inp"
                        value={contratantes.find((c) => c.cnpj === r.local.cnpj)?.cnpj ?? ''}
                        onChange={(e) => {
                          const c = contratantes.find((x) => x.cnpj === e.target.value)
                          if (c) setLocal(r.nome, (l) => ({ ...l, razao: c.razao_social, cnpj: c.cnpj }))
                        }}
                      >
                        <option value="">Outro (digitar)…</option>
                        {contratantes.map((c) => (
                          <option key={c.cnpj} value={c.cnpj}>
                            {c.razao_social} · {c.cnpj}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      className="inp"
                      placeholder="Razão social do terceiro"
                      value={r.local.razao ?? ''}
                      onChange={(e) => setLocal(r.nome, (l) => ({ ...l, razao: e.target.value }))}
                    />
                    <input
                      className="inp"
                      placeholder="CNPJ 00.000.000/0000-00"
                      value={r.local.cnpj ?? ''}
                      onChange={(e) => setLocal(r.nome, (l) => ({ ...l, cnpj: e.target.value.trim() }))}
                    />
                    {r.motivo && <span className="aviso">{r.motivo}</span>}
                  </>
                )}
              </div>
            )
          },
        }),
        h.display({ id: 'res', header: 'Resultado', cell: (i) => <ResultadoCel r={cad.resultados[i.row.original.key]} /> }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cad.resultados, config.localSetor, contratantes],
  )

  const extras = (setores.data ?? []).filter((s) => !linhas.some((l) => l.sgg?.id_setor === s.id_setor))

  return (
    <Card titulo="2. Setores (ambientes do PGR)" extra={setores.isSuccess ? <Resumo itens={linhas} /> : undefined}>
      {setores.isPending ? (
        <Carregando texto="Consultando setores no SGG…" />
      ) : setores.isError ? (
        <ErroBox erro={setores.error} />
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
          {extras.length > 0 && (
            <p className="muted">
              Só no SGG (não estão no PGR, não serão alterados): {extras.map((s) => s.setor).join(', ')}
            </p>
          )}
          <AcaoCadastro disponiveis={linhas.filter((l) => l.status === 'falta').length} selecionados={sel} recurso="setor" executando={cad.isPending} onConfirmar={(i) => cad.mutate(i)} />
        </>
      )}
    </Card>
  )
}
