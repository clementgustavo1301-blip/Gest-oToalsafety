/**
 * Aba "Totalsafety" (rotas /totalsafety e /totalsafety/:totalsafetyId).
 * Contratos ganhos no ClickUp chegam pelo webhook (api/clickup-webhook.js); aqui a equipe liga/cadastra a
 * empresa, gera os entregáveis, segue para a Integração SGG e acompanha o Totalsafety (status, comentários, anexos).
 */
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Handshake } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { aRenovar, DIAS_AVISO_RENOVACAO, importarDoClickup, listarTotalsafety, renovacaoDoTotalsafety } from './api'
import { STATUS_TOTALSAFETY, type StatusTotalsafety } from './tipos'
import { TotalsafetyDetalhe } from './TotalsafetyDetalhe'
import { classeStatus, dataBr, moeda } from './formato'
import './totalsafety.css'

function Lista() {
  const navigate = useNavigate()
  const consulta = useQuery({ queryKey: ['totalsafety-lista'], queryFn: listarTotalsafety })
  const [filtro, setFiltro] = useState<StatusTotalsafety | 'todas' | 'renovar'>('todas')
  const [busca, setBusca] = useState('')
  const qc = useQueryClient()
  const [link, setLink] = useState('')
  const importar = useMutation({
    mutationFn: () => importarDoClickup(link),
    onSuccess: ({ id }) => {
      setLink('')
      qc.invalidateQueries({ queryKey: ['totalsafety-lista'] })
      navigate(`/totalsafety/${id}`)
    },
  })
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase()
    return (consulta.data ?? []).filter(
      (v) =>
        (filtro === 'todas' || (filtro === 'renovar' ? aRenovar(v) : v.status === filtro)) &&
        // busca também pelo grupo e pelas empresas marcadas no Totalsafety
        (!b ||
          [v.titulo, v.empresa_nome, v.cnpj, v.cidade, v.grupo?.name, ...v.empresas.flatMap((e) => [e.empresa?.name, e.empresa?.cnpj])].some((x) =>
            (x ?? '').toLowerCase().includes(b),
          )),
    )
  }, [consulta.data, filtro, busca])
  const conta = (s: StatusTotalsafety) => (consulta.data ?? []).filter((v) => v.status === s).length

  return (
    <>
      <header className="totalsafety-topo">
        <div>
          <h1 className="text-h1">
            <Handshake size={20} /> Totalsafety
          </h1>
          <p className="text-subtitle">
            Contratos ganhos no ClickUp (Contratação TOTALSAFETY). Abra um contrato para escolher o grupo e as empresas, gerar os entregáveis e acompanhar.
          </p>
        </div>
      </header>

      <form
        className="card totalsafety-importar"
        onSubmit={(e) => {
          e.preventDefault()
          if (link.trim()) importar.mutate()
        }}
      >
        <label htmlFor="totalsafety-link">Importar do ClickUp</label>
        <div className="totalsafety-botoes">
          <input
            id="totalsafety-link"
            className="totalsafety-inp"
            placeholder="Cole o link do card (ex.: https://app.clickup.com/t/90000001/abc123xyz)"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <button className="btn btn-primary" disabled={!link.trim() || importar.isPending}>
            <Download size={15} /> {importar.isPending ? 'Importando…' : 'Importar'}
          </button>
        </div>
        {importar.isError && <p className="totalsafety-erro">{(importar.error as Error).message}</p>}
      </form>

      <div className="totalsafety-filtros">
        <input className="totalsafety-inp" placeholder="Buscar grupo, empresa, CNPJ, cidade…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="totalsafety-abas" role="tablist">
          <button role="tab" aria-selected={filtro === 'todas'} className={filtro === 'todas' ? 'ativa' : ''} onClick={() => setFiltro('todas')}>
            Todas ({consulta.data?.length ?? 0})
          </button>
          {STATUS_TOTALSAFETY.map((s) => (
            <button key={s} role="tab" aria-selected={filtro === s} className={filtro === s ? 'ativa' : ''} onClick={() => setFiltro(s)}>
              {s} ({conta(s)})
            </button>
          ))}
          <button
            role="tab"
            aria-selected={filtro === 'renovar'}
            className={filtro === 'renovar' ? 'ativa' : ''}
            title={`Contrato vencido ou vencendo em até ${DIAS_AVISO_RENOVACAO} dias`}
            onClick={() => setFiltro('renovar')}
          >
            A renovar ({(consulta.data ?? []).filter(aRenovar).length})
          </button>
        </div>
      </div>

      {consulta.isPending ? (
        <p className="text-subtitle">Carregando contratos Totalsafety…</p>
      ) : consulta.isError ? (
        <p className="totalsafety-erro">{(consulta.error as Error).message}</p>
      ) : !lista.length ? (
        <div className="card totalsafety-vazio">
          {consulta.data?.length ? 'Nenhum contrato com esse filtro.' : 'Nenhum contrato recebido ainda. Eles aparecem aqui quando o card vira "ganho" no ClickUp.'}
        </div>
      ) : (
        <div className="totalsafety-lista">
          {lista.map((v) => (
            <button key={v.id} className="card totalsafety-item" onClick={() => navigate(`/totalsafety/${v.id}`)}>
              <span className={`totalsafety-status ${classeStatus(v.status)}`}>{v.status}</span>
              <b className="totalsafety-item-titulo">{v.titulo}</b>
              <span className="text-subtitle">
                {[v.empresa_nome, v.cnpj, [v.cidade, v.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')}
              </span>
              <span className="totalsafety-item-rodape">
                {v.verValor && <span>{moeda(v.valor)}</span>}
                <span>{v.qtd_funcionarios ? `${v.qtd_funcionarios} funcionários` : ''}</span>
                <span>recebido em {dataBr(v.recebido_em)}</span>
                {!v.group_id && <span className="totalsafety-aviso">grupo não definido</span>}
                {v.group_id && !v.empresas.length && <span className="totalsafety-aviso">nenhuma empresa marcada</span>}
              </span>
              {v.grupo && (
                <span className="text-subtitle">
                  Grupo <b>{v.grupo.name}</b> · {v.empresas.length} empresa{v.empresas.length === 1 ? '' : 's'}
                </span>
              )}
              {v.status !== 'Cancelado' && v.empresas.length > 0 && (
                <span className={`totalsafety-renov rn-${renovacaoDoTotalsafety(v).nivel}`}>{renovacaoDoTotalsafety(v).texto}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function Conteudo() {
  const { totalsafetyId } = useParams()
  return <div className="totalsafety">{totalsafetyId ? <TotalsafetyDetalhe id={totalsafetyId} /> : <Lista />}</div>
}

export default function TotalsafetyPage() {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }))
  return (
    <QueryClientProvider client={qc}>
      <Conteudo />
    </QueryClientProvider>
  )
}
