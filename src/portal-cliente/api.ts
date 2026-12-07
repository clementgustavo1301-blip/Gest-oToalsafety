/**
 * Chamadas do portal a api/portal.js. O cliente usa o cookie de sessão (HttpOnly, gravado pelo servidor);
 * a prévia da equipe manda o token do Supabase e ?previa=grupo:<id> | empresa:<id>.
 */
import { supabase } from '../lib/supabase'

export class ErroPortal extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

/** prévia da equipe: "grupo:<id>" ou "empresa:<id>" (vem da URL /portal?previa=…) */
export const previaDaUrl = () => new URLSearchParams(window.location.search).get('previa') ?? ''

async function chamar<T>(metodo: 'GET' | 'POST', params: Record<string, string>, corpo?: unknown, signal?: AbortSignal): Promise<T> {
  const previa = previaDaUrl()
  const u = new URLSearchParams({ ...params, ...(previa ? { previa } : {}) })
  const headers: Record<string, string> = {}
  if (corpo !== undefined) headers['Content-Type'] = 'application/json'
  if (previa) {
    const { data } = await supabase.auth.getSession()
    if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`
  }
  const r = await fetch(`/api/portal?${u}`, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    credentials: 'same-origin',
    signal,
  })
  let b: { ok?: boolean; erro?: string } & Record<string, unknown> = {}
  try {
    b = await r.json()
  } catch {
    // resposta sem JSON (ex.: função fora do ar)
  }
  if (!r.ok || b.ok === false) throw new ErroPortal(r.status, b.erro ?? `Falha (${r.status})`)
  return b as T
}

export const entrar = (email: string, senha: string) => chamar<{ ok: true }>('POST', { acao: 'entrar' }, { email, senha })
export const sair = () => chamar<{ ok: true }>('POST', { acao: 'sair' }, {})
export const lerDados = <T,>() => chamar<T>('GET', { acao: 'dados' })

// ---- consultas ao SGG (pelo servidor): uma por vez; espera 1 s só quando a resposta não veio do cache ----
const INTERVALO_MS = 1050
const ESPERA_LIMITE_MS = [5_000, 15_000, 30_000]
let fila: Promise<unknown> = Promise.resolve()
let proxima = 0
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms))

export type TipoSgg = 'empresa' | 'exames' | 'proximos' | 'agenda' | 'funcionarios'

export function consultarSgg<T>(tipo: TipoSgg, empresa: string, mes = '', signal?: AbortSignal): Promise<T[]> {
  const p = fila.then(async () => {
    for (let tentativa = 0; ; tentativa++) {
      signal?.throwIfAborted()
      const espera = proxima - Date.now()
      if (espera > 0) await dormir(espera)
      try {
        const r = await chamar<{ itens: T[]; cache: boolean }>('GET', { acao: 'sgg', tipo, empresa, ...(mes ? { mes } : {}) }, undefined, signal)
        proxima = r.cache ? 0 : Date.now() + INTERVALO_MS
        return r.itens
      } catch (e) {
        // limite de consultas do SGG: espera e tenta de novo
        if (e instanceof ErroPortal && e.status === 429 && tentativa < ESPERA_LIMITE_MS.length) {
          proxima = Date.now() + ESPERA_LIMITE_MS[tentativa]
          continue
        }
        throw e
      }
    }
  })
  fila = p.catch(() => undefined)
  return p
}
