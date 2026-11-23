import { useEffect, useRef } from 'react'
import type { Dados } from '../types'

type Escopo = 'principal' | 'todos'

/**
 * Modal de ajuda da opção "Setores do cargo": explica as duas opções com exemplos reais
 * do PGR carregado e permite escolher direto nos cards.
 * Layout: cabeçalho e rodapé fixos, só o corpo rola.
 */
export function AjudaEscopo({
  aberto,
  onFechar,
  escopo,
  onEscolher,
  dados,
}: {
  aberto: boolean
  onFechar: () => void
  escopo: Escopo
  onEscolher: (e: Escopo) => void
  dados?: Dados
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const corpo = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (aberto && !dlg.open) {
      dlg.showModal()
      corpo.current?.scrollTo(0, 0)
    }
    if (!aberto && dlg.open) dlg.close()
  }, [aberto])

  const multi = dados?.cargos.filter((c) => c.ambientes.length > 1) ?? []
  const ex = multi[0]
  const total = dados?.cargos.length ?? 0

  const opcoes: { id: Escopo; titulo: string; resumo: string; efeito: string; exemplo?: React.ReactNode }[] = [
    {
      id: 'principal',
      titulo: 'Só ambiente principal',
      resumo: 'Cada cargo fica só no setor principal do PGR.',
      efeito: '1 vínculo · 1 avaliação de riscos · 1 conjunto de exames por cargo',
      exemplo: ex && (
        <>
          {ex.cargo} → <b>{ex.ambiente_principal}</b>
        </>
      ),
    },
    {
      id: 'todos',
      titulo: 'Todos os ambientes do PGR',
      resumo: 'O cargo fica no setor principal e nos secundários.',
      efeito: 'Avaliação de riscos e exames repetidos em cada setor',
      exemplo: ex && (
        <>
          {ex.cargo} → <b>{ex.ambientes.join(', ')}</b> <span className="muted">({ex.ambientes.length}×)</span>
        </>
      ),
    },
  ]

  return (
    <dialog
      ref={ref}
      className="modal modal-ajuda"
      aria-labelledby="ajuda-escopo-titulo"
      onClose={onFechar}
      onClick={(e) => e.target === ref.current && onFechar()}
    >
      <header className="modal-cab">
        <h3 id="ajuda-escopo-titulo">Setores do cargo</h3>
        <button type="button" className="modal-x" aria-label="Fechar" onClick={onFechar}>
          ×
        </button>
      </header>

      <div className="modal-corpo" ref={corpo}>
        <p className="modal-intro">
          No PGR, cada cargo tem um <b>ambiente principal</b> e, às vezes, <b>ambientes secundários</b> onde também circula.
          Escolha em quais setores do SGG o cargo será vinculado — isso define quantas avaliações de riscos e recomendações
          de exames serão geradas.
        </p>

        <div className="opcoes-ajuda" role="radiogroup" aria-label="Setores do cargo">
          {opcoes.map((o) => {
            const atual = escopo === o.id
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={atual}
                className={`opcao-ajuda${atual ? ' atual' : ''}`}
                onClick={() => onEscolher(o.id)}
              >
                <span className="opcao-topo">
                  <span className="opcao-radio" aria-hidden />
                  <span className="opcao-titulo">{o.titulo}</span>
                  {o.id === 'principal' && <span className="tag-rec">recomendado</span>}
                </span>
                <span className="opcao-resumo">{o.resumo}</span>
                <span className="opcao-efeito">{o.efeito}</span>
                {o.exemplo && <span className="exemplo">{o.exemplo}</span>}
              </button>
            )
          })}
        </div>

        {multi.length > 0 && (
          <section className="afetados">
            <h4>
              Cargos afetados <span className="contagem">{multi.length} de {total}</span>
            </h4>
            <table className="tabela-ajuda">
              <thead>
                <tr>
                  <th>Cargo</th>
                  <th>Principal</th>
                  <th>Secundários</th>
                </tr>
              </thead>
              <tbody>
                {multi.map((c) => (
                  <tr key={c.cargo}>
                    <td>{c.cargo}</td>
                    <td>{c.ambiente_principal}</td>
                    <td className={escopo === 'principal' ? 'fora' : undefined}>
                      {c.ambientes.filter((a) => a !== c.ambiente_principal).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted pequeno">
              {escopo === 'principal'
                ? 'Riscados: setores que ficam de fora com a opção atual. '
                : 'Todos os setores listados serão usados. '}
              Os outros {total - multi.length} cargos têm um ambiente só — as duas opções dão o mesmo resultado.
            </p>
          </section>
        )}
      </div>

      <footer className="modal-rodape">
        <span className="muted pequeno">Mudar a opção só altera o que aparece para revisão. Nada é gravado sem confirmação.</span>
        <button type="button" className="btn btn-primary" onClick={onFechar}>
          Concluir
        </button>
      </footer>
    </dialog>
  )
}
