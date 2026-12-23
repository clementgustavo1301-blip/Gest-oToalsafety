import React, { useEffect, useState } from 'react';
import { X, Upload, Trash2, FileText, Plus, Camera, ChevronDown, ChevronUp, Save, CheckCircle2, Loader2 } from 'lucide-react';
import { generateSSTReport } from '../services/pdfReportGenerator';
import { generateSSTWordReport } from '../services/wordReportGenerator';
import {
  PROFESSIONAL_ROLES,
  CUSTOM_ROLE_OPTION,
  detectRoleFromProfile,
  getRegisterPlaceholderForRole,
  compressReportPhoto,
  getAgendaReportByTrainingId,
  saveAgendaReport,
} from '../services/agendaReportsService';
import { formatFileSize } from '../utils/fileCompressor';
import { format } from 'date-fns';

const isPresetRole = (role) => PROFESSIONAL_ROLES.some((item) => item.value === role);

const ReportGeneratorModal = ({ event, onClose, userProfile }) => {
  const defaultRole = detectRoleFromProfile(userProfile);
  const [loading, setLoading] = useState(false);
  const [loadingWord, setLoadingWord] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingSaved, setLoadingSaved] = useState(Boolean(event?.id));
  const [compressingCount, setCompressingCount] = useState(0);
  const [reportId, setReportId] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState(null); // { type: 'success' | 'warning' | 'error', text: string }
  const [removedStoragePaths, setRemovedStoragePaths] = useState([]);
  const [expandedActionId, setExpandedActionId] = useState(1);

  const [roleSelectValue, setRoleSelectValue] = useState(() =>
    isPresetRole(defaultRole) ? defaultRole : CUSTOM_ROLE_OPTION
  );

  const [formData, setFormData] = useState({
    reportTitle: 'RELATÓRIO DE AÇÕES DE SST',
    reportNumber: `001/${new Date().getFullYear()}`,
    date: event?.date ? format(new Date(event.date + 'T12:00:00'), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy'),
    companyName: event?.companyName || '',
    siteName: event?.companyName || '',
    observation: 'Fica estabelecida a obrigatoriedade da elaboração e execução dos projetos de Sistema de Proteção Coletiva (SPQ), Instalações Elétricas Provisórias, aterramentos, área de Vivência, em estrita conformidade com as normas regulamentadoras vigentes.\n\nAlém disso, as demais solicitações conforme notificação do MTE.',
    technicianName: userProfile?.name || '',
    technicianRole: defaultRole,
    technicianRegister: ''
  });

  const [actions, setActions] = useState([
    {
      id: 1,
      actionText: event?.title || 'Visita preliminar para inspeções e adequações de ambiente',
      justificationText: 'Adequar obra para futuras fiscalizações MTE',
      irregularities: 'Falta de projetos como: canteiro de obras, instalações elétricas provisórias, projetos SPQ, projetos de aterramentos.\nÁreas com risco de queda, guarda corpo não adequado, sem fixações corretas, sem comprovação de eficiência.',
      recommendations: 'Colocar guarda-corpo nos locais e/ou subir alvenaria como prioridade.\nAdequar guarda corpo conforme niveis relatados nos anexos da norma descrito em item primario',
      photos: []
    }
  ]);

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      if (!event?.id) {
        setLoadingSaved(false);
        return;
      }
      setLoadingSaved(true);
      const saved = await getAgendaReportByTrainingId(event.id);
      if (!active) return;

      if (saved) {
        setReportId(saved.id);
        setLastSavedAt(saved.updated_at || saved.created_at || null);
        const savedRole = saved.technician_role ?? defaultRole;
        setRoleSelectValue(
          !savedRole || isPresetRole(savedRole)
            ? (savedRole || PROFESSIONAL_ROLES[0].value)
            : CUSTOM_ROLE_OPTION
        );
        setFormData({
          reportTitle: saved.report_title || 'RELATÓRIO DE AÇÕES DE SST',
          reportNumber: saved.report_number || `001/${new Date().getFullYear()}`,
          date: saved.report_date || (event?.date ? format(new Date(event.date + 'T12:00:00'), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')),
          companyName: saved.company_name || event?.companyName || '',
          siteName: saved.site_name || event?.companyName || '',
          observation: saved.observation ?? '',
          technicianName: saved.technician_name || userProfile?.name || '',
          technicianRole: savedRole || '',
          technicianRegister: saved.technician_register || '',
        });
        if (Array.isArray(saved.actions) && saved.actions.length > 0) {
          setActions(saved.actions);
          setExpandedActionId(saved.actions[0].id);
        }
      }
      setLoadingSaved(false);
    }
    loadExisting();
    return () => { active = false; };
  }, [event?.id]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleRoleSelectChange = (e) => {
    const value = e.target.value;
    setRoleSelectValue(value);
    if (value === CUSTOM_ROLE_OPTION) {
      setFormData((prev) => ({
        ...prev,
        technicianRole: isPresetRole(prev.technicianRole) ? '' : prev.technicianRole,
      }));
    } else {
      setFormData((prev) => ({ ...prev, technicianRole: value }));
    }
  };

  const handleActionChange = (actionId, field, value) => {
    setActions(prev => prev.map(a => a.id === actionId ? { ...a, [field]: value } : a));
  };

  const handlePhotoUpload = async (e, actionId) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setCompressingCount((prev) => prev + files.length);
    setSaveFeedback(null);

    try {
      for (const file of files) {
        try {
          const compressedPhoto = await compressReportPhoto(file);
          setActions(prev => prev.map(a => {
            if (a.id === actionId) {
              return { ...a, photos: [...a.photos, compressedPhoto] };
            }
            return a;
          }));
        } catch (err) {
          console.error('Erro ao comprimir foto:', err);
          alert(`Não foi possível processar a imagem "${file.name}".`);
        } finally {
          setCompressingCount((prev) => Math.max(0, prev - 1));
        }
      }
    } finally {
      setCompressingCount((prev) => (prev > 0 ? prev : 0));
    }
  };

  const updatePhotoDescription = (actionId, photoIndex, description) => {
    setActions(prev => prev.map(a => {
      if (a.id === actionId) {
        const newPhotos = [...a.photos];
        newPhotos[photoIndex] = { ...newPhotos[photoIndex], description };
        return { ...a, photos: newPhotos };
      }
      return a;
    }));
  };

  const removePhoto = (actionId, photoIndex) => {
    setActions(prev => prev.map(a => {
      if (a.id === actionId) {
        const target = a.photos[photoIndex];
        if (target?.storagePath) {
          setRemovedStoragePaths((paths) => [...paths, target.storagePath]);
        }
        return { ...a, photos: a.photos.filter((_, i) => i !== photoIndex) };
      }
      return a;
    }));
  };

  const addNewAction = () => {
    const newId = Date.now();
    setActions(prev => [
      ...prev,
      {
        id: newId,
        actionText: 'Nova Ação',
        justificationText: '',
        irregularities: '',
        recommendations: '',
        photos: []
      }
    ]);
    setExpandedActionId(newId);
  };

  const removeAction = (actionId) => {
    if (actions.length === 1) return;
    const targetAction = actions.find(a => a.id === actionId);
    if (targetAction?.photos?.length) {
      const storagePaths = targetAction.photos.map(p => p.storagePath).filter(Boolean);
      if (storagePaths.length > 0) {
        setRemovedStoragePaths((paths) => [...paths, ...storagePaths]);
      }
    }
    setActions(prev => prev.filter(a => a.id !== actionId));
  };

  const toggleAction = (actionId) => {
    setExpandedActionId(prev => prev === actionId ? null : actionId);
  };

  const persistReport = async ({ silentOnError = false } = {}) => {
    setSaving(true);
    try {
      const { report, actions: syncedActions } = await saveAgendaReport({
        reportId,
        event,
        formData,
        actions,
        removedStoragePaths,
      });
      setReportId(report.id);
      setLastSavedAt(report.updated_at || report.created_at || new Date().toISOString());
      setActions(syncedActions);
      setRemovedStoragePaths([]);
      setSaveFeedback({ type: 'success', text: 'Relatório e imagens comprimidas salvos no banco e no Storage.' });
      return { ok: true, actions: syncedActions };
    } catch (error) {
      console.error('Erro ao salvar relatório da agenda:', error);
      const isMissingTable = error?.code === '42P01' || /agenda_reports/i.test(String(error?.message || ''));
      const text = isMissingTable
        ? 'Tabela agenda_reports ainda não criada no Supabase. Rode o SQL supabase/agenda_reports.sql para salvar.'
        : (error?.message || 'Não foi possível salvar o relatório no banco.');
      setSaveFeedback({ type: silentOnError ? 'warning' : 'error', text });
      return { ok: false, actions };
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOnly = async () => {
    if (compressingCount > 0) return;
    await persistReport({ silentOnError: false });
  };

  const handleGenerate = async () => {
    if (compressingCount > 0) return;
    setLoading(true);
    try {
      const saved = await persistReport({ silentOnError: true });
      const reportData = {
        ...formData,
        actions: saved.actions
      };
      await generateSSTReport(reportData);
      if (saved.ok) onClose();
    } catch (error) {
      console.error('Erro ao gerar relatório', error);
      alert('Ocorreu um erro ao gerar o PDF. Verifique o console para mais detalhes.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateWord = async () => {
    if (compressingCount > 0) return;
    setLoadingWord(true);
    try {
      const saved = await persistReport({ silentOnError: true });
      const reportData = {
        ...formData,
        actions: saved.actions
      };
      await generateSSTWordReport(reportData);
      if (saved.ok) onClose();
    } catch (error) {
      console.error('Erro ao gerar relatório Word', error);
      alert('Ocorreu um erro ao gerar o Word. Verifique o console para mais detalhes.');
    } finally {
      setLoadingWord(false);
    }
  };

  const isBusy = loading || loadingWord || saving || compressingCount > 0;
  const formattedSavedAt = lastSavedAt
    ? new Date(lastSavedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '900px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileText size={20} color="var(--primary)" /> Gerar Relatório da Agenda
            </h2>
            {loadingSaved ? (
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                Verificando relatório salvo...
              </p>
            ) : formattedSavedAt ? (
              <p style={{ fontSize: '0.75rem', color: '#15803d', margin: '0.2rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <CheckCircle2 size={13} /> Último salvamento: {formattedSavedAt}
              </p>
            ) : null}
          </div>
          <button className="modal-close" onClick={onClose}><X size={20} /></button>
        </div>

        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {saveFeedback && (
            <div style={{
              padding: '0.65rem 0.9rem',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.8125rem',
              fontWeight: '500',
              backgroundColor: saveFeedback.type === 'success' ? '#f0fdf4' : saveFeedback.type === 'warning' ? '#fffbeb' : '#fef2f2',
              border: `1px solid ${saveFeedback.type === 'success' ? '#bbf7d0' : saveFeedback.type === 'warning' ? '#fde68a' : '#fecaca'}`,
              color: saveFeedback.type === 'success' ? '#15803d' : saveFeedback.type === 'warning' ? '#b45309' : '#b91c1c',
            }}>
              {saveFeedback.text}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label className="modal-label">Título do Relatório</label>
              <input type="text" className="modal-input" name="reportTitle" value={formData.reportTitle} onChange={handleChange} />
            </div>
            <div>
              <label className="modal-label">Nº Relatório (ex: 001/2026)</label>
              <input type="text" className="modal-input" name="reportNumber" value={formData.reportNumber} onChange={handleChange} />
            </div>

            <div>
              <label className="modal-label">Empresa</label>
              <input type="text" className="modal-input" name="companyName" value={formData.companyName} onChange={handleChange} />
            </div>
            <div>
              <label className="modal-label">Local</label>
              <input type="text" className="modal-input" name="siteName" value={formData.siteName} onChange={handleChange} />
            </div>
          </div>

          <div style={{ borderTop: '2px dashed var(--border)', paddingTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '1.125rem', fontWeight: '600', color: 'var(--text-primary)' }}>Ações do Relatório ({actions.length})</h3>
              <button type="button" className="btn btn-primary" onClick={addNewAction} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
                <Plus size={16} /> Adicionar Nova Ação
              </button>
            </div>

            {actions.map((action, index) => (
              <div key={action.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', backgroundColor: 'var(--surface)', cursor: 'pointer', borderBottom: expandedActionId === action.id ? '1px solid var(--border)' : 'none' }}
                  onClick={() => toggleAction(action.id)}
                >
                  <div style={{ fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {expandedActionId === action.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    Ação {index + 1}: {action.actionText || 'Sem Título'}
                  </div>
                  {actions.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); removeAction(action.id); }}
                      style={{ color: 'var(--danger)', background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.875rem' }}
                    >
                      <Trash2 size={16} /> Remover
                    </button>
                  )}
                </div>

                {expandedActionId === action.id && (
                  <div style={{ padding: '1.5rem', backgroundColor: '#fff', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div>
                      <label className="modal-label">Ação / Título</label>
                      <input type="text" className="modal-input" value={action.actionText} onChange={(e) => handleActionChange(action.id, 'actionText', e.target.value)} />
                    </div>
                    <div>
                      <label className="modal-label">Justificativa da ação</label>
                      <input type="text" className="modal-input" value={action.justificationText} onChange={(e) => handleActionChange(action.id, 'justificationText', e.target.value)} />
                    </div>

                    <div>
                      <label className="modal-label">Irregularidades apontadas (uma por linha)</label>
                      <textarea className="modal-input" rows="3" value={action.irregularities} onChange={(e) => handleActionChange(action.id, 'irregularities', e.target.value)} />
                    </div>

                    {/* Seção de Fotos da Ação */}
                    <div style={{ padding: '1rem', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--surface)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <label className="modal-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Camera size={16} /> Fotos / Evidências ({action.photos.length})
                          {compressingCount > 0 && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: '500' }}>
                              <Loader2 size={13} className="spin" /> Comprimindo ({compressingCount})...
                            </span>
                          )}
                        </label>
                        <label className="btn btn-secondary" style={{ cursor: 'pointer', padding: '0.375rem 0.75rem', fontSize: '0.8125rem' }}>
                          <Upload size={14} /> Anexar Fotos
                          <input type="file" multiple accept="image/*" onChange={(e) => handlePhotoUpload(e, action.id)} style={{ display: 'none' }} />
                        </label>
                      </div>

                      {action.photos.length > 0 ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
                          {action.photos.map((photo, idx) => (
                            <div key={photo.storagePath || idx} style={{ position: 'relative', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflow: 'hidden', display: 'flex', flexDirection: 'column', backgroundColor: '#fff' }}>
                              <button
                                type="button"
                                onClick={() => removePhoto(action.id, idx)}
                                style={{ position: 'absolute', top: '0.25rem', right: '0.25rem', background: 'rgba(255,255,255,0.9)', border: 'none', borderRadius: '50%', width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--danger)' }}
                                title="Remover foto"
                              >
                                <Trash2 size={14} />
                              </button>
                              {photo.sizeBytes > 0 && (
                                <span style={{
                                  position: 'absolute', top: '0.25rem', left: '0.25rem',
                                  backgroundColor: 'rgba(15, 23, 42, 0.78)', color: '#fff',
                                  padding: '0.12rem 0.4rem', borderRadius: '999px',
                                  fontSize: '0.65rem', fontWeight: '600'
                                }}>
                                  {formatFileSize(photo.sizeBytes)}
                                  {photo.savedPercent > 0 ? ` (-${photo.savedPercent}%)` : ''}
                                </span>
                              )}
                              <img src={photo.previewUrl || photo.base64 || photo.url} alt={`Evidência ${idx + 1}`} style={{ width: '100%', height: '140px', objectFit: 'cover' }} />
                              <textarea
                                placeholder="Descrição da foto..."
                                value={photo.description || ''}
                                onChange={(e) => updatePhotoDescription(action.id, idx, e.target.value)}
                                style={{ border: 'none', borderTop: '1px solid var(--border)', padding: '0.5rem', fontSize: '0.75rem', resize: 'none', height: '60px', width: '100%' }}
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.8125rem', backgroundColor: 'var(--background)', borderRadius: 'var(--radius-md)' }}>
                          Nenhuma foto anexada nesta ação. As imagens são comprimidas automaticamente antes de salvar.
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="modal-label">Ação recomendada (uma por linha)</label>
                      <textarea className="modal-input" rows="3" value={action.recommendations} onChange={(e) => handleActionChange(action.id, 'recommendations', e.target.value)} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ borderTop: '2px dashed var(--border)', paddingTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label className="modal-label">Observações (Caixa Branca)</label>
              <textarea className="modal-input" name="observation" rows="4" value={formData.observation} onChange={handleChange} />
            </div>
          </div>

          {/* Bloco de Assinatura Dinâmica (SST e Saúde) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            padding: '1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border)'
          }}>
            <div>
              <label className="modal-label">Nome do Profissional (Assinatura)</label>
              <input
                type="text"
                className="modal-input"
                name="technicianName"
                placeholder="Ex: Maria da Silva"
                value={formData.technicianName}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="modal-label">Cargo / Profissão</label>
              <select
                className="modal-input"
                value={roleSelectValue}
                onChange={handleRoleSelectChange}
              >
                {PROFESSIONAL_ROLES.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
                <option value={CUSTOM_ROLE_OPTION}>Outro (digitar manualmente)</option>
              </select>
              {roleSelectValue === CUSTOM_ROLE_OPTION && (
                <input
                  type="text"
                  className="modal-input"
                  name="technicianRole"
                  placeholder="Digite o cargo / profissão"
                  value={formData.technicianRole}
                  onChange={handleChange}
                  style={{ marginTop: '0.5rem' }}
                />
              )}
            </div>

            <div>
              <label className="modal-label">Registro Profissional (SRTE / COREN / CRM / CREA)</label>
              <input
                type="text"
                className="modal-input"
                name="technicianRegister"
                placeholder={getRegisterPlaceholderForRole(formData.technicianRole)}
                value={formData.technicianRegister}
                onChange={handleChange}
              />
            </div>
          </div>

        </div>

        <div className="modal-footer" style={{ borderTop: '1px solid var(--border)', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isBusy}>Cancelar</button>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSaveOnly}
              disabled={isBusy}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderColor: '#15803d', color: '#15803d', backgroundColor: '#f0fdf4' }}
            >
              <Save size={16} />
              {saving ? 'Salvando...' : 'Salvar Relatório'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleGenerateWord} disabled={isBusy} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderColor: '#2b579a', color: '#2b579a' }}>
              {loadingWord ? 'Gerando...' : <><FileText size={16} /> Gerar Word</>}
            </button>
            <button type="button" className="btn btn-primary" onClick={handleGenerate} disabled={isBusy} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {loading ? 'Gerando...' : <><FileText size={16} /> Gerar PDF do Relatório</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReportGeneratorModal;
