import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowLeftRight, Building2, CheckCircle2, ClipboardCheck, ExternalLink, FileText, GraduationCap, History, MessageSquare, Paperclip } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AddContractModal, { type DadosContratoModal } from '../components/AddContractModal'
import DeliverablesViewer from '../components/DeliverablesViewer'
import TrainingCalendar from '../components/TrainingCalendar'

// Integração SGG (aba do sistema) dentro da venda; carregada só quando o passo é aberto
const IntegracaoPage = lazy(() => import('../integracao/IntegracaoPage'))
import {
  anexar,
  anexarArquivoContrato,
  anexos,
  cadastrarContrato,
  cadastrarEmpresa,
  comentar,
  comentarios,
  contratosDaEmpresa,
  empresaPorCnpj,
  empresas,
  entregaveisDaEmpresa,
  entregaveisDaVenda,
  ligarEntregaveis,
  grupos,
  historico,
  iniciarVenda,
  lerVenda,
  ligarContrato,
  ligarEmpresa,
  mudarDatasContrato,
  mudarStatus,
  renovacao,
  urlArquivo,
  type CursorComentario,
  type NovaEmpresa,
} from './api'
import { Descricao } from './Descricao'
import { situacao } from './situacao'
import { useVisualizador } from './visualizador'
import { VisualizadorProvider } from './VisualizadorArquivo'
import { classeStatus, dataBr, dataHora, moeda, tamanho } from './formato'
import type { Venda } from './tipos'

const PASSOS = [
  { id: 'empresa', nome: '1. Empresa', icone: Building2 },
  { id: 'entregaveis', nome: '2. Entregáveis', icone: ClipboardCheck },
  { id: 'treinamento', nome: '3. Palestra/Treinamento', icone: GraduationCap },
  { id: 'sgg', nome: '4. Integração SGG', icone: ArrowLeftRight },
  { id: 'acompanhamento', nome: '5. Acompanhamento', icone: CheckCircle2 },
] as const
type Passo = (typeof PASSOS)[number]['id']

const erroMsg = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.')

/** Usuário logado (nome para comentários/anexos/histórico). */
function useAutor() {
  const { user, userProfile } = useAuth() as { user?: { id: string; email?: string }; userProfile?: { name?: string } }
  return { userId: user?.id ?? '', autor: userProfile?.name || user?.email || 'Usuário' }
}

/** Primeira ação na tela tira a venda de "Aguardando iniciar" (vira "Em andamento"). */
function useIniciar(v: Venda) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  return async () => {
    if (v.status !== 'Aguardando iniciar') return
    if (await iniciarVenda(v.id, autor, userId)) {
      qc.invalidateQueries({ queryKey: ['venda', v.id] })
      qc.invalidateQueries({ queryKey: ['vendas'] })
      qc.invalidateQueries({ queryKey: ['historico', v.id] })
    }
  }
}

