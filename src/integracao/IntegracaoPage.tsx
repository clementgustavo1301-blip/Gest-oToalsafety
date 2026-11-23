/**
 * Página da aba Integração (rota /integracao). Tudo da feature fica em src/integracao/;
 * o QueryClient e o CSS são próprios, para não interferir no resto do sistema.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { SggErro } from './api/sgg'
import IntegracaoApp from './IntegracaoApp'
import './integracao.css'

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
  return (
    <QueryClientProvider client={queryClient}>
      <div className="integracao">
        <IntegracaoApp />
      </div>
    </QueryClientProvider>
  )
}
