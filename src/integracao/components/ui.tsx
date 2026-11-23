import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Resultado } from '../api/queries'
import { dica } from '../api/erros'
import { SggErro } from '../api/sgg'
import type { Status } from '../lib/plano'

export function Badge({ status, titulo }: { status: Status; titulo?: string }) {
  const txt = { existe: 'Já existe', falta: 'Falta', bloqueado: 'Bloqueado' }[status]
  return (
    <span className={`badge badge-${status}`} title={titulo}>
      {txt}
    </span>
  )
}

export function ResultadoCel({ r }: { r?: Resultado }) {
  if (!r) return null
  return <span className={r.ok ? 'ok' : 'erro'}>{r.ok ? '✓ ' : '✕ '}{r.msg}</span>
}

export function Card({ titulo, extra, children }: { titulo: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <header className="card-topo">
        <h2>{titulo}</h2>
        {extra}
      </header>
      {children}
    </section>
  )
}

export function Resumo({ itens }: { itens: { status: Status }[] }) {
  const c = (s: Status) => itens.filter((i) => i.status === s).length
  return (
    <div className="resumo">
      <span className="badge badge-existe">{c('existe')} já existem</span>
      <span className="badge badge-falta">{c('falta')} faltam</span>
      {c('bloqueado') > 0 && <span className="badge badge-bloqueado">{c('bloqueado')} bloqueados</span>}
    </div>
  )
}

/**
 * Barra de cadastro: nada é enviado sem o usuário revisar o JSON e confirmar.
 */
export function AcaoCadastro<T extends { key: string; payload: unknown }>({
  selecionados,
  recurso,
  executando,
  onConfirmar,
  metodo = 'POST',
  verbo = 'cadastro',
  disponiveis,
}: {
  selecionados: T[]
  /** quantos itens podem ser enviados; 0 = mostra "nada a cadastrar" */
  disponiveis?: number
  recurso: string
  metodo?: 'POST' | 'PUT'
  /** texto da ação: cadastro | vínculo */
  verbo?: string
  executando: boolean
  onConfirmar: (itens: T[]) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [itens, setItens] = useState<T[]>([])
  useEffect(() => {
    if (!executando) ref.current?.close()
  }, [executando])
  const abrir = () => {
    setItens(selecionados)
    ref.current?.showModal()
  }
  if (disponiveis === 0 && !executando)
    return (
      <div className="acao">
        <span className="tudo-ok">✓ Nada a {metodo === 'PUT' ? 'gravar' : 'cadastrar'} — tudo já está no SGG.</span>
      </div>
    )
  return (
    <>
      <div className="acao">
        <button className="btn btn-primary" disabled={!selecionados.length || executando} onClick={abrir}>
          {executando ? 'Enviando…' : selecionados.length ? `Revisar e ${metodo === 'PUT' ? 'gravar' : 'cadastrar'} (${selecionados.length})` : `Selecione na tabela o que ${metodo === 'PUT' ? 'gravar' : 'cadastrar'}`}
        </button>
        <span className="muted">
          {metodo} /{recurso}/ · 1 requisição/seg (limite SGG 60/min)
        </span>
      </div>
      <dialog ref={ref} className="modal">
        <h3>
          Confirmar {itens.length} {verbo}(s) em <code>{metodo} /{recurso}/</code>
        </h3>
        <p className="muted">Confira os dados abaixo. Ao confirmar, cada item será enviado ao SGG (produção).</p>
        <pre className="json">{JSON.stringify(itens.map((i) => i.payload), null, 2)}</pre>
        <div className="acao">
          <button className="btn btn-ghost" onClick={() => ref.current?.close()}>
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            disabled={executando}
            onClick={() => {
              onConfirmar(itens)
              ref.current?.close()
            }}
          >
            Confirmar {verbo}
          </button>
        </div>
      </dialog>
    </>
  )
}

export function Carregando({ texto = 'Carregando…', linhas = 4 }: { texto?: string; linhas?: number }) {
  return (
    <div className="carregando" role="status" aria-live="polite">
      <div className="carregando-texto">
        <span className="spinner" aria-hidden />
        {texto}
      </div>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="skeleton" style={{ width: `${92 - i * 9}%` }} />
      ))}
    </div>
  )
}

export function ErroBox({ erro }: { erro: unknown }) {
  const sgg = erro instanceof SggErro ? erro : undefined
  const codigo = sgg?.codigo
  return (
    <div className="erro-box" role="alert">
      <div className="erro-titulo">
        {codigo && <span className="erro-codigo">{codigo}</span>}
        {sgg ? sgg.msg : erro instanceof Error ? erro.message : String(erro)}
      </div>
      {dica(codigo) && <div className="erro-dica">{dica(codigo)}</div>}
    </div>
  )
}

/** Sim/Não compacto para tabelas */
export function SimNao({ v, titulo }: { v: boolean; titulo?: string }) {
  return (
    <span className={v ? 'sn sn-sim' : 'sn sn-nao'} title={titulo ? `${titulo}: ${v ? 'Sim' : 'Não'}` : v ? 'Sim' : 'Não'}>
      {v ? '✓' : '—'}
    </span>
  )
}
