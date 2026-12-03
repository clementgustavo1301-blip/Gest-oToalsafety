// O visualizador só embute o que o navegador mostra (PDF e imagem); o resto abre em aba nova.
import { describe, expect, it } from 'vitest'
import { tipoDoArquivo } from '../../src/totalsafety/visualizador'

describe('tipoDoArquivo', () => {
  it.each([
    ['contrato.pdf', 'pdf'],
    ['CONTRATO.PDF', 'pdf'],
    ['contracts/emp/abc_123.pdf', 'pdf'],
    ['http://x/storage/v1/object/public/documents/a/b.pdf?download=', 'pdf'],
    ['foto.JPG', 'imagem'],
    ['print.png', 'imagem'],
    ['planilha.xlsx', 'outro'],
    ['proposta.docx', 'outro'],
    ['sem-extensao', 'outro'],
  ])('%s → %s', (nome, tipo) => expect(tipoDoArquivo(nome)).toBe(tipo))
})
