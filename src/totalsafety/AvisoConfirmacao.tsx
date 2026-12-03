import { AlertTriangle, Info, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ContextoAviso, type PedidoAviso, type RespostaAviso } from './aviso'

/** Aviso de confirmação no visual dos modais do sistema (modal-overlay / modal-content / btn). */
export function AvisoProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoAviso | null>(null)
  const [texto, setTexto] = useState('')
  const resolver = useRef<((r: RespostaAviso) => void) | null>(null)
  const botaoOk = useRef<HTMLButtonElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)

  const perguntar = useCallback(
    (p: PedidoAviso) =>
      new Promise<RespostaAviso>((resolve) => {
        resolver.current?.({ ok: false, texto: '' }) // um aviso por vez: o anterior conta como cancelado
        resolver.current = resolve
        setTexto('')
        setPedido(p)
      }),
    [],
  )

  const fechar = useCallback(
    (ok: boolean) => {
      resolver.current?.({ ok, texto: ok ? texto : '' })
      resolver.current = null
      setPedido(null)
    },
    [texto],
  )

  // foco no botão (ou no campo) ao abrir
  useEffect(() => {
    if (pedido) (pedido.campo ? campo.current : botaoOk.current)?.focus()
  }, [pedido])

  // Esc = voltar (no aviso só informativo, = entendi)
  useEffect(() => {
    if (!pedido) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar(!!pedido.soInforma)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [pedido, fechar])

  const Icone = pedido?.perigo ? AlertTriangle : Info
  return (
    <ContextoAviso.Provider value={perguntar}>
      {children}
      {pedido && (
        <div className="modal-overlay" style={{ zIndex: 10000 }} onClick={() => fechar(!!pedido.soInforma)}>
          <div
            className="modal-content totalsafety-confirmar"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="totalsafety-confirmar-titulo"
            aria-describedby="totalsafety-confirmar-msg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="totalsafety-confirmar-cab">
                <span className={`totalsafety-confirmar-icone${pedido.perigo ? ' perigo' : ''}`}>
                  <Icone size={18} />
                </span>
                <h2 id="totalsafety-confirmar-titulo">{pedido.titulo}</h2>
              </div>
              <button type="button" className="totalsafety-confirmar-fechar" aria-label="Fechar" onClick={() => fechar(!!pedido.soInforma)}>
                <X size={20} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                fechar(true)
              }}
            >
              <div className="totalsafety-confirmar-corpo">
                <p id="totalsafety-confirmar-msg">{pedido.mensagem}</p>
                {pedido.campo && (
                  <label>
                    {pedido.campo.rotulo}
                    <textarea
                      ref={campo}
                      className="totalsafety-inp"
                      rows={3}
                      placeholder={pedido.campo.placeholder}
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                    />
                  </label>
                )}
              </div>
              <div className="modal-footer">
                {!pedido.soInforma && (
                  <button type="button" className="btn btn-secondary" onClick={() => fechar(false)}>
                    Voltar
                  </button>
                )}
                <button ref={botaoOk} type="submit" className={`btn btn-primary${pedido.perigo ? ' totalsafety-btn-perigo' : ''}`}>
                  {pedido.soInforma ? 'Entendi' : (pedido.botao ?? 'Continuar')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ContextoAviso.Provider>
  )
}
