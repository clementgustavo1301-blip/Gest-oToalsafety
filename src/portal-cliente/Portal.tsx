/**
 * Portal do cliente (docs/portal-cliente.md). Veio da POC do IpaPlus, só a visão do cliente (sem custos, grupos,
 * explicação e turmas). Grupo, empresas, programas e eventos vêm do nosso banco; ASOs, exames, exames marcados e
 * funcionários vêm do SGG. Tudo pelo servidor (api/portal.js), já filtrado pelo acesso.
 */
import { useMemo, useState } from 'react'
import { Calendario } from './Calendario'
import { DataTable } from './components/DataTable'
import { Card, ErroBox } from './components/ui'
import { CLIENTE, useAgendamentos, useEmpresasSgg, useExamesComProximo, useExamesRealizados, useFuncionarios, type DadosPortal } from './dados'
import { Barras } from './Graficos'
import { helper } from './lib/tabela'
import { ColunasSvg, Icone } from './Svg'
import { AneisProgramas, Bloco, Curva, VisaoGeral, type AbaDestino, type Resumo } from './VisaoGeral'
import {
  CATEGORIAS, categoria, dataBr, hojeIso, mes, meses, pendencias, plural, primeiroNome, PROGRAMAS, sitEvento, sitExames, sitPrograma, SITS_EVENTO,
  SITS_PROGRAMA, somarDias, TIPOS_EVENTO, tiposEvento, validadePrograma,
  type Agendamento, type Categoria, type Evento, type Exame, type ItemAgenda, type Pendencia, type Programa, type Sistema, type SitPrograma,
} from './regras'

/** "Exames a fazer": próximo exame de 12 meses atrás até 2 à frente (mesma regra do portal em arquivo) */
const PERTO = meses(-12, 2)
/** calendário: o servidor aceita de 24 meses atrás a 12 à frente */
const LIMITE_CAL = { antes: -24, depois: 12 }
/** abas em que o período muda os números; as outras mostram a situação de hoje */
const COM_PERIODO = ['geral', 'exames', 'treinamentos']
const ABAS = [
  { id: 'geral', nome: 'Visão geral', curto: 'Início', icone: 'geral' },
  { id: 'exames', nome: 'ASOs e exames', curto: 'Exames', icone: 'aso' },
  { id: 'treinamentos', nome: 'Treinamentos', curto: 'Treinos', icone: 'treino' },
  { id: 'programas', nome: 'Programas legais', curto: 'Programas', icone: 'escudo' },
  { id: 'calendario', nome: 'Calendário', curto: 'Agenda', icone: 'agenda' },
] as const
type Aba = (typeof ABAS)[number]['id']

const contar = <T,>(itens: T[], chave: (t: T) => string) => {
  const m = new Map<string, number>()
  for (const i of itens) m.set(chave(i), (m.get(chave(i)) ?? 0) + 1)
  return m
}
const ranking = (m: Map<string, number>, n = 10) =>
  [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([rotulo, valor]) => ({ rotulo, valor }))

