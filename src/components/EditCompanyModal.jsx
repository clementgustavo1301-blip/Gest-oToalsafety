import React, { useState, useEffect } from 'react';
import { X, Building2, MapPin, Loader2, CheckCircle2, UserCheck, LifeBuoy } from 'lucide-react';
import { getProfiles } from '../services/storageService';
import AcessoPortal from './AcessoPortal';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Conserta os ícones do Leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Centro de Mossoró (fallback)
const DEFAULT_CENTER = { lat: -5.1882, lng: -37.3415 };

function formatCNPJ(value) {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function LocationMarker({ position, setPosition }) {
  useMapEvents({
    click(e) {
      setPosition(e.latlng);
    },
  });

  return position === null ? null : (
    <Marker 
      position={position}
      draggable={true}
      eventHandlers={{
        dragend: (e) => {
          setPosition(e.target.getLatLng());
        }
      }}
    />
  );
}

const EditCompanyModal = ({ company, group = null, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [responsible, setResponsible] = useState('');
  const [responsibleId, setResponsibleId] = useState('');
  const [supportResponsible, setSupportResponsible] = useState('');
  const [supportResponsibleId, setSupportResponsibleId] = useState('');
  const [visitasTecnicas, setVisitasTecnicas] = useState('N/A');
  // só desta empresa (além do grupo); usados quando a empresa é de um grupo
  const [supervisorEmpresa, setSupervisorEmpresa] = useState('');
  const [tecnicoEmpresa, setTecnicoEmpresa] = useState('');
  const [visitasEmpresa, setVisitasEmpresa] = useState('');
  const [gestaoCipa, setGestaoCipa] = useState('pendente');
  const [gestaoEpi, setGestaoEpi] = useState('pendente');
  const [gestaoS2240, setGestaoS2240] = useState('pendente');
  const [contact, setContact] = useState('');
  const [profiles, setProfiles] = useState([]);
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('TotalSafety');
  const [region, setRegion] = useState('Natal');
  const [address, setAddress] = useState('');
  const [cepInput, setCepInput] = useState('');
  const [position, setPosition] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchingCNPJ, setFetchingCNPJ] = useState(false);
  const [fetchingCEP, setFetchingCEP] = useState(false);
  const [autoLocationFound, setAutoLocationFound] = useState(false);

  const fetchCnpjData = async (cnpjStr) => {
    const clean = cnpjStr.replace(/\D/g, '');
    if (clean.length !== 14) return;
    
    setFetchingCNPJ(true);
    setAutoLocationFound(false);
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${clean}`);
      if (res.ok) {
        const data = await res.json();
        
        // Preenche campos manuais com os dados do CNPJ
        if (!phone && data.ddd_telefone_1) setPhone(data.ddd_telefone_1);
        
        let contactName = '';
        if (data.qsa && data.qsa.length > 0) {
           contactName = data.qsa[0].nome_socio;
        } else if (data.nome_fantasia) {
           contactName = data.nome_fantasia;
        }
        if (!contact && contactName) setContact(contactName);

        const addressParts = [];
        if (data.logradouro) {
           const street = data.descricao_tipo_de_logradouro ? `${data.descricao_tipo_de_logradouro} ${data.logradouro}` : data.logradouro;
           addressParts.push(street);
        }
        if (data.numero) addressParts.push(data.numero);
        if (data.bairro) addressParts.push(data.bairro);
        if (data.municipio) addressParts.push(data.municipio);
        if (data.uf) addressParts.push(data.uf);
        if (data.cep) addressParts.push(data.cep);
        
        if (addressParts.length > 0) {
          setAddress(addressParts.join(', '));
        }

        if (data.cep) {
          const cepRes = await fetch(`https://brasilapi.com.br/api/cep/v2/${data.cep.replace(/\D/g, '')}`);
          if (cepRes.ok) {
            const cepData = await cepRes.json();
            
            if (cepData.location?.coordinates?.latitude) {
              setPosition({
                lat: parseFloat(cepData.location.coordinates.latitude),
                lng: parseFloat(cepData.location.coordinates.longitude)
              });
              setAutoLocationFound(true);
              
              // Remove the success message after 5 seconds
              setTimeout(() => setAutoLocationFound(false), 5000);
            }
          }
        }
      }
    } catch (err) {
      console.error("Erro ao buscar BrasilAPI", err);
    } finally {
      setFetchingCNPJ(false);
    }
  };

  const fetchCepData = async (cepStr) => {
    const cleanCep = cepStr.replace(/\D/g, '');
    if (cleanCep.length !== 8) return;
    
    setFetchingCEP(true);
    setAutoLocationFound(false);
    try {
      const cepRes = await fetch(`https://brasilapi.com.br/api/cep/v2/${cleanCep}`);
      if (cepRes.ok) {
        const cepData = await cepRes.json();
        
        const parts = [];
        if (cepData.street) parts.push(cepData.street);
        if (cepData.neighborhood) parts.push(cepData.neighborhood);
        if (cepData.city) parts.push(cepData.city);
        if (cepData.state) parts.push(cepData.state);
        if (cepData.cep) parts.push(cepData.cep);
        
        if (parts.length > 0) {
          setAddress(parts.join(', ') + ', Nº ');
        }
        
        if (cepData.location?.coordinates?.latitude) {
          setPosition({
            lat: parseFloat(cepData.location.coordinates.latitude),
            lng: parseFloat(cepData.location.coordinates.longitude)
          });
          setAutoLocationFound(true);
          setTimeout(() => setAutoLocationFound(false), 5000);
        }
      } else {
        alert('CEP não encontrado ou inválido.');
      }
    } catch (err) {
      console.error("Erro ao buscar CEP", err);
      alert('Erro ao conectar com o serviço de CEP.');
    } finally {
      setFetchingCEP(false);
    }
  };

  const handleCnpjChange = (e) => {
    const val = formatCNPJ(e.target.value);
    setCnpj(val);
    if (val.length === 18) {
      fetchCnpjData(val);
    }
  };

  useEffect(() => {
    async function loadProfiles() {
      const profs = await getProfiles();
      setProfiles(profs || []);
    }
    loadProfiles();
  }, []);

  useEffect(() => {
    if (company) {
      setName(company.name || '');
      setCnpj(company.cnpj || '');
      // Se a empresa pertencer a um grupo com Supervisor/Técnico, alinha com o grupo
      const effResp = group?.tecnicoResponsavel || group?.tecnico_responsavel || company.tecnicoResponsavel || company.responsible || '';
      const effSupp = group?.supervisor || company.supervisor || company.supportResponsible || '';
      const effVis = (group?.visitasTecnicas && group.visitasTecnicas !== 'N/A') ? group.visitasTecnicas : (company.visitasTecnicas || group?.visitas_tecnicas || 'N/A');

      setResponsible(effResp);
      setResponsibleId(company.responsibleId || '');
      setSupportResponsible(effSupp);
      setSupportResponsibleId(company.supportResponsibleId || '');
      setVisitasTecnicas(effVis);
      setSupervisorEmpresa(company.supervisorEmpresa || '');
      setTecnicoEmpresa(company.tecnicoEmpresa || '');
      setVisitasEmpresa(company.visitasEmpresa || '');
      setGestaoCipa(company.gestaoCipa || company.gestaoPgr || 'pendente');
      setGestaoEpi(company.gestaoEpi || company.gestaoSipat || 'pendente');
      setGestaoS2240(company.gestaoS2240 === 'enviado' ? 'enviado' : 'pendente');
      setContact(company.contact || '');
      setPhone(company.phone || '');
      setAddress(company.address || '');
      setCategory(company.category || 'TotalSafety');
      setRegion(company.region || 'Natal');
      if (company.latitude && company.longitude) {
        setPosition({ lat: company.latitude, lng: company.longitude });
      }
    }
  }, [company, group]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !cnpj.trim()) return;
    setLoading(true);
    await onSave(company.id, { 
      name: name.trim(), 
      cnpj, 
      responsible: responsible.trim(),
      tecnicoResponsavel: responsible.trim(),
      tecnico_responsavel: responsible.trim(),
      responsibleId,
      supportResponsible: supportResponsible.trim(),
      supervisor: supportResponsible.trim(),
      supportResponsibleId,
      visitasTecnicas,
      visitas_tecnicas: visitasTecnicas,
      ...(company.groupId ? { supervisorEmpresa, tecnicoEmpresa, visitasEmpresa } : {}),
      gestaoCipa,
      gestao_cipa: gestaoCipa,
      gestaoEpi,
      gestao_epi: gestaoEpi,
      gestaoS2240,
      gestao_s2240: gestaoS2240,
      gestaoPgr: gestaoCipa,
      gestao_pgr: gestaoCipa,
      gestaoSipat: gestaoEpi,
      gestao_sipat: gestaoEpi,
      contact: contact.trim(), 
      phone: phone.trim(), 
      address: address.trim(),
      category,
      region,
      latitude: position?.lat || null,
      longitude: position?.lng || null
    });
    setLoading(false);
  };

  const center = position || DEFAULT_CENTER;

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 9999 }}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '700px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: 'var(--radius-md)',
              background: 'linear-gradient(135deg, var(--secondary), var(--secondary-hover))',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Building2 size={18} color="white" />
            </div>
            <h2 style={{ fontSize: '1.125rem', fontWeight: '600' }}>Editar Empresa</h2>
          </div>
          <button onClick={onClose} style={{ padding: '0.375rem', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', maxHeight: '70vh', overflowY: 'auto' }}>
            <div className="grid-responsive-2">
              <div>
                <label className="modal-label" htmlFor="company-name">Razão Social</label>
                <input
                  id="company-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: LD Agropecuária LTDA"
                  className="modal-input"
                  required
                  disabled={loading}
                />
              </div>
              <div>
                <label className="modal-label" htmlFor="company-cnpj">CNPJ</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="company-cnpj"
                    type="text"
                    value={cnpj}
                    onChange={handleCnpjChange}
                    placeholder="00.000.000/0000-00"
                    className="modal-input"
                    required
                    maxLength={18}
                    disabled={loading || fetchingCNPJ}
                  />
                  {fetchingCNPJ && (
                    <Loader2 size={18} className="spin" style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)' }} />
                  )}
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block', marginTop: '4px' }}>
                  Aviso: Alterar o CNPJ buscará os dados atualizados da Receita Federal.
                </span>
                {autoLocationFound && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.5rem', color: '#059669' }}>
                    <CheckCircle2 size={14} />
                    <span style={{ fontSize: '0.75rem', fontWeight: '600' }}>Localização atualizada no mapa!</span>
                  </div>
                )}
              </div>
            </div>
            
            {/* Equipe Responsável TotalSafety */}
            <div style={{ padding: '1rem', backgroundColor: 'var(--surface-hover)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              {group && (group.supervisor || group.tecnicoResponsavel || group.tecnico_responsavel) && (
                <div style={{
                  padding: '0.625rem 0.875rem',
                  backgroundColor: '#eff6ff',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid #bfdbfe',
                  fontSize: '0.75rem',
                  color: '#1e40af',
                  marginBottom: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <Building2 size={15} color="var(--primary)" />
                  <span>
                    Empresa integrante do grupo <strong>{group.name}</strong>. Os campos abaixo são do <strong>grupo</strong> (mudam em todas as empresas dele). Para alguém só desta empresa, use "Responsáveis só desta empresa".
                  </span>
                </div>
              )}
              <div style={{ fontSize: '0.8125rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <UserCheck size={16} color="var(--primary)" /> Equipe TotalSafety (Supervisor / Técnico Responsável)
              </div>
              <div className="grid-responsive-2">
                <div>
                  <label className="modal-label" htmlFor="company-responsible">
                    Técnico Responsável
                  </label>
                  <select
                    id="company-responsible"
                    value={responsible}
                    onChange={(e) => {
                      setResponsible(e.target.value);
                      const p = profiles.find(prof => prof.name === e.target.value);
                      setResponsibleId(p ? p.id : '');
                    }}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="">Selecione o técnico responsável titular...</option>
                    {profiles.map(p => (
                      <option key={p.id} value={p.name}>{p.name} {p.sector ? `(${p.sector})` : ''}</option>
                    ))}
                    {responsible && !profiles.some(p => p.name === responsible) && (
                      <option value={responsible}>{responsible} (Personalizado)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="modal-label" htmlFor="company-support-responsible">
                    Supervisor
                  </label>
                  <select
                    id="company-support-responsible"
                    value={supportResponsible}
                    onChange={(e) => {
                      setSupportResponsible(e.target.value);
                      const p = profiles.find(prof => prof.name === e.target.value);
                      setSupportResponsibleId(p ? p.id : '');
                    }}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="">Selecione o supervisor...</option>
                    {profiles.map(p => (
                      <option key={p.id} value={p.name}>{p.name} {p.sector ? `(${p.sector})` : ''}</option>
                    ))}
                    {supportResponsible && !profiles.some(p => p.name === supportResponsible) && (
                      <option value={supportResponsible}>{supportResponsible} (Personalizado)</option>
                    )}
                  </select>
                </div>
              </div>
            </div>

            {/* Responsáveis só desta empresa (além dos do grupo) — não mudam o grupo nem as outras empresas */}
            {company.groupId && (
              <div style={{ padding: '1rem', backgroundColor: 'var(--surface-hover)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.8125rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <UserCheck size={16} color="var(--primary)" /> Responsáveis só desta empresa (opcional)
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                  Aparecem junto com os do grupo e não mudam o grupo nem as outras empresas.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="modal-label" htmlFor="company-tecnico-empresa">Técnico desta empresa</label>
                    <select id="company-tecnico-empresa" value={tecnicoEmpresa} onChange={(e) => setTecnicoEmpresa(e.target.value)} className="modal-input" disabled={loading}>
                      <option value="">Nenhum (só o do grupo)</option>
                      {profiles.map(p => (
                        <option key={p.id} value={p.name}>{p.name} {p.sector ? `(${p.sector})` : ''}</option>
                      ))}
                      {tecnicoEmpresa && !profiles.some(p => p.name === tecnicoEmpresa) && (
                        <option value={tecnicoEmpresa}>{tecnicoEmpresa} (Personalizado)</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="modal-label" htmlFor="company-supervisor-empresa">Supervisor desta empresa</label>
                    <select id="company-supervisor-empresa" value={supervisorEmpresa} onChange={(e) => setSupervisorEmpresa(e.target.value)} className="modal-input" disabled={loading}>
                      <option value="">Nenhum (só o do grupo)</option>
                      {profiles.map(p => (
                        <option key={p.id} value={p.name}>{p.name} {p.sector ? `(${p.sector})` : ''}</option>
                      ))}
                      {supervisorEmpresa && !profiles.some(p => p.name === supervisorEmpresa) && (
                        <option value={supervisorEmpresa}>{supervisorEmpresa} (Personalizado)</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="modal-label" htmlFor="company-visitas-empresa">Visitas desta empresa</label>
                    <select id="company-visitas-empresa" value={visitasEmpresa} onChange={(e) => setVisitasEmpresa(e.target.value)} className="modal-input" disabled={loading}>
                      <option value="">Usar a do grupo</option>
                      <option value="7">7 dias (Semanal)</option>
                      <option value="15">15 dias (Quinzenal)</option>
                      <option value="30">30 dias (Mensal)</option>
                      <option value="60">60 dias (Bimestral)</option>
                      <option value="N/A">N/A (Não se aplica)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Gestão SST & Visitas Técnicas */}
            <div style={{ padding: '1rem', backgroundColor: 'var(--surface-hover)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.8125rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={16} color="var(--primary)" /> Gestão SST & Visitas Técnicas
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="modal-label" htmlFor="company-visitas">
                    Visitas Técnicas{company.groupId ? ' (do grupo)' : ''}
                  </label>
                  <select
                    id="company-visitas"
                    value={visitasTecnicas}
                    onChange={(e) => setVisitasTecnicas(e.target.value)}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="7">7 dias (Semanal)</option>
                    <option value="15">15 dias (Quinzenal)</option>
                    <option value="30">30 dias (Mensal)</option>
                    <option value="60">60 dias (Bimestral)</option>
                    <option value="N/A">N/A (Não se aplica)</option>
                  </select>
                </div>
                <div>
                  <label className="modal-label" htmlFor="company-gestao-cipa">
                    Gestão de CIPA
                  </label>
                  <select
                    id="company-gestao-cipa"
                    value={gestaoCipa}
                    onChange={(e) => setGestaoCipa(e.target.value)}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="pendente">Pendente</option>
                    <option value="implementado">Implementado</option>
                    <option value="nao_implementado">Não Implementado</option>
                  </select>
                </div>
                <div>
                  <label className="modal-label" htmlFor="company-gestao-epi">
                    Gestão de EPI
                  </label>
                  <select
                    id="company-gestao-epi"
                    value={gestaoEpi}
                    onChange={(e) => setGestaoEpi(e.target.value)}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="pendente">Pendente</option>
                    <option value="implementado">Implementado</option>
                    <option value="nao_implementado">Não Implementado</option>
                  </select>
                </div>
                <div>
                  <label className="modal-label" htmlFor="company-gestao-s2240">
                    S-2240
                  </label>
                  <select
                    id="company-gestao-s2240"
                    value={gestaoS2240}
                    onChange={(e) => setGestaoS2240(e.target.value)}
                    className="modal-input"
                    disabled={loading}
                  >
                    <option value="pendente">Pendente</option>
                    <option value="enviado">Enviado</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Contato do Cliente */}
            <div className="grid-responsive-2">
              <div>
                <label className="modal-label" htmlFor="company-contact">Contato na Empresa (Ponto Focal)</label>
                <input
                  id="company-contact"
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Nome do contato / representante (ex: RH, Gerente)"
                  className="modal-input"
                  disabled={loading}
                />
              </div>
              <div>
                <label className="modal-label" htmlFor="company-phone">Telefone de Contato</label>
                <input
                  id="company-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="modal-input"
                  disabled={loading}
                />
              </div>
            </div>

            <div style={{ padding: '1rem', backgroundColor: 'var(--surface-hover)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
              <div style={{ marginBottom: '1rem' }}>
                <label className="modal-label" htmlFor="company-cep">Preencher Endereço por CEP</label>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    id="company-cep"
                    type="text"
                    value={cepInput}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 8);
                      const formatted = val.replace(/^(\d{5})(\d)/, '$1-$2');
                      setCepInput(formatted);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (cepInput.replace(/\D/g, '').length === 8) {
                          fetchCepData(cepInput);
                        }
                      }
                    }}
                    placeholder="00000-000"
                    className="modal-input"
                    maxLength={9}
                    disabled={loading || fetchingCEP}
                    style={{ maxWidth: '150px' }}
                  />
                  <button 
                    type="button" 
                    className="btn btn-secondary" 
                    onClick={() => fetchCepData(cepInput)}
                    disabled={loading || fetchingCEP || cepInput.replace(/\D/g, '').length !== 8}
                    style={{ padding: '0.5rem 1rem' }}
                  >
                    {fetchingCEP ? <Loader2 size={16} className="spin" /> : 'Buscar CEP'}
                  </button>
                </div>
              </div>

              <div>
                <label className="modal-label" htmlFor="company-address">Endereço Completo</label>
                <textarea
                  id="company-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ex: Rua das Flores, 123, Centro, São Paulo, SP, 01000-000"
                  className="modal-input"
                  rows="2"
                  style={{ resize: 'vertical' }}
                  disabled={loading}
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block', marginTop: '4px' }}>
                  O endereço digitado acima será salvo e o mapa usará as coordenadas buscadas pelo CNPJ ou CEP.
                </span>
              </div>
            </div>

            <div className="grid-responsive-2">
              <div>
                <label className="modal-label" htmlFor="company-category">Categoria</label>
                <select
                  id="company-category"
                  className="modal-input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={loading}
                  required
                >
                  <option value="TotalSafety">TotalSafety</option>
                  <option value="Consultoria Fixa">Consultoria Fixa</option>
                </select>
              </div>
              <div>
                <label className="modal-label" htmlFor="company-region">Região</label>
                <select
                  id="company-region"
                  className="modal-input"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  disabled={loading}
                  required
                >
                  <option value="Natal">Natal</option>
                  <option value="Mossoró">Mossoró</option>
                </select>
              </div>
            </div>
            
            {/* Mapa de Localização */}
            <div style={{ marginTop: '0.5rem' }}>
              <label className="modal-label" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <MapPin size={16} className="text-primary"/> 
                Localização Geográfica (Opcional)
              </label>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                Clique no mapa para adicionar o pino ou arraste-o para a posição exata da empresa. Isso é usado no painel de Logística.
              </p>
              
              <div style={{ 
                height: '250px', 
                width: '100%', 
                borderRadius: 'var(--radius-md)', 
                overflow: 'hidden',
                border: '1px solid var(--border)'
              }}>
                <MapContainer 
                  center={[center.lat, center.lng]} 
                  zoom={position ? 15 : 12} 
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <LocationMarker position={position} setPosition={setPosition} />
                </MapContainer>
              </div>
              
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button 
                  type="button" 
                  onClick={() => setPosition(null)}
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--danger)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    display: position ? 'block' : 'none'
                  }}
                >
                  Remover Localização
                </button>
              </div>
            </div>

            {/* Portal do cliente: acesso só desta empresa */}
            {company?.id && <AcessoPortal empresaId={company.id} />}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || !cnpj.trim() || loading}>
              {loading ? 'Salvando...' : 'Salvar Alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditCompanyModal;
