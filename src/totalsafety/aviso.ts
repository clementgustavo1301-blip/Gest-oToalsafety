// Apoio do aviso de confirmação do Totalsafety (componente em AvisoConfirmacao.tsx): substitui window.confirm/prompt/alert, que
// travam a página e não seguem o visual do sistema.
import { createContext, useContext } from 'react'

export interface PedidoAviso {
  titulo: string
  mensagem: string
  /** texto do botão de confirmar (padrão "Continuar") */
  botao?: string
  /** ação que tira/apaga algo: botão em vermelho */
  perigo?: boolean
  /** pede um texto (ex.: motivo do cancelamento) */
  campo?: { rotulo: string; placeholder?: string }
  /** só informa: um botão "Entendi", sem cancelar */
  soInforma?: boolean
}

export interface RespostaAviso {
  ok: boolean
  texto: string
}

/** Fora do AvisoProvider cai nas janelas do navegador (não deve acontecer na tela do Totalsafety). */
export const ContextoAviso = createContext<(p: PedidoAviso) => Promise<RespostaAviso>>(async (p) => {
  if (p.soInforma) {
    window.alert(p.mensagem)
    return { ok: true, texto: '' }
  }
  if (p.campo) {
    const t = window.prompt(p.mensagem)
    return { ok: t !== null, texto: t ?? '' }
  }
  return { ok: window.confirm(p.mensagem), texto: '' }
})

export const useAviso = () => useContext(ContextoAviso)

/** Só a pergunta sim/não. */
export function useConfirmar() {
  const aviso = useAviso()
  return async (p: Omit<PedidoAviso, 'campo' | 'soInforma'>) => (await aviso(p)).ok
}
