import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Plus, ChevronDown, ChevronRight, Search,
  Trash2, Users, FileText, MapPin, Edit2, UserCheck, LifeBuoy,
  ShieldCheck, Clock, CheckCircle2, Download
} from 'lucide-react';
import {
  getGroups, getCompanies, addGroup, updateGroup, addCompany, deleteGroup, deleteCompany,
  getCachedSnapshot, subscribeToStorageCache
} from '../services/storageService';
import AddGroupModal from '../components/AddGroupModal';
import AddCompanyModal from '../components/AddCompanyModal';
import ExportCompaniesModal from '../components/ExportCompaniesModal';
import PaginationBar, { usePagination } from '../components/PaginationBar';

const CompaniesPage = () => {
  const initialSnap = useMemo(() => getCachedSnapshot(), []);
  const [groups, setGroups] = useState(() => initialSnap.groups || []);
  const [allCompanies, setAllCompanies] = useState(() => initialSnap.companies || []);
  const [loading, setLoading] = useState(() => !initialSnap.hasCompaniesCache);

  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [editingGroup, setEditingGroup] = useState(null);

  const loadData = async (showLoading = true) => {
    const snap = getCachedSnapshot();
    if (showLoading && !snap.hasCompaniesCache) setLoading(true);
    const [fetchedGroups, fetchedCompanies] = await Promise.all([
      getGroups(),
      getCompanies()
    ]);
    setGroups(fetchedGroups);
    setAllCompanies(fetchedCompanies);
    setLoading(false);
  };

  useEffect(() => {
    loadData(true);
    const unsub = subscribeToStorageCache(() => {
      const snap = getCachedSnapshot();
      if (snap.groups) setGroups(snap.groups);
      if (snap.companies) setAllCompanies(snap.companies);
    });
    return () => unsub();
  }, []);

  const toggleGroup = (groupId) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(groupId) ? next.delete(groupId) : next.add(groupId);
      return next;
    });
  };

  const handleAddGroup = async (groupData) => {
    if (editingGroup) {
      await updateGroup(editingGroup.id, groupData);
    } else {
      await addGroup(groupData);
    }
    await loadData();
    setShowGroupModal(false);
    setEditingGroup(null);
  };

  const handleAddCompany = async (companyData) => {
    const success = await addCompany({ ...companyData, groupId: selectedGroupId });
    if (success) {
      await loadData();
      setShowCompanyModal(false);
      setSelectedGroupId(null);
      setSelectedGroup(null);
    }
  };

  const handleDeleteGroup = async (groupId) => {
    if (window.confirm('Deseja realmente excluir este grupo e todas as suas empresas?')) {
      await deleteGroup(groupId);
      await loadData();
    }
  };

  const companiesByGroupId = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < allCompanies.length; i++) {
      const c = allCompanies[i];
      if (!map.has(c.groupId)) map.set(c.groupId, []);
      map.get(c.groupId).push(c);
    }
    return map;
  }, [allCompanies]);

  const lowerSearch = useMemo(() => deferredSearchTerm.trim().toLowerCase(), [deferredSearchTerm]);

  const filteredGroups = useMemo(() => {
    return groups.filter(group => {
      if (!lowerSearch) return true;
      const companiesInGroup = companiesByGroupId.get(group.id) || [];
      const matchGroup = (group.name || '').toLowerCase().includes(lowerSearch);
      const matchCompany = companiesInGroup.some(c =>
        (c.name || '').toLowerCase().includes(lowerSearch) ||
        (c.cnpj || '').includes(deferredSearchTerm.trim())
      );
      return matchGroup || matchCompany;
    }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [groups, companiesByGroupId, lowerSearch, deferredSearchTerm]);

  const groupsPagination = usePagination(filteredGroups, {
    defaultPageSize: 15,
    resetKey: lowerSearch,
  });

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '3rem' }}>Carregando empresas...</div>;
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
      <header className="header-responsive">
        <div>
          <h1 className="text-h1">Empresas por Grupo</h1>
          <p className="text-subtitle">Gerencie os grupos econômicos e suas empresas com CNPJ.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            onClick={() => setShowExportModal(true)}
            id="btn-export-companies"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              whiteSpace: 'nowrap',
              fontWeight: 600,
              cursor: 'pointer'
            }}
            title="Exportar lista de empresas com opção TotalSafety em Excel/CSV ou PDF"
          >
            <Download size={16} /> Exportar Empresas
          </button>
          <button className="btn btn-primary" onClick={() => setShowGroupModal(true)} id="btn-add-group">
            <Plus size={18} /> Novo Grupo
          </button>
        </div>
      </header>

      {/* Search */}
      <div className="card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Search size={20} color="var(--text-secondary)" />
          <input
            id="search-companies"
            type="text"
            placeholder="Buscar por grupo, empresa ou CNPJ..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              flex: 1, border: 'none', outline: 'none', fontSize: '0.9375rem',
              backgroundColor: 'transparent', color: 'var(--text-primary)',
              fontFamily: 'inherit'
            }}
          />
        </div>
      </div>

      {/* Groups List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {groupsPagination.pageItems.map(group => {
          const allGroupCompanies = companiesByGroupId.get(group.id) || [];
          const groupMatches = !lowerSearch || (group.name || '').toLowerCase().includes(lowerSearch);
          const companiesInGroup = groupMatches
            ? allGroupCompanies
            : allGroupCompanies.filter(c =>
                (c.name || '').toLowerCase().includes(lowerSearch) ||
                (c.cnpj || '').includes(deferredSearchTerm.trim())
              );
          const isExpanded = expandedGroups.has(group.id);
          const displaySupervisor = group.supervisor || companiesInGroup.find(c => c.supervisor)?.supervisor || companiesInGroup.find(c => c.supportResponsible)?.supportResponsible;
          const displayTecnico = group.tecnicoResponsavel || companiesInGroup.find(c => c.tecnicoResponsavel)?.tecnicoResponsavel || companiesInGroup.find(c => c.responsible)?.responsible;
          const displayVisitas = (group.visitasTecnicas && group.visitasTecnicas !== 'N/A')
            ? group.visitasTecnicas
            : (companiesInGroup.find(c => c.visitasTecnicas && c.visitasTecnicas !== 'N/A')?.visitasTecnicas || 'N/A');

          return (
            <div key={group.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              {/* Group Header */}
              <div
                style={{
                  display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem',
                  padding: '1rem', cursor: 'pointer',
                  backgroundColor: isExpanded ? 'var(--primary-light)' : 'var(--surface)',
                  borderBottom: isExpanded ? '1px solid var(--border)' : 'none',
                  transition: 'var(--transition)',
                }}
                onClick={() => toggleGroup(group.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <div style={{
                    width: '42px', height: '42px', borderRadius: 'var(--radius-md)',
                    background: 'linear-gradient(135deg, var(--primary), var(--primary-hover))',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(37, 99, 235, 0.3)'
                  }}>
                    <Building2 size={20} color="white" />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <h3 style={{ fontWeight: '600', color: 'var(--text-primary)', fontSize: '1rem', margin: 0 }}>{group.name}</h3>
                      {Array.from(new Set(companiesInGroup.map(c => c.category || 'TotalSafety'))).map(cat => (
                        <span key={cat} style={{
                          fontSize: '0.65rem', fontWeight: '700', textTransform: 'uppercase', padding: '0.125rem 0.5rem', borderRadius: '1rem',
                          backgroundColor: cat === 'Consultoria Fixa' ? '#ffedd5' : '#dcfce7',
                          color: cat === 'Consultoria Fixa' ? '#c2410c' : '#15803d',
                          border: `1px solid ${cat === 'Consultoria Fixa' ? '#fdba74' : '#86efac'}`
                        }}>
                          {cat}
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.25rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                        {companiesInGroup.length} empresa{companiesInGroup.length !== 1 ? 's' : ''}
                      </span>
                      {displaySupervisor && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Supervisor do Grupo">
                          <ShieldCheck size={13} color="var(--primary)" /> Supervisor: <strong style={{ color: 'var(--text-primary)' }}>{displaySupervisor}</strong>
                        </span>
                      )}
                      {displayTecnico && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Técnico Responsável do Grupo">
                          <UserCheck size={13} color="var(--primary)" /> Técnico Responsável: <strong style={{ color: 'var(--text-primary)' }}>{displayTecnico}</strong>
                        </span>
                      )}
                      {displayVisitas && displayVisitas !== 'N/A' && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Periodicidade de Visitas Técnicas">
                          <Clock size={13} color="var(--primary)" /> Visitas: <strong style={{ color: 'var(--text-primary)' }}>{displayVisitas} dias</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '0.375rem 0.75rem', fontSize: '0.8125rem' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedGroupId(group.id);
                      setSelectedGroup(group);
                      setShowCompanyModal(true);
                    }}
                  >
                    <Plus size={14} /> Empresa
                  </button>
                  <button
                    style={{ padding: '0.375rem', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}
                    onClick={(e) => { 
                      e.stopPropagation(); 
                      setEditingGroup(group);
                      setShowGroupModal(true);
                    }}
                    title="Editar Grupo"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    style={{ padding: '0.375rem', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}
                    onClick={(e) => { e.stopPropagation(); handleDeleteGroup(group.id); }}
                    title="Excluir Grupo"
                  >
                    <Trash2 size={16} />
                  </button>
                  {isExpanded ? <ChevronDown size={20} color="var(--text-secondary)" /> : <ChevronRight size={20} color="var(--text-secondary)" />}
                </div>
              </div>

              {/* Companies List (Expanded) */}
              {isExpanded && (
                <div>
                  {companiesInGroup.length === 0 ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      <p style={{ margin: '0 0 1rem 0' }}>Nenhuma empresa cadastrada neste grupo.</p>
                      <button
                        className="btn btn-secondary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', margin: '0 auto', fontSize: '0.875rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedGroupId(group.id);
                          setSelectedGroup(group);
                          setShowCompanyModal(true);
                        }}
                      >
                        <Plus size={16} /> Cadastrar Empresa neste Grupo
                      </button>
                    </div>
                  ) : (
                    companiesInGroup.map((company, idx) => {
                      const effSupervisor = displaySupervisor || company.supervisor || company.supportResponsible;
                      const effTecnico = displayTecnico || company.tecnicoResponsavel || company.responsible;
                      // visitas só desta empresa (quando preenchidas) valem no lugar das do grupo
                      const visitasProprias = !!(company.groupId && company.visitasEmpresa);
                      const effVisitas = visitasProprias
                        ? company.visitasEmpresa
                        : ((displayVisitas && displayVisitas !== 'N/A') ? displayVisitas : (company.visitasTecnicas || 'N/A'));
                      const isConsultoriaFixa = company.category === 'Consultoria Fixa' || company.type === 'Consultoria Fixa';

                      return (
                      <Link
                        key={company.id}
                        to={`/company/${company.id}`}
                        style={{
                          display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem',
                          padding: '1rem',
                          borderBottom: idx < companiesInGroup.length - 1 ? '1px solid var(--border)' : 'none',
                          transition: 'var(--transition)',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--background)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <div style={{
                            width: '36px', height: '36px', borderRadius: '50%',
                            backgroundColor: 'var(--secondary-light)', display: 'flex',
                            alignItems: 'center', justifyContent: 'center',
                          }}>
                            <Building2 size={16} color="var(--secondary)" />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                              <h4 style={{ fontWeight: '600', color: 'var(--text-primary)', fontSize: '0.9375rem', margin: 0 }}>{company.name}</h4>
                              {/* Apenas se é Total Safety ou Consultoria Fixa */}
                              <span style={{
                                fontSize: '0.65rem', fontWeight: '700', textTransform: 'uppercase', padding: '0.125rem 0.5rem', borderRadius: '1rem',
                                backgroundColor: isConsultoriaFixa ? '#ffedd5' : '#dcfce7',
                                color: isConsultoriaFixa ? '#c2410c' : '#15803d',
                                border: `1px solid ${isConsultoriaFixa ? '#fdba74' : '#86efac'}`
                              }}>
                                {isConsultoriaFixa ? 'Consultoria Fixa' : 'TotalSafety'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginTop: '0.35rem' }}>
                              <span style={{
                                fontSize: '0.8125rem', color: 'var(--text-secondary)',
                                fontFamily: "'JetBrains Mono', 'Fira Code', monospace", letterSpacing: '0.5px'
                              }}>
                                CNPJ: {company.cnpj}
                              </span>
                              {effSupervisor && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Supervisor">
                                  <ShieldCheck size={12} color="var(--primary)" /> Supervisor: <strong style={{ color: 'var(--text-primary)' }}>{effSupervisor}</strong>
                                </span>
                              )}
                              {effTecnico && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--primary)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Técnico Responsável">
                                  <UserCheck size={12} /> Técnico Responsável: {effTecnico}
                                </span>
                              )}
                              {/* responsáveis só desta empresa (além dos do grupo) */}
                              {company.groupId && company.supervisorEmpresa && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Supervisor só desta empresa">
                                  <ShieldCheck size={12} color="var(--secondary)" /> Supervisor da empresa: <strong style={{ color: 'var(--text-primary)' }}>{company.supervisorEmpresa}</strong>
                                </span>
                              )}
                              {company.groupId && company.tecnicoEmpresa && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--secondary)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Técnico só desta empresa">
                                  <UserCheck size={12} /> Técnico da empresa: {company.tecnicoEmpresa}
                                </span>
                              )}
                              {effVisitas && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--secondary-hover)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title={visitasProprias ? 'Periodicidade de visitas só desta empresa' : 'Periodicidade de Visitas Técnicas'}>
                                  <Clock size={12} /> Visitas{visitasProprias ? ' (empresa)' : ''}: {effVisitas === 'N/A' ? 'N/A' : `${effVisitas} dias`}
                                </span>
                              )}
                              {company.contact && (
                                <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.25rem' }} title="Contato na Empresa Cliente">
                                  <Users size={12} /> {company.contact}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <button
                            onClick={async (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (window.confirm(`Tem certeza que deseja excluir a empresa ${company.name}? Isso apagará também os laudos e treinamentos dela.`)) {
                                await deleteCompany(company.id);
                                await loadData();
                              }
                            }}
                            style={{ 
                              padding: '0.375rem', borderRadius: 'var(--radius-md)', 
                              color: 'var(--danger)', opacity: 0.7, background: 'transparent', border: 'none', cursor: 'pointer', transition: 'var(--transition)' 
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.backgroundColor = '#fee2e2'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.7'; e.currentTarget.style.backgroundColor = 'transparent'; }}
                            title="Excluir Empresa"
                          >
                            <Trash2 size={16} />
                          </button>
                          <ChevronRight size={18} color="var(--text-secondary)" />
                        </div>
                      </Link>
                    );
                  })
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filteredGroups.length === 0 && (
          <div className="card" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            <Building2 size={48} style={{ marginBottom: '1rem', opacity: 0.4 }} />
            <p>Nenhum grupo encontrado.</p>
          </div>
        )}
      </div>

      <PaginationBar
        page={groupsPagination.page}
        totalPages={groupsPagination.totalPages}
        totalItems={groupsPagination.totalItems}
        pageSize={groupsPagination.pageSize}
        startIndex={groupsPagination.startIndex}
        endIndex={groupsPagination.endIndex}
        onPageChange={groupsPagination.setPage}
        onPageSizeChange={groupsPagination.setPageSize}
        pageSizeOptions={[10, 15, 30, 50]}
        itemLabel="grupos"
      />

      {showGroupModal && (
        <AddGroupModal 
          onClose={() => {
            setShowGroupModal(false);
            setEditingGroup(null);
          }} 
          onSave={handleAddGroup} 
          initialGroup={editingGroup}
        />
      )}
      {showCompanyModal && (
        <AddCompanyModal 
          group={selectedGroup}
          onClose={() => {
            setShowCompanyModal(false);
            setSelectedGroupId(null);
            setSelectedGroup(null);
          }} 
          onSave={handleAddCompany} 
        />
      )}
      {showExportModal && (
        <ExportCompaniesModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          groups={groups}
          allCompanies={allCompanies}
          currentSearchTerm={searchTerm}
        />
      )}
    </div>
  );
};

export default CompaniesPage;
