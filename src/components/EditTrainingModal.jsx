import React, { useState, useEffect } from 'react';
import { X, Calendar, Edit2 } from 'lucide-react';
import { getCompanies, updateTraining, getProfiles, getGroups } from '../services/storageService';
import { ACTIVITY_TYPES, getActivityTypeMeta, resolveActivityType, stripActivityTypeTag } from '../utils/activityTypes';

const EditTrainingModal = ({ training, onClose, onSave }) => {
  const [selectedCompanyId, setSelectedCompanyId] = useState(training.companyId || '');
  const [isExternalDemand, setIsExternalDemand] = useState(training.isExternal || Boolean(training.externalCompanyName));
  const [externalCompanyName, setExternalCompanyName] = useState(training.externalCompanyName || '');
  const [companies, setCompanies] = useState([]);
  const [groups, setGroups] = useState([]);
  
  const [title, setTitle] = useState(training.title || '');
  const [activityType, setActivityType] = useState(resolveActivityType(training) || 'treinamento');
  const [date, setDate] = useState(training.date || '');
  const [time, setTime] = useState(training.time || '');
  const [instructor, setInstructor] = useState(training.instructor || '');
  const parseSecondaryResponsible = (desc) => {
    if (!desc) return { cleaned: '', resp2: '' };
    const match = desc.match(/\[RESP2_ID:([^\]]+)\]/);
    if (match) {
      return { cleaned: desc.replace(match[0], '').trim(), resp2: match[1] };
    }
    return { cleaned: desc, resp2: '' };
  };

  const parsedDesc = parseSecondaryResponsible(
    stripActivityTypeTag(
      (training.description || '')
        .replace(/\[NO_TRAVEL\]/g, '')
        .replace(/\[SHARED_TRIP\]/g, '')
        .replace(/\[EXTERNAL_COMPANY:[^\]]+\]/g, '')
        .trim()
    )
  );
  const [description, setDescription] = useState(parsedDesc.cleaned);
  const [hasTravel, setHasTravel] = useState(!(training.description || '').includes('[NO_TRAVEL]'));
  const [responsibleId, setResponsibleId] = useState(training.responsibleId || '');
  const [secondaryResponsibleId, setSecondaryResponsibleId] = useState(parsedDesc.resp2);

  const [profiles, setProfiles] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    async function load() {
      setLoadingData(true);
      const [comps, profs, grps] = await Promise.all([
        getCompanies(),
        getProfiles(),
        getGroups()
      ]);
      setCompanies(comps);
      setProfiles(profs);
      setGroups(grps);
      setLoadingData(false);
    }
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (!date) {
      setValidationError('Por favor, informe a data do treinamento.');
      return;
    }

    if (!isExternalDemand && !selectedCompanyId) {
      setValidationError('Por favor, selecione a Empresa TotalSafety.');
      return;
    }

    if (isExternalDemand && !externalCompanyName.trim()) {
      setValidationError('Por favor, informe o Nome da Empresa externa.');
      return;
    }

    if (!title.trim()) {
      setValidationError('Por favor, informe o Nome do Treinamento.');
      return;
    }
    
    setSaving(true);
    try {
      let finalDescription = description.trim();
      if (!hasTravel) {
        finalDescription += '\n[NO_TRAVEL]';
      } else if (training.description && training.description.includes('[SHARED_TRIP]')) {
        finalDescription += '\n[SHARED_TRIP]';
      }
      if (secondaryResponsibleId) {
        finalDescription += `\n[RESP2_ID:${secondaryResponsibleId}]`;
      }

      const updatedData = {
        title: title.trim(),
        date,
        time,
        instructor: instructor.trim(),
        description: finalDescription.trim(),
        companyId: isExternalDemand ? null : selectedCompanyId,
        responsibleId: responsibleId || null,
        isExternal: isExternalDemand,
        externalCompanyName: isExternalDemand ? externalCompanyName.trim() : null,
        demandType: isExternalDemand ? 'externa' : 'totalsafety',
        activityType,
      };

      await updateTraining(training.id, updatedData);
      if (onSave) onSave();
      onClose();
    } catch (err) {
      console.error('Erro ao atualizar treinamento:', err);
      setValidationError(err.message || 'Erro ao salvar alterações no treinamento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div 
        className="modal-content" 
        onClick={(e) => e.stopPropagation()} 
        style={{ 
          maxWidth: '540px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <div className="modal-header" style={{ flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: 'var(--radius-md)',
              background: 'linear-gradient(135deg, var(--primary), var(--info))',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Edit2 size={18} color="white" />
            </div>
            <h2 style={{ fontSize: '1.125rem', fontWeight: '600' }}>Editar Agendamento</h2>
          </div>
          <button onClick={onClose} style={{ padding: '0.375rem', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}>
            <X size={20} />
          </button>
        </div>

        {loadingData ? (
          <div style={{ padding: '3rem', textAlign: 'center' }}>Carregando dados...</div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
            
            {validationError && (
              <div style={{
                margin: '0.75rem 1.25rem 0',
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--danger-light, #fee2e2)',
                color: 'var(--danger, #ef4444)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.875rem',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                border: '1px solid var(--danger, #ef4444)'
              }}>
                <span>⚠️</span>
                <span>{validationError}</span>
              </div>
            )}

            <div className="modal-body" style={{ overflowY: 'auto', flex: 1, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>

              {/* Demand Type Choice if not locked by deliverable */}
              {!training.deliverableId && (
                <div style={{
                  padding: '0.75rem',
                  backgroundColor: 'var(--background)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}>
                  <label style={{
                    flex: 1, display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem',
                    borderRadius: 'var(--radius-sm)', border: `2px solid ${!isExternalDemand ? 'var(--primary)' : 'var(--border)'}`,
                    backgroundColor: !isExternalDemand ? 'var(--primary-light)' : 'var(--surface)',
                    cursor: 'pointer', fontSize: '0.8125rem', fontWeight: !isExternalDemand ? '600' : 'normal'
                  }}>
                    <input
                      type="radio"
                      name="edit_demand_type"
                      checked={!isExternalDemand}
                      onChange={() => setIsExternalDemand(false)}
                      style={{ margin: 0 }}
                    />
                    🏢 Cliente TotalSafety
                  </label>

                  <label style={{
                    flex: 1, display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem',
                    borderRadius: 'var(--radius-sm)', border: `2px solid ${isExternalDemand ? '#8b5cf6' : 'var(--border)'}`,
                    backgroundColor: isExternalDemand ? '#f3e8ff' : 'var(--surface)',
                    cursor: 'pointer', fontSize: '0.8125rem', fontWeight: isExternalDemand ? '600' : 'normal',
                    color: isExternalDemand ? '#6b21a8' : 'inherit'
                  }}>
                    <input
                      type="radio"
                      name="edit_demand_type"
                      checked={isExternalDemand}
                      onChange={() => setIsExternalDemand(true)}
                      style={{ margin: 0 }}
                    />
                    ⚡ Demanda Fora do TS
                  </label>
                </div>
              )}

              {/* Tipo de Agendamento */}
              <div>
                <label className="modal-label" htmlFor="edit-activity-type">Tipo de Agendamento</label>
                <select
                  id="edit-activity-type"
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value)}
                  className="modal-input"
                  disabled={saving}
                  style={{ fontWeight: '600' }}
                >
                  {ACTIVITY_TYPES.map((typeOption) => (
                    <option key={typeOption.id} value={typeOption.id}>
                      {typeOption.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Company Selection or External Company Input */}
              {isExternalDemand ? (
                <div>
                  <label className="modal-label" htmlFor="edit-external-company">Nome da Empresa (Demanda Externa)</label>
                  <input
                    id="edit-external-company"
                    type="text"
                    value={externalCompanyName}
                    onChange={(e) => setExternalCompanyName(e.target.value)}
                    placeholder="Digite o nome da empresa solicitante..."
                    className="modal-input"
                    required
                    disabled={saving}
                  />
                  <span style={{ fontSize: '0.75rem', color: '#7c3aed', display: 'block', marginTop: '0.25rem' }}>
                    ⚡ Demanda avulsa/externa fora do contrato TotalSafety
                  </span>
                </div>
              ) : (
                <div>
                  <label className="modal-label" htmlFor="edit-company">Empresa TotalSafety</label>
                  <select
                    id="edit-company"
                    value={selectedCompanyId}
                    onChange={(e) => setSelectedCompanyId(e.target.value)}
                    className="modal-input"
                    required
                    disabled={saving || training.deliverableId}
                    title={training.deliverableId ? "Não é possível alterar a empresa de um treinamento vinculado a uma pendência" : ""}
                  >
                    <option value="" disabled>Selecione a empresa...</option>
                    {[...companies]
                      .sort((a, b) => {
                        if (groups.length > 0) {
                          const grpA = groups.find(g => g.id === a.groupId)?.name || '';
                          const grpB = groups.find(g => g.id === b.groupId)?.name || '';
                          if (grpA && grpB && grpA !== grpB) {
                            return grpA.localeCompare(grpB, undefined, { numeric: true });
                          }
                        }
                        return a.name.localeCompare(b.name, undefined, { numeric: true });
                      })
                      .map(c => {
                        const grp = groups.find(g => g.id === c.groupId);
                        const grpNum = grp ? grp.name.match(/^\d+/)?.[0] : null;
                        const hasNumPrefix = /^\d+/.test(c.name);
                        const label = grpNum && !hasNumPrefix
                          ? `${grpNum} - ${c.name}`
                          : c.name;
                        return (
                          <option key={c.id} value={c.id}>{label}</option>
                        );
                      })}
                  </select>
                </div>
              )}
              
              {/* Title */}
              <div>
                <label className="modal-label" htmlFor="edit-title">
                  {activityType === 'treinamento' ? 'Nome do Treinamento' : 'Título / Assunto do Agendamento'}
                </label>
                <input
                  id="edit-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="modal-input"
                  placeholder={getActivityTypeMeta(activityType)?.placeholder || 'Ex: NR-35 Trabalho em Altura'}
                  required
                  disabled={saving || training.deliverableId} // Disallow changing title if linked to a deliverable
                  title={training.deliverableId ? "Não é possível alterar o nome de um treinamento vinculado a uma pendência" : ""}
                />
              </div>

              {/* Date and Time */}
              <div className="grid-responsive-2">
                <div>
                  <label className="modal-label" htmlFor="edit-date">Data</label>
                  <input
                    id="edit-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="modal-input"
                    required
                    disabled={saving}
                  />
                </div>
                <div>
                  <label className="modal-label" htmlFor="edit-time">Horário</label>
                  <input
                    id="edit-time"
                    type="text"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    placeholder="08:00 - 12:00"
                    className="modal-input"
                    disabled={saving}
                  />
                </div>
              </div>

              {/* Responsible */}
              <div className="grid-responsive-2">
                <div>
                  <label className="modal-label" htmlFor="edit-responsible">Responsável 1 (Técnico)</label>
                  <select
                    id="edit-responsible"
                    value={responsibleId}
                    onChange={(e) => setResponsibleId(e.target.value)}
                    className="modal-input"
                    disabled={saving}
                  >
                    <option value="">Nenhum</option>
                    {profiles.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="modal-label" htmlFor="edit-responsible-2">Responsável 2 (Técnico)</label>
                  <select
                    id="edit-responsible-2"
                    value={secondaryResponsibleId}
                    onChange={(e) => setSecondaryResponsibleId(e.target.value)}
                    className="modal-input"
                    disabled={saving}
                  >
                    <option value="">Nenhum</option>
                    {profiles.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.role})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Travel options */}
              <div>
                <label className="modal-label">Haverá deslocamento até a empresa?</label>
                <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--text-primary)' }}>
                    <input type="radio" checked={hasTravel} onChange={() => setHasTravel(true)} disabled={saving} />
                    Sim, contabilizar percurso
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer', color: 'var(--text-primary)' }}>
                    <input type="radio" checked={!hasTravel} onChange={() => setHasTravel(false)} disabled={saving} />
                    Não (Ex: Online, interno)
                  </label>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="modal-label" htmlFor="edit-description">Descrição / Observações</label>
                <textarea
                  id="edit-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhes adicionais sobre o treinamento..."
                  className="modal-input"
                  rows={3}
                  disabled={saving}
                  style={{ resize: 'vertical' }}
                />
              </div>

            </div>

            <div className="modal-footer" style={{ flexShrink: 0, borderTop: '1px solid var(--border)', padding: '1rem 1.25rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
              <button 
                type="submit" 
                className="btn btn-primary" 
                disabled={saving}
              >
                {saving ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default EditTrainingModal;
