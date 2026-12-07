import { useTable, type ColumnDef } from '@tanstack/react-table'
import { useEffect, useState } from 'react'
import { features, type F } from '../lib/tabela'

interface Props<T> {
  data: T[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<F, any, any>[]
  getRowId: (row: T) => string
  /** se informado, mostra checkbox; só linhas que retornam true são selecionáveis */
  podeSelecionar?: (row: T) => boolean
  onSelecao?: (rows: T[]) => void
  vazio?: string
  /** ids de colunas a esconder (ex.: 'res' enquanto não há resultado) */
  ocultar?: string[]
  /** mostra só as primeiras N linhas e um botão para ver o resto */
  limite?: number
}

export function DataTable<T>({ data, columns, getRowId, podeSelecionar, onSelecao, vazio, ocultar = [], limite }: Props<T>) {
  const [busca, setBusca] = useState('')
  const [tudo, setTudo] = useState(false)
  const table = useTable({
    features,
    columns,
    data: data as (T & Record<string, unknown>)[],
    getRowId: (r) => getRowId(r as T),
    enableRowSelection: podeSelecionar ? (row) => podeSelecionar(row.original as T) : false,
    enableRowRangeSelection: false,
    globalFilterFn: 'includesString',
    state: { globalFilter: busca },
    onGlobalFilterChange: (v) => setBusca(typeof v === 'function' ? v(busca) : (v ?? '')),
  })

  const selecionadas = table.getSelectedRowModel().rows
  const idsSel = selecionadas.map((r) => r.id).join('|')
  useEffect(() => {
    onSelecao?.(selecionadas.map((r) => r.original as T))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsSel])

  // limpa seleção de linhas que deixaram de ser selecionáveis (ex.: já cadastradas)
  useEffect(() => {
    const invalidas = selecionadas.filter((r) => !r.getCanSelect())
    if (invalidas.length) invalidas.forEach((r) => r.toggleSelected(false))
  })

  // só mostra a coluna de seleção se houver alguma linha selecionável
  const comSelecao = !!podeSelecionar && data.some((r) => podeSelecionar(r))
  const todas = table.getIsAllRowsSelected()
  const algumas = table.getIsSomeRowsSelected() && !todas
  const linhas = table.getRowModel().rows
  const visiveis = limite && !tudo ? linhas.slice(0, limite) : linhas

  return (
    <div className="tabela">
      <div className="tabela-topo">
        <div className="busca-wrap">
          <input
            className="busca"
            type="search"
            placeholder="Buscar…"
            aria-label="Buscar na tabela"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <span className="muted pequeno">
          {table.getRowModel().rows.length} de {data.length} linhas
          {comSelecao ? ` · ${selecionadas.length} selecionada${selecionadas.length === 1 ? '' : 's'}` : ''}
        </span>
      </div>
      <div className="tabela-scroll">
        <table>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {comSelecao && (
                  <th className="col-check">
                    <input
                      type="checkbox"
                      checked={todas}
                      ref={(el) => {
                        if (el) el.indeterminate = algumas
                      }}
                      onChange={table.getToggleAllRowsSelectedHandler()}
                      title="Selecionar todas que faltam"
                    />
                  </th>
                )}
                {hg.headers.filter((h) => !ocultar.includes(h.column.id)).map((h) => (
                  <th
                    key={h.id}
                    onClick={h.column.getCanSort() ? h.column.getToggleSortingHandler() : undefined}
                    className={h.column.getCanSort() ? 'ordenavel' : undefined}
                  >
                    {h.isPlaceholder ? null : <table.FlexRender header={h} />}
                    {h.column.getCanSort() && (
                      <span className="ord" aria-hidden>
                        {{ asc: '▲', desc: '▼' }[h.column.getIsSorted() as string] ?? '↕'}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {visiveis.map((row) => (
              <tr key={row.id} className={row.getIsSelected() ? 'sel' : undefined}>
                {comSelecao && (
                  <td className="col-check">
                    <input
                      type="checkbox"
                      checked={row.getIsSelected()}
                      disabled={!row.getCanSelect()}
                      onChange={row.getToggleSelectedHandler()}
                    />
                  </td>
                )}
                {row.getAllCells().filter((c) => !ocultar.includes(c.column.id)).map((cell) => (
                  <td key={cell.id} data-rotulo={typeof cell.column.columnDef.header === 'string' ? cell.column.columnDef.header : undefined}>
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
            {!table.getRowModel().rows.length && (
              <tr>
                <td colSpan={99} className="vazio">
                  {busca ? `Nada encontrado para “${busca}”` : (vazio ?? 'Nada para mostrar')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {limite && linhas.length > limite && (
        <div className="acao">
          <button className="btn btn-ghost btn-pequeno" onClick={() => setTudo((v) => !v)}>
            {tudo ? 'Ver menos' : `Ver mais ${linhas.length - limite}`}
          </button>
        </div>
      )}
    </div>
  )
}
