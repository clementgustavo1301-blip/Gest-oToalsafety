import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Building2, Calendar, FileText,
  Phone, User, Hash, Edit3, UserCheck,
  ShieldCheck, Clock, CheckCircle2, AlertTriangle, MessageSquare,
  Plus, Trash2
} from 'lucide-react';
import {
  getCompanyById, getGroups, getTrainingsByCompany,
  getDeliverablesByCompany, uploadDocument, getDocumentUrl, addDeliverable,
  updateCompany, updateDeliverable, getCachedSnapshot, subscribeToStorageCache
} from '../services/storageService';
import { useAuth } from '../context/AuthContext';
import {
  getCompanyChatSummary,
  markCompanyChatAsRead,
  subscribeToCompanyMessages
} from '../services/companyChatService';
import TrainingCalendar from '../components/TrainingCalendar';
import DeliverablesViewer from '../components/DeliverablesViewer';
import CompanyChat from '../components/CompanyChat';
import AddDeliverableModal from '../components/AddDeliverableModal';
import AddRevisionModal, { isPgrOrPcmso } from '../components/AddRevisionModal';
import EditDeliverableModal from '../components/EditDeliverableModal';
import EditCompanyModal from '../components/EditCompanyModal';
import {
  isDelivered,
  isItemExpired,
  isItemExpiring30,
  isItemExpiring60,
  getDeliverableTimingInfo,
  getEffectiveValidityDate,
  isProgram,
  isPcaPprAet,
  isPendingDeliverable
} from '../utils/deliverableTiming';

const TABS = [
  { id: 'overview', label: 'Visão Geral', icon: <Building2 size={16} /> },
  { id: 'calendar', label: 'Calendário', icon: <Calendar size={16} /> },
  { id: 'deliverables', label: 'Entregáveis', icon: <FileText size={16} /> },
  { id: 'chat', label: 'Chat', icon: <MessageSquare size={16} /> },
];
const VALID_TAB_IDS = new Set(TABS.map(tab => tab.id));

