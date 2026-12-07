/**
 * Portal do cliente (rota pública /portal; docs/portal-cliente.md). O cliente entra com o e-mail e a senha do acesso
 * criado na edição do grupo ou da empresa. Não usa o login da equipe (Supabase): a sessão é um cookie do servidor.
 * Prévia da equipe: /portal?previa=grupo:<id> (ou empresa:<id>), com a equipe logada no sistema.
 * QueryClient e CSS próprios (reaproveita o visual da aba Integração), para não interferir no resto do sistema.
 */
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import '../integracao/integracao.css'
import { entrar, ErroPortal, previaDaUrl, sair } from './api'
import { Carregando, ErroBox } from './components/ui'
import { useSistema } from './dados'
import { Portal } from './Portal'
import './portal.css'

const novoQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retryOnMount: false } } })

export default function PortalClientePage() {
  const [queryClient] = useState(novoQueryClient)
  useEffect(() => {
    const antes = document.title
    document.title = 'Portal do Cliente · Ecosafety'
    return () => { document.title = antes }
  }, [])
  return (
    <QueryClientProvider client={queryClient}>
      <div className="integracao portal-cliente">
        <header className="pc-cabecalho">
          <b>Portal do Cliente</b>
          <span>Ecosafety · Saúde e Segurança do Trabalho</span>
        </header>
        <main className="pc-conteudo">
          <Conteudo />
        </main>
      </div>
    </QueryClientProvider>
  )
}

function Conteudo() {
  const qc = useQueryClient()
  const dados = useSistema()
  const previa = !!previaDaUrl()

  if (dados.isPending) return <Carregando texto="Abrindo o portal…" />
  if (dados.isError) {
    const e = dados.error
    if (e instanceof ErroPortal && e.status === 401 && !previa) return <Entrar onEntrou={() => qc.resetQueries()} />
    return <ErroBox erro={e} />
  }
  const onSair = previa
    ? undefined
    : async () => {
        await sair().catch(() => undefined)
        // apaga da memória tudo o que foi lido e busca de novo: sem sessão, volta para "Entrar"
        await qc.resetQueries()
      }
  return <Portal s={dados.data} onSair={onSair} />
}

function Entrar({ onEntrou }: { onEntrou: () => void }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    setErro('')
    setEnviando(true)
    try {
      await entrar(email, senha)
      setSenha('')
      onEntrou()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao entrar')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="card pc-entrar" onSubmit={enviar}>
      <h2>Entrar</h2>
      <p className="muted pequeno">Use o e-mail e a senha que a Ecosafety enviou para você.</p>
      <label className="campo">
        E-mail
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </label>
      <label className="campo">
        Senha
        <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
      </label>
      {erro && <p className="aviso" role="alert">{erro}</p>}
      <button className="btn btn-primary" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      <p className="muted pequeno">Esqueceu a senha? Fale com a Ecosafety para receber uma nova.</p>
    </form>
  )
}
