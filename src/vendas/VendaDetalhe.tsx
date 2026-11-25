import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowLeftRight, Building2, CheckCircle2, ClipboardCheck, ExternalLink, MessageSquare, Paperclip } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { STANDARD_DELIVERABLES } from '../data/deliverables'
import {
  anexar,
  anexos,
  cadastrarEmpresa,
  comentar,
  comentarios,
  empresaPorCnpj,
  empresas,
  entregaveisDaEmpresa,
  entregaveisDaVenda,
  gerarEntregaveis,
  grupos,
  historico,
  lerVenda,
  ligarEmpresa,
  mudarStatusEntregavel,
  STATUS_SISTEMA,
  statusDaTela,
  urlArquivo,
  type NovaEmpresa,
} from './api'
import { Descricao } from './Descricao'
import { dataBr, dataHora, moeda, tamanho } from './formato'
import { STATUS_VENDA, type Entregavel, type StatusVenda, type Venda } from './tipos'

const PASSOS = [
  { id: 'empresa', nome: '1. Empresa', icone: Building2 },
  { id: 'entregaveis', nome: '2. Entregáveis', icone: ClipboardCheck },
  { id: 'sgg', nome: '3. Integração SGG', icone: ArrowLeftRight },
  { id: 'acompanhamento', nome: '4. Acompanhamento', icone: CheckCircle2 },
] as const
type Passo = (typeof PASSOS)[number]['id']

const erroMsg = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado.')

/** Usuário logado (nome para comentários/anexos/histórico). */
function useAutor() {
  const { user, userProfile } = useAuth() as { user?: { id: string; email?: string }; userProfile?: { name?: string } }
  return { userId: user?.id ?? '', autor: userProfile?.name || user?.email || 'Usuário' }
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
    <>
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
        <span className={`vendas-status vendas-status-grande st-${v.status === 'A fazer' ? 'a-fazer' : v.status === 'Em andamento' ? 'em-andamento' : 'concluido'}`}>{v.status}</span>
      </header>

      <DadosVenda v={v} />

      <nav className="vendas-passos" aria-label="Passos da venda">
        {PASSOS.map((p) => (
          <button key={p.id} className={passo === p.id ? 'ativa' : ''} aria-current={passo === p.id ? 'step' : undefined} onClick={() => setPasso(p.id)}>
            <p.icone size={15} /> {p.nome}
          </button>
        ))}
      </nav>

      {passo === 'empresa' && <PassoEmpresa v={v} onPronto={() => setPasso('entregaveis')} />}
      {passo === 'entregaveis' && <PassoEntregaveis v={v} onPronto={() => setPasso('sgg')} />}
      {passo === 'sgg' && <PassoSgg v={v} onPronto={() => setPasso('acompanhamento')} />}
      {passo === 'acompanhamento' && <Acompanhamento v={v} />}
    </>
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
    <section className="card vendas-dados">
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
    </section>
  )
}

