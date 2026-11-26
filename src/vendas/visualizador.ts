// Apoio do visualizador de arquivos (componente em VisualizadorArquivo.tsx).
import { createContext, useContext } from 'react'

export interface ArquivoAberto {
  url: string
  nome: string
}

export type TipoArquivo = 'pdf' | 'imagem' | 'outro'

/** Tipo pelo nome/caminho (o Storage serve PDF como application/pdf e imagens como image/*). */
export function tipoDoArquivo(nomeOuCaminho: string): TipoArquivo {
  const ext = nomeOuCaminho.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'pdf'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'imagem'
  return 'outro'
}

/** Abrir arquivo: dentro do VisualizadorProvider abre na janela; fora dele, em aba nova. */
export const ContextoVisualizador = createContext<(arquivo: ArquivoAberto) => void>((a) => {
  window.open(a.url, '_blank', 'noopener,noreferrer')
})

export const useVisualizador = () => useContext(ContextoVisualizador)
