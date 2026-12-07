/**
 * "Novidades do sistema": o CHANGELOG.md dentro do próprio sistema (abre ao clicar na versão no rodapé do menu).
 * Carregado só quando abre (lazy no Sidebar), para não pesar a abertura do sistema. Ver docs/versoes.md.
 */
import { createPortal } from 'react-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import changelog from '../../CHANGELOG.md?raw'
import { Modal } from './Modals'

/** "2026-12-07" → "07/12/2026" */
const dataBr = (d: string) => d.split('-').reverse().join('/')

/** Só as versões: sem título/introdução, sem "Não lançado" vazio, e "## [1.1.0] - 2026-12-07" → "## Versão 1.1.0 · 07/12/2026". */
export function textoNovidades(md: string) {
  const inicio = md.search(/^## /m)
  return (inicio < 0 ? '' : md.slice(inicio))
    .replace(/^## \[Não lançado\]\s*(?=^## |$(?![\s\S]))/m, '')
    .replace(/^## \[Não lançado\]/m, '## Ainda não lançado')
    .replace(/^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})/gm, (_m, v: string, d: string) => `## Versão ${v} · ${dataBr(d)}`)
    .trim()
}

export default function Novidades({ onClose }: { onClose: () => void }) {
  // vai direto para o body: o menu lateral não prende a camada por cima da tela
  return createPortal(
    <Modal title="Novidades do sistema" subtitle={`Você está na versão ${import.meta.env.VITE_APP_VERSION}`} onClose={onClose}>
      <div className="modal-body novidades">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{textoNovidades(changelog)}</ReactMarkdown>
      </div>
    </Modal>,
    document.body,
  )
}
