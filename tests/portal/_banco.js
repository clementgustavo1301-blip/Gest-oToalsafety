// Supabase falso em memória para os testes do portal: só o que api/_portal.js, api/portal.js e
// api/portal-acessos.js usam (select/eq/in/order/range/maybeSingle/single, insert, update, upsert). Dados fictícios.
import { randomUUID } from 'node:crypto'

export function bancoFalso(inicial = {}) {
  const tabelas = Object.fromEntries(Object.entries(inicial).map(([k, v]) => [k, v.map((l) => ({ ...l }))]))
  const unicos = { portal_acessos: ['email'], portal_cache: ['chave'] }
  const chamadas = []

  function consulta(tabela) {
    const filtros = []
    let modo = 'select'
    let valores = null
    let ordem = null
    let faixa = null
    let colunas = null
    // como o Supabase: devolve só as colunas pedidas no select
    const recortar = (l) => (colunas ? Object.fromEntries(colunas.filter((c) => c in l).map((c) => [c, l[c]])) : { ...l })
    const linhas = () => (tabelas[tabela] ??= [])
    const filtrar = () => linhas().filter((l) => filtros.every((f) => f(l)))

    const executar = () => {
      chamadas.push({ tabela, modo, valores })
      if (modo === 'insert') {
        const padrao = tabela === 'portal_acessos'
          ? { id: randomUUID(), ativo: true, restrito: false, sessao_versao: 1, falhas: 0, bloqueado_ate: null, ultimo_acesso: null, criado_em: new Date().toISOString(), senha_gerada_em: new Date().toISOString() }
          : {}
        const novas = (Array.isArray(valores) ? valores : [valores]).map((v) => ({ ...padrao, ...v }))
        for (const nova of novas) {
          for (const c of unicos[tabela] ?? []) {
            if (linhas().some((l) => l[c] === nova[c])) return { data: null, error: { code: '23505', message: 'duplicado' } }
          }
        }
        linhas().push(...novas)
        return { data: novas.map(recortar), error: null }
      }
      if (modo === 'delete') {
        const fica = linhas().filter((l) => !filtros.every((f) => f(l)))
        tabelas[tabela] = fica
        return { data: null, error: null }
      }
      if (modo === 'upsert') {
        const c = unicos[tabela][0]
        const i = linhas().findIndex((l) => l[c] === valores[c])
        if (i >= 0) linhas()[i] = { ...linhas()[i], ...valores }
        else linhas().push({ ...valores })
        return { data: null, error: null }
      }
      if (modo === 'update') {
        const alvo = filtrar()
        // índice único, como no Postgres
        for (const c of unicos[tabela] ?? []) {
          if (c in valores && linhas().some((l) => !alvo.includes(l) && l[c] === valores[c])) return { data: null, error: { code: '23505', message: 'duplicado' } }
        }
        for (const l of alvo) Object.assign(l, valores)
        return { data: alvo.map(recortar), error: null }
      }
      let r = filtrar()
      if (ordem) r = [...r].sort((a, b) => String(a[ordem]).localeCompare(String(b[ordem])))
      if (faixa) r = r.slice(faixa[0], faixa[1] + 1)
      return { data: r.map(recortar), error: null }
    }

    const q = {
      select: (c) => ((colunas = c && c !== '*' ? c.split(',').map((x) => x.trim()) : null), q),
      eq: (c, v) => (filtros.push((l) => l[c] === v), q),
      in: (c, vs) => (filtros.push((l) => vs.includes(l[c])), q),
      order: (c) => ((ordem = c), q),
      range: (a, b) => ((faixa = [a, b]), q),
      insert: (v) => ((modo = 'insert'), (valores = v), q),
      update: (v) => ((modo = 'update'), (valores = v), q),
      upsert: (v) => ((modo = 'upsert'), (valores = v), q),
      delete: () => ((modo = 'delete'), q),
      maybeSingle: async () => {
        const r = executar()
        return { data: r.data?.[0] ?? null, error: r.error }
      },
      single: async () => {
        const r = executar()
        return { data: r.data?.[0] ?? null, error: r.error }
      },
      then: (ok, falha) => Promise.resolve(executar()).then(ok, falha),
    }
    return q
  }

  return {
    from: consulta,
    tabelas,
    chamadas,
    auth: { getUser: async () => ({ data: { user: { id: 'usuario-equipe' } }, error: null }) },
  }
}

// ids fictícios
export const G1 = '11111111-1111-4111-8111-111111111111'
export const G2 = '22222222-2222-4222-8222-222222222222'
export const E1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const E2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
export const E3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
export const E4 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'

/** Dois grupos fictícios: G1 com E1 e E2; G2 com E3 (outro cliente). E4 (do G1) só nos testes que a acrescentam. */
export const baseFicticia = () => ({
  groups: [{ id: G1, name: '01 - GRUPO TESTE' }, { id: G2, name: '02 - OUTRO CLIENTE' }],
  companies: [
    { id: E1, name: 'EMPRESA TESTE UM', cnpj: '11.111.111/0001-11', group_id: G1 },
    { id: E2, name: 'EMPRESA TESTE DOIS', cnpj: '22.222.222/0001-22', group_id: G1 },
    { id: E3, name: 'EMPRESA DE OUTRO CLIENTE', cnpj: '33.333.333/0001-33', group_id: G2 },
  ],
  deliverables: [
    { id: 'd1', company_id: E1, title: ' pgr ', status: 'entregue', validity_date: '2027-01-01', due_date: null, delivered_date: '2025-01-01', data_emissao: null, data_envio: null, ultima_revisao: null, file_name: 'pgr.pdf' },
    { id: 'd2', company_id: E1, title: 'Ordem de Serviço', status: 'pendente', file_name: null },
    { id: 'd3', company_id: E3, title: 'PCMSO', status: 'entregue', file_name: null },
  ],
  trainings: [
    { id: 't1', company_id: E2, title: 'Visita técnica', date: '2026-11-10', time: '09:00', status: 'concluido', activity_type: null, description: 'obs [ACTIVITY_TYPE:Visita] fim' },
    { id: 't2', company_id: E3, title: 'NR-35', date: '2026-11-11', time: '08:00', status: 'agendado', activity_type: 'Treinamento', description: '' },
  ],
  portal_acessos: [],
  portal_acesso_empresas: [],
  portal_cache: [],
})