// ---------------------------------------------------------------- 1. empresa
function PassoEmpresa({ v, onPronto }: { v: Venda; onPronto: () => void }) {
  const qc = useQueryClient()
  const lista = useQuery({ queryKey: ['empresas'], queryFn: empresas })
  const gruposQ = useQuery({ queryKey: ['grupos'], queryFn: grupos })
  const ligada = lista.data?.find((e) => e.id === v.company_id)
  const mesmoCnpj = empresaPorCnpj(lista.data ?? [], v.cnpj)
  const regiaoPadrao: NovaEmpresa['regiao'] = (v.cidade ?? '').toLowerCase().startsWith('mossor') ? 'Mossoró' : 'Natal'
  const [form, setForm] = useState<NovaEmpresa>({ nome: v.empresa_nome || v.titulo, cnpj: v.cnpj ?? '', regiao: regiaoPadrao, telefone: v.whatsapp ?? '', novoGrupo: v.empresa_nome || '' })
  const atualizar = () => {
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
      <section className="card">
        <p>
          ✓ Venda ligada à empresa <Link to={`/company/${ligada.id}`}>{ligada.name}</Link> ({ligada.cnpj}).
        </p>
        <button className="btn btn-primary" onClick={onPronto}>
          Próximo: entregáveis
        </button>
      </section>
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

// ---------------------------------------------------------------- 2. entregáveis
function PassoEntregaveis({ v, onPronto }: { v: Venda; onPronto: () => void }) {
  const qc = useQueryClient()
  const daEmpresa = useQuery({ queryKey: ['entregaveis', v.company_id], queryFn: () => entregaveisDaEmpresa(v.company_id!), enabled: !!v.company_id })
  const daVenda = useQuery({ queryKey: ['venda-entregaveis', v.id], queryFn: () => entregaveisDaVenda(v.id) })
  const [marcados, setMarcados] = useState<string[]>([])
  const jaTem = useMemo(() => new Set((daEmpresa.data ?? []).map((d) => d.title)), [daEmpresa.data])
  const gerar = useMutation({
    mutationFn: () =>
      gerarEntregaveis(
        v.id,
        v.company_id!,
        STANDARD_DELIVERABLES.filter((d: { value: string }) => marcados.includes(d.value)).map(
          (d: { value: string; defaultType: string; defaultStatus: string }) => ({ title: d.value, type: d.defaultType, status: d.defaultStatus }),
        ),
      ),
    onSuccess: () => {
      setMarcados([])
      qc.invalidateQueries({ queryKey: ['entregaveis', v.company_id] })
      qc.invalidateQueries({ queryKey: ['venda-entregaveis', v.id] })
    },
  })

  if (!v.company_id) return <section className="card">Cadastre ou ligue a empresa no passo 1 antes de gerar os entregáveis.</section>
  // só libera a marcação com a lista da empresa carregada (para saber o que já existe)
  if (daEmpresa.isPending || daVenda.isPending) return <section className="card text-subtitle">Carregando os entregáveis da empresa…</section>
  if (daEmpresa.isError) return <section className="card vendas-erro">Não foi possível carregar os entregáveis da empresa.</section>
  const daVendaSet = new Set(daVenda.data ?? [])
  const daEmpresaPorTitulo = new Map((daEmpresa.data ?? []).map((d) => [d.title, d.id]))
  return (
    <section className="card">
      <p className="text-subtitle">
        Marque os entregáveis contratados. Os que ainda não existem são criados na empresa (como na tela de Entregáveis); os que já existem são só
        ligados à venda, sem alterar nada neles.
      </p>
      <div className="vendas-check">
        {STANDARD_DELIVERABLES.map((d: { value: string; label: string; defaultType: string }) => {
          const existe = jaTem.has(d.value)
          const naVenda = daVendaSet.has(daEmpresaPorTitulo.get(d.value) ?? '')
          return (
            <label key={d.value} className={naVenda ? 'existe' : ''}>
              <input
                type="checkbox"
                disabled={naVenda}
                checked={naVenda || marcados.includes(d.value)}
                onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, d.value] : m.filter((x) => x !== d.value)))}
              />
              {d.label} <span className="text-subtitle">{d.defaultType}</span>
              {naVenda ? (
                <span className="text-subtitle"> · já está na venda</span>
              ) : (
                existe && <span className="text-subtitle"> · já existe na empresa (só liga)</span>
              )}
            </label>
          )
        })}
      </div>
      <div className="vendas-acoes">
        <button className="btn btn-primary" disabled={!marcados.length || gerar.isPending} onClick={() => gerar.mutate()}>
          {gerar.isPending ? 'Gerando…' : `Gerar / ligar ${marcados.length || ''} entregável(is)`}
        </button>
        <button className="btn btn-secondary" onClick={onPronto}>
          Próximo: Integração SGG
        </button>
      </div>
      {gerar.isSuccess && (
        <p className="vendas-ok">
          ✓ {gerar.data.criados} criado(s), {gerar.data.ligados} já existente(s) ligado(s) à venda
          {gerar.data.falhas.length ? ` · falharam: ${gerar.data.falhas.join(', ')}` : ''}.
        </p>
      )}
      {gerar.isError && <p className="vendas-erro">{erroMsg(gerar.error)}</p>}
      <TabelaEntregaveis lista={(daEmpresa.data ?? []).filter((d) => daVendaSet.has(d.id))} titulo="Gerados por esta venda" />
    </section>
  )
}

