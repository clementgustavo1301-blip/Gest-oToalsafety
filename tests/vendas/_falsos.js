// Apoio aos testes da Venda Totalsafety: card do ClickUp FICTÍCIO (o repositório é público — nada de dados
// reais de cliente) e um Supabase falso que registra as chamadas.

/** Card no formato do GET de tarefa da API do ClickUp (drop_down com índice da opção, como a API devolve). */
export function cardFalso(mudar = {}) {
  const base = {
    id: 'abc123xyz',
    name: '1000 - EMPRESA TESTE - TOTALSAFETY 2026',
    url: 'https://app.clickup.com/t/abc123xyz',
    status: { status: 'ganho' },
    text_content: 'Empresa: EMPRESA TESTE LTDA\nDescrição:\nCLIENTE TOTALSAFETY - 10 FUNCIONÁRIOS',
    markdown_description: '**Empresa:** EMPRESA TESTE LTDA\n**Descrição:**\nCLIENTE TOTALSAFETY - 10 FUNCIONÁRIOS',
    due_date: '1824879600000',
    attachments: [{ id: 'anx1', title: 'contrato.pdf', url: 'https://exemplo.invalid/contrato.pdf', size: 1000, date: '1764000000000' }],
    custom_fields: [
      { name: 'CNPJ', type: 'short_text', value: '00.000.000/0001-91' },
      { name: 'Cidade', type: 'drop_down', value: 1, type_config: { options: [{ id: 'c0', name: 'Natal', orderindex: 0 }, { id: 'c1', name: 'Mossoró', orderindex: 1 }] } },
      { name: 'Estado', type: 'drop_down', value: 'e0', type_config: { options: [{ id: 'e0', name: 'RN', orderindex: 0 }] } },
      { name: 'Contratação', type: 'drop_down', value: 0, type_config: { options: [{ id: 't0', name: 'TOTALSAFETY', orderindex: 0 }, { id: 't1', name: 'AVULSO', orderindex: 1 }] } },
      { name: 'Grau de Risco', type: 'drop_down', value: 2, type_config: { options: [{ name: '1', orderindex: 0 }, { name: '2', orderindex: 1 }, { name: '3', orderindex: 2 }] } },
      { name: 'Quantidade de Funcionários', type: 'number', value: '10' },
      { name: '💸 Oportunidade', type: 'currency', value: '12345.5' },
      { name: 'Id Agendor', type: 'short_text', value: '999' },
      { name: 'Whatsapp', type: 'phone', value: '+5584000000000' },
      { name: 'VENDEDOR', type: 'users', value: [{ username: 'vendedor teste', email: 'vendedor@exemplo.invalid' }] },
    ],
  }
  return { ...base, ...mudar }
}

/** Troca o valor de um campo personalizado do card. */
export function comCampo(card, nome, valor) {
  return { ...card, custom_fields: card.custom_fields.map((c) => (c.name === nome ? { ...c, value: valor } : c)) }
}

/**
 * Supabase falso: from(tabela) devolve uma cadeia que guarda as operações; o resultado vem de
 * responder({ tabela, ops }) — no fim da cadeia (single/maybeSingle) ou ao aguardar a cadeia.
 */
export function supabaseFalso(responder) {
  const chamadas = []
  const sb = {
    chamadas,
    from(tabela) {
      const ops = []
      const registro = { tabela, ops }
      chamadas.push(registro)
      const resolver = () => Promise.resolve(responder(registro) ?? { data: null, error: null })
      const cadeia = new Proxy(
        {},
        {
          get(_, nome) {
            if (nome === 'then') return (ok, falha) => resolver().then(ok, falha)
            return (...args) => {
              ops.push([nome, ...args])
              return nome === 'single' || nome === 'maybeSingle' ? resolver() : cadeia
            }
          },
        },
      )
      return cadeia
    },
  }
  return sb
}

/** Primeira operação com esse nome (ex.: 'upsert') numa chamada registrada. */
export const op = (registro, nome) => registro.ops.find((o) => o[0] === nome)
