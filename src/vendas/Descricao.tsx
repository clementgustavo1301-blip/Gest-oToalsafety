/**
 * Descrição do card do ClickUp (Empresa, Link Agendor, Descrição, Escopo Resumido…), formatada como no ClickUp.
 * Usa a versão em markdown do card quando vier (markdown_description) e cai no texto puro (escopo) se não.
 * O ClickUp manda "\*\*Empresa:\*\*" com os asteriscos escapados: aqui viram negrito de novo.
 */
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Venda } from './tipos'

function textoDescricao(v: Venda): string {
  const md = (v.dados_clickup as { markdown_description?: string } | null)?.markdown_description
  return (md || v.escopo || '').replace(/\\\*/g, '*').trim()
}

export function Descricao({ v }: { v: Venda }) {
  const texto = textoDescricao(v)
  if (!texto) return null
  return (
    <div className="vendas-descricao">
      <h3 className="vendas-sub">Descrição (ClickUp)</h3>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {texto}
      </ReactMarkdown>
    </div>
  )
}
