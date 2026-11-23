import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { sggPost } from '../api/sgg'
import { payloadEmpresaComAjustes } from '../lib/empresa'
import type { Dados, SggEmpresa } from '../types'
import { ErroBox } from './ui'

/**
 * Cadastro de empresa no SGG (POST /empresa/ — doc: docs/API SGG/SGG - Empresa.md).
 * O SGG permite mais de um cadastro com o mesmo CNPJ (ex.: programas diferentes, nome fantasia próprio):
 * copia os dados de um cadastro existente (ou do PDF), o usuário ajusta o nome fantasia, revisa e confirma.
 */

export function CadastrarEmpresa({
  dados,
  cadastros,
  idSgg,
  onVincular,
  primario = false,
}: {
  dados: Dados
  cadastros: SggEmpresa[]
  idSgg?: string
  onVincular: (id: string) => void
  /** botão em destaque (card "Empresa no SGG") */
  primario?: boolean
}) {
  const qc = useQueryClient()
  const ref = useRef<HTMLDialogElement>(null)
  const [origemId, setOrigemId] = useState<string>('')
  const [fantasia, setFantasia] = useState('')
  const [nome, setNome] = useState('')
  const [filial, setFilial] = useState(false)

  const origem = cadastros.find((c) => c.id_empresa === origemId) as Record<string, unknown> | undefined
  const { payload, ajustes } = useMemo(
    () =>
      payloadEmpresaComAjustes(origem, dados, { nome, fantasia, matriz: filial && origem ? String(origem.id_empresa) : undefined }),
    [origem, dados, nome, fantasia, filial],
  )

  const cadastrar = useMutation({
    mutationFn: () => sggPost('empresa', payload),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['sgg', 'empresa'] })
      const id = r.id ?? r.idEmpresa
      if (id) onVincular(String(id)) // passa a usar a empresa nova
    },
  })

  const abrir = () => {
    const ini = idSgg ?? cadastros[0]?.id_empresa ?? ''
    const o = cadastros.find((c) => c.id_empresa === ini) as Record<string, unknown> | undefined
    setOrigemId(ini)
    setFantasia(String(o?.fantasia ?? ''))
    setNome(String(o?.nome ?? dados.empresa.razao_social))
    setFilial(false)
    cadastrar.reset()
    ref.current?.showModal()
  }

  // trocar a origem recarrega nome/fantasia dela
  const trocarOrigem = (id: string) => {
    const o = cadastros.find((c) => c.id_empresa === id) as Record<string, unknown> | undefined
    setOrigemId(id)
    if (o) {
      setFantasia(String(o.fantasia ?? ''))
      setNome(String(o.nome ?? ''))
    }
  }

  const fantasiaRepetida =
    !!fantasia.trim() && cadastros.some((c) => (c.fantasia ?? '').trim().toUpperCase() === fantasia.trim().toUpperCase())
  const novoId = cadastrar.data?.id ?? cadastrar.data?.idEmpresa

  return (
    <>
      <button type="button" className={primario ? 'btn btn-primary' : 'btn btn-ghost btn-pequeno'} onClick={abrir}>
        + Cadastrar empresa
      </button>
      <dialog ref={ref} className="modal modal-ajuda" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <header className="modal-cab">
          <h3>Cadastrar empresa no SGG</h3>
          <button type="button" className="modal-x" aria-label="Fechar" onClick={() => ref.current?.close()}>
            ×
          </button>
        </header>
        <div className="modal-corpo">
          {novoId ? (
            <div className="carregado">
              <span className="carregado-ok">✓</span>
              <div>
                <b>Empresa cadastrada — código #{novoId}.</b>
                <div className="muted pequeno">Ela já foi vinculada: as próximas etapas usam este cadastro.</div>
              </div>
            </div>
          ) : (
            <>
              <p className="modal-intro">
                O SGG permite mais de um cadastro com o mesmo CNPJ (ex.: programas diferentes). Os dados abaixo vêm
                {cadastros.length ? ' de um cadastro existente' : ' do PGR'}; ajuste o <b>nome fantasia</b> para diferenciar.
              </p>
              <div className="form-empresa">
                {cadastros.length > 0 && (
                  <label className="campo">
                    Copiar dados de
                    <select value={origemId} onChange={(e) => trocarOrigem(e.target.value)}>
                      {cadastros.map((c) => (
                        <option key={c.id_empresa} value={c.id_empresa}>
                          #{c.id_empresa} · {c.fantasia || c.nome} {c.cidade ? `(${c.cidade}/${c.estado ?? ''})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="campo">
                  Nome fantasia
                  <input
                    autoFocus
                    value={fantasia}
                    placeholder="ex.: Diferencial"
                    onChange={(e) => setFantasia(e.target.value)}
                  />
                  {fantasiaRepetida && <span className="aviso">Já existe um cadastro com esse nome fantasia.</span>}
                </label>
                <label className="campo">
                  Razão social
                  <input value={nome} onChange={(e) => setNome(e.target.value)} />
                </label>
                <label className="campo">
                  CNPJ
                  <input value={String(payload.CNPJ ?? '')} readOnly />
                </label>
                {origem && (
                  <label className="check">
                    <input type="checkbox" checked={filial} onChange={(e) => setFilial(e.target.checked)} />
                    Cadastrar como <b>filial</b> da #{origemId}
                  </label>
                )}
              </div>
              {ajustes.length > 0 && (
                <div className="alerta alerta-aviso">
                  <b>Ajustes no formato do SGG</b> (telefone/e-mail vão como lista entre colchetes):
                  <ul>
                    {ajustes.map((a) => (
                      <li key={a.campo}>
                        <code>{a.campo}</code> “{a.original}”: {a.motivo}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <details className="saida">
                <summary className="muted pequeno">Ver todos os dados que serão enviados ({Object.keys(payload).length} campos)</summary>
                <pre className="json pequeno">{JSON.stringify(payload, null, 2)}</pre>
              </details>
              {cadastrar.isError && <ErroBox erro={cadastrar.error} />}
            </>
          )}
        </div>
        <footer className="modal-rodape">
          <span className="muted pequeno">POST /empresa/ · grava no SGG (produção)</span>
          {novoId ? (
            <button type="button" className="btn btn-primary" onClick={() => ref.current?.close()}>
              Concluir
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={cadastrar.isPending || !String(payload.nome ?? '').trim() || !payload.CNPJ}
              onClick={() => cadastrar.mutate()}
            >
              {cadastrar.isPending ? 'Cadastrando…' : 'Confirmar cadastro'}
            </button>
          )}
        </footer>
      </dialog>
    </>
  )
}
