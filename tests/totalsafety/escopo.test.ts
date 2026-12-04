// Escopo do contrato (Cláusula 1) a partir das linhas de cada página. Texto 100% fictício.
import { describe, expect, it } from 'vitest'
import { escopoDoContrato, itensDoEscopo } from '../../src/totalsafety/escopo'

const TIMBRE = ['EMPRESA FICTICIA SERVICOS LTDA', 'Rua Exemplo, 100 - Centro, Cidade - UF']

const contrato: string[][] = [
  [
    ...TIMBRE,
    'CONTRATO DE PRESTAÇÃO DE SERVIÇOS',
    'De um lado, CLIENTE EXEMPLO LTDA, doravante CONTRATANTE.',
    'CLÁUSULA 1 — DO OBJETO',
    '1.1 A CONTRATADA prestará serviços de consultoria',
    'em segurança do trabalho.',
    '1.1.1 Programas e Laudos:',
    'a) PGR - Programa de Gerenciamento de Riscos, conforme NR-',
    '01;',
    'b) PCMSO, conforme NR-07;',
    '1.1.2 Saúde',
    'ocupacional:',
    'a) Exames complementares conforme a',
    'Cláusula 8 deste contrato;',
    '1',
  ],
  [
    ...TIMBRE,
    'b) Gestão de EPI com registro digital;',
    '(i) A biometria fica por conta da',
    'CONTRATANTE.',
    'c) Palestras online.',
    'Parágrafo único - A CONTRATANTE fornecerá as',
    'procurações necessárias.',
    'CLÁUSULA 2 — DO ALINHAMENTO',
    '2.1 Reunião de abertura em até 5 dias.',
    'a) Isto não é escopo.',
    '2',
  ],
]

describe('escopoDoContrato', () => {
  const e = escopoDoContrato(contrato)!

  it('acha a Cláusula 1 e o título', () => {
    expect(e).not.toBeNull()
    expect(e.titulo).toBe('DO OBJETO')
  })

  it('parágrafo 1.1 junta as linhas quebradas', () => {
    expect(e.paragrafos).toEqual([{ numero: '1.1', texto: 'A CONTRATADA prestará serviços de consultoria em segurança do trabalho.' }])
  })

  it('grupos com título sem os dois-pontos (título quebrado em duas linhas)', () => {
    expect(e.grupos.map((g) => [g.numero, g.titulo])).toEqual([
      ['1.1.1', 'Programas e Laudos'],
      ['1.1.2', 'Saúde ocupacional'],
    ])
  })

  it('itens: "NR-" + "01" vira NR-01; "Cláusula 8 deste" no meio do texto não encerra a cláusula', () => {
    expect(e.grupos[0].itens.map((i) => i.texto)).toEqual(['PGR - Programa de Gerenciamento de Riscos, conforme NR-01;', 'PCMSO, conforme NR-07;'])
    expect(e.grupos[1].itens[0].texto).toBe('Exames complementares conforme a Cláusula 8 deste contrato;')
  })

  it('continua na página seguinte sem o timbre nem o número da página', () => {
    expect(e.grupos[1].itens.map((i) => i.letra)).toEqual(['a', 'b', 'c'])
    expect(JSON.stringify(e)).not.toContain('EMPRESA FICTICIA')
    expect(e.grupos[1].itens.at(-1)!.texto).toBe('Palestras online.')
  })

  it('número solto no meio da página é texto (não número de página)', () => {
    const x = escopoDoContrato([['CLÁUSULA 1 — DO OBJETO', '1.1.1 Programas:', 'a) PGR conforme NR-', '01', 'b) PCMSO.']])!
    expect(x.grupos[0].itens[0].texto).toBe('PGR conforme NR-01')
  })

  it('subitem (i) fica no item de cima', () => {
    expect(e.grupos[1].itens[1].sub).toEqual([{ marca: 'i', texto: 'A biometria fica por conta da CONTRATANTE.' }])
  })

  it('Parágrafo único vira observação e a Cláusula 2 fica de fora', () => {
    expect(e.observacoes).toEqual(['A CONTRATANTE fornecerá as procurações necessárias.'])
    expect(JSON.stringify(e)).not.toContain('Reunião de abertura')
    expect(JSON.stringify(e)).not.toContain('Isto não é escopo')
    expect(itensDoEscopo(e)).toBe(5)
  })

  it('aceita "CLÁUSULA PRIMEIRA - DO OBJETO" e contrato sem Cláusula 2', () => {
    const x = escopoDoContrato([['CLÁUSULA PRIMEIRA - DO OBJETO', '1.1.1 Treinamentos:', 'a) NR-35 trabalho em altura.']])!
    expect(x.titulo).toBe('DO OBJETO')
    expect(x.grupos[0].itens[0].texto).toBe('NR-35 trabalho em altura.')
  })

  it('sem Cláusula 1 (ou vazia) → null', () => {
    expect(escopoDoContrato([['Proposta comercial', 'Valor mensal']])).toBeNull()
    expect(escopoDoContrato([['CLÁUSULA 1 — DO OBJETO', 'CLÁUSULA 2 — DOS VALORES']])).toBeNull()
    expect(escopoDoContrato([])).toBeNull()
  })
})
