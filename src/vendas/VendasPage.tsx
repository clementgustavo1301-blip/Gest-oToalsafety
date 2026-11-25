/**
 * Aba "Venda Totalsafety" (rotas /vendas-totalsafety e /vendas-totalsafety/:vendaId).
 * Vendas ganhas no ClickUp chegam pelo webhook (api/clickup-webhook.js); aqui a equipe liga/cadastra a
 * empresa, gera os entregáveis, segue para a Integração SGG e acompanha a venda (status, comentários, anexos).
 */
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Handshake } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { aRenovar, DIAS_AVISO_RENOVACAO, importarDoClickup, listarVendas, renovacao } from './api'
import { STATUS_VENDA, type StatusVenda } from './tipos'
import { VendaDetalhe } from './VendaDetalhe'
import { classeStatus, dataBr, moeda } from './formato'
import './vendas.css'

function Lista() {
  const navigate = useNavigate()
  const vendas = useQuery({ queryKey: ['vendas'], queryFn: listarVendas })
  const [filtro, setFiltro] = useState<StatusVenda | 'todas' | 'renovar'>('todas')
  const [busca, setBusca] = useState('')
  const qc = useQueryClient()
  const [link, setLink] = useState('')
  const importar = useMutation({
    mutationFn: () => importarDoClickup(link),
    onSuccess: ({ id }) => {
      setLink('')
      qc.invalidateQueries({ queryKey: ['vendas'] })
      navigate(`/vendas-totalsafety/${id}`)
    },
  })
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase()
    return (vendas.data ?? []).filter(
      (v) =>
        (filtro === 'todas' || (filtro === 'renovar' ? aRenovar(v) : v.status === filtro)) &&
        (!b || [v.titulo, v.empresa_nome, v.cnpj, v.cidade].some((x) => (x ?? '').toLowerCase().includes(b))),
    )
  }, [vendas.data, filtro, busca])
  const conta = (s: StatusVenda) => (vendas.data ?? []).filter((v) => v.status === s).length

  return (
    <>
      <header className="vendas-topo">
        <div>
          <h1 className="text-h1">
            <Handshake size={20} /> Venda Totalsafety
          </h1>
          <p className="text-subtitle">
            Vendas ganhas no ClickUp (Contratação TOTALSAFETY). Abra uma venda para cadastrar a empresa, gerar os entregáveis e acompanhar.
          </p>
        </div>
      </header>

      <form
        className="card vendas-importar"
        onSubmit={(e) => {
          e.preventDefault()
          if (link.trim()) importar.mutate()
        }}
      >
        <label htmlFor="vendas-link">Importar do ClickUp</label>
        <div className="vendas-botoes">
          <input
            id="vendas-link"
            className="vendas-inp"
            placeholder="Cole o link do card (ex.: https://app.clickup.com/t/36989887/17trt6jg3tb)"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <button className="btn btn-primary" disabled={!link.trim() || importar.isPending}>
            <Download size={15} /> {importar.isPending ? 'Importando…' : 'Importar'}
          </button>
        </div>
        {importar.isError && <p className="vendas-erro">{(importar.error as Error).message}</p>}
      </form>

      <div className="vendas-filtros">
        <input className="vendas-inp" placeholder="Buscar empresa, CNPJ, cidade…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="vendas-abas" role="tablist">
          <button role="tab" aria-selected={filtro === 'todas'} className={filtro === 'todas' ? 'ativa' : ''} onClick={() => setFiltro('todas')}>
            Todas ({vendas.data?.length ?? 0})
          </button>
          {STATUS_VENDA.map((s) => (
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
            A renovar ({(vendas.data ?? []).filter(aRenovar).length})
          </button>
        </div>
      </div>

      {vendas.isPending ? (
        <p className="text-subtitle">Carregando vendas…</p>
      ) : vendas.isError ? (
        <p className="vendas-erro">{(vendas.error as Error).message}</p>
      ) : !lista.length ? (
        <div className="card vendas-vazio">
          {vendas.data?.length ? 'Nenhuma venda com esse filtro.' : 'Nenhuma venda recebida ainda. Elas aparecem aqui quando o card vira "ganho" no ClickUp.'}
        </div>
      ) : (
        <div className="vendas-lista">
          {lista.map((v) => (
            <button key={v.id} className="card vendas-item" onClick={() => navigate(`/vendas-totalsafety/${v.id}`)}>
              <span className={`vendas-status ${classeStatus(v.status)}`}>{v.status}</span>
              <b className="vendas-item-titulo">{v.titulo}</b>
              <span className="text-subtitle">
                {[v.empresa_nome, v.cnpj, [v.cidade, v.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')}
              </span>
              <span className="vendas-item-rodape">
                <span>{moeda(v.valor)}</span>
                <span>{v.qtd_funcionarios ? `${v.qtd_funcionarios} funcionários` : ''}</span>
                <span>recebida em {dataBr(v.recebido_em)}</span>
                {!v.company_id && <span className="vendas-aviso">empresa não cadastrada</span>}
              </span>
              {v.status !== 'Cancelado' && v.company_id && (
                <span className={`vendas-renov rn-${renovacao(v.contrato?.end_date).nivel}`}>{renovacao(v.contrato?.end_date).texto}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function Conteudo() {
  const { vendaId } = useParams()
  return <div className="vendas">{vendaId ? <VendaDetalhe id={vendaId} /> : <Lista />}</div>
}

export default function VendasPage() {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }))
  return (
    <QueryClientProvider client={qc}>
      <Conteudo />
    </QueryClientProvider>
  )
}
