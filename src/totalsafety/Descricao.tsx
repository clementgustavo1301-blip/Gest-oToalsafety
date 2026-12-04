/**
 * Descrição do card do ClickUp (Empresa, Link Agendor, Descrição, Escopo Resumido…), formatada como no ClickUp.
 * Usa a versão em markdown do card quando vier (markdown_description) e cai no texto puro (escopo) se não.
 * O ClickUp manda "\*\*Empresa:\*\*" com os asteriscos escapados: aqui viram negrito de novo.
 */
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Totalsafety } from './tipos'

function textoDescricao(v: Totalsafety): string {
  return (v.descricao_md || v.escopo || '').replace(/\\\*/g, '*').trim()
}

export function Descricao({ v }: { v: Totalsafety }) {
  const texto = textoDescricao(v)
  if (!texto) return null
  return (
    <div className="totalsafety-descricao">
      <h3 className="totalsafety-sub">Descrição (ClickUp)</h3>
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
