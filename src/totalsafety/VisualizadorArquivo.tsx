/**
 * Visualizador de arquivo dentro da aba Totalsafety: abre PDF (leitor do próprio navegador — zoom,
 * imprimir, baixar) e imagem numa janela, sem sair da tela. Outros tipos ficam com "Abrir em nova aba".
 * Usa as classes de janela do sistema (modal-overlay / modal-content / modal-header).
 *
 * Só para arquivos do Storage do sistema: os anexos do ClickUp exigem login no ClickUp e ele bloqueia exibição
 * dentro de outro site (frame-ancestors), então esses continuam abrindo em aba nova.
 */
import { ExternalLink, FileText, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ContextoVisualizador, tipoDoArquivo, type ArquivoAberto } from './visualizador'

export function VisualizadorProvider({ children }: { children: ReactNode }) {
  const [arquivo, setArquivo] = useState<ArquivoAberto | null>(null)
  const abrir = useCallback((a: ArquivoAberto) => {
    // tipo sem visualização no navegador: abre direto em aba nova
    if (tipoDoArquivo(a.nome) === 'outro' && tipoDoArquivo(a.url) === 'outro') window.open(a.url, '_blank', 'noopener,noreferrer')
    else setArquivo(a)
  }, [])
  return (
    <ContextoVisualizador.Provider value={abrir}>
      {children}
      {arquivo && <Janela arquivo={arquivo} fechar={() => setArquivo(null)} />}
    </ContextoVisualizador.Provider>
  )
}

function Janela({ arquivo, fechar }: { arquivo: ArquivoAberto; fechar: () => void }) {
  const botaoFechar = useRef<HTMLButtonElement>(null)
  const tipo = tipoDoArquivo(arquivo.nome) !== 'outro' ? tipoDoArquivo(arquivo.nome) : tipoDoArquivo(arquivo.url)

  useEffect(() => {
    botaoFechar.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [fechar])

  return (
    <div className="modal-overlay" onClick={fechar}>
      <div className="modal-content totalsafety-visualizador" role="dialog" aria-modal="true" aria-label={arquivo.nome} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="totalsafety-visualizador-nome">
            <FileText size={16} /> {arquivo.nome}
          </span>
          <span className="totalsafety-botoes">
            <a className="btn btn-secondary" href={arquivo.url} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Abrir em nova aba
            </a>
            <button ref={botaoFechar} className="btn btn-secondary" onClick={fechar} aria-label="Fechar">
              <X size={16} />
            </button>
          </span>
        </div>
        {tipo === 'pdf' ? (
          <iframe className="totalsafety-visualizador-corpo" src={arquivo.url} title={arquivo.nome} />
        ) : (
          <div className="totalsafety-visualizador-corpo totalsafety-visualizador-imagem">
            <img src={arquivo.url} alt={arquivo.nome} />
          </div>
        )}
      </div>
    </div>
  )
}
