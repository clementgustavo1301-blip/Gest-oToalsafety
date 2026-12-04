import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { consultarAso, enviarAso } from '../api/aso'
import { diag } from '../api/diagnostico'
import type { Resultado } from '../api/queries'
import { DataTable } from '../components/DataTable'
import { AcaoCadastro, Badge, Card, ErroBox, ResultadoCel } from '../components/ui'
import { faltaLer, planoAso, type LinhaAso, type OpcoesAso } from '../lib/aso'
import { cpfFormatado } from '../lib/funcionarios'
import { isoDe } from '../lib/plano'
import { helper } from '../lib/tabela'
import type { AsoLido } from '../pdf/aso'

/** Os PDFs e o que foi lido ficam só na memória desta aba (dado de saúde: nada no localStorage). */
interface Lido {
  id: string
  arquivo: File
  total: number
  asos: AsoLido[]
  ignoradas: number[]
  erro?: string
}

const h = helper<LinhaAso>()
let seq = 0

const brDe = (iso: string) => iso.split('-').reverse().join('/')

export function EtapaAso() {
  const qc = useQueryClient()
  const [lidos, setLidos] = useState<Lido[]>([])
  const [arrastando, setArrastando] = useState(false)
  const [progresso, setProgresso] = useState('')
  const [ajustes, setAjustes] = useState<Record<string, { cpf?: string; data?: string }>>({})
  const [escolhas, setEscolhas] = useState<Record<string, string>>({})
  const [op, setOp] = useState<OpcoesAso>({
    servico: 'Não',
    fornecedor: 'ECOCLINIC MEDICINA DO TRABALHO LTDA',
    unidade: 'Ecoclinic Medicina do Trabalho Ltda',
  })
  const [resultados, setResultados] = useState<Record<string, Resultado>>({})
  const [sel, setSel] = useState<LinhaAso[]>([])

  const ler = useMutation({
    mutationFn: async (arquivos: File[]) => {
      const { lerAsos } = await import('../pdf') // pdf.js só é baixado quando precisa
      for (const [i, f] of arquivos.entries()) {
        const onde = `${i + 1} de ${arquivos.length}`
        const inicio = Date.now()
        setProgresso(`Lendo PDF ${onde}…`)
        let novo: Lido = { id: String(++seq), arquivo: f, total: 0, asos: [], ignoradas: [] }
        try {
          novo = { ...novo, ...(await lerAsos(f, (n, t) => setProgresso(`PDF ${onde}: lendo a imagem (${Math.min(n + 1, t)} de ${t})…`))) }
        } catch (e) {
          novo.erro = e instanceof Error ? e.message : String(e)
        }
        setLidos((p) => [...p, novo])
        // diagnóstico: o que faltou ler em cada ASO (nunca os valores nem o nome do arquivo)
        diag('aso_leitura', {
          pdf: novo.id,
          kb: Math.round(f.size / 1024),
          ms: Date.now() - inicio,
          paginas: novo.total,
          ignoradas: novo.ignoradas,
          erro: novo.erro?.slice(0, 200),
          asos: novo.asos.map((a) => ({
            paginas: a.paginas,
            origem: a.origem,
            impede: faltaLer(a),
            faltou: (['nome', 'cnpj', 'data', 'tipo', 'resultado', 'examinador', 'coordenador'] as const).filter((k) => !a[k]),
            exames: a.exames.length,
          })),
        })
      }
    },
    onSettled: () => setProgresso(''),
  })
  const receber = (lista?: FileList | null) => {
    const pdfs = [...(lista ?? [])].filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name))
    // o mesmo arquivo escolhido de novo não entra duas vezes
    const novos = pdfs.filter((f) => !lidos.some((l) => l.arquivo.name === f.name && l.arquivo.size === f.size))
    if (novos.length && !ler.isPending) ler.mutate(novos)
  }

  const itens = useMemo(
    () =>
      lidos.flatMap((l) =>
        l.asos.map((a) => {
          const key = `${l.id}:${a.paginas[0]}`
          return { key, lido: l, aso: { ...a, ...ajustes[key] } }
        }),
      ),
    [lidos, ajustes],
  )

  const chave = (a: AsoLido) => ['sgg', 'aso', a.cpf, a.data ?? '', a.cnpj]
  const consultas = useQueries({
    queries: itens.map(({ aso }) => ({
      queryKey: chave(aso),
      queryFn: ({ signal }: { signal: AbortSignal }) => consultarAso(aso, signal),
      enabled: !faltaLer(aso),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  })
  const consultando = consultas.filter((c) => c.isFetching).length

  const linhas = useMemo(() => {
    const vistos = new Map<string, string>()
    return itens.map(({ key, lido, aso }, i): LinhaAso => {
      const l = planoAso(key, lido.arquivo.name, aso, consultas[i]?.data, op, escolhas[key])
      const erro = consultas[i]?.error
      if (erro && !consultas[i]?.data) return { ...l, status: 'bloqueado', motivo: erro.message }
      if (resultados[key]?.ok) return { ...l, status: 'existe', motivo: undefined }
      const id = `${aso.cpf}|${aso.data}`
      const antes = vistos.get(id)
      if (aso.cpf && antes) return { ...l, status: 'bloqueado', motivo: `Repetido: o mesmo ASO está em ${antes}` }
      vistos.set(id, lido.arquivo.name)
      return l
    })
  }, [itens, consultas, op, escolhas, resultados])

  // diagnóstico: a decisão de cada linha, uma vez por mudança. Só o começo do motivo/aviso (depois do ":" pode ter nome)
  const anotadas = useRef(new Set<string>())
  useEffect(() => {
    if (consultando) return
    for (const [i, l] of linhas.entries()) {
      const cod = consultas[i]?.error ? ((consultas[i].error as { codigo?: string }).codigo ?? 'falha de rede') : undefined
      const d = {
        linha: l.key,
        status: l.status,
        modo: l.modo,
        motivo: cod ?? l.motivo?.split(':')[0],
        avisos: l.avisos.map((a) => a.split(':')[0]),
        clinicos: l.clinicos.length,
        exame: l.exame?.id_exames_lancados,
        manual: !!escolhas[l.key],
        corrigido: !!ajustes[l.key],
      }
      const s = JSON.stringify(d)
      if (anotadas.current.has(s)) continue
      anotadas.current.add(s)
      diag('aso_decisao', d)
    }
  }, [linhas, consultando, consultas, escolhas, ajustes])

  const enviar = useMutation({
    scope: { id: 'sgg' },
    mutationFn: async (lista: LinhaAso[]) => {
      const { separarPaginas } = await import('../pdf')
      for (const l of lista) {
        const it = itens.find((x) => x.key === l.key)
        if (!it) continue
        const r = await enviarAso(l, () => separarPaginas(it.lido.arquivo, l.aso.paginas))
        setResultados((p) => ({ ...p, [l.key]: r }))
        // lançou exame novo (mesmo que tenha parado no meio): a consulta antiga não vale mais
        if (l.modo === 'novo') await qc.invalidateQueries({ queryKey: chave(it.aso) })
      }
    },
  })

  const colunas = useMemo(
    () =>
      h.columns([
        h.accessor('status', {
          header: 'Status',
          cell: (i) => {
            const r = i.row.original
            if (r.status === 'falta') return <span className="badge badge-falta">{r.modo === 'novo' ? 'Lançar e anexar' : 'Anexar'}</span>
            if (r.status === 'existe') return <span className="badge badge-existe">{resultados[r.key]?.msg.includes('D23015') ? 'Já tinha anexo' : 'Enviado'}</span>
            return <Badge status={r.status} titulo={r.motivo} />
          },
        }),
        h.accessor((r) => `${r.aso.nome} ${r.arquivo}`, {
          id: 'nome',
          header: 'Funcionário · PDF',
          cell: (i) => {
            const r = i.row.original
            const pdf = `pág. ${r.aso.paginas.join(', ')} · ${r.arquivo}`
            return (
              <>
                <b className="aso-nome">{r.aso.nome || '(nome não lido)'}</b>
                <span className="muted pequeno aso-arq" title={pdf}>
                  {pdf}
                </span>
              </>
            )
          },
        }),
        h.accessor((r) => r.aso.cpf, {
          id: 'cpf',
          header: 'CPF',
          cell: (i) => {
            const r = i.row.original
            const orig = lidos.flatMap((l) => l.asos.map((a) => ({ k: `${l.id}:${a.paginas[0]}`, a }))).find((x) => x.k === r.key)?.a
            if (!orig || !faltaLer(orig)?.startsWith('CPF')) return <span className="aso-fixo">{cpfFormatado(r.aso.cpf)}</span>
            return (
              <input
                className="inp"
                inputMode="numeric"
                aria-label={`CPF de ${r.aso.nome || 'funcionário'}`}
                placeholder="Só números"
                defaultValue={r.aso.cpf}
                onBlur={(e) => setAjustes((p) => ({ ...p, [r.key]: { ...p[r.key], cpf: e.target.value.replace(/\D/g, '') } }))}
              />
            )
          },
        }),
        h.accessor((r) => r.aso.data ?? '', {
          id: 'data',
          header: 'Data',
          cell: (i) => {
            const r = i.row.original
            const lida = lidos.some((l) => l.asos.some((a) => `${l.id}:${a.paginas[0]}` === r.key && a.data))
            if (lida) return r.aso.data
            return (
              <input
                type="date"
                className="inp"
                aria-label={`Data do ASO de ${r.aso.nome || 'funcionário'}`}
                defaultValue={isoDe(r.aso.data)}
                onBlur={(e) => e.target.value && setAjustes((p) => ({ ...p, [r.key]: { ...p[r.key], data: brDe(e.target.value) } }))}
              />
            )
          },
        }),
        h.accessor((r) => [r.aso.tipo ?? '', r.aso.resultado ?? ''].filter(Boolean).join(' · '), { id: 'tipo', header: 'Tipo · resultado' }),
        h.accessor((r) => r.aso.empresa, { id: 'empresa', header: 'Empresa' }),
        h.accessor((r) => r.exame?.id_exames_lancados ?? '', {
          id: 'exame',
          header: 'Exame no SGG',
          cell: (i) => {
            const r = i.row.original
            if (r.status === 'existe' || !r.clinicos.length) return r.modo === 'novo' && r.status === 'falta' ? <span className="muted pequeno">será lançado</span> : null
            if (r.clinicos.length === 1 && r.exame && r.status === 'falta') return `#${r.exame.id_exames_lancados}`
            return (
              <select
                className="inp"
                aria-label={`Exame de ${r.aso.nome}`}
                value={escolhas[r.key] ?? r.exame?.id_exames_lancados ?? ''}
                onChange={(e) => setEscolhas((p) => ({ ...p, [r.key]: e.target.value }))}
              >
                <option value="" disabled>
                  — escolher —
                </option>
                {r.clinicos.map((c) => (
                  <option key={c.id_exames_lancados} value={c.id_exames_lancados}>
                    #{c.id_exames_lancados} · {brDe(c.data_exames_lancados)} · {c.tipo_exame}
                  </option>
                ))}
                {r.podeLancar && <option value="novo">Lançar um exame novo</option>}
              </select>
            )
          },
        }),
        h.accessor((r) => r.motivo ?? r.avisos.join('; '), {
          id: 'obs',
          header: 'Conferir',
          cell: (i) => <span className={i.getValue() ? 'aviso' : undefined}>{i.getValue()}</span>,
        }),
        h.display({ id: 'res', header: 'Resultado', cell: (i) => <ResultadoCel r={resultados[i.row.original.key]} /> }),
      ]),
    [lidos, escolhas, resultados],
  )

  const faltam = linhas.filter((l) => l.status === 'falta')
  const novos = linhas.filter((l) => l.modo === 'novo' && l.status === 'falta').length
  const enviados = linhas.filter((l) => l.status === 'existe').length
  const bloqueados = linhas.length - faltam.length - enviados
  // colunas vazias não ocupam lugar na tela
  const ocultar = [
    ...(Object.keys(resultados).length ? [] : ['res']),
    ...(linhas.some((l) => l.motivo || l.avisos.length) ? [] : ['obs']),
    ...(enviados < linhas.length ? [] : ['exame']),
  ]
  const ignoradas = lidos.filter((l) => l.erro || l.ignoradas.length)
  const porOcr = linhas.some((l) => l.aso.origem === 'ocr')

  return (
    <>
      <Card
        titulo="ASO — enviar atestados assinados"
        extra={
          lidos.length > 0 && (
            <button
              className="btn btn-ghost"
              disabled={ler.isPending || enviar.isPending}
              onClick={() => {
                setLidos([])
                setAjustes({})
                setEscolhas({})
                setResultados({})
                setSel([])
                qc.removeQueries({ queryKey: ['sgg', 'aso'] })
              }}
            >
              Limpar lista
            </button>
          )
        }
      >
        <p className="muted">
          Escolha um ou vários PDFs. Cada PDF pode ter vários ASOs: eles são separados por funcionário. A aba procura o exame no SGG pelo CPF e pela
          data e anexa o PDF. Se o exame ainda não estiver lá, ele é lançado e o ASO é emitido antes.
        </p>
        <label
          className={`arquivo${arrastando ? ' arrastando' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setArrastando(true)
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => {
            e.preventDefault()
            setArrastando(false)
            receber(e.dataTransfer.files)
          }}
        >
          <input
            type="file"
            accept="application/pdf"
            multiple
            disabled={ler.isPending}
            onChange={(e) => {
              receber(e.target.files)
              e.target.value = ''
            }}
          />
          <span className="arquivo-icone" aria-hidden>
            PDF
          </span>
          <span className="arquivo-info">
            <b>{progresso || (lidos.length ? 'Adicionar mais ASOs' : 'Escolher ASOs')}</b>
            <span className="muted pequeno" role="status">
              {lidos.length ? `${lidos.length} PDF(s) · ${itens.length} ASO(s)` : 'Clique ou arraste os PDFs aqui'}
            </span>
          </span>
        </label>
        {ler.isError && <ErroBox erro={ler.error} />}
        {ignoradas.length > 0 && (
          <div className="alerta alerta-aviso aso-aviso">
            <b>Ficou de fora:</b>
            <ul>
              {ignoradas.map((l) => (
                <li key={l.id}>
                  {l.arquivo.name}: {l.erro ?? `página(s) ${l.ignoradas.join(', ')} não são ASO`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {itens.length > 0 && (
        <Card titulo="ASOs lidos" extra={
            <div className="resumo">
              <span className="badge badge-existe">{enviados} enviado(s)</span>
              <span className="badge badge-falta">{faltam.length} a enviar</span>
              {bloqueados > 0 && <span className="badge badge-bloqueado">{bloqueados} a conferir</span>}
            </div>
          }>
          {consultando > 0 && (
            <p className="muted pequeno" role="status">
              <span className="spinner" aria-hidden /> Consultando o SGG: faltam {consultando}…
            </p>
          )}
          {porOcr && <p className="aviso-box">Alguns PDFs são só imagem e foram lidos por OCR. Confira nome, CPF e data.</p>}
          {novos > 0 && (
            <div className="alerta alerta-aviso">
              <b>{novos === 1 ? '1 exame ainda não está' : `${novos} exames ainda não estão`} no SGG.</b> Ao enviar, o exame é lançado com estes dados:
              <div className="campos-modelo aso-opcoes">
                <label className="campo">
                  Cobrar no financeiro?
                  <select className="inp" value={op.servico} onChange={(e) => setOp((o) => ({ ...o, servico: e.target.value as 'Sim' | 'Não' }))}>
                    <option value="Não">Não, só histórico</option>
                    <option value="Sim">Sim, vai como pendência</option>
                  </select>
                </label>
                <label className="campo">
                  Fornecedor
                  <input className="inp" value={op.fornecedor} onChange={(e) => setOp((o) => ({ ...o, fornecedor: e.target.value }))} />
                </label>
                <label className="campo">
                  Unidade de atendimento
                  <input className="inp" value={op.unidade} onChange={(e) => setOp((o) => ({ ...o, unidade: e.target.value }))} />
                </label>
              </div>
            </div>
          )}
          <DataTable
            data={linhas}
            columns={colunas}
            ocultar={ocultar}
            getRowId={(r) => r.key}
            podeSelecionar={(r) => r.status === 'falta'}
            onSelecao={setSel}
          />
          <AcaoCadastro
            // com linha bloqueada ou consultando, "tudo já está no SGG" seria mentira
            disponiveis={faltam.length || linhas.some((l) => l.status === 'bloqueado') ? undefined : 0}
            selecionados={linhas.filter((l) => l.status === 'falta' && sel.some((s) => s.key === l.key))}
            recurso="exames-realizados-documento"
            verbo="envio"
            executando={enviar.isPending}
            onConfirmar={(i) => enviar.mutate(i)}
          />
          <div className="acao">
            <button className="btn btn-ghost btn-pequeno" disabled={consultando > 0 || enviar.isPending} onClick={() => qc.invalidateQueries({ queryKey: ['sgg', 'aso'] })}>
              Consultar de novo
            </button>
          </div>
        </Card>
      )}
    </>
  )
}