const CompanyDetailsPage = () => {
  const { companyId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const paramTab = searchParams.get('tab');
  const activeTab = VALID_TAB_IDS.has(paramTab) ? paramTab : 'overview';
  
  const initialSnap = useMemo(() => getCachedSnapshot(companyId), [companyId]);
  const [company, setCompany] = useState(() => initialSnap.company || null);
  const [group, setGroup] = useState(() => initialSnap.companyGroup || null);
  const [trainings, setTrainings] = useState(() => initialSnap.companyTrainings || []);
  const [deliverables, setDeliverables] = useState(() => initialSnap.companyDeliverables || []);
  const [loading, setLoading] = useState(() => !initialSnap.hasCompanyDetailsCache);
  const [showDeliverableModal, setShowDeliverableModal] = useState(false);
  const [deliverableModalMode, setDeliverableModalMode] = useState('single');
  const [editingDeliverable, setEditingDeliverable] = useState(null);
  const [revisingDeliverable, setRevisingDeliverable] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [chatSummary, setChatSummary] = useState({ totalCount: 0, unreadCount: 0, tableMissing: false });
  const [showS2210Form, setShowS2210Form] = useState(false);
  const [s2210Date, setS2210Date] = useState(() => new Date().toISOString().split('T')[0]);
  const [s2210Desc, setS2210Desc] = useState('');
  const [s2210Status, setS2210Status] = useState('enviado');
  const [savingS2210, setSavingS2210] = useState(false);

  const loadData = useCallback(async (showLoading = true) => {
    const snap = getCachedSnapshot(companyId);
    if (showLoading && !snap.hasCompanyDetailsCache) setLoading(true);
    const [comp, allGroups, trn, deliv] = await Promise.all([
      getCompanyById(companyId),
      getGroups(),
      getTrainingsByCompany(companyId),
      getDeliverablesByCompany(companyId)
    ]);
    
    setCompany(comp);
    setGroup(allGroups.find(g => g.id === comp?.groupId));
    setTrainings(trn);
    setDeliverables(deliv);
    setLoading(false);
  }, [companyId]);

  useEffect(() => {
    const snap = getCachedSnapshot(companyId);
    if (snap.hasCompanyDetailsCache) {
      setCompany(snap.company);
      setGroup(snap.companyGroup);
      setTrainings(snap.companyTrainings || []);
      setDeliverables(snap.companyDeliverables || []);
      setLoading(false);
    }
    loadData(true);

    const unsub = subscribeToStorageCache(() => {
      const nextSnap = getCachedSnapshot(companyId);
      if (nextSnap.company) setCompany(nextSnap.company);
      if (nextSnap.companyGroup) setGroup(nextSnap.companyGroup);
      if (nextSnap.companyTrainings) setTrainings(nextSnap.companyTrainings);
      if (nextSnap.companyDeliverables) setDeliverables(nextSnap.companyDeliverables);
    });
    return () => unsub();
  }, [companyId, loadData]);

  useEffect(() => {
    let active = true;
    async function loadSummary() {
      if (!companyId) return;
      const summary = await getCompanyChatSummary(companyId, user?.id);
      if (!active) return;
      setChatSummary(summary);
    }
    loadSummary();
    return () => {
      active = false;
    };
  }, [companyId, user?.id]);

  useEffect(() => {
    if (!companyId || activeTab === 'chat' || chatSummary.tableMissing) return undefined;

    const unsubscribe = subscribeToCompanyMessages(companyId, {
      onInsert: (incoming) => {
        setChatSummary(prev => ({
          ...prev,
          totalCount: prev.totalCount + 1,
          unreadCount: incoming.userId !== user?.id ? prev.unreadCount + 1 : prev.unreadCount,
        }));
      },
      onDelete: () => {
        getCompanyChatSummary(companyId, user?.id).then((summary) => {
          setChatSummary(summary);
        });
      },
    });

    return unsubscribe;
  }, [companyId, activeTab, chatSummary.tableMissing, user?.id]);

  const handleSelectTab = (tabId) => {
    const nextParams = new URLSearchParams(searchParams);
    if (tabId === 'overview') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', tabId);
    }
    setSearchParams(nextParams, { replace: true });
    if (tabId === 'chat' && user?.id && companyId) {
      markCompanyChatAsRead(user.id, companyId);
      setChatSummary(prev => ({ ...prev, unreadCount: 0 }));
    }
  };

  const handleMessagesSync = useCallback((meta) => {
    setChatSummary(prev => ({
      ...prev,
      ...(meta.totalCount !== undefined ? { totalCount: meta.totalCount } : {}),
      ...(meta.unreadCount !== undefined ? { unreadCount: meta.unreadCount } : {}),
    }));
  }, []);

  const handleAddDeliverable = async (dataOrArray) => {
    const items = Array.isArray(dataOrArray) ? dataOrArray : [dataOrArray];
    await Promise.all(
      items.map(async (item) => {
        let fileName = null;
        if (item.file) {
          fileName = await uploadDocument(item.file, `deliverables/${companyId}`);
        }
        return addDeliverable({ ...item, fileName, companyId });
      })
    );
    await loadData(false);
    setShowDeliverableModal(false);
  };

  const handleUpdateDeliverable = async (id, updates) => {
    await updateDeliverable(id, updates);
    await loadData(false);
    setEditingDeliverable(null);
  };

  const handleSaveRevision = async (id, updates) => {
    await updateDeliverable(id, updates);
    await loadData(false);
    setRevisingDeliverable(null);
  };

  const handleEditCompany = async (id, updates) => {
    await updateCompany(id, updates);
    await loadData(false);
    setShowEditModal(false);
  };

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '3rem' }}>Carregando detalhes da empresa...</div>;
  }

  if (!company) {
    return (
      <div style={{ maxWidth: '1200px', margin: '0 auto', textAlign: 'center', paddingTop: '4rem' }}>
        <Building2 size={64} style={{ opacity: 0.3, marginBottom: '1rem' }} />
        <h2 className="text-h2">Empresa não encontrada</h2>
        <Link to="/companies" className="btn btn-primary" style={{ marginTop: '1rem', display: 'inline-flex' }}>
          <ArrowLeft size={16} /> Voltar
        </Link>
      </div>
    );
  }

  const programs = deliverables.filter(d => d.type === 'programa');

  const effSupervisor = group?.supervisor || company.supervisor || company.supportResponsible || 'Não definido';
  const effTecnico = group?.tecnicoResponsavel || company.tecnicoResponsavel || company.responsible || 'Não definido';
  // visitas só desta empresa (quando preenchidas) valem no lugar das do grupo
  const visitasProprias = !!(company.groupId && company.visitasEmpresa);
  const effVisitas = visitasProprias
    ? company.visitasEmpresa
    : ((group?.visitasTecnicas && group.visitasTecnicas !== 'N/A') ? group.visitasTecnicas : (company.visitasTecnicas || group?.visitasTecnicas || 'N/A'));
  // responsáveis só desta empresa (além dos do grupo)
  const supervisorEmpresa = company.groupId ? company.supervisorEmpresa : '';
  const tecnicoEmpresa = company.groupId ? company.tecnicoEmpresa : '';

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  const in60Days = new Date(today.getTime() + 60 * 24 * 60 * 60 * 1000);

  const activeDeliverables = deliverables.filter(d => d.status !== 'cancelado' && d.status !== 'nao_se_aplica' && !isPcaPprAet(d));

  // Vencidos (validade expirada ou prazo de envio passado)
  const expiredDeliverablesList = activeDeliverables.filter(d => isItemExpired(d, today));

  // A Vencer em até 30 dias (excluindo os já vencidos)
  const expiring30 = activeDeliverables.filter(d => isItemExpiring30(d, today, in30Days));

  // A Vencer em 60 dias (entre 31 e 60 dias)
  const expiring60 = activeDeliverables.filter(d => isItemExpiring60(d, today, in30Days, in60Days));

  // Entregues e vigentes (válidos, sem prazo expirado ou crítico)
  const deliveredDeliverablesList = activeDeliverables.filter(d => 
    isDelivered(d) && 
    !isItemExpired(d, today) && 
    !isItemExpiring30(d, today, in30Days) && 
    !isItemExpiring60(d, today, in30Days, in60Days)
  );

  // Pendentes regulares (mais de 60 dias ou sem prazo crítico)
  const regularDeliverables = activeDeliverables.filter(d => 
    !isDelivered(d) && 
    !isItemExpired(d, today) && 
    !isItemExpiring30(d, today, in30Days) && 
    !isItemExpiring60(d, today, in30Days, in60Days)
  );

  const pendingDeliverablesList = activeDeliverables.filter(d => isPendingDeliverable(d));

  const totalDeliverablesCount = activeDeliverables.length;
  const totalForBar = totalDeliverablesCount || 1;
  const pctExpired = Math.round((expiredDeliverablesList.length / totalForBar) * 100);
  const pct30 = Math.round((expiring30.length / totalForBar) * 100);
  const pct60 = Math.round((expiring60.length / totalForBar) * 100);
  const pctDelivered = Math.round((deliveredDeliverablesList.length / totalForBar) * 100);
  const pctRegular = Math.max(0, 100 - pctExpired - pct30 - pct60 - pctDelivered);

  const handleUpdateGestao = async (field, value) => {
    const updates = { [field]: value };
    if (field === 'gestaoCipa') {
      updates.gestao_cipa = value;
      updates.gestaoPgr = value;
      updates.gestao_pgr = value;
    }
    if (field === 'gestaoEpi') {
      updates.gestao_epi = value;
      updates.gestaoSipat = value;
      updates.gestao_sipat = value;
    }
    if (field === 'gestaoS2240') {
      updates.gestaoS2240 = value;
      updates.gestao_s2240 = value;
    }
    await updateCompany(companyId, updates);
    setCompany(prev => ({
      ...prev,
      [field]: value,
      ...(field === 'gestaoCipa' ? { gestaoPgr: value, gestaoCipa: value } : {}),
      ...(field === 'gestaoEpi' ? { gestaoSipat: value, gestaoEpi: value } : {}),
      ...(field === 'gestaoS2240' ? { gestaoS2240: value } : {})
    }));
  };

  const handleAddS2210Event = async (e) => {
    e.preventDefault();
    if (!s2210Date || savingS2210) return;
    setSavingS2210(true);
    try {
      const currentEvents = Array.isArray(company?.s2210Events) ? company.s2210Events : [];
      const newEvent = {
        id: `s2210-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: s2210Date,
        description: s2210Desc.trim(),
        status: s2210Status,
        sentAt: s2210Status === 'enviado' ? new Date().toISOString() : null,
      };
      const nextEvents = [newEvent, ...currentEvents].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      await updateCompany(companyId, { s2210Events: nextEvents });
      setCompany(prev => ({ ...prev, s2210Events: nextEvents }));
      setS2210Desc('');
      setS2210Status('enviado');
      setShowS2210Form(false);
    } finally {
      setSavingS2210(false);
    }
  };

  const handleToggleS2210Status = async (eventId) => {
    const currentEvents = Array.isArray(company?.s2210Events) ? company.s2210Events : [];
    const nextEvents = currentEvents.map((ev) => {
      if (ev.id !== eventId) return ev;
      const nextStatus = ev.status === 'enviado' ? 'pendente' : 'enviado';
      return {
        ...ev,
        status: nextStatus,
        sentAt: nextStatus === 'enviado' ? new Date().toISOString() : null,
      };
    });
    await updateCompany(companyId, { s2210Events: nextEvents });
    setCompany(prev => ({ ...prev, s2210Events: nextEvents }));
  };

  const handleDeleteS2210Event = async (eventId) => {
    if (!window.confirm('Deseja remover este registro de eSocial S-2210?')) return;
    const currentEvents = Array.isArray(company?.s2210Events) ? company.s2210Events : [];
    const nextEvents = currentEvents.filter((ev) => ev.id !== eventId);
    await updateCompany(companyId, { s2210Events: nextEvents });
    setCompany(prev => ({ ...prev, s2210Events: nextEvents }));
  };


  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
        <Link to="/companies" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: 'var(--primary)' }}>
          <ArrowLeft size={14} /> Empresas
        </Link>
        <span>/</span>
        <span>{group?.name || 'Sem Grupo'}</span>
        <span>/</span>
        <span style={{ color: 'var(--text-primary)', fontWeight: '500' }}>{company.name}</span>
      </div>

      {/* Company Header */}
      <div className="card flex-col-mobile" style={{ marginBottom: '1.5rem', gap: '1.5rem' }}>
        <div style={{ display: 'flex', gap: '1.5rem', flex: 1, alignItems: 'center' }}>
          <div style={{
            width: '64px', height: '64px', borderRadius: 'var(--radius-lg)',
            background: 'linear-gradient(135deg, var(--primary), var(--primary-hover))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)', flexShrink: 0
          }}>
            <Building2 size={28} color="white" />
          </div>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '0.375rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              {company.name}
              <button 
                onClick={() => setShowEditModal(true)} 
                title="Editar Empresa"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', transition: 'color 0.2s' }}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--primary)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
              >
                <Edit3 size={18} />
              </button>
            </h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontFamily: "'JetBrains Mono', monospace" }}>
                <Hash size={14} /> {company.cnpj}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--text-secondary)' }} title="Supervisor (Grupo/Empresa)">
                <ShieldCheck size={14} color="var(--primary)" /> <span style={{ fontWeight: '400' }}>Supervisor:</span> <strong style={{ color: 'var(--text-primary)' }}>{effSupervisor}</strong>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--primary)', fontWeight: '600' }} title="Técnico Responsável">
                <UserCheck size={14} /> <span style={{ color: 'var(--text-secondary)', fontWeight: '400' }}>Técnico Responsável:</span> {effTecnico}
              </span>
              {supervisorEmpresa && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--text-secondary)' }} title="Supervisor só desta empresa">
                  <ShieldCheck size={14} color="var(--secondary)" /> <span style={{ fontWeight: '400' }}>Supervisor da empresa:</span> <strong style={{ color: 'var(--text-primary)' }}>{supervisorEmpresa}</strong>
                </span>
              )}
              {tecnicoEmpresa && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--secondary)', fontWeight: '600' }} title="Técnico só desta empresa">
                  <UserCheck size={14} /> <span style={{ color: 'var(--text-secondary)', fontWeight: '400' }}>Técnico da empresa:</span> {tecnicoEmpresa}
                </span>
              )}
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--secondary-hover)', fontWeight: '600' }} title={visitasProprias ? 'Periodicidade de visitas só desta empresa' : 'Periodicidade de Visitas Técnicas'}>
                <Clock size={14} /> <span style={{ color: 'var(--text-secondary)', fontWeight: '400' }}>Visitas{visitasProprias ? ' (empresa)' : ''}:</span> {effVisitas === 'N/A' ? 'N/A' : `${effVisitas} dias`}
              </span>
              {company.contact && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }} title="Contato na Empresa Cliente">
                  <User size={14} /> <span style={{ color: 'var(--text-secondary)', fontWeight: '400' }}>Contato:</span> {company.contact}
                </span>
              )}
              {company.phone && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <Phone size={14} /> {company.phone}
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexShrink: 0, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 auto', textAlign: 'center', padding: '0.75rem 1rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-md)' }}>
            <p style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--primary)' }}>{trainings.length}</p>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Programações</p>
          </div>
          <div style={{ textAlign: 'center', padding: '0.75rem 1rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-md)' }}>
            <p style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--secondary)' }}>{programs.length}</p>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Programas</p>
          </div>
          <div style={{ textAlign: 'center', padding: '0.75rem 1rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-md)' }}>
            <p style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--warning)' }}>{pendingDeliverablesList.length}</p>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Pendentes</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-container" role="tablist" aria-label="Abas da empresa">
        {TABS.map(tab => {
          const unreadCount = activeTab === 'chat' ? 0 : chatSummary.unreadCount;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={activeTab === tab.id ? 'active' : ''}
              role="tab"
              aria-selected={activeTab === tab.id}
            >
              {tab.icon} {tab.label}
              {tab.id === 'chat' && unreadCount > 0 && (
                <span className="company-chat-tab-badge is-unread" title="Mensagens não lidas">
                  {unreadCount}
                </span>
              )}
              {tab.id === 'chat' && unreadCount === 0 && chatSummary.totalCount > 0 && (
                <span className="company-chat-tab-badge" title="Mensagens no chat">
                  {chatSummary.totalCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Painel Visão Geral: Prazos, Barra Amarelo e Vermelho, Gestão CIPA e EPI */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h2 className="text-h2" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 size={20} color="var(--primary)" /> Visão Geral de Conformidade e Gestão SST
                </h2>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  Acompanhamento de programas e entregáveis vencidos ou a vencer (30 e 60 dias) e gestão SST
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: 'var(--text-secondary)' }}>
                  Total: <strong style={{ color: 'var(--text-primary)' }}>{totalDeliverablesCount}</strong>
                </span>
                <span style={{ color: 'var(--border)' }}>•</span>
                <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: '#10b981' }}>
                  Entregues/Vigentes: <strong>{deliveredDeliverablesList.length}</strong>
                </span>
                {expiredDeliverablesList.length > 0 && (
                  <>
                    <span style={{ color: 'var(--border)' }}>•</span>
                    <span style={{
                      fontSize: '0.8125rem', fontWeight: '700', color: '#dc2626',
                      backgroundColor: '#fee2e2', padding: '2px 8px', borderRadius: '1rem',
                      display: 'inline-flex', alignItems: 'center', gap: '4px'
                    }}>
                      <AlertTriangle size={13} /> Vencidos: <strong>{expiredDeliverablesList.length}</strong>
                    </span>
                  </>
                )}
                {expiring30.length > 0 && (
                  <>
                    <span style={{ color: 'var(--border)' }}>•</span>
                    <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: '#ea580c' }}>
                      A Vencer (≤30d): <strong>{expiring30.length}</strong>
                    </span>
                  </>
                )}
                {expiring60.length > 0 && (
                  <>
                    <span style={{ color: 'var(--border)' }}>•</span>
                    <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: '#b45309' }}>
                      A Vencer (≤60d): <strong>{expiring60.length}</strong>
                    </span>
                  </>
                )}
                <span style={{ color: 'var(--border)' }}>•</span>
                <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: 'var(--text-secondary)' }}>
                  Pendentes: <strong>{pendingDeliverablesList.length}</strong>
                </span>
              </div>
            </div>

            {/* Barra Visual: Vencidos + A Vencer 30/60 dias + Vigentes */}
            <div style={{ backgroundColor: 'var(--background)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.625rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: '600', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <AlertTriangle size={15} color={expiredDeliverablesList.length > 0 ? '#dc2626' : '#f59e0b'} /> Status e Prazos dos Entregáveis
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {expiredDeliverablesList.length > 0 
                    ? `⚠️ ${expiredDeliverablesList.length} programa(s)/entregável(is) vencido(s)!` 
                    : `${pctDelivered}% concluído e vigente`}
                </span>
              </div>

              {/* Barra segmentada */}
              <div style={{ height: '14px', width: '100%', borderRadius: '7px', display: 'flex', overflow: 'hidden', backgroundColor: '#e2e8f0', marginBottom: '0.75rem' }}>
                {expiredDeliverablesList.length > 0 && (
                  <div 
                    style={{ width: `${(expiredDeliverablesList.length / totalForBar) * 100}%`, backgroundColor: '#dc2626', transition: 'width 0.3s' }} 
                    title={`Vencidos (Crítico): ${expiredDeliverablesList.length}`}
                  />
                )}
                {expiring30.length > 0 && (
                  <div 
                    style={{ width: `${(expiring30.length / totalForBar) * 100}%`, backgroundColor: '#ea580c', transition: 'width 0.3s' }} 
                    title={`A Vencer em até 30 dias: ${expiring30.length}`}
                  />
                )}
                {expiring60.length > 0 && (
                  <div 
                    style={{ width: `${(expiring60.length / totalForBar) * 100}%`, backgroundColor: '#f59e0b', transition: 'width 0.3s' }} 
                    title={`A Vencer em 60 dias (Alerta): ${expiring60.length}`}
                  />
                )}
                {deliveredDeliverablesList.length > 0 && (
                  <div 
                    style={{ width: `${(deliveredDeliverablesList.length / totalForBar) * 100}%`, backgroundColor: '#10b981', transition: 'width 0.3s' }} 
                    title={`Entregues / Vigentes: ${deliveredDeliverablesList.length} (${pctDelivered}%)`}
                  />
                )}
                {regularDeliverables.length > 0 && (
                  <div 
                    style={{ width: `${(regularDeliverables.length / totalForBar) * 100}%`, backgroundColor: '#94a3b8', transition: 'width 0.3s' }} 
                    title={`Pendentes Regulares (>60 dias): ${regularDeliverables.length}`}
                  />
                )}
                {totalDeliverablesCount === 0 && (
                  <div style={{ width: '100%', backgroundColor: '#cbd5e1' }} title="Nenhum entregável cadastrado" />
                )}
              </div>

              {/* Legenda dos indicadores */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', fontSize: '0.8125rem' }}>
                {expiredDeliverablesList.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#dc2626', display: 'inline-block' }} />
                    <span style={{ color: '#dc2626', fontWeight: '700' }}>Vencidos: <strong>{expiredDeliverablesList.length}</strong></span>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }} />
                  <span>Entregues/Vigentes: <strong style={{ color: '#10b981' }}>{deliveredDeliverablesList.length}</strong></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#ea580c', display: 'inline-block' }} />
                  <span>A Vencer em <strong>30 dias</strong>: <strong style={{ color: '#ea580c' }}>{expiring30.length}</strong></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#f59e0b', display: 'inline-block' }} />
                  <span>A Vencer em <strong>60 dias</strong>: <strong style={{ color: '#f59e0b' }}>{expiring60.length}</strong></span>
                </div>
                {regularDeliverables.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#94a3b8', display: 'inline-block' }} />
                    <span>Mais de 60 dias: <strong style={{ color: '#64748b' }}>{regularDeliverables.length}</strong></span>
                  </div>
                )}
              </div>
            </div>

            {/* Cards de Gestão de CIPA, Gestão de EPI e S-2240 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
              {/* Card Gestão de CIPA */}
              {(() => {
                const cipaStatus = company.gestaoCipa || company.gestaoPgr || 'pendente';
                const epiStatus = company.gestaoEpi || company.gestaoSipat || 'pendente';
                const s2240Status = company.gestaoS2240 === 'enviado' ? 'enviado' : 'pendente';
                return (
                  <>
                    <div style={{
                      padding: '1rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Comissão / NR-5</span>
                          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>Gestão de CIPA</h3>
                        </div>
                        <span style={{
                          fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', padding: '0.25rem 0.625rem', borderRadius: '1rem',
                          backgroundColor: cipaStatus === 'implementado' ? '#dcfce7' : cipaStatus === 'nao_implementado' ? '#fee2e2' : '#fef3c7',
                          color: cipaStatus === 'implementado' ? '#15803d' : cipaStatus === 'nao_implementado' ? '#b91c1c' : '#b45309',
                          border: `1px solid ${cipaStatus === 'implementado' ? '#86efac' : cipaStatus === 'nao_implementado' ? '#fca5a5' : '#fde68a'}`
                        }}>
                          {cipaStatus === 'implementado' ? 'Implementado' : cipaStatus === 'nao_implementado' ? 'Não Implementado' : 'Pendente'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoCipa', 'pendente')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: cipaStatus === 'pendente' ? '2px solid #b45309' : '1px solid var(--border)',
                            backgroundColor: cipaStatus === 'pendente' ? '#fef3c7' : 'var(--background)',
                            color: cipaStatus === 'pendente' ? '#b45309' : 'var(--text-secondary)',
                            fontWeight: cipaStatus === 'pendente' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Pendente
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoCipa', 'implementado')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: cipaStatus === 'implementado' ? '2px solid #15803d' : '1px solid var(--border)',
                            backgroundColor: cipaStatus === 'implementado' ? '#dcfce7' : 'var(--background)',
                            color: cipaStatus === 'implementado' ? '#15803d' : 'var(--text-secondary)',
                            fontWeight: cipaStatus === 'implementado' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Implementado
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoCipa', 'nao_implementado')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: cipaStatus === 'nao_implementado' ? '2px solid #b91c1c' : '1px solid var(--border)',
                            backgroundColor: cipaStatus === 'nao_implementado' ? '#fee2e2' : 'var(--background)',
                            color: cipaStatus === 'nao_implementado' ? '#b91c1c' : 'var(--text-secondary)',
                            fontWeight: cipaStatus === 'nao_implementado' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Não Impl.
                        </button>
                      </div>
                    </div>

                    {/* Card Gestão de EPI */}
                    <div style={{
                      padding: '1rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Equipamento / NR-6</span>
                          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>Gestão de EPI</h3>
                        </div>
                        <span style={{
                          fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', padding: '0.25rem 0.625rem', borderRadius: '1rem',
                          backgroundColor: epiStatus === 'implementado' ? '#dcfce7' : epiStatus === 'nao_implementado' ? '#fee2e2' : '#fef3c7',
                          color: epiStatus === 'implementado' ? '#15803d' : epiStatus === 'nao_implementado' ? '#b91c1c' : '#b45309',
                          border: `1px solid ${epiStatus === 'implementado' ? '#86efac' : epiStatus === 'nao_implementado' ? '#fca5a5' : '#fde68a'}`
                        }}>
                          {epiStatus === 'implementado' ? 'Implementado' : epiStatus === 'nao_implementado' ? 'Não Implementado' : 'Pendente'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoEpi', 'pendente')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: epiStatus === 'pendente' ? '2px solid #b45309' : '1px solid var(--border)',
                            backgroundColor: epiStatus === 'pendente' ? '#fef3c7' : 'var(--background)',
                            color: epiStatus === 'pendente' ? '#b45309' : 'var(--text-secondary)',
                            fontWeight: epiStatus === 'pendente' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Pendente
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoEpi', 'implementado')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: epiStatus === 'implementado' ? '2px solid #15803d' : '1px solid var(--border)',
                            backgroundColor: epiStatus === 'implementado' ? '#dcfce7' : 'var(--background)',
                            color: epiStatus === 'implementado' ? '#15803d' : 'var(--text-secondary)',
                            fontWeight: epiStatus === 'implementado' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Implementado
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoEpi', 'nao_implementado')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: epiStatus === 'nao_implementado' ? '2px solid #b91c1c' : '1px solid var(--border)',
                            backgroundColor: epiStatus === 'nao_implementado' ? '#fee2e2' : 'var(--background)',
                            color: epiStatus === 'nao_implementado' ? '#b91c1c' : 'var(--text-secondary)',
                            fontWeight: epiStatus === 'nao_implementado' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Não Impl.
                        </button>
                      </div>
                    </div>

                    {/* Card S-2240 */}
                    <div style={{
                      padding: '1rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>eSocial / Mensal (Todo dia 1º)</span>
                          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>S-2240</h3>
                        </div>
                        <span style={{
                          fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', padding: '0.25rem 0.625rem', borderRadius: '1rem',
                          backgroundColor: s2240Status === 'enviado' ? '#dcfce7' : '#fef3c7',
                          color: s2240Status === 'enviado' ? '#15803d' : '#b45309',
                          border: `1px solid ${s2240Status === 'enviado' ? '#86efac' : '#fde68a'}`
                        }}>
                          {s2240Status === 'enviado' ? 'Enviado' : 'Pendente'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoS2240', 'pendente')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: s2240Status === 'pendente' ? '2px solid #b45309' : '1px solid var(--border)',
                            backgroundColor: s2240Status === 'pendente' ? '#fef3c7' : 'var(--background)',
                            color: s2240Status === 'pendente' ? '#b45309' : 'var(--text-secondary)',
                            fontWeight: s2240Status === 'pendente' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Pendente
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateGestao('gestaoS2240', 'enviado')}
                          style={{
                            flex: 1, padding: '0.375rem 0.5rem', fontSize: '0.75rem', borderRadius: 'var(--radius-sm, 6px)',
                            border: s2240Status === 'enviado' ? '2px solid #15803d' : '1px solid var(--border)',
                            backgroundColor: s2240Status === 'enviado' ? '#dcfce7' : 'var(--background)',
                            color: s2240Status === 'enviado' ? '#15803d' : 'var(--text-secondary)',
                            fontWeight: s2240Status === 'enviado' ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s'
                          }}
                        >
                          Enviado
                        </button>
                      </div>

                      {/* Eventos eSocial S-2210 (CAT) */}
                      <div style={{ borderTop: '1px dashed var(--border)', paddingTop: '0.65rem', marginTop: '0.15rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                            S-2210 (CAT / Acidente)
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowS2210Form(prev => !prev)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
                              padding: '0.25rem 0.6rem', fontSize: '0.72rem', fontWeight: '700',
                              borderRadius: '999px', border: '1px solid var(--primary)',
                              backgroundColor: showS2210Form ? 'var(--primary)' : 'var(--primary-light)',
                              color: showS2210Form ? '#ffffff' : 'var(--primary)', cursor: 'pointer'
                            }}
                          >
                            <Plus size={12} /> {showS2210Form ? 'Fechar' : '+ 2210'}
                          </button>
                        </div>

                        {showS2210Form && (
                          <form
                            onSubmit={handleAddS2210Event}
                            style={{
                              padding: '0.6rem', borderRadius: 'var(--radius-sm, 6px)',
                              backgroundColor: 'var(--background)', border: '1px solid var(--border)',
                              display: 'flex', flexDirection: 'column', gap: '0.45rem'
                            }}
                          >
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                              <input
                                type="date"
                                value={s2210Date}
                                onChange={(e) => setS2210Date(e.target.value)}
                                className="modal-input"
                                style={{ padding: '0.3rem 0.45rem', fontSize: '0.75rem' }}
                                required
                              />
                              <select
                                value={s2210Status}
                                onChange={(e) => setS2210Status(e.target.value)}
                                className="modal-input"
                                style={{ padding: '0.3rem 0.45rem', fontSize: '0.75rem', fontWeight: '600' }}
                              >
                                <option value="enviado">Feito / Enviado</option>
                                <option value="pendente">Pendente</option>
                              </select>
                            </div>
                            <input
                              type="text"
                              value={s2210Desc}
                              onChange={(e) => setS2210Desc(e.target.value)}
                              placeholder="Colaborador / observação da CAT (opcional)"
                              className="modal-input"
                              style={{ padding: '0.32rem 0.5rem', fontSize: '0.75rem' }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
                              <button
                                type="button"
                                onClick={() => setShowS2210Form(false)}
                                style={{
                                  padding: '0.25rem 0.55rem', fontSize: '0.72rem', borderRadius: '6px',
                                  border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text-secondary)', cursor: 'pointer'
                                }}
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                disabled={savingS2210 || !s2210Date}
                                style={{
                                  padding: '0.25rem 0.65rem', fontSize: '0.72rem', fontWeight: '700', borderRadius: '6px',
                                  border: 'none', backgroundColor: 'var(--primary)', color: '#ffffff', cursor: 'pointer'
                                }}
                              >
                                {savingS2210 ? 'Salvando...' : 'Registrar S-2210'}
                              </button>
                            </div>
                          </form>
                        )}

                        {Array.isArray(company.s2210Events) && company.s2210Events.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '140px', overflowY: 'auto' }}>
                            {company.s2210Events.map((ev) => {
                              const isSent = ev.status === 'enviado';
                              const formattedDate = ev.date ? ev.date.split('-').reverse().join('/') : '-';
                              return (
                                <div
                                  key={ev.id}
                                  style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem',
                                    padding: '0.32rem 0.5rem', borderRadius: '6px',
                                    backgroundColor: 'var(--background)', border: '1px solid var(--border)', fontSize: '0.72rem'
                                  }}
                                >
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <strong style={{ color: 'var(--text-primary)' }}>{formattedDate}</strong>
                                    {ev.description && (
                                      <span style={{ color: 'var(--text-secondary)', marginLeft: '0.35rem' }}>
                                        • {ev.description}
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleS2210Status(ev.id)}
                                      title="Clique para alternar entre Feito/Enviado e Pendente"
                                      style={{
                                        padding: '0.12rem 0.45rem', borderRadius: '999px', fontSize: '0.66rem', fontWeight: '700', cursor: 'pointer',
                                        backgroundColor: isSent ? '#dcfce7' : '#fef3c7',
                                        color: isSent ? '#15803d' : '#b45309',
                                        border: `1px solid ${isSent ? '#86efac' : '#fde68a'}`
                                      }}
                                    >
                                      {isSent ? 'Feito / Enviado' : 'Pendente'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteS2210Event(ev.id)}
                                      title="Remover S-2210"
                                      style={{ color: 'var(--danger)', padding: '0.15rem', display: 'inline-flex', cursor: 'pointer' }}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          !showS2210Form && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                              Nenhum evento S-2210 registrado. Clique em &quot;+ 2210&quot; quando houver.
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Programas */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <h2 className="text-h2" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FileText size={20} /> Programas
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button 
                  type="button"
                  className="btn btn-secondary" 
                  style={{ padding: '0.375rem 0.75rem', fontSize: '0.8125rem' }}
                  onClick={() => {
                    setDeliverableModalMode('batch');
                    setShowDeliverableModal(true);
                  }}
                >
                  Cadastrar em Lote
                </button>
                <button 
                  type="button"
                  className="btn btn-secondary" 
                  style={{ padding: '0.375rem 0.75rem', fontSize: '0.8125rem' }}
                  onClick={() => {
                    setDeliverableModalMode('single');
                    setShowDeliverableModal(true);
                  }}
                >
                  + Novo Programa
                </button>
              </div>
            </div>
            
            {programs.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>Nenhum programa registrado.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {programs.map(prog => {
                  const timing = getDeliverableTimingInfo(prog, today);
                  const isExpired = timing.isExpired;
                  
                  return (
                    <div key={prog.id} style={{
                      padding: '1rem', 
                      border: isExpired ? '1px solid #fca5a5' : '1px solid var(--border)',
                      borderLeft: isExpired ? '4px solid #dc2626' : undefined,
                      borderRadius: 'var(--radius-md)', 
                      backgroundColor: isExpired ? '#fef2f2' : 'var(--background)',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                    }}>
                      <div>
                        <h4 style={{ fontWeight: '600', fontSize: '0.875rem', color: isExpired ? '#b91c1c' : 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          {prog.title}
                          {isExpired && (
                            <span style={{ fontSize: '0.6875rem', padding: '1px 6px', borderRadius: '4px', backgroundColor: '#dc2626', color: '#fff', fontWeight: '700' }}>
                              ⚠️ VENCIDO
                            </span>
                          )}
                        </h4>
                        <div style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem', fontSize: '0.75rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
                          <span>
                            Data de Emissão: <strong style={{ color: 'var(--text-primary)' }}>
                              {(prog.dataEmissao || prog.dataEnvio) 
                                ? new Date(prog.dataEmissao || prog.dataEnvio).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) 
                                : 'Não informada'}
                            </strong>
                          </span>
                          {(prog.type === 'programa' && isProgram(prog) && !isPcaPprAet(prog)) && (
                            <span>
                              Validade: <strong style={{ color: isExpired ? '#dc2626' : 'var(--text-primary)', fontWeight: isExpired ? '700' : '600' }}>
                                {(() => {
                                  const effVal = getEffectiveValidityDate(prog);
                                  if (effVal) {
                                    return `${effVal.toLocaleDateString('pt-BR', { timeZone: 'UTC' })}${isExpired ? ' (Expirada)' : ''}`;
                                  }
                                  return 'Sem validade';
                                })()}
                              </strong>
                            </span>
                          )}
                          {prog.ultimaRevisao && (
                            <span>
                              Última Revisão: <strong style={{ color: 'var(--primary)' }}>
                                {new Date(prog.ultimaRevisao).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '0.75rem', padding: '0.2rem 0.6rem',
                          borderRadius: '1rem', backgroundColor: timing.bg,
                          color: timing.color, border: `1px solid ${timing.border}`,
                          fontWeight: '700', textTransform: 'capitalize', whiteSpace: 'nowrap'
                        }}>
                          {timing.label}
                        </span>
                        {prog.fileName && (
                          <button
                            onClick={() => window.open(getDocumentUrl(prog.fileName), '_blank')}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '0.25rem',
                              padding: '0.25rem 0.5rem', borderRadius: 'var(--radius-md)',
                              backgroundColor: 'transparent', border: '1px solid var(--border)',
                              fontSize: '0.75rem', color: 'var(--primary)', fontWeight: '500', cursor: 'pointer'
                            }}
                            title="Baixar Anexo"
                          >
                            <FileText size={14} />
                          </button>
                        )}
                        {isPgrOrPcmso(prog) && (
                          <button
                            type="button"
                            onClick={() => setRevisingDeliverable(prog)}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '0.2rem',
                              padding: '0.25rem 0.5rem', borderRadius: 'var(--radius-md)',
                              backgroundColor: 'transparent', border: '1px solid var(--border)',
                              fontSize: '0.75rem', color: 'var(--primary)', fontWeight: '500', cursor: 'pointer'
                            }}
                            title="Registrar revisão e atualizar nova validade"
                          >
                            + Revisão
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingDeliverable(prog)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.25rem',
                            padding: '0.25rem 0.5rem', borderRadius: 'var(--radius-md)',
                            backgroundColor: 'transparent', border: '1px solid var(--border)',
                            fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '500', cursor: 'pointer'
                          }}
                          title="Editar Programa / Datas"
                        >
                          <Edit3 size={13} /> Editar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'calendar' && (
        <TrainingCalendar companyId={companyId} onUpdate={() => loadData(false)} />
      )}

      {activeTab === 'deliverables' && (
        <DeliverablesViewer companyId={companyId} onUpdate={() => loadData(false)} />
      )}

      {activeTab === 'chat' && (
        <CompanyChat
          key={company.id}
          company={company}
          group={group}
          onMessagesSync={handleMessagesSync}
        />
      )}

      {showDeliverableModal && (
        <AddDeliverableModal 
          companyId={companyId}
          initialType="programa"
          initialMode={deliverableModalMode}
          onClose={() => setShowDeliverableModal(false)} 
          onSave={handleAddDeliverable} 
        />
      )}

      {editingDeliverable && (
        <EditDeliverableModal
          deliverable={editingDeliverable}
          companyId={companyId}
          onClose={() => setEditingDeliverable(null)}
          onSave={handleUpdateDeliverable}
        />
      )}

      {revisingDeliverable && (
        <AddRevisionModal
          deliverable={revisingDeliverable}
          onClose={() => setRevisingDeliverable(null)}
          onSave={handleSaveRevision}
        />
      )}

      {showEditModal && (
        <EditCompanyModal 
          company={company}
          group={group}
          onClose={() => setShowEditModal(false)} 
          onSave={handleEditCompany} 
        />
      )}
    </div>
  );
};

export default CompanyDetailsPage;
