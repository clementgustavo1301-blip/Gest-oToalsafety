import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Info,
  ClipboardCheck,
  ExternalLink,
  FileText,
  GraduationCap,
  History,
  MessageSquare,
  Paperclip,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AddContractModal, { type DadosContratoModal } from '../components/AddContractModal'
import EditCompanyModal from '../components/EditCompanyModal'
import type { EmpresaSistema, GrupoSistema } from '../services/storageService'
import DeliverablesViewer from '../components/DeliverablesViewer'
import TrainingCalendar from '../components/TrainingCalendar'

// Integração SGG (aba do sistema) dentro do Totalsafety; carregada só quando o passo é aberto
const IntegracaoPage = lazy(() => import('../integracao/IntegracaoPage'))
import {
  anexar,
  anexarArquivoContrato,
  anexos,
  cadastrarContrato,
  cadastrarEmpresa,
  cadastrarGrupo,
  comentar,
  comentarios,
  contratosDisponiveis,
  definirContratoGrupo,
  definirGrupo,
  desmarcarEmpresa,
  empresaPorCnpj,
  empresaRegistroGrupo,
  empresas,
  entregaveisDaEmpresa,
  entregaveisDoTotalsafety,
  equipeDaEmpresa,
  grupos,
  historico,
  iniciarTotalsafety,
  lerTotalsafety,
  ligarContratoEmpresa,
  ligarContratoGrupo,
  ligarEntregaveis,
  marcarEmpresa,
  mudarDatasContrato,
  mudarStatus,
  qtdEmpresas,
  renovacao,
  renovacaoDoTotalsafety,
  salvarEmpresa,
  treinamentosDaEmpresa,
  urlArquivo,
  type AlvoContrato,
  type CursorComentario,
  type EquipeEmpresa,
  type NovaEmpresa,
} from './api'
import { useAviso, useConfirmar } from './aviso'
import { AvisoProvider } from './AvisoConfirmacao'
import { Descricao } from './Descricao'
import { EscopoContrato } from './EscopoContrato'
import { checklistDoTotalsafety, ehVisita, ORDEM_GRUPO, resumoEntregaveis, resumoTreinamentos, type ItemChecklist, type ResumoTreinamentos } from './resumo'
import { situacao } from './situacao'
import { useVisualizador } from './visualizador'
import { VisualizadorProvider } from './VisualizadorArquivo'
import { classeStatus, dataBr, dataHora, moeda, tamanho } from './formato'
import type { Contrato, Empresa, Entregavel, Grupo, Totalsafety } from './tipos'

const PASSOS = [
  { id: 'empresa', nome: '1. Grupo e empresas', icone: Building2 },
  { id: 'entregaveis', nome: '2. Entregáveis', icone: ClipboardCheck },
  { id: 'treinamento', nome: '3. Palestras/Treinamentos/Visitas', icone: GraduationCap },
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

/** Primeira ação na tela tira o Totalsafety de "Aguardando iniciar" (vira "Em andamento"). */
function useIniciar(v: Totalsafety) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  return async () => {
    if (v.status !== 'Aguardando iniciar') return
    if (await iniciarTotalsafety(v.id, autor, userId)) {
      qc.invalidateQueries({ queryKey: ['totalsafety', v.id] })
      qc.invalidateQueries({ queryKey: ['totalsafety-lista'] })
      qc.invalidateQueries({ queryKey: ['historico', v.id] })
    }
  }
}