export function Portal({ s, onSair }: { s: DadosPortal; onSair?: () => void }) {
  const hoje = hojeIso()
  const [aba, setAba] = useState<Aba>('geral')
  const [empresa, setEmpresa] = useState('')
  const [qtdMeses, setQtdMeses] = useState(3)
  const [deslocMes, setDeslocMes] = useState(0)

  const doGrupo = s.empresas
  const emps = useMemo(() => (empresa ? doGrupo.filter((e) => e.id === empresa) : doGrupo), [doGrupo, empresa])
  const idsEmp = useMemo(() => new Set(emps.map((e) => e.id)), [emps])
  const nomeEmp = useMemo(() => new Map(doGrupo.map((e) => [e.id, e.nome])), [doGrupo])
  const programas = useMemo(() => s.programas.filter((p) => idsEmp.has(p.empresa)), [s, idsEmp])
  const eventos = useMemo(() => s.eventos.filter((e) => idsEmp.has(e.empresa)), [s, idsEmp])

  // SGG: só consulta o que a aba aberta usa
  const usaExames = aba === 'geral' || aba === 'exames'
  const usaAgenda = aba === 'geral' || aba === 'calendario'
  const cad = useEmpresasSgg(usaExames || usaAgenda ? emps : [])
  // nossas empresas com cadastro no SGG (o servidor junta os cadastros de cada uma)
  const ids = useMemo(() => [...new Set(cad.itens.map((e) => e.empresa))], [cad.itens])
  const janelas = useMemo(() => meses(1 - qtdMeses, 0), [qtdMeses])
  const mesCal = useMemo(() => mes(deslocMes), [deslocMes])
  const janelasAgenda = useMemo(() => (aba === 'calendario' ? [mesCal] : meses(0, 1)), [aba, mesCal])
  const realizados = useExamesRealizados(usaExames ? ids : [], janelas)
  const nomeCliente = s.cliente.nome.replace(/^\d+\s*-\s*/, '')
  const ir = (a: Aba) => {
    setAba(a)
    window.scrollTo({ top: 0 })
  }
  // há exame lançado com data futura: ainda não aconteceu
  const doPeriodo = useMemo(() => realizados.itens.filter((e) => e.data <= hoje), [realizados.itens, hoje])
  const eventosPeriodo = useMemo(() => eventos.filter((e) => janelas.some((m) => e.data?.startsWith(m.chave))), [eventos, janelas])
  const agenda = useAgendamentos(usaAgenda ? ids : [], janelasAgenda)
  const funcs = useFuncionarios(usaExames || usaAgenda ? ids : [])
  const comProximo = useExamesComProximo(usaExames ? ids : [], PERTO)

  // "Exames a fazer" precisa de 14 meses para saber quem já refez (com 5 meses, 4 de 6 vencidos de um cliente eram falsos).
  // Só começa depois do resto: gráficos e ASOs aparecem antes.
  const principais = [cad, realizados, agenda, funcs, comProximo]
  const buscando = principais.some((l) => l.prontas < l.total)
  const historico = useExamesRealizados(usaExames && !buscando ? ids : [], useMemo(() => meses(-13, -qtdMeses), [qtdMeses]))

  const lotes = [...principais, historico]
  const total = lotes.reduce((n, l) => n + l.total, 0)
  const prontas = lotes.reduce((n, l) => n + l.prontas, 0)
  const erros = lotes.reduce((n, l) => n + l.erros, 0)
  const conferindo = buscando || historico.prontas < historico.total
  const semSgg = cad.prontas === cad.total ? emps.filter((e) => (usaExames || usaAgenda) && !cad.itens.some((c) => c.empresa === e.id)) : []

  const empDoSgg = useMemo(() => new Map(cad.itens.map((c) => [c.idSgg, nomeEmp.get(c.empresa) ?? c.nome])), [cad.itens, nomeEmp])
  const funcPor = useMemo(() => new Map(funcs.itens.map((f) => [`${f.idSgg}|${f.id}`, f])), [funcs.itens])
  const quem = (idSgg: string, func: string, nome?: string) =>
    nome || funcPor.get(`${idSgg}|${func}`)?.nome || 'Funcionário não cadastrado'

  const asos = useMemo(() => doPeriodo.filter((e) => e.clinico), [doPeriodo])
  // a curva soma o mesmo que o número do período: por mês, ou por dia quando é só este mês
  const curva = useMemo(() => {
    if (buscando) return null
    const partes = qtdMeses === 1
      ? Array.from({ length: Number(hoje.slice(8)) }, (_, i) => `${hoje.slice(0, 8)}${String(i + 1).padStart(2, '0')}`).map((d) => ({ chave: d, rotulo: d.slice(8) + '/' + d.slice(5, 7) }))
      : janelas
    return partes.map((m) => ({ rotulo: m.rotulo, valor: asos.filter((e) => e.data.startsWith(m.chave)).length }))
  }, [buscando, qtdMeses, janelas, asos, hoje])
  const pend = useMemo(
    () => (conferindo ? [] : pendencias(comProximo.itens, [...realizados.itens, ...historico.itens], funcs.itens, hoje)),
    [conferindo, comProximo.itens, realizados.itens, historico.itens, funcs.itens, hoje],
  )
  const itensAgenda: ItemAgenda[] = [
    ...eventos
      .filter((e): e is Evento & { data: string } => !!e.data && ['concluido', 'agendado'].includes(e.status))
      .map((e) => ({
        id: `e${e.id}`, data: e.data.slice(0, 10), hora: (e.hora ?? '').slice(0, 5), titulo: e.titulo, exame: false,
        empresa: nomeEmp.get(e.empresa) ?? '', situacao: SITS_EVENTO.find((x) => x.id === sitEvento(e, hoje))?.nome ?? '',
        feito: sitEvento(e, hoje) === 'concluido', tipos: tiposEvento(e),
      })),
    // a mesma pessoa tem uma linha no SGG por sala/exame: no calendário é um item por pessoa e dia
    ...agruparAgenda(agenda.itens).map((l) => {
      const a = l[0]
      const nome = quem(a.idSgg, a.func)
      const salas = [...new Set(l.map((x) => x.agenda).filter(Boolean))]
      return {
        id: `a${a.id}`, data: a.data, exame: true, pessoa: a.func ? `${a.idSgg}|${a.func}` : a.id,
        hora: l.map((x) => x.hora).filter(Boolean).sort()[0] ?? '',
        titulo: ['Exame', a.tipo.toLowerCase(), a.func ? `· ${primeiroNome(nome)}` : ''].filter(Boolean).join(' '),
        nome, empresa: empDoSgg.get(a.idSgg) ?? '', extra: salas.length > 1 ? plural(salas.length, 'sala', 'salas') : salas[0],
        situacao: sitExames(l.map((x) => x.situacao), a.data < hoje), feito: l.every((x) => x.situacao === 'Atendido'), tipos: ['Exame'],
      }
    }),
  ]

  return (
    <div className="portal">
      {s.previa && <p className="aviso pc-previa">Prévia da equipe: é isto que o cliente vê.</p>}
      <section className="pt-topo">
        <h2>{nomeCliente}</h2>
        {onSair && <button className="btn btn-ghost btn-pequeno" onClick={onSair}>Sair</button>}
        <div className="pt-filtros">
          {COM_PERIODO.includes(aba) && <label className="campo">
            Período: {dataBr(janelas[0].de)} a {dataBr(aba === 'treinamentos' ? janelas[janelas.length - 1].ate : hoje)}
            <select value={qtdMeses} onChange={(e) => setQtdMeses(Number(e.target.value))}>
              {[1, 3, 6, 12].map((n) => (
                <option key={n} value={n}>{n === 1 ? 'Este mês' : `${n} meses`}</option>
              ))}
            </select>
          </label>}
          {doGrupo.length > 1 && (
            <label className="campo largo">
              Empresa
              <select value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
                <option value="">Todas ({doGrupo.length})</option>
                {doGrupo.map((e) => (
                  <option key={e.id} value={e.id}>{e.nome} · {e.cnpj.replace(/^(..)(...)(...)(....)(..)$/, '$1.$2.$3/$4-$5')}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>

      <div className="pt-abas" role="tablist" aria-label="Partes do portal">
        {ABAS.map((a) => (
          <button key={a.id} role="tab" aria-selected={aba === a.id} aria-label={a.nome} onClick={() => ir(a.id)}>
            <Icone nome={a.icone} />
            <span className="longo">{a.nome}</span>
            <span className="curto" aria-hidden>{a.curto}</span>
          </button>
        ))}
      </div>

      {conferindo && (
        <div className="pt-progresso" role="status">
          <progress value={prontas} max={total} />
          {buscando ? 'Buscando ASOs e exames' : 'Conferindo quem já refez o exame'}: {prontas} de {total}
        </div>
      )}
      {erros > 0 && !conferindo && (
        <>
          <p className="aviso">Parte das informações de exames não carregou; os números abaixo podem estar incompletos. Tente de novo em alguns minutos.</p>
          <ErroBox erro={lotes.find((l) => l.erro)?.erro} />
        </>
      )}
      {semSgg.length > 0 && (
        <p className="aviso">Ainda sem ASOs e exames nesta página: {semSgg.map((e) => e.nome).join(', ')}.</p>
      )}

      {aba === 'geral' && (
        <Geral
          asos={asos} exames={doPeriodo} pend={pend} programas={programas} eventos={eventos} janelas={janelas} agenda={itensAgenda}
          ativos={funcs.itens.filter((f) => f.ativo).length} buscando={buscando} conferindo={conferindo} hoje={hoje} nomeEmp={nomeEmp} ir={ir} curva={curva} cliente={empresa ? (nomeEmp.get(empresa) ?? '') : nomeCliente}
        />
      )}
      {aba === 'exames' && (
        <Exames asos={asos} exames={doPeriodo} pend={pend} janelas={janelas} quem={quem} empDoSgg={empDoSgg} funcPor={funcPor} buscando={buscando} conferindo={conferindo} uma={emps.length === 1} curva={curva} />
      )}
      {aba === 'treinamentos' && <Treinamentos eventos={eventos} doPeriodo={eventosPeriodo} janelas={janelas} emps={emps} nomeEmp={nomeEmp} hoje={hoje} />}
      {aba === 'programas' && <Programas programas={programas} emps={emps} hoje={hoje} />}
      {aba === 'calendario' && <Calendario mes={mesCal} itens={itensAgenda} buscando={buscando} onMudar={(d) => setDeslocMes((m) => Math.min(LIMITE_CAL.depois, Math.max(LIMITE_CAL.antes, m + d)))} />}
    </div>
  )
}


const linhasPrograma = (programas: Programa[], hoje: string) =>
  PROGRAMAS.map((p) => ({
    rotulo: p.nome,
    valores: Object.fromEntries(contar(programas.filter((x) => p.titulos.includes(x.titulo)), (x) => sitPrograma(x, hoje))),
  }))
const mesesEvento = (eventos: Evento[], hoje: string, janelas: ReturnType<typeof meses>) =>
  janelas.map((m) => ({
    rotulo: m.rotulo,
    valores: Object.fromEntries(contar(eventos.filter((e) => e.data?.startsWith(m.chave)), (e) => sitEvento(e, hoje))),
  }))
function agruparAgenda(itens: Agendamento[]) {
  const m = new Map<string, Agendamento[]>()
  for (const a of itens) {
    if (!a.data || a.situacao === 'Cancelado') continue
    const k = a.func ? `${a.idSgg}|${a.func}|${a.data}` : a.id
    m.set(k, [...(m.get(k) ?? []), a])
  }
  return [...m.values()]
}
function Geral({ asos, exames, pend, programas, eventos, janelas, agenda, ativos, buscando, conferindo, hoje, nomeEmp, ir, curva, cliente }: {
  asos: Exame[]; exames: Exame[]; pend: Pendencia[]; programas: Programa[]; eventos: Evento[]; agenda: ItemAgenda[]; janelas: ReturnType<typeof meses>
  ativos: number; buscando: boolean; conferindo: boolean; hoje: string; nomeEmp: Map<string, string>; ir: (a: Aba) => void
  curva: Resumo['curva']; cliente: string
}) {
  const aplicaveis = programas.filter((p) => sitPrograma(p, hoje) !== 'nao_se_aplica')
  const emDia = aplicaveis.filter((p) => ['em_dia', 'vencer'].includes(sitPrograma(p, hoje))).length
  const em30 = agenda.filter((a) => !a.feito && a.data >= hoje && a.data <= somarDias(hoje, 30))
  const pessoas = (l: { pessoa?: string }[]) => new Set(l.map((x) => x.pessoa)).size
  const comExame = pessoas(em30.filter((a) => a.exame))
  const eventos30 = em30.filter((a) => !a.exame).length
  const quantos = (sit: Pendencia['situacao']) => pessoas(pend.filter((p) => p.situacao === sit).map((p) => ({ pessoa: `${p.exame.idSgg}|${p.exame.func}` })))
  const nomeProg = (p: Programa) => PROGRAMAS.find((x) => x.titulos.includes(p.titulo))?.nome ?? p.titulo
  const semBaixa = eventos.filter((e) => sitEvento(e, hoje) === 'atrasado').length
  const atencao: { texto: string; grave: boolean; aba: AbaDestino }[] = [
    ...(quantos('vencido') ? [{ texto: plural(quantos('vencido'), 'funcionário com exame vencido', 'funcionários com exame vencido'), grave: true, aba: 'exames' as const }] : []),
    ...(['vencido', 'vencer', 'pendente'] as const).flatMap((sit) =>
      programas.filter((p) => sitPrograma(p, hoje) === sit).map((p) => ({
        texto: `${nomeProg(p)} ${{ vencido: `venceu em ${dataBr(validadePrograma(p))}`, vencer: `vence em ${dataBr(validadePrograma(p))}`, pendente: CLIENTE ? 'ainda não consta como entregue' : 'não marcado como entregue' }[sit]} · ${nomeEmp.get(p.empresa) ?? ''}`,
        grave: sit === 'vencido', aba: 'programas' as const,
      })),
    ),
    ...(quantos('vencer') ? [{ texto: plural(quantos('vencer'), 'funcionário precisa fazer exame em 30 dias', 'funcionários precisam fazer exame em 30 dias'), grave: false, aba: 'exames' as const }] : []),
    ...(semBaixa ? [{ texto: plural(semBaixa, 'visita ou treinamento aguardando confirmação', 'visitas e treinamentos aguardando confirmação'), grave: false, aba: 'treinamentos' as const }] : []),
  ].sort((a, b) => Number(b.grave) - Number(a.grave))
  const r: Resumo = {
    cliente, ativos, asos: asos.length, comAso: asos.filter((e) => e.apto || e.link).length, vencem: aplicaveis.filter((p) => sitPrograma(p, hoje) === 'vencer').length, vencidos: pend.filter((p) => p.situacao === 'vencido').length, emDia,
    aplicaveis: aplicaveis.length, comExame, eventos30, atencao, curva, buscando, conferindo,
    categorias: Object.fromEntries(contar(exames, (e) => categoria(e))),
    programas: linhasPrograma(programas, hoje), eventosMes: mesesEvento(eventos, hoje, janelas),
    proximos: agenda.filter((a) => !a.feito && a.data >= hoje).sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`)).slice(0, 5),
  }
  return <VisaoGeral r={r} ir={ir} />
}

interface LinhaAso { id: string; quem: string; empresa: string; tipo: string; data: string; apto: string; proximo: string; link: string }
const hAso = helper<LinhaAso>()
const colAso = hAso.columns([
  hAso.accessor('quem', { header: 'Funcionário' }),
  hAso.accessor('empresa', { header: 'Empresa' }),
  hAso.accessor('tipo', { header: 'Tipo' }),
  hAso.accessor('data', { header: 'Data', cell: (i) => dataBr(i.getValue()) }),
  hAso.accessor('apto', { header: 'ASO' }),
  hAso.accessor('proximo', { header: 'Próximo', cell: (i) => dataBr(i.getValue()) }),
  hAso.accessor('link', {
    header: 'Documento',
    cell: (i) => (i.getValue() ? <a href={i.getValue()} target="_blank" rel="noopener noreferrer">Abrir ASO</a> : <span className="muted">sem link</span>),
  }),
])
interface LinhaPend { id: string; situacao: string; quem: string; empresa: string; setor: string; exame: string; ultimo: string; proximo: string }
const hPend = helper<LinhaPend>()
const ROTULO_PEND = { vencido: 'Vencido', vencer: 'Vence em 30 dias', previsto: 'Previsto' }
const colPend = hPend.columns([
  hPend.accessor('quem', { header: 'Funcionário' }),
  hPend.accessor('situacao', {
    header: 'Situação',
    cell: (i) => <span className={`badge badge-${{ Vencido: 'bloqueado', 'Vence em 30 dias': 'falta' }[i.getValue()] ?? 'existe'}`}>{i.getValue()}</span>,
  }),
  hPend.accessor('proximo', { header: 'Fazer até', cell: (i) => dataBr(i.getValue()) }),
  hPend.accessor('setor', { header: 'Setor' }),
  hPend.accessor('exame', { header: 'Exame' }),
  hPend.accessor('ultimo', { header: 'Último', cell: (i) => dataBr(i.getValue()) }),
  hPend.accessor('empresa', { header: 'Empresa' }),
])

function Exames({ asos, exames, pend, janelas, quem, empDoSgg, funcPor, buscando, conferindo, uma, curva }: {
  asos: Exame[]; exames: Exame[]; pend: Pendencia[]; janelas: ReturnType<typeof meses>; buscando: boolean; conferindo: boolean; uma: boolean; curva: Resumo['curva']
  quem: (idSgg: string, func: string, nome?: string) => string; empDoSgg: Map<string, string>; funcPor: Map<string, { setor: string }>
}) {
  const [cat, setCat] = useState<Categoria | ''>('')
  const filtrados = cat ? exames.filter((e) => categoria(e) === cat) : exames
  const linhasAso = [...asos].sort((a, b) => b.data.localeCompare(a.data)).map((e) => ({
    id: e.id, quem: quem(e.idSgg, e.func, e.nome), empresa: empDoSgg.get(e.idSgg) ?? '', tipo: e.tipo, data: e.data,
    apto: e.apto || (e.link ? 'ASO emitido' : CLIENTE ? 'Sem ASO' : 'Sem ASO no SGG'), proximo: e.proximo, link: e.link,
  }))
  const linhasPend = pend.map((p) => ({
    id: p.exame.id, situacao: ROTULO_PEND[p.situacao], quem: quem(p.exame.idSgg, p.exame.func, p.exame.nome),
    empresa: empDoSgg.get(p.exame.idSgg) ?? '', setor: funcPor.get(`${p.exame.idSgg}|${p.exame.func}`)?.setor ?? '',
    exame: p.exame.clinico ? 'Clínico (ASO)' : p.exame.exame, ultimo: p.exame.data, proximo: p.exame.proximo,
  }))
  return (
    <>
      <div className="vg-linha metade">
        <Bloco titulo={janelas.length === 1 ? 'Exames clínicos por dia' : 'Exames clínicos por mês'} nota={`no período · ${janelas[janelas.length - 1].rotulo} só até dia ${hojeIso().slice(8)}`}><Curva r={{ curva }} /></Bloco>
        <Bloco titulo="Exames por mês" nota={`no período · ${janelas[janelas.length - 1].rotulo} só até dia ${hojeIso().slice(8)}`}>
          <ColunasSvg
            meses={janelas.map((m) => ({ rotulo: m.rotulo, valores: Object.fromEntries(contar(exames.filter((e) => e.data.startsWith(m.chave)), (e) => categoria(e))) }))}
            series={CATEGORIAS.map((c) => ({ id: c.id, nome: c.id, cor: c.cor }))}
          />
        </Bloco>
        <Bloco titulo="Exames clínicos por tipo" nota="no período"><Barras itens={ranking(contar(asos, (a) => (a.tipo || 'Sem tipo').replace(/ [A-Z]/g, (x) => x.toLowerCase())))} /></Bloco>
        <Bloco titulo="Exames mais feitos" nota="no período">
          <div className="pt-chips" role="group" aria-label="Categoria">
            {(['', ...CATEGORIAS.map((c) => c.id)] as const).map((c) => (
              <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{c || 'Todas'}</button>
            ))}
          </div>
          <Barras itens={ranking(contar(filtrados, (e) => (e.clinico ? 'Clínico (ASO)' : e.exame)), 8)} />
        </Bloco>
      </div>
      <Card titulo="Exames a fazer">
        <p className="muted pequeno">Situação de hoje, não muda com o período. Estimativa pela data do próximo exame: de 12 meses atrás até 2 meses à frente, só funcionários ativos.</p>
        <DataTable data={linhasPend} columns={colPend} ocultar={uma ? ['empresa'] : []} limite={8} getRowId={(r) => r.id} vazio={conferindo ? 'Conferindo quem já refez o exame…' : 'Nada a vencer neste intervalo.'} />
      </Card>
      <Card titulo="Exames clínicos do período">
        <p className="muted pequeno">O resultado de cada exame é sigilo médico. Aqui aparece só o ASO.</p>
        <DataTable data={linhasAso} columns={colAso} ocultar={uma ? ['empresa'] : []} limite={8} getRowId={(r) => r.id} vazio={buscando ? 'Consultando…' : 'Nenhum exame clínico no período.'} />
      </Card>
    </>
  )
}

interface LinhaEvento { id: string; data: string; hora: string; titulo: string; tipos: string; empresa: string; situacao: string }
const hEv = helper<LinhaEvento>()
const colEv = hEv.columns([
  hEv.accessor('titulo', { header: 'O quê' }),
  hEv.accessor('data', { header: 'Data', cell: (i) => dataBr(i.getValue()) }),
  hEv.accessor('hora', { header: 'Hora' }),
  hEv.accessor('tipos', { header: 'Tipo' }),
  hEv.accessor('empresa', { header: 'Empresa' }),
  hEv.accessor('situacao', { header: 'Situação' }),
])
// Sem "Treinamentos por funcionário": o inscrito em turma não tem empresa no banco (iriam nomes de outros clientes).
function Treinamentos({ eventos, doPeriodo, janelas, emps, nomeEmp, hoje }: {
  eventos: Evento[]; doPeriodo: Evento[]; janelas: ReturnType<typeof meses>; emps: Sistema['empresas']; nomeEmp: Map<string, string>; hoje: string
}) {
  const tipos = TIPOS_EVENTO.map((t) => ({ rotulo: t, valor: doPeriodo.filter((e) => tiposEvento(e).includes(t)).length })).filter((t) => t.valor)
  const inicio = eventos.reduce((m, e) => (e.data && e.data < m ? e.data : m), hoje)
  const linha = (e: Evento) => ({
    id: e.id, data: e.data ?? '', hora: (e.hora ?? '').slice(0, 5), titulo: e.titulo, tipos: tiposEvento(e).join(', '),
    empresa: nomeEmp.get(e.empresa) ?? '', situacao: SITS_EVENTO.find((x) => x.id === sitEvento(e, hoje))?.nome ?? e.status,
  })
  const porData = (l: Evento[]) => [...l].sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`))
  const proximos = porData(eventos).filter((e) => sitEvento(e, hoje) === 'agendado').map(linha)
  const passados = porData(doPeriodo).filter((e) => sitEvento(e, hoje) !== 'agendado').reverse().map(linha)
  const ocultar = emps.length === 1 ? ['empresa'] : []
  return (
    <>
      <div className="vg-linha metade">
        <Bloco titulo="Por mês" nota="no período, o mês atual inclui os agendados"><ColunasSvg meses={mesesEvento(doPeriodo, hoje, janelas)} series={SITS_EVENTO} />{inicio > janelas[0].ate && <p className="muted pequeno">O primeiro registro no sistema é de {dataBr(inicio)}. Os meses anteriores aparecem com zero.</p>}</Bloco>
        <Bloco titulo="Por tipo" nota="no período · “Visita e DDS” conta nos dois"><Barras itens={tipos} vazio="Nenhum evento no período." /></Bloco>
      </div>
      <Card titulo="Próximos">
        <p className="muted pequeno">Tudo o que está agendado, não muda com o período.</p>
        <DataTable data={proximos} columns={colEv} ocultar={ocultar} limite={6} getRowId={(r) => r.id} vazio="Nada agendado." />
      </Card>
      <Card titulo="Até hoje, no período">
        <DataTable data={passados} columns={colEv} ocultar={ocultar} limite={6} getRowId={(r) => r.id} vazio="Nenhum evento no período." />
      </Card>
    </>
  )
}

function Situacao({ s }: { s: SitPrograma }) {
  const c = SITS_PROGRAMA.find((x) => x.id === s)!
  return (
    <span className="pt-sit">
      <i style={{ background: c.cor, color: c.tinta, fontStyle: 'normal' }} aria-hidden>{c.icone}</i>
      {c.nome}
    </span>
  )
}

function Programas({ programas, emps, hoje }: { programas: Programa[]; emps: Sistema['empresas']; hoje: string }) {
  const sem = emps.filter((e) => !programas.some((p) => p.empresa === e.id))
  const pendentes = programas.filter((p) => sitPrograma(p, hoje) === 'pendente')
  const revisados = pendentes.filter((p) => p.revisao).length
  return (
    <>
      <Bloco titulo="Programas e laudos">
        <AneisProgramas linhas={linhasPrograma(programas, hoje)} />
        <p className="muted pequeno pt-rodape">Só PGR e PCMSO vencem. LTCAT, LI e LP são laudos e não têm validade. Situação de hoje.</p>
        {revisados > 0 && !CLIENTE && <p className="muted pequeno pt-rodape"><b>Conferir:</b> {revisados} de {plural(pendentes.length, 'pendente já tem', 'pendentes já têm')} data de revisão. Veja se falta só marcar como entregue.</p>}
        {sem.length > 0 && <p className="muted pequeno pt-rodape">{plural(sem.length, 'empresa não tem', 'empresas não têm')} nenhum programa cadastrado e {sem.length === 1 ? 'não entra' : 'não entram'} na conta: aparecem com “—” na tabela.</p>}
      </Bloco>
      <Card titulo="Por empresa">
        <div className="tabela"><div className="tabela-scroll">
          <table>
            <thead><tr><th>Empresa</th>{PROGRAMAS.map((p) => <th key={p.id}>{p.nome}</th>)}</tr></thead>
            <tbody>
              {emps.map((e) => (
                <tr key={e.id}>
                  <td>{e.nome}</td>
                  {PROGRAMAS.map((p) => {
                    const itens = programas.filter((x) => x.empresa === e.id && p.titulos.includes(x.titulo))
                    return (
                      <td key={p.id} data-rotulo={p.nome}>
                        {itens.map((x) => (
                          <div key={x.id} className="pt-celula">
                            <Situacao s={sitPrograma(x, hoje)} />
                            {validadePrograma(x) && <span className="muted pequeno">{sitPrograma(x, hoje) === 'vencido' ? 'venceu em' : 'até'} {dataBr(validadePrograma(x))}</span>}
                          </div>
                        ))}
                        {!itens.length && <span className="muted">—</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
      </Card>
    </>
  )
}
