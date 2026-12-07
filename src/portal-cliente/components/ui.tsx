/** Peças de tela do portal (mesmas classes da aba Integração: o portal usa o integracao.css). */
import type { ReactNode } from 'react'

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
  return (
    <div className="erro-box" role="alert">
      <div className="erro-titulo">{erro instanceof Error ? erro.message : String(erro)}</div>
    </div>
  )
}
