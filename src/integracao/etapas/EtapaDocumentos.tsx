import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { limparImportacao, processarPdfs, statusLocal } from '../api/local'
import { CadastrarEmpresa } from '../components/CadastrarEmpresa'
import { Card, ErroBox } from '../components/ui'
import type { Dados, SggEmpresa } from '../types'

export function EtapaDocumentos({
  dados,
  onLimpo,
  empresas: empresa,
  idSgg,
  onVincular,
}: {
  dados?: Dados
  onLimpo: () => void
  empresas: UseQueryResult<SggEmpresa[]>
  idSgg?: string
  onVincular: (id: string) => void
}) {
  const qc = useQueryClient()
  const [pgr, setPgr] = useState<File | null>(null)
  const [pcmso, setPcmso] = useState<File | null>(null)
  const status = useQuery({ queryKey: ['local', 'status'], queryFn: statusLocal })
  const confirmar = useRef<HTMLDialogElement>(null)

  const processar = useMutation({
    mutationFn: async () => {
      if (!pgr || !pcmso) throw new Error('Escolha os dois PDFs (PGR e PCMSO).')
      return processarPdfs(pgr, pcmso) // leitura no navegador; nada é enviado
    },
    onSuccess: () => {
      setPgr(null)
      setPcmso(null)
      // novos documentos = outra base: refaz tudo (dados locais e consultas ao SGG)
      return qc.invalidateQueries()
    },
  })

  const limpar = useMutation({
    mutationFn: limparImportacao,
    onSuccess: () => {
      setPgr(null)
      setPcmso(null)
      processar.reset()
      qc.removeQueries({ queryKey: ['sgg'] })
      onLimpo()
      return qc.invalidateQueries({ queryKey: ['local'] })
    },
  })

  const nCargos = dados?.cargos.length ?? 0
  const nRiscos = dados?.cargos.reduce((s, c) => s + c.riscos.length, 0) ?? 0
  const nExames = dados?.cargos.reduce((s, c) => s + c.exames.length, 0) ?? 0
  const cadastros = empresa.data ?? []
  const st = status.data
  const prontos = !!pgr && !!pcmso

  return (
    <>
      <Card
        titulo="1. Documentos (PGR e PCMSO)"
        extra={
          dados && (
            <button className="btn btn-ghost btn-perigo" onClick={() => confirmar.current?.showModal()} disabled={limpar.isPending}>
              ↺ Limpar e começar de novo
            </button>
          )
        }
      >
        {dados && st?.meta && (
          <div className="carregado">
            <span className="carregado-ok">✓</span>
            <div>
              <b>Dados carregados:</b> {dados.empresa.razao_social}
              {dados.formato && <span className="tag-formato">formato {dados.formato}</span>}
              {dados.empresa.unidade && dados.empresa.unidade !== dados.empresa.razao_social && (
                <div className="pequeno">{dados.empresa.unidade}</div>
              )}
              <div className="muted pequeno">
                PGR: {st.meta.pgr} · PCMSO: {st.meta.pcmso}
                {st.lidoEm && ` · lidos em ${new Date(st.lidoEm).toLocaleString('pt-BR')}`}
              </div>
            </div>
          </div>
        )}

        {dados?.avisos && dados.avisos.length > 0 && (
          <details className="avisos-leitura">
            <summary>
              ⚠ {dados.avisos.length} aviso{dados.avisos.length > 1 ? 's' : ''} da leitura — conferir
            </summary>
            <ul>
              {dados.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </details>
        )}

        <p className="muted">
          {dados
            ? 'Para trocar de empresa ou reler, envie os dois PDFs novos e clique em “Ler documentos” — ou limpe tudo e comece de novo.'
            : 'Envie os dois PDFs (PGR e PCMSO) e clique em “Ler documentos”. Formatos aceitos: Sistema ESO, Vida Care e GHER (detectado automaticamente).'}
        </p>
        <div className="grade-2">
          <ArquivoPdf rotulo="PGR" arquivo={pgr} onArquivo={setPgr} />
          <ArquivoPdf rotulo="PCMSO" arquivo={pcmso} onArquivo={setPcmso} />
        </div>
        <div className="acao">
          <button className="btn btn-primary" onClick={() => processar.mutate()} disabled={!prontos || processar.isPending}>
            {processar.isPending ? 'Lendo documentos…' : prontos ? 'Ler documentos' : 'Escolha os dois PDFs'}
          </button>
          {processar.isSuccess && (
            <span className="ok">✓ Documentos lidos{dados?.formato ? ` (formato ${dados.formato})` : ''}.</span>
          )}
        </div>
        {processar.isError && <ErroBox erro={processar.error} />}

        <dialog ref={confirmar} className="modal modal-confirma" onClick={(e) => e.target === confirmar.current && confirmar.current?.close()}>
          <h3>Limpar e começar de novo?</h3>
          <p>
            Apaga os dados lidos de <b>{dados?.empresa.razao_social}</b> e os mapeamentos feitos na tela
            (nomes de agentes/exames, códigos eSocial) guardados neste navegador.
          </p>
          <p className="muted pequeno">
            Não mexe em nada no SGG. Depois é só escolher os PDFs novos.
          </p>
          <div className="acao">
            <button className="btn btn-ghost" onClick={() => confirmar.current?.close()}>
              Cancelar
            </button>
            <button
              className="btn btn-primary btn-perigo-cheio"
              onClick={() => {
                confirmar.current?.close()
                limpar.mutate()
              }}
            >
              Limpar tudo
            </button>
          </div>
        </dialog>
        {limpar.isError && <ErroBox erro={limpar.error} />}
      </Card>

      {dados && (
        <Card
          titulo="Empresa no SGG"
          extra={
            !empresa.isPending &&
            !empresa.isError && <CadastrarEmpresa dados={dados} cadastros={cadastros} idSgg={idSgg} onVincular={onVincular} primario />
          }
        >
          {empresa.isPending ? (
            <p className="muted">Procurando cadastros com o CNPJ {dados.empresa.cnpj}…</p>
          ) : empresa.isError ? (
            <ErroBox erro={empresa.error} />
          ) : cadastros.length === 0 ? (
            <div className="alerta alerta-erro">
              <b>Empresa não cadastrada no SGG</b> (CNPJ {dados.empresa.cnpj}). Use <b>+ Cadastrar empresa</b> — os dados vêm do PGR.
            </div>
          ) : (
            <>
              {!idSgg && (
                <div className="alerta alerta-aviso">
                  <b>Escolha em qual cadastro trabalhar.</b> Há {cadastros.length} cadastros no SGG com o CNPJ{' '}
                  {dados.empresa.cnpj}. As próximas etapas ficam bloqueadas até escolher.
                </div>
              )}
              <EscolhaCadastro cadastros={cadastros} idSgg={idSgg} onVincular={onVincular} />
              <p className="muted pequeno">
                Precisa de outro cadastro com o mesmo CNPJ (ex.: outro programa, nome fantasia diferente)? Use{' '}
                <b>+ Cadastrar empresa</b>.
              </p>
            </>
          )}
        </Card>
      )}

      {dados && (
        <Card titulo="Dados da empresa (PGR)">
          <dl className="dl">
            <dt>Razão social</dt>
            <dd>{dados.empresa.razao_social}</dd>
            <dt>CNPJ</dt>
            <dd>{dados.empresa.cnpj}</dd>
            <dt>CNAE</dt>
            <dd>
              {dados.empresa.cnae} — {dados.empresa.atividade}
            </dd>
            <dt>Grau de risco</dt>
            <dd>{dados.empresa.grau_risco}</dd>
            <dt>PGR</dt>
            <dd>
              {dados.empresa.pgr_inicio} → {dados.empresa.pgr_validade}
            </dd>
            <dt>PCMSO</dt>
            <dd>
              {dados.empresa.pcmso_inicio} → {dados.empresa.pcmso_validade}
            </dd>
          </dl>
          <div className="numeros">
            <div>
              <b>{dados.ambientes.length}</b>setores
            </div>
            <div>
              <b>{nCargos}</b>cargos
            </div>
            <div>
              <b>{nRiscos}</b>riscos
            </div>
            <div>
              <b>{nExames}</b>exames
            </div>
          </div>
        </Card>
      )}
    </>
  )
}

/** Vários cadastros no SGG com o mesmo CNPJ (ex.: programas diferentes, nome fantasia distinto): o usuário escolhe. */
export function EscolhaCadastro({
  cadastros,
  idSgg,
  onVincular,
}: {
  cadastros: SggEmpresa[]
  idSgg?: string
  onVincular: (id: string) => void
}) {
  return (
    <div className="cadastros">
      <p className="pequeno">
        {cadastros.length === 1 ? (
          <>1 cadastro com este CNPJ — vinculado automaticamente.</>
        ) : (
          <>
            <b>{cadastros.length} cadastros</b> com este CNPJ. {idSgg ? 'Trabalhando no marcado:' : 'Clique para escolher:'}
          </>
        )}
      </p>
      <div role="radiogroup" aria-label="Cadastro da empresa no SGG" className="cadastros-lista">
        {cadastros.map((e) => {
          const atual = e.id_empresa === idSgg
          return (
            <button
              key={e.id_empresa}
              type="button"
              role="radio"
              aria-checked={atual}
              className={`cadastro${atual ? ' atual' : ''}`}
              onClick={() => onVincular(e.id_empresa)}
            >
              <span className="opcao-radio" aria-hidden />
              <span className="cadastro-info">
                <b>
                  #{e.id_empresa} · {e.fantasia || e.nome}
                </b>
                <span className="muted pequeno">
                  {e.fantasia && e.fantasia !== e.nome ? `${e.nome} · ` : ''}
                  {[e.cidade, e.estado].filter(Boolean).join('/') || 'sem cidade'}
                  {e.id_matriz ? ` · filial da #${e.id_matriz}` : ''}
                  {e.situacao && e.situacao !== 'Ativo' ? ` · ${e.situacao}` : ''}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Seletor de PDF com área clicável/arrastável e nome do arquivo escolhido. */
export function ArquivoPdf({
  rotulo,
  arquivo,
  onArquivo,
}: {
  rotulo: string
  arquivo: File | null
  onArquivo: (f: File | null) => void
}) {
  const [arrastando, setArrastando] = useState(false)
  const pegar = (f?: File | null) => onArquivo(f && f.type === 'application/pdf' ? f : null)
  return (
    <label
      className={`arquivo${arrastando ? ' arrastando' : ''}${arquivo ? ' escolhido' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault()
        setArrastando(false)
        pegar(e.dataTransfer.files?.[0])
      }}
    >
      <input type="file" accept="application/pdf" onChange={(e) => pegar(e.target.files?.[0])} />
      <span className="arquivo-icone" aria-hidden>
        PDF
      </span>
      <span className="arquivo-info">
        <b>{rotulo}</b>
        <span className="muted pequeno">
          {arquivo ? `${arquivo.name} · ${(arquivo.size / 1024 / 1024).toFixed(1)} MB` : 'Clique ou arraste o PDF aqui'}
        </span>
      </span>
      {arquivo && (
        <button
          type="button"
          className="arquivo-limpar"
          aria-label={`Remover ${rotulo}`}
          onClick={(e) => {
            e.preventDefault()
            onArquivo(null)
          }}
        >
          ×
        </button>
      )}
    </label>
  )
}
