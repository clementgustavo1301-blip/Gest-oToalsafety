/**
 * Diagnóstico: guarda neste navegador o que aconteceu na tela, para achar erro depois. Aparece na aba Log,
 * com botões para copiar ou baixar. Não vai para servidor nenhum.
 * Regra: só códigos, contagens e mensagens. Nada de nome, CPF, nome de arquivo, resultado de exame ou PDF.
 */
import { useSyncExternalStore } from 'react'

const CHAVE = 'ipaplus.diagnostico.v1'
const MAXIMO = 1000

export interface EventoDiag {
  quando: string
  /** identifica a aba do navegador: separa uma abertura da tela da outra */
  sessao: string
  evento: string
  dados: Record<string, unknown>
}

const SESSAO = Math.random().toString(36).slice(2, 8)

/** CPF e CNPJ que escaparem numa mensagem viram *** */
export const mascarar = (s: string) => s.replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '***')

function ler(): EventoDiag[] {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE) ?? '[]') as EventoDiag[]
    return Array.isArray(l) ? l : []
  } catch {
    return [] // armazenamento bloqueado ou corrompido
  }
}

let itens = ler()
const ouvintes = new Set<() => void>()

function guardar(novos: EventoDiag[]) {
  itens = novos
  try {
    localStorage.setItem(CHAVE, JSON.stringify(itens))
  } catch {
    /* sem espaço: vale só até fechar a página */
  }
  ouvintes.forEach((f) => f())
}

export function diag(evento: string, dados: Record<string, unknown> = {}) {
  try {
    const texto = mascarar(JSON.stringify(dados))
    let limpo: Record<string, unknown>
    try {
      if (texto.length > 20_000) throw new Error('grande')
      limpo = JSON.parse(texto) as Record<string, unknown>
    } catch {
      limpo = { cortado: texto.slice(0, 20_000) } // grande demais, ou a máscara quebrou um número
    }
    // outra aba pode ter anotado algo: parte do que está guardado
    const base = ler()
    guardar([...(base.length ? base : itens), { quando: new Date().toISOString(), sessao: SESSAO, evento, dados: limpo }].slice(-MAXIMO))
  } catch {
    /* o diagnóstico nunca pode atrapalhar a tela */
  }
}

export const limparDiag = () => guardar([])

export const useDiag = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => itens,
  )

/** Um evento por linha, do mais antigo ao mais novo. */
export const textoDiag = (l: EventoDiag[]) => l.map((e) => JSON.stringify(e)).join('\n')

/** Erros de tela que ninguém tratou (chamado uma vez em main.tsx). */
/** Anota os erros de tela no diagnóstico. Devolve a função que para de anotar. */
export function vigiarErros(): () => void {
  const anotar = (e: unknown) => {
    const x = e instanceof Error ? e : new Error(String(e))
    if (x.name === 'AbortError') return
    diag('erro_tela', { msg: x.message.slice(0, 300), onde: (x.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim().slice(0, 160)) })
  }
  const erro = (e: ErrorEvent) => anotar(e.error ?? e.message)
  const rejeicao = (e: PromiseRejectionEvent) => anotar(e.reason)
  window.addEventListener('error', erro)
  window.addEventListener('unhandledrejection', rejeicao)
  return () => {
    window.removeEventListener('error', erro)
    window.removeEventListener('unhandledrejection', rejeicao)
  }
}