export function VendaDetalhe({ id }: { id: string }) {
  const navigate = useNavigate()
  const venda = useQuery({ queryKey: ['venda', id], queryFn: () => lerVenda(id) })
  const [passo, setPasso] = useState<Passo>('empresa')
  const v = venda.data

  if (venda.isPending) return <p className="text-subtitle">Carregando venda…</p>
  if (venda.isError || !v)
    return (
      <div className="card">
        <p className="vendas-erro">{venda.isError ? erroMsg(venda.error) : 'Venda não encontrada.'}</p>
        <button className="btn btn-secondary" onClick={() => navigate('/vendas-totalsafety')}>
          <ArrowLeft /> Voltar
        </button>
      </div>
    )

  return (
    <VisualizadorProvider>
      <header className="vendas-topo">
        <div>
          <button className="btn btn-secondary vendas-voltar" onClick={() => navigate('/vendas-totalsafety')}>
            <ArrowLeft /> Vendas
          </button>
          <h1 className="text-h1">{v.titulo}</h1>
          <p className="text-subtitle">
            {[v.empresa_nome, v.cnpj, [v.cidade, v.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')} · recebida em {dataHora(v.recebido_em)}
          </p>
        </div>
        <StatusVenda v={v} />
      </header>

      <nav className="vendas-passos" aria-label="Passos da venda">
        {PASSOS.map((p) => (
          <button key={p.id} className={passo === p.id ? 'ativa' : ''} aria-current={passo === p.id ? 'step' : undefined} onClick={() => setPasso(p.id)}>
            <p.icone size={15} /> {p.nome}
          </button>
        ))}
      </nav>

      {passo === 'empresa' && <PassoEmpresa v={v} />}
      {passo === 'entregaveis' && <PassoEntregaveis v={v} />}
      {passo === 'treinamento' && <PassoTreinamento v={v} />}
      {passo === 'sgg' && <PassoSgg />}
      {passo === 'acompanhamento' && <Acompanhamento v={v} irPara={setPasso} />}

      <DadosVenda v={v} />
    </VisualizadorProvider>
  )
}

/** Etiqueta do status, aviso de renovação e cancelar / reabrir. */
function StatusVenda({ v }: { v: Venda }) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  const r = renovacao(v.contrato?.end_date)
  const mudar = useMutation({
    mutationFn: async (para: 'Cancelado' | 'Em andamento') => {
      if (para === 'Cancelado') {
        const motivo = window.prompt('Cancelar esta venda? Escreva o motivo (vai para os comentários):')
        if (motivo === null) return
        const mudou = await mudarStatus(v.id, v.status, 'Cancelado', autor, userId)
        if (mudou && motivo.trim()) await comentar(v.id, `Venda cancelada: ${motivo.trim()}`, autor, userId)
      } else {
        if (!window.confirm('Reabrir esta venda (volta para Em andamento)?')) return
        await mudarStatus(v.id, 'Cancelado', 'Em andamento', autor, userId)
      }
    },
    onSuccess: () => ['venda', 'vendas', 'historico', 'comentarios'].forEach((c) => qc.invalidateQueries({ queryKey: [c] })),
  })
  return (
    <div className="vendas-status-box">
      <span className={`vendas-status vendas-status-grande ${classeStatus(v.status)}`}>{v.status}</span>
      {v.status !== 'Cancelado' && v.company_id && <span className={`vendas-renov rn-${r.nivel}`}>{r.texto}</span>}
      {v.status === 'Cancelado' ? (
        <button className="btn btn-secondary" disabled={mudar.isPending} onClick={() => mudar.mutate('Em andamento')}>
          Reabrir venda
        </button>
      ) : (
        <button className="btn btn-secondary" disabled={mudar.isPending} onClick={() => mudar.mutate('Cancelado')}>
          Cancelar venda
        </button>
      )}
      {mudar.isError && <span className="vendas-erro">{erroMsg(mudar.error)}</span>}
    </div>
  )
}

function DadosVenda({ v }: { v: Venda }) {
  const campos: [string, string | number | null | undefined][] = [
    ['Valor', moeda(v.valor)],
    ['Funcionários', v.qtd_funcionarios],
    ['Grau de risco', v.grau_risco],
    ['Vendedor(es)', v.vendedores.map((x) => x.nome || x.email).filter(Boolean).join(', ')],
    ['WhatsApp', v.whatsapp],
    ['Agendor', v.agendor_id],
  ]
  return (
    // recolhido por padrão: abre ao clicar em "Dados do card (ClickUp)"
    <details className="card vendas-dados">
      <summary>Dados do card (ClickUp) — valor, vendedor, descrição e escopo</summary>
      <div className="vendas-grade">
        {campos
          .filter(([, x]) => x !== null && x !== undefined && x !== '')
          .map(([r, x]) => (
            <div key={r}>
              <span className="text-subtitle">{r}</span>
              <b>{x}</b>
            </div>
          ))}
        {v.clickup_url && (
          <div>
            <span className="text-subtitle">ClickUp</span>
            <a href={v.clickup_url} target="_blank" rel="noreferrer">
              abrir card <ExternalLink size={12} />
            </a>
          </div>
        )}
      </div>
      <Descricao v={v} />
    </details>
  )
}

// ---------------------------------------------------------------- 1. empresa
function PassoEmpresa({ v }: { v: Venda }) {
  const qc = useQueryClient()
  const lista = useQuery({ queryKey: ['empresas'], queryFn: empresas })
  const gruposQ = useQuery({ queryKey: ['grupos'], queryFn: grupos })
  const ligada = lista.data?.find((e) => e.id === v.company_id)
  const mesmoCnpj = empresaPorCnpj(lista.data ?? [], v.cnpj)
  const regiaoPadrao: NovaEmpresa['regiao'] = (v.cidade ?? '').toLowerCase().startsWith('mossor') ? 'Mossoró' : 'Natal'
  const [form, setForm] = useState<NovaEmpresa>({ nome: v.empresa_nome || v.titulo, cnpj: v.cnpj ?? '', regiao: regiaoPadrao, telefone: v.whatsapp ?? '', novoGrupo: v.empresa_nome || '' })
  const iniciar = useIniciar(v)
  const atualizar = async () => {
    await iniciar()
    qc.invalidateQueries({ queryKey: ['venda', v.id] })
    qc.invalidateQueries({ queryKey: ['vendas'] })
    qc.invalidateQueries({ queryKey: ['empresas'] })
  }
  const ligar = useMutation({ mutationFn: (companyId: string) => ligarEmpresa(v.id, companyId), onSuccess: atualizar })
  const cadastrar = useMutation({
    mutationFn: async () => {
      const e = await cadastrarEmpresa(form)
      await ligarEmpresa(v.id, e.id)
    },
    onSuccess: atualizar,
  })

  if (lista.isPending) return <p className="text-subtitle">Procurando a empresa no sistema…</p>
  if (ligada)
    return (
      <>
        <section className="card">
          <p>
            ✓ Venda ligada à empresa <Link to={`/company/${ligada.id}`}>{ligada.name}</Link> ({ligada.cnpj}).
          </p>
        </section>
        <ContratoVenda v={v} />
      </>
    )
  if (mesmoCnpj)
    return (
      <section className="card">
        <p>
          Já existe no sistema a empresa <b>{mesmoCnpj.name}</b> com o CNPJ {mesmoCnpj.cnpj}.
        </p>
        <button className="btn btn-primary" disabled={ligar.isPending} onClick={() => ligar.mutate(mesmoCnpj.id)}>
          Ligar a venda a esta empresa
        </button>
        {ligar.isError && <p className="vendas-erro">{erroMsg(ligar.error)}</p>}
      </section>
    )

  const set = (k: keyof NovaEmpresa, x: string) => setForm((f) => ({ ...f, [k]: x }))
  return (
    <section className="card">
      <p>
        <b>Empresa não cadastrada.</b> Confira os dados vindos do ClickUp e cadastre:
      </p>
      <div className="vendas-form">
        <label>
          Nome da empresa
          <input className="vendas-inp" value={form.nome} onChange={(e) => set('nome', e.target.value)} />
        </label>
        <label>
          CNPJ
          <input className="vendas-inp" value={form.cnpj} onChange={(e) => set('cnpj', e.target.value)} />
        </label>
        <label>
          Grupo econômico
          <select className="vendas-inp" value={form.grupoId ?? ''} onChange={(e) => setForm((f) => ({ ...f, grupoId: e.target.value || undefined }))}>
            <option value="">+ Novo grupo</option>
            {(gruposQ.data ?? []).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        {!form.grupoId && (
          <label>
            Nome do novo grupo
            <input className="vendas-inp" value={form.novoGrupo ?? ''} onChange={(e) => set('novoGrupo', e.target.value)} />
          </label>
        )}
        <label>
          Região
          <select className="vendas-inp" value={form.regiao} onChange={(e) => set('regiao', e.target.value)}>
            <option value="Natal">Natal</option>
            <option value="Mossoró">Mossoró</option>
          </select>
        </label>
        <label>
          Telefone
          <input className="vendas-inp" value={form.telefone ?? ''} onChange={(e) => set('telefone', e.target.value)} />
        </label>
      </div>
      <button className="btn btn-primary" disabled={!form.nome.trim() || !form.cnpj.trim() || cadastrar.isPending} onClick={() => cadastrar.mutate()}>
        {cadastrar.isPending ? 'Cadastrando…' : 'Cadastrar empresa e ligar à venda'}
      </button>
      {cadastrar.isError && <p className="vendas-erro">{erroMsg(cadastrar.error)}</p>}
    </section>
  )
}

/**
 * Contrato da venda: tabela contracts do sistema (addContract / "Novo Contrato" — o mesmo formulário do sistema).
 * A data de fim mostra quando renovar (aqui, na lista de vendas e no Dashboard em "Contratos Ativos").
 */
function ContratoVenda({ v }: { v: Venda }) {
  const qc = useQueryClient()
  const iniciar = useIniciar(v)
  const abrir = useVisualizador()
  const c = v.contrato
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState(false)
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [escolhido, setEscolhido] = useState('')
  const existentes = useQuery({ queryKey: ['contratos', v.company_id], queryFn: () => contratosDaEmpresa(v.company_id!), enabled: !!v.company_id && !c })
  const atualizar = async () => {
    await iniciar()
    ;['venda', 'vendas', 'contratos'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  }
  const cadastrar = useMutation({
    mutationFn: (d: DadosContratoModal) => cadastrarContrato(v.id, v.company_id!, d),
    onSuccess: async () => {
      setModal(false)
      await atualizar()
    },
  })
  const ligar = useMutation({ mutationFn: (id: string) => ligarContrato(v.id, id), onSuccess: atualizar })
  const salvarDatas = useMutation({
    mutationFn: () => mudarDatasContrato(c!.id, inicio || null, fim || null),
    onSuccess: async () => {
      setEditando(false)
      await atualizar()
    },
  })
  const anexarArquivo = useMutation({ mutationFn: (f: File) => anexarArquivoContrato(c!.id, v.company_id!, f), onSuccess: atualizar })
  const r = renovacao(c?.end_date)
  const erro = cadastrar.error ?? ligar.error ?? salvarDatas.error ?? anexarArquivo.error

  return (
    <section className="card">
      <h3 className="vendas-sub">
        <FileText size={15} /> Contrato
      </h3>
      {c ? (
        <>
          <div className="vendas-grade">
            <div>
              <span className="text-subtitle">Número</span>
              <b>{c.contract_number}</b>
            </div>
            <div>
              <span className="text-subtitle">Início</span>
              <b>{dataBr(c.start_date) || '—'}</b>
            </div>
            <div>
              <span className="text-subtitle">Fim</span>
              <b>{dataBr(c.end_date) || '—'}</b>
            </div>
            {c.value && (
              <div>
                <span className="text-subtitle">Valor</span>
                <b>{moeda(Number(c.value))}</b>
              </div>
            )}
            {c.file_path && (
              <div>
                <span className="text-subtitle">Arquivo</span>
                <button className="vendas-link" onClick={() => abrir({ url: urlArquivo(c.file_path!), nome: `Contrato ${c.contract_number}.${c.file_path!.split('.').pop()}` })}>
                  ver contrato <FileText size={12} />
                </button>
              </div>
            )}
          </div>
          <p className={`vendas-renov rn-${r.nivel}`}>{r.texto}</p>
          {editando ? (
            <div className="vendas-form">
              <label>
                Início
                <input type="date" className="vendas-inp" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </label>
              <label>
                Fim do contrato
                <input type="date" className="vendas-inp" value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
              <div className="vendas-botoes">
                <button className="btn btn-primary" disabled={salvarDatas.isPending} onClick={() => salvarDatas.mutate()}>
                  Salvar datas
                </button>
                <button className="btn btn-secondary" onClick={() => setEditando(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="vendas-botoes">
              <label className={`btn ${c.file_path ? 'btn-secondary' : 'btn-primary'} vendas-upload`}>
                <Paperclip size={14} /> {anexarArquivo.isPending ? 'Enviando…' : c.file_path ? 'Trocar arquivo do contrato' : 'Anexar contrato'}
                <input
                  type="file"
                  hidden
                  accept=".pdf,.doc,.docx"
                  disabled={anexarArquivo.isPending}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) anexarArquivo.mutate(f)
                    e.target.value = ''
                  }}
                />
              </label>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setInicio(c.start_date ?? '')
                  setFim(c.end_date ?? '')
                  setEditando(true)
                }}
              >
                Alterar datas (renovação)
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-subtitle">Cadastre o contrato da venda. A data de fim mostra quando renovar.</p>
          {!!existentes.data?.length && (
            <div className="vendas-botoes">
              <select className="vendas-inp" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
                <option value="">Contrato que a empresa já tem…</option>
                {existentes.data.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.contract_number}
                    {x.end_date ? ` · até ${dataBr(x.end_date)}` : ''}
                  </option>
                ))}
              </select>
              <button className="btn btn-secondary" disabled={!escolhido || ligar.isPending} onClick={() => ligar.mutate(escolhido)}>
                Ligar à venda
              </button>
            </div>
          )}
          <button className="btn btn-primary" onClick={() => setModal(true)}>
            Cadastrar contrato
          </button>
        </>
      )}
      {erro && <p className="vendas-erro">{erroMsg(erro)}</p>}
      {modal && (
        <AddContractModal
          onClose={() => setModal(false)}
          initial={{ description: v.titulo, value: v.valor != null ? v.valor.toFixed(2).replace('.', ',') : '' }}
          onSave={async (d) => {
            try {
              await cadastrar.mutateAsync(d)
            } catch {
              // erro aparece no cartão do contrato
            }
          }}
        />
      )}
    </section>
  )
}

