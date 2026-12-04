import { useState } from 'react'
import { limparDiag, textoDiag, useDiag } from '../api/diagnostico'
import { useLog } from '../api/log'
import { Card } from '../components/ui'

/** Código efetivo: SGG às vezes devolve erro com HTTP 200 + statusCode (S006, D001…). */
function codigo(l: { status: number; resposta: unknown }) {
  const r = l.resposta as { statusCode?: string; erro?: string } | null
  const c = r && typeof r === 'object' ? (r.erro ?? r.statusCode) : undefined
  if (c && c !== 'D000') return { txt: c, tipo: c === 'D001' ? 'neutro' : 'erro' }
  return { txt: String(l.status), tipo: l.status < 400 ? 'ok' : 'erro' }
}

const NOMES: Record<string, string> = {
  aso_leitura: 'Leitura do PDF',
  aso_decisao: 'Busca no SGG',
  aso_envio: 'Envio',
  sgg_erro: 'Erro do SGG',
  sgg_formato: 'Formato do envio',
  sgg_resposta: 'Resposta do SGG',
  erro_tela: 'Erro na tela',
}

/** O que aconteceu na aba ASO e os erros: fica neste navegador mesmo depois de fechar, para mandar ao suporte. */
function Diagnostico() {
  const itens = useDiag()
  const [aviso, setAviso] = useState('')
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([textoDiag(itens)], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ipaplus-log-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoDiag(itens))
      setAviso('Copiado')
    } catch {
      setAviso('Não deu para copiar: use Baixar log')
    }
  }
  return (
    <Card
      titulo={`O que aconteceu (${itens.length})`}
      extra={
        itens.length > 0 && (
          <div className="log-acoes">
            <span className="muted pequeno" role="status">
              {aviso}
            </span>
            <button className="btn btn-primary btn-pequeno" onClick={baixar}>
              Baixar log
            </button>
            <button className="btn btn-ghost btn-pequeno" onClick={copiar}>
              Copiar
            </button>
            <button className="btn btn-ghost btn-pequeno" onClick={limparDiag}>
              Limpar
            </button>
          </div>
        )
      }
    >
      <p className="muted">
        Deu algo errado? Clique em <b>Baixar log</b> e mande o arquivo. Ele só tem códigos e mensagens: sem nome, CPF, resultado de exame ou PDF.
      </p>
      {!itens.length && <p className="vazio">Nada anotado ainda.</p>}
      <ul className="log">
        {[...itens].reverse().slice(0, 200).map((e, i) => {
          const ruim = /erro/.test(e.evento) || e.dados.ok === false || !!e.dados.erro
          return (
            <li key={itens.length - i}>
              <details>
                <summary>
                  <span className={`log-cod log-${ruim ? 'erro' : e.dados.status === 'bloqueado' ? 'neutro' : 'ok'}`}>{String(e.dados.codigo ?? (ruim ? 'erro' : 'ok'))}</span>
                  <b>{NOMES[e.evento] ?? e.evento}</b>
                  <span className="muted pequeno log-hora">{new Date(e.quando).toLocaleString('pt-BR')}</span>
                </summary>
                <pre className="json pequeno">{JSON.stringify(e.dados, null, 2)}</pre>
              </details>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function EtapaLog() {
  const log = useLog()
  return (
    <>
    <Diagnostico />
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
    </>
  )
}
