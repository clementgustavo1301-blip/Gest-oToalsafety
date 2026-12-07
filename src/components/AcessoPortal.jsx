import React, { useEffect, useState } from 'react';
import { Copy, ExternalLink, KeyRound, Power, UserPlus } from 'lucide-react';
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
const etiqueta = { display: 'inline-block', padding: '0.1rem 0.5rem', borderRadius: '999px', border: '1px solid var(--border)', fontSize: '0.75rem', lineHeight: 1.5 };

const situacao = (a) => {
  if (!a.ativo) return { texto: 'Desativado', cor: 'var(--text-secondary)' };
  if (a.bloqueado_ate && new Date(a.bloqueado_ate) > new Date()) return { texto: 'Bloqueado (tentativas)', cor: 'var(--danger)' };
  return { texto: 'Ativo', cor: 'var(--success, #15803d)' };
};

/** grupoId ou empresaId (um dos dois). */
const AcessoPortal = ({ grupoId = null, empresaId = null }) => {
  const alvo = grupoId ? { grupo: grupoId } : { empresa: empresaId };
  const previa = grupoId ? `grupo:${grupoId}` : `empresa:${empresaId}`;
  const [acessos, setAcessos] = useState([]);
  // { grupo, empresas } no grupo; { empresa, grupo, acessosDoGrupo } na empresa
  const [info, setInfo] = useState({});
  // para quem é o acesso novo (só no grupo): 'grupo' ou o id de uma empresa
  const [para, setPara] = useState('grupo');
  const [carregando, setCarregando] = useState(true);
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // senha recém-gerada: { email, senha }
  const [nova, setNova] = useState(null);
  const [copiado, setCopiado] = useState(false);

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
    const destino = grupoId && para !== 'grupo' ? { empresa: para } : alvo;
    const b = await chamar('POST', { corpo: { acao: 'criar', ...destino, email } });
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

  const empresas = info.empresas || [];
  const nomeEmpresa = (id) => empresas.find((x) => x.id === id)?.nome || 'empresa';
  /** o que o acesso vê (só faz sentido no grupo, onde há acessos dos dois tipos) */
  const alcance = (a) => (a.group_id ? `Grupo todo · ${empresas.length} ${empresas.length === 1 ? 'empresa' : 'empresas'}` : `Só ${nomeEmpresa(a.company_id)}`);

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
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.875rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>Acesso ao portal do cliente</div>
          <div style={pequeno}>
            {grupoId ? 'Acesso do grupo vê todas as empresas; acesso de uma empresa vê só ela.' : 'Vê só esta empresa.'} A senha aparece só ao criar ou resetar.
          </div>
        </div>
        <a className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} href={`/portal?previa=${previa}`} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={13} /> Ver como o cliente
        </a>
      </div>

      {grupoId && info.grupo && (
        <div style={{ fontSize: '0.8125rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div><span style={pequeno}>Grupo</span> <b>{info.grupo.nome}</b></div>
          <div>
            <div style={{ ...pequeno, marginBottom: '0.25rem' }}>Empresas do grupo ({empresas.length})</div>
            {empresas.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                {empresas.map((x) => <span key={x.id} style={etiqueta}>{x.nome}</span>)}
              </div>
            ) : (
              <div style={pequeno}>Nenhuma empresa neste grupo ainda.</div>
            )}
          </div>
        </div>
      )}
      {!grupoId && info.empresa && (
        <div style={{ fontSize: '0.8125rem' }}>
          <span style={pequeno}>Empresa</span> <b>{info.empresa.nome}</b>
          {info.grupo && (
            <div style={pequeno}>
              Grupo {info.grupo.nome}
              {info.acessosDoGrupo > 0 && ` · ${info.acessosDoGrupo} ${info.acessosDoGrupo === 1 ? 'acesso do grupo também vê' : 'acessos do grupo também veem'} esta empresa (ficam na edição do grupo)`}
            </div>
          )}
        </div>
      )}

      {nova && (
        <div role="status" style={{ background: 'var(--primary-light)', border: '1px solid var(--primary)', borderRadius: 'var(--radius-md)', padding: '0.75rem', fontSize: '0.8125rem' }}>
          <div style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Anote agora: a senha não aparece de novo.</div>
          <div>Link: <code>{linkPortal}</code></div>
          <div>E-mail: <code>{nova.email}</code></div>
          <div>Senha: <code style={{ fontSize: '0.95rem', fontWeight: 700 }}>{nova.senha}</code></div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={copiar}>
              <Copy size={13} /> {copiado ? 'Copiado' : 'Copiar para enviar'}
            </button>
            <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setNova(null)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {carregando ? (
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Carregando acessos…</div>
      ) : acessos.length === 0 ? (
        <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Nenhum acesso criado.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          {acessos.map((a) => {
            const s = situacao(a);
            return (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.8125rem', padding: '0.4rem 0', borderTop: '1px solid var(--border)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{a.email}</div>
                  {grupoId && <div style={{ fontSize: '0.75rem', marginTop: '0.1rem' }}>Vê: {alcance(a)}</div>}
                  <div style={pequeno}>
                    <span style={{ color: s.cor, fontWeight: 600 }}>{s.texto}</span> · último acesso {dataHora(a.ultimo_acesso)} · senha de {dataHora(a.senha_gerada_em)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} disabled={ocupado} onClick={() => resetar(a)} title="Gerar senha nova">
                    <KeyRound size={13} /> Resetar senha
                  </button>
                  <button type="button" className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} disabled={ocupado} onClick={() => mudarAtivo(a)} title={a.ativo ? 'Desativar (o cliente não entra mais)' : 'Ativar de novo'}>
                    <Power size={13} /> {a.ativo ? 'Desativar' : 'Ativar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="email"
          className="modal-input"
          style={{ flex: 1, minWidth: '200px' }}
          placeholder="e-mail do cliente"
          aria-label="E-mail do cliente para o portal"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (email.trim()) criar(); } }}
        />
        {grupoId && empresas.length > 0 && (
          <select className="modal-input" style={{ flex: '0 1 220px', minWidth: '160px' }} aria-label="O que o acesso vê" value={para} onChange={(e) => setPara(e.target.value)}>
            <option value="grupo">Vê: grupo todo</option>
            {empresas.map((x) => <option key={x.id} value={x.id}>Vê: só {x.nome}</option>)}
          </select>
        )}
        <button type="button" className="btn btn-primary" style={{ padding: '0.45rem 0.8rem', fontSize: '0.8125rem' }} disabled={ocupado || !email.trim()} onClick={criar}>
          <UserPlus size={14} /> Criar acesso
        </button>
      </div>
      {erro && <div role="alert" style={{ fontSize: '0.8125rem', color: 'var(--danger)' }}>{erro}</div>}
    </div>
  );
};

export default AcessoPortal;
