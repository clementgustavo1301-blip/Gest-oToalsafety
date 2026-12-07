/** Peças comuns dos gráficos do Portal do cliente. */
export interface Serie { id: string; nome: string; cor: string }

export function Legenda({ series }: { series: Serie[] }) {
  return (
    <ul className="pt-legenda">
      {series.map((s) => (
        <li key={s.id}>
          <i style={{ background: s.cor }} aria-hidden />
          {s.nome}
        </li>
      ))}
    </ul>
  )
}

export function Tabela({ colunas, linhas }: { colunas: string[]; linhas: (string | number)[][] }) {
  return (
    <details className="pt-tabela">
      <summary>Ver em tabela</summary>
      <table>
        <thead>
          <tr>
            {colunas.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={String(l[0])}>
              {l.map((v, i) => (
                <td key={colunas[i]}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/** Barras deitadas com o nome em cima: cabe inteiro também no celular. */
export function Barras({ itens, vazio = 'Nada no período.', fmt = String }: { itens: { rotulo: string; valor: number }[]; vazio?: string; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...itens.map((i) => i.valor))
  if (!itens.length) return <p className="vazio">{vazio}</p>
  return (
    <ul className="pt-barras">
      {itens.map((i) => (
        <li key={i.rotulo}>
          <span>{i.rotulo}</span>
          <b>{fmt(i.valor)}</b>
          <i aria-hidden><i style={{ width: `${(i.valor / max) * 100}%` }} /></i>
        </li>
      ))}
    </ul>
  )
}
