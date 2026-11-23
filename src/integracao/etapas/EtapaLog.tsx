import { useLog } from '../api/log'
import { Card } from '../components/ui'

/** Código efetivo: SGG às vezes devolve erro com HTTP 200 + statusCode (S006, D001…). */
function codigo(l: { status: number; resposta: unknown }) {
  const r = l.resposta as { statusCode?: string; erro?: string } | null
  const c = r && typeof r === 'object' ? (r.erro ?? r.statusCode) : undefined
  if (c && c !== 'D000') return { txt: c, tipo: c === 'D001' ? 'neutro' : 'erro' }
  return { txt: String(l.status), tipo: l.status < 400 ? 'ok' : 'erro' }
}

export function EtapaLog() {
  const log = useLog()
  return (
    <Card titulo={`Log de chamadas ao SGG (${log.length})`}>
      {!log.length && <p className="vazio">Nenhuma chamada ainda.</p>}
      <ul className="log">
        {log.map((l) => (
          <li key={l.id}>
            <details>
              <summary>
                <span className={`log-cod log-${codigo(l).tipo}`}>{codigo(l).txt}</span>
                <b className="log-metodo">{l.metodo}</b>
                <code>/{l.recurso}/</code>
                <span className="muted pequeno log-hora">{l.quando.toLocaleTimeString()}</span>
              </summary>
              {l.params ? <pre className="json pequeno">params: {JSON.stringify(l.params, null, 2)}</pre> : null}
              {l.corpo ? <pre className="json pequeno">enviado: {JSON.stringify(l.corpo, null, 2)}</pre> : null}
              <pre className="json pequeno">resposta: {JSON.stringify(l.resposta, null, 2).slice(0, 5000)}</pre>
            </details>
          </li>
        ))}
      </ul>
    </Card>
  )
}
