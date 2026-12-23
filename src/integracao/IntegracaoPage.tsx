/**
 * Página da aba Integração (rota /integracao). Tudo da feature fica em src/integracao/;
 * o QueryClient e o CSS são próprios, para não interferir no resto do sistema.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { diag, vigiarErros } from './api/diagnostico'
import { SggErro } from './api/sgg'
import IntegracaoApp from './IntegracaoApp'
import './integracao.css'

interface EBState {
  hasError: boolean
  mensagem: string
}

class IntegracaoErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { hasError: false, mensagem: '' }

  static getDerivedStateFromError(error: Error): EBState {
    return { hasError: true, mensagem: error?.message || 'Erro inesperado ao renderizar a etapa.' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    diag('erro_tela', {
      msg: String(error?.message ?? error).slice(0, 300),
      onde: (error?.stack ?? info?.componentStack ?? '')
        .split('\n')
        .slice(1, 5)
        .map((l) => l.trim().slice(0, 160)),
    })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="conteudo" style={{ maxWidth: '720px', margin: '2rem auto', padding: '0 1rem' }}>
          <section className="card">
            <header className="card-topo">
              <h2>Não foi possível exibir esta etapa</h2>
            </header>
            <p className="muted">
              Ocorreu uma falha ao exibir os dados desta tela na Integração SGG. O detalhe técnico foi registrado
              automaticamente na aba <b>Log</b> (Diagnóstico).
            </p>
            <div className="erro-box" role="alert" style={{ marginTop: '0.75rem' }}>
              <div className="erro-titulo">{this.state.mensagem}</div>
            </div>
            <div className="acao" style={{ marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => this.setState({ hasError: false, mensagem: '' })}
              >
                Tentar novamente
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => window.location.reload()}
              >
                Recarregar página
              </button>
            </div>
          </section>
        </div>
      )
    }
    return this.props.children
  }
}

function novoQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // erro lógico do SGG (S006, D0xx…) não melhora repetindo; só falha de rede/5xx tenta de novo
        retry: (n, e) => n < 1 && !(e instanceof SggErro && e.status < 500),
        retryOnMount: false,
      },
    },
  })
}

export default function IntegracaoPage() {
  const [queryClient] = useState(novoQueryClient)
  // erros de tela vão para o diagnóstico da aba Log (só no navegador)
  useEffect(() => vigiarErros(), [])
  return (
    <QueryClientProvider client={queryClient}>
      <div className="integracao">
        <IntegracaoErrorBoundary>
          <IntegracaoApp />
        </IntegracaoErrorBoundary>
      </div>
    </QueryClientProvider>
  )
}