export function TotalsafetyDetalhe({ id }: { id: string }) {
  const navigate = useNavigate()
  const registro = useQuery({ queryKey: ['totalsafety', id], queryFn: () => lerTotalsafety(id) })
  const [passo, setPasso] = useState<Passo>('empresa')
  // filtro por empresa dos passos 2, 3 e 5: o mesmo ao trocar de passo
  const [filtro, setFiltro] = useState('todas')
  const v = registro.data

  if (registro.isPending) return <p className="text-subtitle">Carregando contrato…</p>
  if (registro.isError || !v)
    return (
      <div className="card">
        <p className="totalsafety-erro">{registro.isError ? erroMsg(registro.error) : 'Contrato não encontrado.'}</p>
        <button className="btn btn-secondary" onClick={() => navigate('/totalsafety')}>
          <ArrowLeft /> Voltar
        </button>
      </div>
    )

  // empresa filtrada que saiu do Totalsafety: volta para "todas"
  const filtroValido = v.empresas.some((e) => e.company_id === filtro) ? filtro : 'todas'
  const fp = { filtro: filtroValido, setFiltro }
  return (
    <AvisoProvider>
      <VisualizadorProvider>
        <header className="totalsafety-topo">
          <div>
            <button className="btn btn-secondary totalsafety-voltar" onClick={() => navigate('/totalsafety')}>
              <ArrowLeft /> Totalsafety
            </button>
            <h1 className="text-h1">{v.titulo}</h1>
            <p className="text-subtitle">
              {[v.empresa_nome, v.cnpj, [v.cidade, v.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')} · recebido em {dataHora(v.recebido_em)}
              {v.grupo && (
                <>
                  {' '}
                  · grupo <b>{v.grupo.name}</b> ({qtdEmpresas(v.empresas.length)})
                </>
              )}
            </p>
          </div>
          <StatusTotalsafety v={v} />
        </header>

        <nav className="totalsafety-passos" aria-label="Passos do contrato">
          {PASSOS.map((p) => (
            <button key={p.id} className={passo === p.id ? 'ativa' : ''} aria-current={passo === p.id ? 'step' : undefined} onClick={() => setPasso(p.id)}>
              <p.icone size={15} /> {p.nome}
            </button>
          ))}
        </nav>

        {passo === 'empresa' && <PassoEmpresa v={v} />}
        {passo === 'entregaveis' && <PassoEntregaveis v={v} {...fp} />}
        {passo === 'treinamento' && <PassoTreinamento v={v} {...fp} />}
        {passo === 'sgg' && <PassoSgg />}
        {passo === 'acompanhamento' && <Acompanhamento v={v} irPara={setPasso} {...fp} />}

        <DadosTotalsafety v={v} />
      </VisualizadorProvider>
    </AvisoProvider>
  )
}

/** Etiqueta do status, aviso de renovação e cancelar / reabrir. */
function StatusTotalsafety({ v }: { v: Totalsafety }) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  const aviso = useAviso()
  const r = renovacaoDoTotalsafety(v)
  const mudar = useMutation({
    mutationFn: async ({ para, motivo }: { para: 'Cancelado' | 'Em andamento'; motivo?: string }) => {
      if (para === 'Cancelado') {
        const mudou = await mudarStatus(v.id, v.status, 'Cancelado', autor, userId)
        if (mudou && motivo?.trim()) await comentar(v.id, `Contrato cancelado: ${motivo.trim()}`, autor, userId)
      } else {
        await mudarStatus(v.id, 'Cancelado', 'Em andamento', autor, userId)
      }
    },
    onSuccess: () => ['totalsafety', 'totalsafety-lista', 'historico', 'comentarios'].forEach((c) => qc.invalidateQueries({ queryKey: [c] })),
  })
  const cancelar = async () => {
    const res = await aviso({
      titulo: 'Cancelar este contrato?',
      mensagem: 'O contrato fica como Cancelado (dá para reabrir depois). O motivo vai para os comentários.',
      campo: { rotulo: 'Motivo (opcional)', placeholder: 'Ex.: cliente desistiu' },
      botao: 'Cancelar contrato',
      perigo: true,
    })
    if (res.ok) mudar.mutate({ para: 'Cancelado', motivo: res.texto })
  }
  const reabrir = async () => {
    const res = await aviso({ titulo: 'Reabrir este contrato?', mensagem: 'Ela volta para Em andamento.', botao: 'Reabrir contrato' })
    if (res.ok) mudar.mutate({ para: 'Em andamento' })
  }
  return (
    <div className="totalsafety-status-box">
      <span className={`totalsafety-status totalsafety-status-grande ${classeStatus(v.status)}`}>{v.status}</span>
      {v.status !== 'Cancelado' && v.empresas.length > 0 && <span className={`totalsafety-renov rn-${r.nivel}`}>{r.texto}</span>}
      {v.status === 'Cancelado' ? (
        <button className="btn btn-secondary" disabled={mudar.isPending} onClick={() => void reabrir()}>
          Reabrir contrato
        </button>
      ) : (
        <button className="btn btn-secondary" disabled={mudar.isPending} onClick={() => void cancelar()}>
          Cancelar contrato
        </button>
      )}
      {mudar.isError && <span className="totalsafety-erro">{erroMsg(mudar.error)}</span>}
    </div>
  )
}

function DadosTotalsafety({ v }: { v: Totalsafety }) {
  const campos: [string, string | number | null | undefined][] = [
    // valor só para Admin da Diretoria / IPA (o banco nem devolve para os outros)
    ['Valor', v.verValor ? moeda(v.valor) : null],
    ['Funcionários', v.qtd_funcionarios],
    ['Grau de risco', v.grau_risco],
    ['Vendedor(es)', v.vendedores.map((x) => x.nome || x.email).filter(Boolean).join(', ')],
    ['WhatsApp', v.whatsapp],
    ['Agendor', v.agendor_id],
  ]
  return (
    // recolhido por padrão: abre ao clicar em "Dados do card (ClickUp)"
    <details className="card totalsafety-dados">
      <summary>Dados do card (ClickUp) — {v.verValor ? 'valor, ' : ''}vendedor, descrição e escopo</summary>
      <div className="totalsafety-grade">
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

// ---------------------------------------------------------------- 1. grupo e empresas
// O Totalsafety é do GRUPO: escolhe o grupo, marca as empresas do grupo que o contrato cobre (ou cadastra novas no
// grupo) e define se o contrato vale para todo o grupo (um só) ou se é um por empresa.
function PassoEmpresa({ v }: { v: Totalsafety }) {
  const qc = useQueryClient()
  const lista = useQuery({ queryKey: ['empresas'], queryFn: empresas })
  const gruposQ = useQuery({ queryKey: ['grupos'], queryFn: grupos })
  const iniciar = useIniciar(v)
  const atualizar = async () => {
    await iniciar()
    ;['totalsafety', 'totalsafety-lista', 'empresas', 'grupos', 'contratos'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  }

  if (lista.isPending || gruposQ.isPending) return <p className="text-subtitle">Carregando grupos e empresas do sistema…</p>
  if (lista.isError || gruposQ.isError) return <p className="totalsafety-erro">{erroMsg(lista.error ?? gruposQ.error)}</p>
  return (
    <>
      <GrupoTotalsafety v={v} lista={lista.data} gruposLista={gruposQ.data} atualizar={atualizar} />
      {v.group_id && <EmpresasTotalsafety v={v} lista={lista.data} gruposLista={gruposQ.data} atualizar={atualizar} />}
      {v.group_id && <ContratosTotalsafety v={v} />}
    </>
  )
}

/** Grupo do Totalsafety: sugestão pelo CNPJ do card, escolher um grupo do sistema ou cadastrar um novo. */
function GrupoTotalsafety({ v, lista, gruposLista, atualizar }: { v: Totalsafety; lista: Empresa[]; gruposLista: Grupo[]; atualizar: () => Promise<void> }) {
  const [trocando, setTrocando] = useState(false)
  const [escolhido, setEscolhido] = useState('')
  const [novo, setNovo] = useState(v.empresa_nome || '')
  const sugestao = empresaPorCnpj(lista, v.cnpj)
  const grupoSugerido = sugestao?.groupId ? gruposLista.find((g) => g.id === sugestao.groupId) : undefined
  const confirmar = useConfirmar()
  const confirmaTroca = async () =>
    !v.group_id ||
    !v.empresas.length ||
    confirmar({
      titulo: 'Trocar o grupo do contrato?',
      mensagem: `${v.empresas.length === 1 ? 'A empresa marcada sai' : `As ${qtdEmpresas(v.empresas.length)} marcadas saem`}${v.contrato_grupo ? ' e o contrato do grupo deixa de aparecer aqui' : ''}. Os contratos e entregáveis continuam no sistema.`,
      botao: 'Trocar grupo',
      perigo: true,
    })
  const usar = useMutation({
    mutationFn: async ({ groupId, marcar }: { groupId: string; marcar?: string }) => {
      await definirGrupo(v.id, groupId, v.group_id)
      if (marcar) await marcarEmpresa(v.id, marcar)
    },
    onSuccess: async () => {
      setTrocando(false)
      await atualizar()
    },
  })
  const criar = useMutation({
    mutationFn: async () => {
      const g = await cadastrarGrupo(novo)
      await definirGrupo(v.id, g.id, v.group_id)
    },
    onSuccess: async () => {
      setTrocando(false)
      await atualizar()
    },
  })
  const ocupado = usar.isPending || criar.isPending
  const erro = usar.error ?? criar.error

  if (v.group_id && !trocando)
    return (
      <section className="card totalsafety-cab">
        <h3 className="totalsafety-sub">
          <Building2 size={15} /> Grupo: {v.grupo?.name ?? '—'}
        </h3>
        <button className="btn btn-secondary" onClick={() => setTrocando(true)}>
          Trocar grupo
        </button>
      </section>
    )
  return (
    <section className="card">
      <h3 className="totalsafety-sub">
        <Building2 size={15} /> Grupo econômico
      </h3>
      {sugestao && sugestao.groupId !== v.group_id && (
        <div className="totalsafety-sugestao">
          <span>
            O CNPJ do card ({v.cnpj}) é da empresa <b>{sugestao.name}</b>
            {grupoSugerido ? (
              <>
                , do grupo <b>{grupoSugerido.name}</b>
              </>
            ) : null}
            .
          </span>
          {sugestao.groupId && (
            <button className="btn btn-primary" disabled={ocupado} onClick={async () => (await confirmaTroca()) && usar.mutate({ groupId: sugestao.groupId!, marcar: sugestao.id })}>
              Usar este grupo e marcar a empresa
            </button>
          )}
        </div>
      )}
      <div className="totalsafety-botoes">
        <select className="totalsafety-inp" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
          <option value="">Grupo que já existe no sistema…</option>
          {[...gruposLista]
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
            .map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
        </select>
        <button className="btn btn-secondary" disabled={!escolhido || ocupado} onClick={async () => (await confirmaTroca()) && usar.mutate({ groupId: escolhido })}>
          Usar este grupo
        </button>
      </div>
      <div className="totalsafety-botoes">
        <input className="totalsafety-inp" placeholder="Nome do novo grupo" value={novo} onChange={(e) => setNovo(e.target.value)} />
        <button className="btn btn-secondary" disabled={!novo.trim() || ocupado} onClick={async () => (await confirmaTroca()) && criar.mutate()}>
          Cadastrar grupo novo
        </button>
      </div>
      {v.group_id && (
        <button className="btn btn-secondary" onClick={() => setTrocando(false)}>
          Manter o grupo {v.grupo?.name}
        </button>
      )}
      {erro && <p className="totalsafety-erro">{erroMsg(erro)}</p>}
    </section>
  )
}

/** Supervisor, técnico e visitas do grupo e, juntos, os só desta empresa (a mesma regra da tela de Empresas). */
function EquipeLinha({ e }: { e: EquipeEmpresa }) {
  const dias = (x: string | null) => (x ? (x === 'N/A' ? 'N/A' : `${x} dias`) : null)
  const grupo = [e.supervisor && `Supervisor ${e.supervisor}`, e.tecnico && `Técnico ${e.tecnico}`, dias(e.visitasGrupo) && `Visitas ${dias(e.visitasGrupo)}`].filter(Boolean)
  const propria = [
    e.supervisorEmpresa && `Supervisor ${e.supervisorEmpresa}`,
    e.tecnicoEmpresa && `Técnico ${e.tecnicoEmpresa}`,
    dias(e.visitasEmpresa) && `Visitas ${dias(e.visitasEmpresa)}`,
  ].filter(Boolean)
  return (
    <span className="totalsafety-equipe">
      <span>
        <ShieldCheck size={12} /> Grupo: {grupo.length ? grupo.join(' · ') : 'equipe não definida'}
      </span>
      {propria.length > 0 && (
        <span className="totalsafety-equipe-propria">
          <UserCheck size={12} /> Só desta empresa: {propria.join(' · ')}
        </span>
      )}
    </span>
  )
}

/** Empresas do grupo: marcar as que o contrato cobre, ver a equipe, editar (formulário do sistema) e cadastrar nova. */
function EmpresasTotalsafety({ v, lista, gruposLista, atualizar }: { v: Totalsafety; lista: Empresa[]; gruposLista: Grupo[]; atualizar: () => Promise<void> }) {
  const [editando, setEditando] = useState<string | null>(null)
  const regiaoPadrao: NovaEmpresa['regiao'] = (v.cidade ?? '').toLowerCase().startsWith('mossor') ? 'Mossoró' : 'Natal'
  const cnpjNoSistema = !!empresaPorCnpj(lista, v.cnpj)
  const [form, setForm] = useState({ nome: v.empresa_nome || '', cnpj: cnpjNoSistema ? '' : (v.cnpj ?? ''), regiao: regiaoPadrao, telefone: v.whatsapp ?? '' })
  const doGrupo = lista.filter((c) => c.groupId === v.group_id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const marcadas = new Set(v.empresas.map((e) => e.company_id))
  const sistema = lista as unknown as EmpresaSistema[]
  const gruposSistema = gruposLista as unknown as GrupoSistema[]

  const alternar = useMutation({
    mutationFn: async ({ id, marcar }: { id: string; marcar: boolean }) => (marcar ? marcarEmpresa(v.id, id) : desmarcarEmpresa(v.id, id)),
    onSuccess: atualizar,
  })
  const cadastrar = useMutation({
    mutationFn: async () => {
      const e = await cadastrarEmpresa({ ...form, grupoId: v.group_id! })
      await marcarEmpresa(v.id, e.id)
    },
    onSuccess: async () => {
      setForm((f) => ({ ...f, nome: '', cnpj: '' }))
      await atualizar()
    },
  })
  const salvar = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Record<string, unknown> }) => salvarEmpresa(id, updates),
    onSuccess: async () => {
      setEditando(null)
      await atualizar()
    },
  })
  const confirmar = useConfirmar()
  const desmarcar = async (id: string, nome: string) => {
    const comContrato = v.empresas.find((e) => e.company_id === id)?.contrato
    const ok = await confirmar({
      titulo: `Tirar ${nome} deste contrato?`,
      mensagem: `A empresa continua no sistema e no grupo.${comContrato ? ` O contrato ${comContrato.contract_number} deixa de aparecer aqui (continua no sistema).` : ''}`,
      botao: 'Tirar',
      perigo: true,
    })
    if (ok) alternar.mutate({ id, marcar: false })
  }
  const empresaEditada = editando ? sistema.find((c) => c.id === editando) : undefined
  const erro = alternar.error ?? cadastrar.error ?? salvar.error

  return (
    <section className="card">
      <h3 className="totalsafety-sub">
        <Building2 size={15} /> Empresas do contrato ({marcadas.size} de {doGrupo.length} do grupo)
      </h3>
      <p className="text-subtitle">Marque as empresas do grupo que o contrato cobre.</p>
      {!doGrupo.length && <p className="text-subtitle">Este grupo ainda não tem empresas: cadastre abaixo.</p>}
      <ul className="totalsafety-empresas">
        {doGrupo.map((c) => {
          const marcada = marcadas.has(c.id)
          const eq = marcada ? equipeDaEmpresa(sistema, gruposSistema, c.id) : null
          return (
            <li key={c.id} className={marcada ? 'marcada' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={marcada}
                  disabled={alternar.isPending}
                  onChange={(e) => (e.target.checked ? alternar.mutate({ id: c.id, marcar: true }) : void desmarcar(c.id, c.name))}
                />
                <b>{c.name}</b> <span className="text-subtitle">{c.cnpj}</span>
              </label>
              {marcada && (
                <div className="totalsafety-empresa-info">
                  {eq && <EquipeLinha e={eq} />}
                  <span className="totalsafety-botoes">
                    <button className="btn btn-secondary" onClick={() => setEditando(c.id)}>
                      Editar empresa
                    </button>
                    <Link className="btn btn-secondary" to={`/company/${c.id}`}>
                      Abrir empresa
                    </Link>
                  </span>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <details className="totalsafety-ligar">
        <summary>Cadastrar empresa neste grupo</summary>
        <p className="text-subtitle">Cadastrada no grupo {v.grupo?.name} (herda a equipe do grupo) e já marcada aqui.</p>
        <div className="totalsafety-form">
          <label>
            Nome da empresa
            <input className="totalsafety-inp" value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} />
          </label>
          <label>
            CNPJ
            <input className="totalsafety-inp" value={form.cnpj} onChange={(e) => setForm((f) => ({ ...f, cnpj: e.target.value }))} />
          </label>
          <label>
            Região
            <select className="totalsafety-inp" value={form.regiao} onChange={(e) => setForm((f) => ({ ...f, regiao: e.target.value as NovaEmpresa['regiao'] }))}>
              <option value="Natal">Natal</option>
              <option value="Mossoró">Mossoró</option>
            </select>
          </label>
          <label>
            Telefone
            <input className="totalsafety-inp" value={form.telefone} onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))} />
          </label>
        </div>
        <button className="btn btn-primary" disabled={!form.nome.trim() || !form.cnpj.trim() || cadastrar.isPending} onClick={() => cadastrar.mutate()}>
          {cadastrar.isPending ? 'Cadastrando…' : 'Cadastrar e marcar'}
        </button>
      </details>
      {erro && <p className="totalsafety-erro">{erroMsg(erro)}</p>}
      {empresaEditada && (
        <EditCompanyModal
          company={empresaEditada}
          group={gruposSistema.find((g) => g.id === empresaEditada.groupId) ?? null}
          onClose={() => setEditando(null)}
          onSave={async (id, updates) => {
            try {
              await salvar.mutateAsync({ id, updates })
            } catch {
              // erro aparece no cartão das empresas
            }
          }}
        />
      )}
    </section>
  )
}

/** Contrato do Totalsafety: vale para todo o grupo (um só) ou um por empresa. */
function ContratosTotalsafety({ v }: { v: Totalsafety }) {
  const qc = useQueryClient()
  const iniciar = useIniciar(v)
  const confirmar = useConfirmar()
  const definir = useMutation({
    mutationFn: (doGrupo: boolean) => definirContratoGrupo(v.id, doGrupo),
    onSuccess: async () => {
      await iniciar()
      ;['totalsafety', 'totalsafety-lista'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    },
  })
  if (!v.empresas.length)
    return (
      <section className="card">
        <h3 className="totalsafety-sub">
          <FileText size={15} /> Contrato
        </h3>
        <p className="text-subtitle">Marque as empresas para cadastrar o contrato.</p>
      </section>
    )
  const escolher = async (doGrupo: boolean) => {
    if (v.contrato_grupo === doGrupo) return
    const ligados = doGrupo ? v.empresas.filter((e) => e.contrato).map((e) => e.contrato!.contract_number) : v.contrato ? [v.contrato.contract_number] : []
    if (
      ligados.length &&
      !(await confirmar({
        titulo: doGrupo ? 'Usar um contrato para todo o grupo?' : 'Usar um contrato para cada empresa?',
        mensagem: `${ligados.length === 1 ? `O contrato ${ligados[0]} continua` : `Os contratos ${ligados.join(', ')} continuam`} no sistema, mas ${ligados.length === 1 ? 'deixa' : 'deixam'} de aparecer no Totalsafety enquanto esta opção estiver escolhida. Dá para voltar depois.`,
        botao: 'Continuar',
      }))
    )
      return
    definir.mutate(doGrupo)
  }
  // contrato do grupo: registrado numa empresa do grupo (a do contrato já ligado, a do card ou a primeira do Totalsafety)
  const registroGrupo = empresaRegistroGrupo(v) ?? v.empresas[0].company_id
  const nomeRegistro = v.empresas.find((e) => e.company_id === registroGrupo)?.empresa?.name
  const nomeEmpresa = (id: string | null | undefined) => v.empresas.find((e) => e.company_id === id)?.empresa?.name ?? 'empresa'
  const n = v.empresas.length
  return (
    <>
      <section className="card">
        <h3 className="totalsafety-sub">
          <FileText size={15} /> Contrato
        </h3>
        <p>O contrato vale para todo o grupo?</p>
        <div className="totalsafety-abas">
          <button className={v.contrato_grupo === true ? 'ativa' : ''} disabled={definir.isPending} onClick={() => void escolher(true)}>
            Sim — um contrato para {n === 1 ? 'todo o grupo' : `as ${n} empresas`}
          </button>
          <button className={v.contrato_grupo === false ? 'ativa' : ''} disabled={definir.isPending} onClick={() => void escolher(false)}>
            Não — um contrato para cada empresa
          </button>
        </div>
        {definir.isError && <p className="totalsafety-erro">{erroMsg(definir.error)}</p>}
      </section>
      {v.contrato_grupo === true && (
        <ContratoBloco
          v={v}
          titulo={`Contrato do grupo ${v.grupo?.name ?? ''}`}
          subtitulo={`Vale para ${n === 1 ? 'a empresa marcada' : `as ${n} empresas marcadas`} e para o grupo no sistema.${nomeRegistro ? ` Registrado no sistema em ${nomeRegistro}.` : ''}`}
          contrato={v.contrato}
          alvo={{ totalsafetyId: v.id, companyId: registroGrupo, groupId: v.group_id }}
          chaveExistentes={['contratos', 'grupo', v.group_id, v.empresas.map((e) => e.company_id).join(',')]}
          buscarExistentes={() => contratosDisponiveis(v.empresas.map((e) => e.company_id), v.group_id, true)}
          origem={(c) => (c.group_id ? 'do grupo' : `de ${nomeEmpresa(c.company_id)}`)}
          avisoLigar={(c) =>
            c.group_id
              ? null
              : {
                  titulo: `Usar ${c.contract_number} como contrato do grupo?`,
                  mensagem: `Hoje este contrato é só de ${nomeEmpresa(c.company_id)}. Ao ligar, ele passa a valer para todo o grupo ${v.grupo?.name ?? ''} no sistema e aparece em todas as empresas do grupo.`,
                  botao: 'Usar para o grupo',
                }
          }
          ligar={(c) => ligarContratoGrupo(v.id, c.id, c.group_id ? undefined : (v.group_id ?? undefined))}
        />
      )}
      {v.contrato_grupo === false &&
        v.empresas.map((e) => (
          <ContratoBloco
            key={e.company_id}
            v={v}
            titulo={`Contrato — ${e.empresa?.name ?? 'empresa'}`}
            contrato={e.contrato}
            alvo={{ totalsafetyId: v.id, companyId: e.company_id, groupId: null }}
            chaveExistentes={['contratos', 'empresa', e.company_id]}
            buscarExistentes={() => contratosDisponiveis([e.company_id], null, false)}
            ligar={(c) => ligarContratoEmpresa(v.id, e.company_id, c.id)}
          />
        ))}
    </>
  )
}

/**
 * Um contrato (tabela contracts do sistema): addContract / "Novo Contrato" (o mesmo formulário do sistema), ligar um
 * que já existe, datas (renovação), arquivo e o escopo da Cláusula 1. A data de fim mostra quando renovar.
 */
function ContratoBloco(props: {
  v: Totalsafety
  titulo: string
  subtitulo?: string
  contrato: Contrato | null
  alvo: AlvoContrato
  chaveExistentes: unknown[]
  buscarExistentes: () => Promise<Contrato[]>
  ligar: (contrato: Contrato) => Promise<void>
  /** de onde vem cada contrato que já existe (aparece na lista) */
  origem?: (c: Contrato) => string
  /** confirmação antes de ligar (ex.: contrato da empresa que passa a valer para o grupo) */
  avisoLigar?: (c: Contrato) => { titulo: string; mensagem: string; botao: string } | null
}) {
  const { v, contrato: c, alvo } = props
  const qc = useQueryClient()
  const iniciar = useIniciar(v)
  const { userId } = useAutor()
  const abrir = useVisualizador()
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState(false)
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [escolhido, setEscolhido] = useState('')
  const confirmar = useConfirmar()
  const existentes = useQuery({ queryKey: props.chaveExistentes, queryFn: props.buscarExistentes, enabled: !c })
  const atualizar = async () => {
    await iniciar()
    ;['totalsafety', 'totalsafety-lista', 'contratos'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  }
  const cadastrar = useMutation({
    mutationFn: (d: DadosContratoModal) => cadastrarContrato(alvo, d),
    onSuccess: async () => {
      setModal(false)
      await atualizar()
    },
  })
  const ligar = useMutation({ mutationFn: (x: Contrato) => props.ligar(x), onSuccess: atualizar })
  const ligarEscolhido = async () => {
    const x = existentes.data?.find((e) => e.id === escolhido)
    if (!x) return
    const pedido = props.avisoLigar?.(x)
    if (pedido && !(await confirmar(pedido))) return
    ligar.mutate(x)
  }
  const salvarDatas = useMutation({
    mutationFn: () => mudarDatasContrato(c!.id, inicio || null, fim || null),
    onSuccess: async () => {
      setEditando(false)
      await atualizar()
    },
  })
  const anexarArquivo = useMutation({ mutationFn: (f: File) => anexarArquivoContrato(c!.id, c!.company_id ?? alvo.companyId, f), onSuccess: atualizar })
  const r = renovacao(c?.end_date)
  const erro = cadastrar.error ?? ligar.error ?? salvarDatas.error ?? anexarArquivo.error

  return (
    <section className="card">
      <h3 className="totalsafety-sub">
        <FileText size={15} /> {props.titulo}
      </h3>
      {props.subtitulo && <p className="text-subtitle">{props.subtitulo}</p>}
      {c ? (
        <>
          <div className="totalsafety-grade">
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
                <button className="totalsafety-link" onClick={() => abrir({ url: urlArquivo(c.file_path!), nome: `Contrato ${c.contract_number}.${c.file_path!.split('.').pop()}` })}>
                  ver contrato <FileText size={12} />
                </button>
              </div>
            )}
          </div>
          <p className={`totalsafety-renov rn-${r.nivel}`}>{r.texto}</p>
          {c.file_path && <EscopoContrato contractId={c.id} caminho={c.file_path} userId={userId} />}
          {editando ? (
            <div className="totalsafety-form">
              <label>
                Início
                <input type="date" className="totalsafety-inp" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </label>
              <label>
                Fim do contrato
                <input type="date" className="totalsafety-inp" value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
              <div className="totalsafety-botoes">
                <button className="btn btn-primary" disabled={salvarDatas.isPending} onClick={() => salvarDatas.mutate()}>
                  Salvar datas
                </button>
                <button className="btn btn-secondary" onClick={() => setEditando(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="totalsafety-botoes">
              <label className={`btn ${c.file_path ? 'btn-secondary' : 'btn-primary'} totalsafety-upload`}>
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
          <p className="text-subtitle">Cadastre o contrato. A data de fim mostra quando renovar.</p>
          {!!existentes.data?.length && (
            <div className="totalsafety-botoes">
              <select className="totalsafety-inp" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
                <option value="">Contrato que já existe no sistema…</option>
                {existentes.data.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.contract_number}
                    {x.end_date ? ` · até ${dataBr(x.end_date)}` : ''}
                    {props.origem ? ` · ${props.origem(x)}` : ''}
                  </option>
                ))}
              </select>
              <button className="btn btn-secondary" disabled={!escolhido || ligar.isPending} onClick={() => void ligarEscolhido()}>
                Ligar
              </button>
            </div>
          )}
          <button className="btn btn-primary" onClick={() => setModal(true)}>
            Cadastrar contrato
          </button>
        </>
      )}
      {erro && <p className="totalsafety-erro">{erroMsg(erro)}</p>}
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

// ---------------------------------------------------------------- filtro por empresa (passos 2, 3 e 5)
/** "Todas as empresas" ou uma empresa do Totalsafety. */
function FiltroEmpresa({ v, valor, mudar }: { v: Totalsafety; valor: string; mudar: (x: string) => void }) {
  if (v.empresas.length < 2) return null
  return (
    <label className="totalsafety-filtro-empresa">
      Empresa
      <select className="totalsafety-inp" value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="todas">Todas as empresas do contrato ({v.empresas.length})</option>
        {v.empresas.map((e) => (
          <option key={e.company_id} value={e.company_id}>
            {e.empresa?.name ?? e.company_id}
          </option>
        ))}
      </select>
    </label>
  )
}

const empresasFiltradas = (v: Totalsafety, filtro: string) => v.empresas.filter((e) => filtro === 'todas' || e.company_id === filtro)

// ---------------------------------------------------------------- 2. entregáveis
// Usa o painel de Entregáveis do sistema (DeliverablesViewer) de cada empresa do Totalsafety: cartões, "Registrar
// Entregável" (mesmo formulário), Tornar Pendente, editar, anexar PDF. Mostra só os do Totalsafety; o que for cadastrado
// ali é ligado ao Totalsafety.
type FiltroProps = { filtro: string; setFiltro: (x: string) => void }

function PassoEntregaveis({ v, filtro, setFiltro }: { v: Totalsafety } & FiltroProps) {
  if (!v.empresas.length) return <section className="card">Marque as empresas no passo 1 antes dos entregáveis.</section>
  return (
    <>
      <FiltroEmpresa v={v} valor={filtro} mudar={setFiltro} />
      {empresasFiltradas(v, filtro).map((e) => (
        <EntregaveisEmpresa key={e.company_id} v={v} companyId={e.company_id} nome={e.empresa?.name ?? ''} />
      ))}
    </>
  )
}

function EntregaveisEmpresa({ v, companyId, nome }: { v: Totalsafety; companyId: string; nome: string }) {
  const qc = useQueryClient()
  const daEmpresa = useQuery({ queryKey: ['entregaveis', companyId], queryFn: () => entregaveisDaEmpresa(companyId) })
  const doTotalsafety = useQuery({ queryKey: ['totalsafety-entregaveis', v.id], queryFn: () => entregaveisDoTotalsafety(v.id) })
  const [marcados, setMarcados] = useState<string[]>([])
  const iniciar = useIniciar(v)
  const abrir = useVisualizador()
  const aviso = useAviso()
  const atualizar = () => {
    void iniciar()
    qc.invalidateQueries({ queryKey: ['entregaveis', companyId] })
    qc.invalidateQueries({ queryKey: ['totalsafety-entregaveis', v.id] })
  }
  const ligar = useMutation({
    mutationFn: (ids: string[]) => ligarEntregaveis(v.id, ids),
    onSuccess: () => {
      setMarcados([])
      atualizar()
    },
  })

  if (daEmpresa.isPending || doTotalsafety.isPending) return <section className="card text-subtitle">Carregando os entregáveis de {nome}…</section>
  const noTotalsafety = new Set(doTotalsafety.data ?? [])
  const daEmpresaIds = new Set((daEmpresa.data ?? []).map((d) => d.id))
  const existentes = (daEmpresa.data ?? []).filter((d) => !noTotalsafety.has(d.id))
  return (
    <>
      <section className="card">
        <h3 className="totalsafety-sub">
          <Building2 size={15} /> {nome}
        </h3>
        <p className="text-subtitle">
          Entregáveis desta empresa neste contrato. Use <b>Registrar Entregável</b> para cadastrar (mesmo formulário da tela de Entregáveis) — o que for
          cadastrado aqui já fica ligado ao contrato.
        </p>
        <DeliverablesViewer
          key={(doTotalsafety.data ?? []).join(',')}
          companyId={companyId}
          onlyIds={(doTotalsafety.data ?? []).filter((id) => daEmpresaIds.has(id))}
          onAdded={async (criados) => {
            try {
              await ligarEntregaveis(v.id, criados.map((c) => c.id))
            } catch (e) {
              void aviso({
                titulo: 'Entregável cadastrado, mas fora do contrato',
                mensagem: `O entregável foi cadastrado em ${nome}, mas não foi ligado ao contrato: ${erroMsg(e)}\nUse "Ligar entregáveis que ${nome} já tem" logo abaixo.`,
                soInforma: true,
              })
            }
            atualizar()
          }}
          onUpdate={atualizar}
          onOpenFile={(url, titulo) => abrir({ url, nome: `${titulo}.${url.split('?')[0].split('.').pop()}` })}
        />
      </section>
      {existentes.length > 0 && (
        <details className="card totalsafety-ligar">
          <summary>
            Ligar entregáveis que {nome} já tem ({existentes.length})
          </summary>
          <p className="text-subtitle">Só liga ao contrato; nada é alterado no entregável.</p>
          <div className="totalsafety-check">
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
            Ligar {marcados.length || ''} ao contrato
          </button>
          {ligar.isError && <p className="totalsafety-erro">{erroMsg(ligar.error)}</p>}
        </details>
      )}
    </>
  )
}

// ---------------------------------------------------------------- 3. Palestras/Treinamentos/Visitas
// Calendário de treinamentos de cada empresa do Totalsafety (o mesmo da aba Calendário da empresa), com o "Novo Agendamento".
function PassoTreinamento({ v, filtro, setFiltro }: { v: Totalsafety } & FiltroProps) {
  const iniciar = useIniciar(v)
  if (!v.empresas.length) return <section className="card">Marque as empresas no passo 1 antes de agendar.</section>
  return (
    <>
      <FiltroEmpresa v={v} valor={filtro} mudar={setFiltro} />
      {empresasFiltradas(v, filtro).map((e) => (
        <section className="card" key={e.company_id}>
          <h3 className="totalsafety-sub">
            <Building2 size={15} /> {e.empresa?.name}
          </h3>
          <p className="text-subtitle">Palestras, treinamentos e visitas da empresa. Clique num dia para agendar (mesma tela da Agenda do sistema).</p>
          <TrainingCalendar companyId={e.company_id} onUpdate={() => void iniciar()} />
        </section>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- 4. Integração SGG (a própria aba, aqui dentro)
function PassoSgg() {
  return (
    <section className="card totalsafety-sgg">
      <Suspense
        fallback={
          // o módulo da integração é grande (leitor de PDF): mostra que está carregando, e não uma tela vazia
          <div className="totalsafety-carregando" role="status" aria-live="polite">
            <span className="totalsafety-carregando-texto">
              <span className="totalsafety-spinner" aria-hidden /> Carregando a Integração SGG…
            </span>
            {[92, 80, 68].map((w) => (
              <span key={w} className="totalsafety-skeleton" style={{ width: `${w}%` }} />
            ))}
          </div>
        }
      >
        <IntegracaoPage />
      </Suspense>
    </section>
  )
}

// ---------------------------------------------------------------- 5. acompanhamento ("mini ClickUp")
// Resumo (entregáveis e contrato), comentários da equipe, anexos e auditoria (quem mudou o status e quando) — separados.
// Os entregáveis são geridos no passo 2 (cartões do sistema); aqui só a situação de cada um.

/** Quantos itens as listas do acompanhamento mostram antes do "Ver mais". */
const VER_LISTA = 5
const VER_CONTRATOS = 3

/** "Ver mais (N)" / "Mostrar menos" de uma lista cortada. */
function VerMais(props: { total: number; mostrando: number; aberto: boolean; mudar: (x: boolean) => void; nome: string; temMais?: boolean }) {
  const escondidos = props.total - props.mostrando
  if (!props.aberto && escondidos <= 0 && !props.temMais) return null
  if (props.aberto && props.total <= props.mostrando) return null
  return (
    <button className="totalsafety-vermais" onClick={() => props.mudar(!props.aberto)}>
      {props.aberto ? 'Mostrar menos' : escondidos > 0 ? `Ver mais ${escondidos} ${props.nome}` : `Ver ${props.nome} mais antigos`}
    </button>
  )
}

type ItemEntregavel = { d: Entregavel; s: ReturnType<typeof situacao>; empresa: string; companyId: string }

function ContagemEntregaveis({ r }: { r: ReturnType<typeof resumoEntregaveis> }) {
  return (
    <p className="totalsafety-contagem">
      {r.aplicaveis > 0 && (
        <span>
          <b>{r.entregue}</b> de <b>{r.aplicaveis}</b> entregues
        </span>
      )}
      {r.vencido > 0 && <span className="c-vencido">{r.vencido} vencido{r.vencido === 1 ? '' : 's'}</span>}
      {r.pendente > 0 && <span className="c-pendente">{r.pendente} pendente{r.pendente === 1 ? '' : 's'}</span>}
      {r.nao_se_aplica > 0 && <span className="c-na">{r.nao_se_aplica} não se aplica{r.nao_se_aplica === 1 ? '' : 'm'}</span>}
    </p>
  )
}

/** Linhas dos entregáveis: os que pedem atenção (vencidos, pendentes) sempre; entregues e "não se aplica" em "Ver". */
function ListaEntregaveis({ itens }: { itens: ItemEntregavel[] }) {
  const [verTodos, setVerTodos] = useState(false)
  const atencao = itens.filter((x) => x.s.grupo === 'vencido' || x.s.grupo === 'pendente')
  const resto = itens.filter((x) => !atencao.includes(x))
  const linha = ({ d, s }: ItemEntregavel) => (
    <li key={d.id}>
      <span className="totalsafety-item-nome">{d.title}</span>
      <span className="text-subtitle">{s.validade ? `validade ${s.validade}` : ''}</span>
      <span className="totalsafety-etiqueta" style={{ color: s.color, background: s.bg }}>
        {s.icon} {s.label}
      </span>
    </li>
  )
  return (
    <>
      {atencao.length > 0 && <ul className="totalsafety-itens">{atencao.map(linha)}</ul>}
      {!atencao.length && <p className="text-subtitle totalsafety-tudo-ok">Nada pendente.</p>}
      {resto.length > 0 && (
        <>
          {verTodos && <ul className="totalsafety-itens totalsafety-itens-resto">{resto.map(linha)}</ul>}
          <button className="totalsafety-vermais" onClick={() => setVerTodos(!verTodos)}>
            {verTodos ? 'Esconder os entregues' : `Ver ${resto.length} entregue${resto.length === 1 ? '' : 's'} / não se aplica${resto.length === 1 ? '' : 'm'}`}
          </button>
        </>
      )}
    </>
  )
}

/** Uma empresa: a lista direto. Várias: uma linha recolhível por empresa, com as contagens dela (as com pendência primeiro). */
function EntregaveisPorEmpresa({ v, itens }: { v: Totalsafety; itens: ItemEntregavel[] }) {
  const empresas = v.empresas
    .map((e) => {
      const seus = itens.filter((x) => x.companyId === e.company_id)
      return { e, seus, r: resumoEntregaveis(seus.map((x) => x.s.grupo)) }
    })
    .filter((x) => x.seus.length)
    .sort((a, b) => b.r.vencido - a.r.vencido || b.r.pendente - a.r.pendente || (a.e.empresa?.name ?? '').localeCompare(b.e.empresa?.name ?? '', 'pt-BR'))
  if (empresas.length <= 1) return <ListaEntregaveis itens={itens} />
  return (
    <div className="totalsafety-emp-lista">
      {empresas.map(({ e, seus, r }) => (
        <details key={e.company_id} className="totalsafety-emp">
          <summary>
            <span className="totalsafety-emp-nome">{e.empresa?.name ?? 'Empresa'}</span>
            <span className="totalsafety-emp-cont">
              {r.vencido > 0 && <span className="c-vencido">{r.vencido} vencido{r.vencido === 1 ? '' : 's'}</span>}
              {r.pendente > 0 && <span className="c-pendente">{r.pendente} pendente{r.pendente === 1 ? '' : 's'}</span>}
              {r.aplicaveis > 0 && (
                <span>
                  {r.entregue}/{r.aplicaveis} entregues
                </span>
              )}
            </span>
          </summary>
          <ListaEntregaveis itens={seus} />
        </details>
      ))}
    </div>
  )
}

/** Resumo de um tipo da agenda (palestras/treinamentos ou visitas): contagens, próximo e os que já passaram da data. */
function BlocoAgenda({ titulo, r, fem, variasEmpresas }: { titulo: string; r: ResumoTreinamentos; fem: boolean; variasEmpresas: boolean }) {
  const a = fem ? 'a' : 'o'
  const s = (n: number) => (n === 1 ? '' : 's')
  return (
    <div className="totalsafety-agenda">
      <h4>{titulo}</h4>
      {!r.total ? (
        <p className="text-subtitle">Nenhum{fem ? 'a' : ''} na agenda.</p>
      ) : (
        <>
          <p className="totalsafety-contagem">
            <span>
              <b>{r.agendados}</b> {`agendad${a}${s(r.agendados)}`}
            </span>
            <span className="c-ok">{`${r.concluidos} concluíd${a}${s(r.concluidos)}`}</span>
            {r.adiados > 0 && <span className="c-pendente">{`${r.adiados} adiad${a}${s(r.adiados)}`}</span>}
            {r.naoFeitos > 0 && <span className="c-vencido">{`${r.naoFeitos} não feit${a}${s(r.naoFeitos)}`}</span>}
          </p>
          {r.proximo && (
            <p className="totalsafety-proximo">
              Próxim{a}: <b>{r.proximo.title}</b> em {dataBr(r.proximo.date)}
              {variasEmpresas && <span className="totalsafety-item-empresa">{r.proximo.empresa}</span>}
            </p>
          )}
          {r.atrasados > 0 && (
            <p className="totalsafety-erro">{`${r.atrasados} agendad${a}${s(r.atrasados)} com data que já passou: marque como concluíd${a} ou não feit${a} no passo 3.`}</p>
          )}
        </>
      )}
    </div>
  )
}

/** O que já está feito e o que falta em cada passo (clica para ir ao passo). */
function Checklist({ itens, irPara }: { itens: ItemChecklist[]; irPara: (p: Passo) => void }) {
  const icone = { ok: CheckCircle2, aviso: AlertTriangle, falta: Circle, info: Info }
  return (
    <section className="card">
      <h3 className="totalsafety-sub">
        <CheckCircle2 size={15} /> Situação do contrato
      </h3>
      <ul className="totalsafety-checklist">
        {itens.map((i) => {
          const Icone = icone[i.nivel]
          return (
            <li key={i.nome}>
              <button className={`ck-${i.nivel}`} onClick={() => irPara(i.passo)} title="Abrir o passo">
                <Icone size={16} aria-hidden />
                <span className="totalsafety-checklist-nome">{i.nome}</span>
                <span className="totalsafety-checklist-texto">{i.texto}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Acompanhamento({ v, irPara, filtro, setFiltro }: { v: Totalsafety; irPara: (p: Passo) => void } & FiltroProps) {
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
  const porEmpresa = useQueries({
    queries: v.empresas.map((e) => ({ queryKey: ['entregaveis', e.company_id], queryFn: () => entregaveisDaEmpresa(e.company_id) })),
  })
  const doTotalsafety = useQuery({ queryKey: ['totalsafety-entregaveis', v.id], queryFn: () => entregaveisDoTotalsafety(v.id) })
  const treinosPorEmpresa = useQueries({
    queries: v.empresas.map((e) => ({ queryKey: ['treinamentos', e.company_id], queryFn: () => treinamentosDaEmpresa(e.company_id) })),
  })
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

  const noTotalsafety = new Set(doTotalsafety.data ?? [])
  const carregando = doTotalsafety.isPending || porEmpresa.some((q) => q.isPending)
  const carregandoTreinos = treinosPorEmpresa.some((q) => q.isPending)
  // entregáveis do Totalsafety de todas as empresas (o checklist usa todos; o cartão respeita o filtro)
  const todosItens = v.empresas
    .flatMap((e, i) =>
      (porEmpresa[i]?.data ?? [])
        .filter((d) => noTotalsafety.has(d.id))
        .map((d) => ({ d, s: situacao(d), empresa: e.empresa?.name ?? '', companyId: e.company_id })),
    )
    .sort((a, b) => ORDEM_GRUPO[a.s.grupo] - ORDEM_GRUPO[b.s.grupo])
  const itens = todosItens.filter((x) => filtro === 'todas' || x.companyId === filtro)
  const re = resumoEntregaveis(itens.map((x) => x.s.grupo))
  // palestras/treinamentos de todas as empresas do Totalsafety
  const todosTreinos = v.empresas.flatMap((e, i) =>
    (treinosPorEmpresa[i]?.data ?? []).map((x) => ({ title: x.title, date: x.date, status: x.status, empresa: e.empresa?.name ?? '', companyId: e.company_id })),
  )
  // a agenda tem palestras, treinamentos e visitas: visita = "visita" no título
  const doFiltro = todosTreinos.filter((x) => filtro === 'todas' || x.companyId === filtro)
  const rt = resumoTreinamentos(doFiltro.filter((x) => !ehVisita(x.title)))
  const rv = resumoTreinamentos(doFiltro.filter((x) => ehVisita(x.title)))
  const checklist = checklistDoTotalsafety(
    v,
    carregando ? null : resumoEntregaveis(todosItens.map((x) => x.s.grupo)),
    carregandoTreinos ? null : resumoTreinamentos(todosTreinos.filter((x) => !ehVisita(x.title))),
    carregandoTreinos ? null : resumoTreinamentos(todosTreinos.filter((x) => ehVisita(x.title))),
  )
  // contratos: o do grupo, ou o de cada empresa (respeitando o filtro); os mais urgentes primeiro
  const URGENCIA = { vencido: 0, renovar: 1, 'sem-data': 2, vigente: 3 } as const
  const linhasContrato = (
    v.contrato_grupo === true
      ? [{ chave: 'grupo', rotulo: `do grupo ${v.grupo?.name ?? ''}`, contrato: v.contrato }]
      : v.contrato_grupo === false
        ? empresasFiltradas(v, filtro).map((e) => ({ chave: e.company_id, rotulo: e.empresa?.name ?? '', contrato: e.contrato }))
        : []
  )
    .map((l) => ({ ...l, r: renovacao(l.contrato?.end_date) }))
    .sort((a, b) => (a.contrato ? 1 : 0) - (b.contrato ? 1 : 0) || URGENCIA[a.r.nivel] - URGENCIA[b.r.nivel])
  const nVencidos = linhasContrato.filter((l) => l.contrato && l.r.nivel === 'vencido').length
  const nRenovar = linhasContrato.filter((l) => l.contrato && l.r.nivel === 'renovar').length
  const nSemContrato = linhasContrato.filter((l) => !l.contrato).length

  // listas longas: mostra as primeiras e o resto em "Ver mais"
  const [verContratos, setVerContratos] = useState(false)
  const [verComentarios, setVerComentarios] = useState(false)
  const [verAnexos, setVerAnexos] = useState(false)
  const [verAuditoria, setVerAuditoria] = useState(false)

  // mais novos primeiro
  // (o Map evita repetir se a mesma linha vier em duas páginas)
  const listaComentarios = [...new Map((coms.data?.pages ?? []).flatMap((p) => p.itens).map((c) => [c.id, c])).values()]
  const auditoria = [...(hist.data ?? [])].reverse()
  const listaAnexos = [
    ...v.anexos_clickup.map((a) => ({ chave: `ck-${a.id}`, clickup: a, sistema: null })),
    ...(arqs.data ?? []).map((a) => ({ chave: a.id, clickup: null, sistema: a })),
  ]

  return (
    <div className="totalsafety-acomp">
      <div className="totalsafety-acomp-principal">
        <Checklist itens={checklist} irPara={irPara} />

        <section className="card">
          <div className="totalsafety-cab">
            <h3 className="totalsafety-sub">
              <ClipboardCheck size={15} /> Entregáveis
            </h3>
            <button className="btn btn-secondary" onClick={() => irPara('entregaveis')}>
              Gerenciar no passo 2
            </button>
          </div>
          <FiltroEmpresa v={v} valor={filtro} mudar={setFiltro} />
          {carregando ? (
            <p className="text-subtitle">Carregando…</p>
          ) : !itens.length ? (
            <p className="text-subtitle">Nenhum entregável ligado a este contrato ainda.</p>
          ) : (
            <>
              {re.aplicaveis > 0 && (
                <div className="totalsafety-progresso" aria-label={`${re.entregue} de ${re.aplicaveis} entregues`}>
                  <div style={{ width: `${Math.round((re.entregue / re.aplicaveis) * 100)}%` }} />
                </div>
              )}
              <ContagemEntregaveis r={re} />
              <EntregaveisPorEmpresa v={v} itens={itens} />
            </>
          )}
        </section>

        <section className="card">
          <div className="totalsafety-cab">
            <h3 className="totalsafety-sub">
              <FileText size={15} /> {linhasContrato.length > 1 ? 'Contratos' : 'Contrato'}
            </h3>
            <button className="btn btn-secondary" onClick={() => irPara('empresa')}>
              Gerenciar no passo 1
            </button>
          </div>
          {!linhasContrato.length ? (
            <p className="text-subtitle">Defina no passo 1 se o contrato vale para todo o grupo ou se é um por empresa.</p>
          ) : (
            <>
              {linhasContrato.length > 1 && (
                <p className="totalsafety-contagem">
                  <span>
                    <b>{linhasContrato.length}</b> contratos
                  </span>
                  {nSemContrato > 0 && <span className="c-vencido">{nSemContrato} sem contrato</span>}
                  {nVencidos > 0 && <span className="c-vencido">{nVencidos} vencido{nVencidos === 1 ? '' : 's'}</span>}
                  {nRenovar > 0 && <span className="c-pendente">{nRenovar} a renovar</span>}
                </p>
              )}
              <ul className="totalsafety-contratos">
                {(verContratos ? linhasContrato : linhasContrato.slice(0, VER_CONTRATOS)).map((l) => (
                  <li key={l.chave}>
                    <span>
                      {l.rotulo} {l.contrato ? <b>{l.contrato.contract_number}</b> : <i>não cadastrado</i>}
                    </span>
                    {l.contrato && <span className={`totalsafety-renov rn-${l.r.nivel}`}>{l.r.texto}</span>}
                  </li>
                ))}
              </ul>
              <VerMais total={linhasContrato.length} mostrando={VER_CONTRATOS} aberto={verContratos} mudar={setVerContratos} nome="contratos" />
            </>
          )}
        </section>

        <section className="card">
          <div className="totalsafety-cab">
            <h3 className="totalsafety-sub">
              <GraduationCap size={15} /> Palestras/Treinamentos/Visitas
            </h3>
            <button className="btn btn-secondary" onClick={() => irPara('treinamento')}>
              Agendar no passo 3
            </button>
          </div>
          {carregandoTreinos ? (
            <p className="text-subtitle">Carregando…</p>
          ) : (
            <>
              <BlocoAgenda titulo="Palestras/Treinamentos" r={rt} fem={false} variasEmpresas={v.empresas.length > 1} />
              <BlocoAgenda titulo="Visitas" r={rv} fem variasEmpresas={v.empresas.length > 1} />
            </>
          )}
        </section>
      </div>

      <div className="totalsafety-acomp-principal totalsafety-acomp-lado">
        <section className="card">
          <h3 className="totalsafety-sub">
            <MessageSquare size={15} /> Comentários
          </h3>
          <div className="totalsafety-comentar">
            <textarea className="totalsafety-inp" rows={2} placeholder="Escreva um comentário…" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <button className="btn btn-primary" disabled={!texto.trim() || enviarComentario.isPending} onClick={() => enviarComentario.mutate()}>
              Comentar
            </button>
          </div>
          {enviarComentario.isError && <p className="totalsafety-erro">{erroMsg(enviarComentario.error)}</p>}
          <ul className="totalsafety-feed">
            {(verComentarios ? listaComentarios : listaComentarios.slice(0, VER_LISTA)).map((c) => (
              <li key={c.id}>
                <span className="totalsafety-avatar" aria-hidden>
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
          {coms.isError && <p className="totalsafety-erro">{erroMsg(coms.error)}</p>}
          <VerMais
            total={listaComentarios.length}
            mostrando={VER_LISTA}
            aberto={verComentarios}
            mudar={setVerComentarios}
            nome="comentários"
            temMais={coms.hasNextPage}
          />
          {verComentarios && coms.hasNextPage && (
            <button className="btn btn-secondary totalsafety-mais" disabled={coms.isFetchingNextPage} onClick={() => coms.fetchNextPage()}>
              {coms.isFetchingNextPage ? 'Carregando…' : 'Carregar comentários mais antigos'}
            </button>
          )}
        </section>

        <section className="card">
          <h3 className="totalsafety-sub">
            <Paperclip size={15} /> Anexos
          </h3>
          <ul className="totalsafety-anexos">
            {(verAnexos ? listaAnexos : listaAnexos.slice(0, VER_LISTA)).map(({ chave, clickup: a, sistema: s }) =>
              a ? (
                <li key={chave}>
                  {/* do ClickUp: exige login lá e não pode ser exibido dentro do sistema → aba nova */}
                  <a href={a.url ?? v.clickup_url ?? '#'} target="_blank" rel="noreferrer" title="Abre no ClickUp (pede login no ClickUp)">
                    {a.nome} <ExternalLink size={11} />
                  </a>
                  <span className="text-subtitle">ClickUp (abre lá) · {tamanho(a.tamanho)}</span>
                </li>
              ) : (
                <li key={chave}>
                  <button className="totalsafety-link" onClick={() => abrir({ url: urlArquivo(s!.caminho), nome: s!.nome })}>
                    {s!.nome}
                  </button>
                  <span className="text-subtitle">
                    {s!.autor} · {dataHora(s!.created_at)} · {tamanho(s!.tamanho)}
                  </span>
                </li>
              ),
            )}
            {!listaAnexos.length && <li className="text-subtitle">Nenhum anexo.</li>}
          </ul>
          <VerMais total={listaAnexos.length} mostrando={VER_LISTA} aberto={verAnexos} mudar={setVerAnexos} nome="anexos" />
          <label className="btn btn-secondary totalsafety-upload">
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
          {enviarAnexo.isError && <p className="totalsafety-erro">{erroMsg(enviarAnexo.error)}</p>}
        </section>

        <section className="card">
          <h3 className="totalsafety-sub">
            <History size={15} /> Auditoria
          </h3>
          <p className="text-subtitle">Mudanças de status do contrato: quem e quando.</p>
          <ul className="totalsafety-auditoria">
            {(verAuditoria ? auditoria : auditoria.slice(0, VER_LISTA)).map((h) => (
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
          <VerMais total={auditoria.length} mostrando={VER_LISTA} aberto={verAuditoria} mudar={setVerAuditoria} nome="mudanças" />
        </section>
      </div>
    </div>
  )
}