// ---------------------------------------------------------------- 2. entregáveis
// Usa o painel de Entregáveis do sistema (DeliverablesViewer): cartões, "Registrar Entregável" (mesmo formulário),
// Tornar Pendente, editar, anexar PDF. Mostra só os da venda; o que for cadastrado ali é ligado à venda.
function PassoEntregaveis({ v }: { v: Venda }) {
  const qc = useQueryClient()
  const daEmpresa = useQuery({ queryKey: ['entregaveis', v.company_id], queryFn: () => entregaveisDaEmpresa(v.company_id!), enabled: !!v.company_id })
  const daVenda = useQuery({ queryKey: ['venda-entregaveis', v.id], queryFn: () => entregaveisDaVenda(v.id) })
  const [marcados, setMarcados] = useState<string[]>([])
  const iniciar = useIniciar(v)
  const abrir = useVisualizador()
  const atualizar = () => {
    void iniciar()
    qc.invalidateQueries({ queryKey: ['entregaveis', v.company_id] })
    qc.invalidateQueries({ queryKey: ['venda-entregaveis', v.id] })
  }
  const ligar = useMutation({
    mutationFn: (ids: string[]) => ligarEntregaveis(v.id, ids),
    onSuccess: () => {
      setMarcados([])
      atualizar()
    },
  })

  if (!v.company_id) return <section className="card">Cadastre ou ligue a empresa no passo 1 antes dos entregáveis.</section>
  if (daEmpresa.isPending || daVenda.isPending) return <section className="card text-subtitle">Carregando os entregáveis da empresa…</section>
  const naVenda = new Set(daVenda.data ?? [])
  const existentes = (daEmpresa.data ?? []).filter((d) => !naVenda.has(d.id))
  return (
    <>
      <section className="card">
        <p className="text-subtitle">
          Entregáveis desta venda. Use <b>Registrar Entregável</b> para cadastrar (mesmo formulário da tela de Entregáveis) — o que for cadastrado aqui
          já fica ligado à venda.
        </p>
        <DeliverablesViewer
          key={(daVenda.data ?? []).join(',')}
          companyId={v.company_id}
          onlyIds={daVenda.data ?? []}
          onAdded={async (criados) => {
            try {
              await ligarEntregaveis(v.id, criados.map((c) => c.id))
            } catch (e) {
              window.alert(`O entregável foi cadastrado na empresa, mas não foi ligado à venda: ${erroMsg(e)} Use "Ligar entregáveis que a empresa já tem".`)
            }
            atualizar()
          }}
          onUpdate={atualizar}
          onOpenFile={(url, titulo) => abrir({ url, nome: `${titulo}.${url.split('?')[0].split('.').pop()}` })}
        />
      </section>
      {existentes.length > 0 && (
        <details className="card vendas-ligar">
          <summary>Ligar entregáveis que a empresa já tem ({existentes.length})</summary>
          <p className="text-subtitle">Só liga à venda; nada é alterado no entregável.</p>
          <div className="vendas-check">
            {existentes.map((d) => (
              <label key={d.id}>
                <input
                  type="checkbox"
                  checked={marcados.includes(d.id)}
                  onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, d.id] : m.filter((x) => x !== d.id)))}
                />
                {d.title} <span className="text-subtitle">{situacao(d).label}</span>
              </label>
            ))}
          </div>
          <button className="btn btn-secondary" disabled={!marcados.length || ligar.isPending} onClick={() => ligar.mutate(marcados)}>
            Ligar {marcados.length || ''} à venda
          </button>
          {ligar.isError && <p className="vendas-erro">{erroMsg(ligar.error)}</p>}
        </details>
      )}
    </>
  )
}

