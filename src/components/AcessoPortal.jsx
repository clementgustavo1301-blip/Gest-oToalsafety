import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, KeyRound, Pencil, Power, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Acessos do Portal do cliente (docs/portal-cliente.md), na edição do grupo ou da empresa.
// No grupo: mostra o grupo, as empresas dele e os acessos do grupo e de cada empresa (cria para o grupo todo ou
// para uma empresa só). Na empresa: os acessos dela e o grupo a que pertence.
// A senha é gerada pelo servidor e aparece UMA vez (ao criar ou resetar): não fica guardada para ver depois.

async function chamar(metodo, { query, corpo } = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre de novo no sistema.');
  const r = await fetch(`/api/portal-acessos${query ? `?${new URLSearchParams(query)}` : ''}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let b = {};
  try {
    b = await r.json();
  } catch {
    // sem JSON
  }
  if (!r.ok || b.ok === false) throw new Error(b.erro || `Falha (${r.status})`);
  return b;
}

const dataHora = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

const pequeno = { fontSize: '0.75rem', color: 'var(--text-secondary)' };
const opcao = { display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' };
const icone = { padding: '0.3rem', width: 30, height: 30, display: 'inline-grid', placeItems: 'center', flex: 'none' };

const situacao = (a) => {
  if (!a.ativo) return { texto: 'Desativado', cor: 'var(--text-secondary)' };
  if (a.bloqueado_ate && new Date(a.bloqueado_ate) > new Date()) return { texto: 'Bloqueado (tentativas)', cor: 'var(--danger)' };
  return { texto: 'Ativo', cor: 'var(--success, #15803d)' };
};

/** "Vê: grupo todo / escolher empresas" (usado ao criar e ao editar, só no grupo com mais de uma empresa). */
function EscolhaVe({ nome, empresas, escolher, marcadas, mudar }) {
  if (empresas.length < 2) return null;
  return (
    <div style={{ fontSize: '0.8125rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
      <div role="radiogroup" aria-label="O que o acesso vê" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={pequeno}>Vê:</span>
        <label style={opcao}><input type="radio" name={nome} checked={!escolher} onChange={() => mudar({ escolher: false })} /> Grupo todo</label>
        <label style={opcao}><input type="radio" name={nome} checked={escolher} onChange={() => mudar({ escolher: true })} /> Escolher empresas</label>
      </div>
      {escolher && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', paddingLeft: '1.6rem' }}>
          {empresas.map((x) => (
            <label key={x.id} style={opcao}>
              <input
                type="checkbox"
                checked={marcadas.includes(x.id)}
                onChange={(e) => mudar({ marcadas: e.target.checked ? [...marcadas, x.id] : marcadas.filter((id) => id !== x.id) })}
              />
              {x.nome}
            </label>
          ))}
          {!marcadas.length && <span style={pequeno}>Marque pelo menos uma.</span>}
        </div>
      )}
    </div>
  );
}

/** grupoId ou empresaId (um dos dois). */
const AcessoPortal = ({ grupoId = null, empresaId = null }) => {
  const alvo = grupoId ? { grupo: grupoId } : { empresa: empresaId };
  const previa = grupoId ? `grupo:${grupoId}` : `empresa:${empresaId}`;
  const [acessos, setAcessos] = useState([]);
  // { grupo, empresas } no grupo; { empresa, grupo, acessosDoGrupo } na empresa
  const [info, setInfo] = useState({});
  // o que o acesso novo vê (só no grupo): o grupo todo ou as empresas marcadas
  const [escolher, setEscolher] = useState(false);
  const [marcadas, setMarcadas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // senha recém-gerada: { email, senha }
  const [nova, setNova] = useState(null);
  const [copiado, setCopiado] = useState(false);
  // acesso em edição: { id, email, escolher, marcadas }
  const [editando, setEditando] = useState(null);

  // sobe a cada ação: recarrega a lista
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let vivo = true;
    chamar('GET', { query: grupoId ? { grupo: grupoId } : { empresa: empresaId } })
      .then((b) => {
        if (!vivo) return;
        const { acessos: lista = [], ok: _ok, ...resto } = b;
        setAcessos(lista);
        setInfo(resto);
        setErro('');
      })
      .catch((e) => { if (vivo) setErro(e.message); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [grupoId, empresaId, versao]);

  const agir = async (fn) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      setVersao((v) => v + 1);
    } catch (e) {
      setErro(e.message);
    } finally {
      setOcupado(false);
    }
  };

  const criar = () => agir(async () => {
    const destino = grupoId && escolher ? { grupo: grupoId, empresas: marcadas } : alvo;
    const b = await chamar('POST', { corpo: { acao: 'criar', ...destino, email } });
    setEscolher(false);
    setMarcadas([]);
    setNova({ email: b.acesso.email, senha: b.senha });
    setCopiado(false);
    setEmail('');
  });

  const resetar = (a) => {
    if (!window.confirm(`Gerar senha nova para ${a.email}? A senha atual deixa de valer e quem estiver logado sai.`)) return;
    agir(async () => {
      const b = await chamar('POST', { corpo: { acao: 'resetar', id: a.id } });
      setNova({ email: a.email, senha: b.senha });
      setCopiado(false);
    });
  };

  const mudarAtivo = (a) => agir(() => chamar('POST', { corpo: { acao: 'ativo', id: a.id, ativo: !a.ativo } }));

  const abrirEdicao = (a) => setEditando({
    id: a.id,
    email: a.email,
    escolher: !!(a.company_id || a.restrito),
    marcadas: a.company_id ? [a.company_id] : a.empresas || [],
  });
  const salvarEdicao = (a) => {
    const ed = editando;
    const emailNovo = ed.email.trim().toLowerCase();
    const corpo = {
      acao: 'editar',
      id: a.id,
      ...(emailNovo !== a.email ? { email: emailNovo } : {}),
      // o que vê só se edita na tela do grupo
      ...(grupoId ? { grupo: grupoId, ...(ed.escolher ? { empresas: ed.marcadas } : {}) } : {}),
    };
    if (!corpo.email && !corpo.grupo) { setEditando(null); return; }
    agir(async () => {
      await chamar('POST', { corpo });
      setEditando(null);
    });
  };

  const empresas = info.empresas || [];
  const nomeEmpresa = (id) => empresas.find((x) => x.id === id)?.nome || 'empresa';

  const linkPortal = `${window.location.origin}/portal`;
  const copiar = async () => {
    const texto = `Portal do Cliente Ecosafety\n${linkPortal}\nE-mail: ${nova.email}\nSenha: ${nova.senha}`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.875rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>Acesso ao portal do cliente</div>
        <a href={`/portal?previa=${previa}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--primary)' }}>
          Ver como o cliente <ExternalLink size={12} />
        </a>
      </div>
      {!grupoId && info.grupo && (
        <div style={pequeno}>
          Grupo {info.grupo.nome}
          {info.acessosDoGrupo > 0 && ` · ${info.acessosDoGrupo} ${info.acessosDoGrupo === 1 ? 'acesso do grupo também vê' : 'acessos do grupo também veem'} esta empresa`}
        </div>
      )}

      {nova && (
        <div role="status" style={{ background: 'var(--primary-light)', border: '1px solid var(--primary)', borderRadius: 'var(--radius-md)', padding: '0.65rem 0.75rem', fontSize: '0.8125rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <div style={{ fontWeight: 600 }}>Senha de {nova.email}: <code style={{ fontSize: '0.95rem', fontWeight: 700 }}>{nova.senha}</code></div>
          <div style={pequeno}>Anote ou copie agora: ela não aparece de novo.</div>
          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.3rem' }}>
            <button type="button" className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={copiar}>
              <Copy size={13} /> {copiado ? 'Copiado (link, e-mail e senha)' : 'Copiar link, e-mail e senha'}
            </button>
            <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setNova(null)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {carregando ? (
        <div style={pequeno}>Carregando acessos…</div>
      ) : acessos.length === 0 ? (
        <div style={pequeno}>Nenhum acesso criado.</div>
      ) : (
        <div>
          {acessos.map((a) => {
            const s = situacao(a);
            const ve = a.company_id
              ? nomeEmpresa(a.company_id)
              : a.restrito
                ? (a.empresas || []).map(nomeEmpresa).join(', ') || 'nenhuma empresa'
                : 'Grupo todo';
            const ed = editando?.id === a.id ? editando : null;
            return (
              <div key={a.id} style={{ borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.45rem 0', fontSize: '0.8125rem', opacity: a.ativo ? 1 : 0.6 }}>
                <span title={s.texto} aria-label={s.texto} style={{ flex: 'none', width: 8, height: 8, borderRadius: '50%', background: s.cor }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.email}>{a.email}</div>
                  <div style={{ ...pequeno, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`Senha gerada em ${dataHora(a.senha_gerada_em)}`}>
                    {grupoId && <>{ve} · </>}
                    {s.texto !== 'Ativo' ? `${s.texto} · ` : ''}
                    {a.ultimo_acesso ? `entrou ${dataHora(a.ultimo_acesso)}` : 'ainda não entrou'}
                  </div>
                </div>
                <button type="button" className="btn btn-secondary" style={icone} disabled={ocupado} onClick={() => (ed ? setEditando(null) : abrirEdicao(a))} title="Editar" aria-label={`Editar ${a.email}`} aria-expanded={!!ed}>
                  <Pencil size={14} />
                </button>
                <button type="button" className="btn btn-secondary" style={icone} disabled={ocupado} onClick={() => resetar(a)} title="Resetar senha" aria-label={`Resetar senha de ${a.email}`}>
                  <KeyRound size={14} />
                </button>
                <button type="button" className="btn btn-secondary" style={icone} disabled={ocupado} onClick={() => mudarAtivo(a)} title={a.ativo ? 'Desativar (o cliente não entra mais)' : 'Ativar de novo'} aria-label={`${a.ativo ? 'Desativar' : 'Ativar'} ${a.email}`}>
                  <Power size={14} />
                </button>
              </div>
              {ed && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.2rem 0 0.7rem 1rem' }}>
                  <input
                    type="email"
                    className="modal-input"
                    aria-label="E-mail do acesso"
                    value={ed.email}
                    onChange={(e) => setEditando({ ...ed, email: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); salvarEdicao(a); } }}
                  />
                  {grupoId && (
                    <EscolhaVe nome={`ve-${a.id}`} empresas={empresas} escolher={ed.escolher} marcadas={ed.marcadas} mudar={(m) => setEditando({ ...ed, ...m })} />
                  )}
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button type="button" className="btn btn-primary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.75rem' }} disabled={ocupado || !ed.email.trim() || (ed.escolher && !ed.marcadas.length)} onClick={() => salvarEdicao(a)}>
                      Salvar
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.75rem' }} onClick={() => setEditando(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="email"
          className="modal-input"
          style={{ flex: '1 1 180px', minWidth: 0 }}
          placeholder="e-mail do cliente"
          aria-label="E-mail do cliente para o portal"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (email.trim()) criar(); } }}
        />
        <button type="button" className="btn btn-primary" style={{ padding: '0.45rem 0.8rem', fontSize: '0.8125rem' }} disabled={ocupado || !email.trim() || (escolher && !marcadas.length)} onClick={criar}>
          <UserPlus size={14} /> Criar
        </button>
      </div>
      {grupoId && (
        <EscolhaVe
          nome={`ve-novo-${grupoId}`} empresas={empresas} escolher={escolher} marcadas={marcadas}
          mudar={(m) => { if ('escolher' in m) setEscolher(m.escolher); if ('marcadas' in m) setMarcadas(m.marcadas); }}
        />
      )}
      <div style={pequeno}>A senha é gerada e aparece só uma vez, ao criar ou resetar.</div>
      {erro && <div role="alert" style={{ fontSize: '0.8125rem', color: 'var(--danger)' }}>{erro}</div>}
    </div>
  );
};

export default AcessoPortal;
