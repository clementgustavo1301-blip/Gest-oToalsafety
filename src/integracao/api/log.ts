import { useSyncExternalStore } from 'react'

export interface LogItem {
  id: number
  quando: Date
  metodo: string
  recurso: string
  params?: unknown
  corpo?: unknown
  status: number
  resposta: unknown
}

let itens: LogItem[] = []
let seq = 0
const ouvintes = new Set<() => void>()

export function registrarLog(i: Omit<LogItem, 'id' | 'quando'>) {
  itens = [{ ...i, id: ++seq, quando: new Date() }, ...itens].slice(0, 500)
  ouvintes.forEach((f) => f())
}

export function useLog() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => itens,
  )
}