// ---------------------------------------------------------------- 3. Palestra/Treinamento
// Calendário de treinamentos da empresa (o mesmo da aba Calendário da empresa), com o "Novo Agendamento na Agenda".
function PassoTreinamento({ v }: { v: Venda }) {
  const iniciar = useIniciar(v)
  if (!v.company_id) return <section className="card">Cadastre ou ligue a empresa no passo 1 antes de agendar.</section>
  return (
    <section className="card">
      <p className="text-subtitle">Palestras e treinamentos da empresa. Clique num dia para agendar (mesma tela da Agenda do sistema).</p>
      <TrainingCalendar companyId={v.company_id} onUpdate={() => void iniciar()} />
    </section>
  )
}

// ---------------------------------------------------------------- 4. Integração SGG (a própria aba, aqui dentro)
function PassoSgg() {
  return (
    <section className="card vendas-sgg">
      <Suspense fallback={<p className="text-subtitle">Carregando a Integração SGG…</p>}>
        <IntegracaoPage />
      </Suspense>
    </section>
  )
}

// ---------------------------------------------------------------- 5. acompanhamento ("mini ClickUp")
// Resumo (entregáveis e contrato), comentários da equipe, anexos e auditoria (quem mudou o status e quando) — separados.
// Os entregáveis são geridos no passo 2 (cartões do sistema); aqui só a situação de cada um.

