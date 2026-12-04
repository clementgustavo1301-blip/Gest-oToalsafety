/**
 * Escopo do contrato (Cláusula 1 — Do Objeto), lido do PDF anexado ao contrato.
 * Gravado no banco (totalsafety_escopo_contrato): a primeira abertura lê o PDF do Storage e grava; depois vem
 * do banco. Se o arquivo do contrato for trocado, lê o novo e grava por cima.
 */
import { useQuery } from '@tanstack/react-query'
import { ListChecks } from 'lucide-react'
import { carregarEscopo, urlArquivo } from './api'
import { itensDoEscopo } from './escopo'
import { dataHora } from './formato'
import { tipoDoArquivo } from './visualizador'

export function EscopoContrato({ contractId, caminho, userId }: { contractId: string; caminho: string; userId: string }) {
  const pdf = tipoDoArquivo(caminho) === 'pdf'
  const q = useQuery({
    queryKey: ['escopo-contrato', contractId, caminho],
    queryFn: () => carregarEscopo(contractId, caminho, userId, async () => (await import('./escopoPdf')).lerEscopoDoPdf(urlArquivo(caminho))),
    enabled: pdf,
    staleTime: Infinity,
    retry: false,
  })

  if (!pdf) return <p className="text-subtitle totalsafety-escopo-msg">O escopo só é lido de contrato em PDF.</p>
  if (q.isPending) return <p className="text-subtitle totalsafety-escopo-msg">Lendo o escopo do contrato…</p>
  if (q.error) return <p className="totalsafety-erro">{q.error instanceof Error ? q.error.message : 'Não consegui ler o contrato.'}</p>
  if ('erro' in q.data) return <p className="text-subtitle totalsafety-escopo-msg">{q.data.erro}</p>

  const e = q.data.escopo
  const lido = q.data.lido_em
  return (
    <details className="totalsafety-escopo" open>
      <summary>
        <ListChecks size={15} /> Escopo do contrato — Cláusula 1{e.titulo ? ` · ${e.titulo}` : ''}
        <span className="text-subtitle">
          {e.grupos.length} grupos · {itensDoEscopo(e)} itens · lido do contrato em {dataHora(lido)}
        </span>
      </summary>
      {e.paragrafos.map((p) => (
        <p key={p.numero} className="totalsafety-escopo-par">
          <b>{p.numero}</b> {p.texto}
        </p>
      ))}
      <div className="totalsafety-escopo-grupos">
        {e.grupos.map((g) => (
          <div key={g.numero} className="totalsafety-escopo-grupo">
            <h4>
              <span>{g.numero}</span> {g.titulo}
            </h4>
            <ul>
              {g.itens.map((it) => (
                <li key={it.letra}>
                  <b>{it.letra})</b> {it.texto}
                  {!!it.sub.length && (
                    <ul>
                      {it.sub.map((s) => (
                        <li key={s.marca}>
                          <b>({s.marca})</b> {s.texto}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {e.observacoes.map((o, i) => (
        <p key={i} className="totalsafety-escopo-nota">
          <b>Parágrafo {e.observacoes.length > 1 ? `${i + 1}` : 'único'}:</b> {o}
        </p>
      ))}
    </details>
  )
}
