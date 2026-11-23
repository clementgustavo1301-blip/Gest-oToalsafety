/**
 * Payload do POST /empresa/ (doc: docs/API SGG/SGG - Empresa.md). Copia campos de um cadastro existente
 * (GET devolve os mesmos nomes) ou usa os dados do PGR; tipos conforme o schema (inteiros: D012 se texto).
 */
import type { Dados } from '../types'

/** campos do POST que fazem sentido copiar de um cadastro existente (GET devolve os mesmos nomes) */
const CAMPOS_COPIAVEIS = [
  'nome', 'fantasia', 'codigo_natureza_juridica', 'CNPJ', 'IE', 'IM', 'CNAE', 'atividade', 'CNAE_secundario',
  'atividade_secundaria', 'grau_de_risco', 'fone_comercial', 'fone_celular', 'email', 'CEP', 'logradouro', 'numero',
  'complemento', 'bairro', 'cidade', 'estado', 'codigo_IBGE', 'regiao', 'informacoes_adicionais', 'id_matriz',
  'cnae_2_0', 'porte_empresa', 'CEP_cobranca', 'logradouro_cobranca', 'numero_cobranca', 'complemento_cobranca',
  'bairro_cobranca', 'cidade_cobranca', 'estado_cobranca', 'codigo_IBGE_cobranca',
] as const

type Payload = Record<string, string | number>

/** campos inteiros no schema do POST /empresa/ (o GET devolve tudo como texto; enviar texto dá D012) */
const INTEIROS = new Set(['grau_de_risco', 'id_matriz', 'id_grupo'])

function tipar(p: Payload): Payload {
  const out: Payload = {}
  for (const [k, v] of Object.entries(p)) {
    if (INTEIROS.has(k)) {
      const n = Number(String(v).trim())
      if (Number.isInteger(n) && n > 0) out[k] = n // inválido/zero: omite
    } else out[k] = typeof v === 'string' ? v : String(v)
  }
  return out
}

export function base(origem: Record<string, unknown> | undefined, dados: Dados): Payload {
  const p: Payload = {}
  if (origem) {
    for (const k of CAMPOS_COPIAVEIS) {
      const v = origem[k]
      if (v !== undefined && v !== null && String(v).trim() !== '' && String(v) !== '0') p[k] = v as string | number
    }
  } else {
    // sem cadastro no SGG: dados do PGR
    const e = dados.empresa
    p.nome = e.razao_social
    p.CNPJ = e.cnpj
    if (e.atividade) p.atividade = e.atividade
    if (e.grau_risco && /^[1-4]$/.test(e.grau_risco)) p.grau_de_risco = Number(e.grau_risco)
  }
  p.situacao = 'Ativa'
  return p
}

/**
 * Telefones e e-mails no POST são LISTAS entre colchetes (exemplo da doc):
 *   fone_comercial "[(55) 3219-1939[Recepção], (99) 9999-9999[Financeiro]]"
 *   email          "[contato@sgg.net.br(Medicina)[Setor tal], user@empresa.com]"
 * O GET devolve "solto" ("31345361", "X@Y.COM(Geral)"); copiado assim o SGG responde D012.
 */
const itensLista = (v: string) =>
  v
    .trim()
    .replace(/^\[(.*)\]$/s, '$1')
    .split(/,(?![^[]*\])/) // vírgula fora de [identificação]
    .map((x) => x.trim())
    .filter(Boolean)

/** "(DD) NNNN-NNNN"/"(DD) NNNNN-NNNN" + sufixos "(WhatsApp)"/"[id]"; sem DDD não dá para formatar → null */
function fone(item: string): string | null {
  const sufixo = item.match(/(\(WhatsApp\))?(\[[^\]]*\])?\s*$/i)?.[0]?.trim() ?? ''
  const dig = item.slice(0, item.length - sufixo.length).replace(/\D/g, '').replace(/^0+/, '')
  if (dig.length !== 10 && dig.length !== 11) return null
  const ddd = dig.slice(0, 2)
  const num = dig.slice(2)
  return `(${ddd}) ${num.slice(0, num.length - 4)}-${num.slice(-4)}${sufixo}`
}

const EMAIL = /^[^\s@()[\]]+@[^\s@()[\]]+\.[^\s@()[\]]+(\((Geral|Medicina|Segurança|Financeiro|Comercial|Diretoria)\))?(\[[^\]]*\])?$/i

export interface Ajuste {
  campo: string
  original: string
  motivo: string
}

/** Normaliza telefones/e-mails p/ o formato de lista; devolve o que precisou omitir/ajustar. */
function contatos(p: Payload): Ajuste[] {
  const ajustes: Ajuste[] = []
  for (const campo of ['fone_comercial', 'fone_celular', 'email'] as const) {
    if (p[campo] === undefined) continue
    const original = String(p[campo])
    const itens = itensLista(original)
    const ok = itens.map((i) => (campo === 'email' ? (EMAIL.test(i) ? i : null) : fone(i)))
    const validos = ok.filter((x): x is string => !!x)
    if (validos.length < itens.length)
      ajustes.push({
        campo,
        original,
        motivo:
          campo === 'email'
            ? 'e-mail fora do formato aceito — omitido'
            : 'telefone sem DDD (ou incompleto) — omitido; ajuste depois no SGG',
      })
    if (validos.length) p[campo] = `[${validos.join(', ')}]`
    else delete p[campo]
  }
  return ajustes
}

export function payloadEmpresaComAjustes(
  origem: Record<string, unknown> | undefined,
  dados: Dados,
  op: { nome?: string; fantasia?: string; matriz?: string },
): { payload: Payload; ajustes: Ajuste[] } {
  const p = base(origem, dados)
  if (op.nome?.trim()) p.nome = op.nome.trim()
  if (op.fantasia?.trim()) p.fantasia = op.fantasia.trim()
  else delete p.fantasia
  if (op.matriz) p.id_matriz = op.matriz
  const ajustes = contatos(p)
  return { payload: tipar(p), ajustes }
}

export function payloadEmpresa(
  origem: Record<string, unknown> | undefined,
  dados: Dados,
  op: { nome?: string; fantasia?: string; matriz?: string },
): Payload {
  return payloadEmpresaComAjustes(origem, dados, op).payload
}