function Acompanhamento({ v, irPara }: { v: Venda; irPara: (p: Passo) => void }) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  const iniciar = useIniciar(v)
  const abrir = useVisualizador()
  // comentários em páginas (mais novos primeiro); 'Carregar mais' busca a próxima
  const coms = useInfiniteQuery({
    queryKey: ['comentarios', v.id],
    queryFn: ({ pageParam }) => comentarios(v.id, pageParam),
    initialPageParam: null as CursorComentario,
    getNextPageParam: (ultima) => ultima.proximo ?? undefined,
  })
  const arqs = useQuery({ queryKey: ['anexos', v.id], queryFn: () => anexos(v.id) })
  const hist = useQuery({ queryKey: ['historico', v.id], queryFn: () => historico(v.id) })
  const daEmpresa = useQuery({ queryKey: ['entregaveis', v.company_id], queryFn: () => entregaveisDaEmpresa(v.company_id!), enabled: !!v.company_id })
  const daVenda = useQuery({ queryKey: ['venda-entregaveis', v.id], queryFn: () => entregaveisDaVenda(v.id) })
  const [texto, setTexto] = useState('')
  const recarregar = (...chaves: string[]) => chaves.forEach((c) => qc.invalidateQueries({ queryKey: [c] }))

  const enviarComentario = useMutation({
    mutationFn: () => comentar(v.id, texto, autor, userId),
    onSuccess: () => {
      setTexto('')
      recarregar('comentarios')
      void iniciar()
    },
  })
  const enviarAnexo = useMutation({
    mutationFn: (f: File) => anexar(v.id, f, autor, userId),
    onSuccess: () => {
      recarregar('anexos')
      void iniciar()
    },
  })

  const naVenda = new Set(daVenda.data ?? [])
  const itens = (daEmpresa.data ?? []).filter((d) => naVenda.has(d.id))
  const feitos = itens.filter((d) => situacao(d).concluido).length
  const r = renovacao(v.contrato?.end_date)

  // mais novos primeiro
  // (o Map evita repetir se a mesma linha vier em duas páginas)
  const listaComentarios = [...new Map((coms.data?.pages ?? []).flatMap((p) => p.itens).map((c) => [c.id, c])).values()]
  const auditoria = [...(hist.data ?? [])].reverse()

  return (
    <div className="vendas-acomp">
      <div className="vendas-acomp-principal">
        <section className="card">
          <div className="vendas-cab">
            <h3 className="vendas-sub">
              <ClipboardCheck size={15} /> Entregáveis
            </h3>
            <button className="btn btn-secondary" onClick={() => irPara('entregaveis')}>
              Gerenciar no passo 2
            </button>
          </div>
          {daEmpresa.isPending || daVenda.isPending ? (
            <p className="text-subtitle">Carregando…</p>
          ) : !itens.length ? (
            <p className="text-subtitle">Nenhum entregável ligado a esta venda ainda.</p>
          ) : (
            <>
              <div className="vendas-progresso" aria-label={`${feitos} de ${itens.length} concluídos`}>
                <div style={{ width: `${Math.round((feitos / itens.length) * 100)}%` }} />
              </div>
              <p className="text-subtitle">
                <b>{feitos}</b> de <b>{itens.length}</b> concluídos
              </p>
              <ul className="vendas-itens">
                {itens.map((d) => {
                  const s = situacao(d)
                  return (
                    <li key={d.id}>
                      <span className="vendas-item-nome">{d.title}</span>
                      <span className="text-subtitle">{s.validade ? `validade ${s.validade}` : ''}</span>
                      <span className="vendas-etiqueta" style={{ color: s.color, background: s.bg }}>
                        {s.icon} {s.label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          <div className="vendas-cab vendas-cab-contrato">
            <span>
              <FileText size={14} /> Contrato {v.contrato ? <b>{v.contrato.contract_number}</b> : null}
            </span>
            <span className={`vendas-renov rn-${r.nivel}`}>{r.texto}</span>
          </div>
        </section>

        <section className="card">
          <h3 className="vendas-sub">
            <MessageSquare size={15} /> Comentários
          </h3>
          <div className="vendas-comentar">
            <textarea className="vendas-inp" rows={2} placeholder="Escreva um comentário…" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <button className="btn btn-primary" disabled={!texto.trim() || enviarComentario.isPending} onClick={() => enviarComentario.mutate()}>
              Comentar
            </button>
          </div>
          {enviarComentario.isError && <p className="vendas-erro">{erroMsg(enviarComentario.error)}</p>}
          <ul className="vendas-feed">
            {listaComentarios.map((c) => (
              <li key={c.id}>
                <span className="vendas-avatar" aria-hidden>
                  {(c.autor ?? '?').trim().charAt(0).toUpperCase()}
                </span>
                <div>
                  <span className="text-subtitle">
                    <b>{c.autor}</b> · {dataHora(c.created_at)}
                  </span>
                  <p>{c.texto}</p>
                </div>
              </li>
            ))}
            {!listaComentarios.length && !coms.isPending && <li className="text-subtitle">Nenhum comentário.</li>}
          </ul>
          {coms.isError && <p className="vendas-erro">{erroMsg(coms.error)}</p>}
          {coms.hasNextPage && (
            <button className="btn btn-secondary vendas-mais" disabled={coms.isFetchingNextPage} onClick={() => coms.fetchNextPage()}>
              {coms.isFetchingNextPage ? 'Carregando…' : 'Carregar mais comentários'}
            </button>
          )}
        </section>
      </div>

      <div className="vendas-acomp-principal vendas-acomp-lado">
        <section className="card">
          <h3 className="vendas-sub">
            <Paperclip size={15} /> Anexos
          </h3>
          <ul className="vendas-anexos">
            {v.anexos_clickup.map((a) => (
              <li key={a.id}>
                {/* do ClickUp: exige login lá e não pode ser exibido dentro do sistema → aba nova */}
                <a href={a.url ?? v.clickup_url ?? '#'} target="_blank" rel="noreferrer" title="Abre no ClickUp (pede login no ClickUp)">
                  {a.nome} <ExternalLink size={11} />
                </a>
                <span className="text-subtitle">ClickUp · {tamanho(a.tamanho)}</span>
              </li>
            ))}
            {(arqs.data ?? []).map((a) => (
              <li key={a.id}>
                <button className="vendas-link" onClick={() => abrir({ url: urlArquivo(a.caminho), nome: a.nome })}>
                  {a.nome}
                </button>
                <span className="text-subtitle">
                  {a.autor} · {dataHora(a.created_at)} · {tamanho(a.tamanho)}
                </span>
              </li>
            ))}
            {!v.anexos_clickup.length && !arqs.data?.length && <li className="text-subtitle">Nenhum anexo.</li>}
          </ul>
          <label className="btn btn-secondary vendas-upload">
            {enviarAnexo.isPending ? 'Enviando…' : '+ Anexar arquivo'}
            <input
              type="file"
              hidden
              disabled={enviarAnexo.isPending}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) enviarAnexo.mutate(f)
                e.target.value = ''
              }}
            />
          </label>
          {enviarAnexo.isError && <p className="vendas-erro">{erroMsg(enviarAnexo.error)}</p>}
        </section>

        <section className="card">
          <h3 className="vendas-sub">
            <History size={15} /> Auditoria
          </h3>
          <p className="text-subtitle">Mudanças de status da venda: quem e quando.</p>
          <ul className="vendas-auditoria">
            {auditoria.map((h) => (
              <li key={h.id}>
                <span className="text-subtitle">
                  {dataHora(h.created_at)} · {h.autor}
                </span>
                <span>
                  {h.de ?? '—'} → <b>{h.para}</b>
                </span>
              </li>
            ))}
            {!auditoria.length && <li className="text-subtitle">Nenhuma mudança ainda.</li>}
          </ul>
        </section>
      </div>
    </div>
  )
}