function TabelaEntregaveis({ lista, titulo }: { lista: { id: string; title: string; status: string; dataEmissao?: string | null; validityDate?: string | null; deliveredDate?: string | null }[]; titulo: string }) {
  if (!lista.length) return null
  return (
    <>
      <h3 className="vendas-sub">{titulo}</h3>
      <table className="vendas-tabela">
        <thead>
          <tr>
            <th>Documento</th>
            <th>Status</th>
            <th>Emissão</th>
            <th>Entrega</th>
            <th>Validade</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((d) => (
            <tr key={d.id}>
              <td>{d.title}</td>
              <td>{d.status}</td>
              <td>{dataBr(d.dataEmissao)}</td>
              <td>{dataBr(d.deliveredDate)}</td>
              <td>{dataBr(d.validityDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

// ---------------------------------------------------------------- 3. Integração SGG
function PassoSgg({ v, onPronto }: { v: Venda; onPronto: () => void }) {
  const navigate = useNavigate()
  return (
    <section className="card">
      <p>
        Na <b>Integração SGG</b>, envie o PGR e o PCMSO da empresa{v.cnpj ? ` (CNPJ ${v.cnpj})` : ''} para cadastrar setores, cargos, funcionários e exames
        no SGG.
      </p>
      <div className="vendas-acoes">
        <button className="btn btn-primary" onClick={() => navigate('/integracao')}>
          <ArrowLeftRight /> Abrir Integração SGG
        </button>
        <button className="btn btn-secondary" onClick={onPronto}>
          Próximo: acompanhamento
        </button>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- 4. acompanhamento ("mini ClickUp")
function Acompanhamento({ v }: { v: Venda }) {
  const qc = useQueryClient()
  const { autor, userId } = useAutor()
  const coms = useQuery({ queryKey: ['comentarios', v.id], queryFn: () => comentarios(v.id) })
  const arqs = useQuery({ queryKey: ['anexos', v.id], queryFn: () => anexos(v.id) })
  const hist = useQuery({ queryKey: ['historico', v.id], queryFn: () => historico(v.id) })
  const daEmpresa = useQuery({ queryKey: ['entregaveis', v.company_id], queryFn: () => entregaveisDaEmpresa(v.company_id!), enabled: !!v.company_id })
  const daVenda = useQuery({ queryKey: ['venda-entregaveis', v.id], queryFn: () => entregaveisDaVenda(v.id) })
  const [texto, setTexto] = useState('')
  const recarregar = (...chaves: string[]) => chaves.forEach((c) => qc.invalidateQueries({ queryKey: [c] }))

  const gerados = (daEmpresa.data ?? []).filter((d) => (daVenda.data ?? []).includes(d.id))
  const status = useMutation({
    mutationFn: ({ entregavel, para }: { entregavel: Entregavel; para: StatusVenda }) =>
      mudarStatusEntregavel(v, entregavel, para, gerados, autor, userId),
    onSuccess: () => recarregar('venda', 'vendas', 'historico', 'entregaveis'),
  })
  const enviarComentario = useMutation({
    mutationFn: () => comentar(v.id, texto, autor, userId),
    onSuccess: () => {
      setTexto('')
      recarregar('comentarios')
    },
  })
  const enviarAnexo = useMutation({ mutationFn: (f: File) => anexar(v.id, f, autor, userId), onSuccess: () => recarregar('anexos') })

  // data em que cada entregável chegou ao status atual (último registro do histórico)
  const desde = (id: string) => [...(hist.data ?? [])].reverse().find((h) => h.deliverable_id === id)?.created_at

  return (
    <div className="vendas-acomp">
      <section className="card">
        <h3 className="vendas-sub">Entregáveis da venda</h3>
        <p className="text-subtitle">O status é o do próprio entregável no sistema (A fazer = pendente, Em andamento = em elaboração, Concluído = entregue).</p>
        {daEmpresa.isPending || daVenda.isPending ? (
          <p className="text-subtitle">Carregando entregáveis…</p>
        ) : !gerados.length ? (
          <p className="text-subtitle">Nenhum entregável ligado a esta venda ainda (passo 2).</p>
        ) : (
          <ul className="vendas-entregaveis">
            {gerados.map((e) => {
              const atual = statusDaTela(e.status)
              return (
                <li key={e.id} className="vendas-entregavel">
                  <div className="vendas-entregavel-topo">
                    <b>{e.title}</b>
                    <div className="vendas-trilha" role="group" aria-label={`Status de ${e.title}`}>
                      {STATUS_VENDA.map((s) => (
                        <button
                          key={s}
                          className={`vendas-etapa${atual === s ? ' atual' : ''}`}
                          aria-pressed={atual === s}
                          disabled={status.isPending || atual === s}
                          onClick={() => status.mutate({ entregavel: e, para: s })}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="vendas-entregavel-datas text-subtitle">
                    {e.status !== STATUS_SISTEMA[atual] && <span>status no sistema: {e.status}</span>}
                    <span>Emissão: {dataBr(e.dataEmissao) || '—'}</span>
                    <span>Entrega: {dataBr(e.deliveredDate) || '—'}</span>
                    <span>Validade: {dataBr(e.validityDate) || '—'}</span>
                    {desde(e.id) && <span>desde {dataHora(desde(e.id))}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {status.isError && <p className="vendas-erro">{erroMsg(status.error)}</p>}
        {!!hist.data?.length && (
          <>
            <h3 className="vendas-sub">Histórico</h3>
            <ul className="vendas-hist">
              {hist.data.map((h) => (
                <li key={h.id}>
                  {dataHora(h.created_at)} · {h.autor}: {h.entregavel ? <b>{h.entregavel}</b> : 'venda'} {h.de ?? '—'} → <b>{h.para}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <h3 className="vendas-sub">
          <Paperclip size={15} /> Anexos
        </h3>
        <ul className="vendas-anexos">
          {v.anexos_clickup.map((a) => (
            <li key={a.id}>
              {a.url ? (
                <a href={a.url} target="_blank" rel="noreferrer">
                  {a.nome}
                </a>
              ) : (
                <a href={v.clickup_url ?? '#'} target="_blank" rel="noreferrer" title="Abrir no card do ClickUp">
                  {a.nome}
                </a>
              )}{' '}
              <span className="text-subtitle">ClickUp · {tamanho(a.tamanho)}</span>
            </li>
          ))}
          {(arqs.data ?? []).map((a) => (
            <li key={a.id}>
              <a href={urlArquivo(a.caminho)} target="_blank" rel="noreferrer">
                {a.nome}
              </a>{' '}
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
          <MessageSquare size={15} /> Comentários
        </h3>
        <ul className="vendas-coments">
          {(coms.data ?? []).map((c) => (
            <li key={c.id}>
              <span className="text-subtitle">
                {c.autor} · {dataHora(c.created_at)}
              </span>
              <p>{c.texto}</p>
            </li>
          ))}
          {!coms.data?.length && <li className="text-subtitle">Nenhum comentário.</li>}
        </ul>
        <textarea className="vendas-inp" rows={3} placeholder="Escreva um comentário…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="btn btn-primary" disabled={!texto.trim() || enviarComentario.isPending} onClick={() => enviarComentario.mutate()}>
          Comentar
        </button>
        {enviarComentario.isError && <p className="vendas-erro">{erroMsg(enviarComentario.error)}</p>}
      </section>
    </div>
  )
}
