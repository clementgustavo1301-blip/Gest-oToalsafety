import React, { useMemo, useState } from 'react';
import { X, History, Calendar, Check } from 'lucide-react';
import { getDefaultValidityMonths, isLaudo, isPcaPprAet, isProgram } from '../utils/deliverableTiming';

export function isPgrOrPcmso(item) {
  if (!item || isLaudo(item) || isPcaPprAet(item)) return false;
  if (!(item.type === 'programa' || isProgram(item))) return false;
  const title = (item.title || item.name || '').trim().toLowerCase();
  return /\bpgr\b|gerenciamento de risco|\bpcmso\b|controle m[ée]dico/i.test(title);
}

export function computeValidityFromRevision(item, revisionDateStr) {
  if (!revisionDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(revisionDateStr)) return '';
  const months = getDefaultValidityMonths(item) || 12;
  const [y, m, d] = revisionDateStr.split('-').map(Number);
  const totalMonths = (m - 1) + months;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(d, maxDayInTargetMonth);
  const result = new Date(Date.UTC(targetYear, targetMonth, targetDay));
  return Number.isNaN(result.getTime()) ? '' : result.toISOString().slice(0, 10);
}

function formatDateBR(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}/.test(String(isoStr))) return '-';
  return String(isoStr).slice(0, 10).split('-').reverse().join('/');
}

const AddRevisionModal = ({ deliverable, onClose, onSave }) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultMonths = getDefaultValidityMonths(deliverable) || 12;
  const isPgr = /\bpgr\b|gerenciamento de risco/i.test(deliverable?.title || '');

  const [revisionDate, setRevisionDate] = useState(todayStr);
  const [newValidityDate, setNewValidityDate] = useState(() =>
    computeValidityFromRevision(deliverable, todayStr)
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const historyList = useMemo(() => {
    const list = Array.isArray(deliverable?.revisions) ? [...deliverable.revisions] : [];
    if (
      deliverable?.ultimaRevisao &&
      !list.some((r) => r?.date === deliverable.ultimaRevisao)
    ) {
      list.push({
        id: 'legacy',
        date: deliverable.ultimaRevisao,
        newValidityDate: deliverable.validityDate || '',
        notes: 'Revisão anterior registrada',
      });
    }
    return list.sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')));
  }, [deliverable]);

  const handleRevisionDateChange = (nextDate) => {
    setRevisionDate(nextDate);
    const computed = computeValidityFromRevision(deliverable, nextDate);
    if (computed) {
      setNewValidityDate(computed);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!revisionDate || !newValidityDate || saving) return;

    setSaving(true);
    try {
      const entryId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const entry = {
        id: entryId,
        date: revisionDate,
        newValidityDate,
        notes: notes.trim(),
        createdAt: new Date().toISOString(),
      };

      const existing = Array.isArray(deliverable?.revisions) ? deliverable.revisions : [];
      const nextRevisions = [entry, ...existing];

      const payload = {
        ultimaRevisao: revisionDate,
        validityDate: newValidityDate,
        revisions: nextRevisions,
      };
      if (deliverable?.status === 'vencido') {
        payload.status = 'entregue';
      }

      await onSave(deliverable.id, payload);
      onClose();
    } catch (err) {
      console.error('Erro ao registrar revisão:', err);
      alert('Não foi possível salvar a revisão.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{
              width: '34px', height: '34px', borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--primary-light)', color: 'var(--primary)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <History size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: '600' }}>Registrar Revisão</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.1rem' }}>
                {deliverable?.title || 'Programa'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.35rem', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)' }}
            title="Fechar"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{
              padding: '0.6rem 0.75rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--primary-light)',
              color: 'var(--primary)',
              fontSize: '0.78rem',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}>
              <Calendar size={14} style={{ flexShrink: 0 }} />
              <span>
                {isPgr ? 'PGR' : 'PCMSO'} — sugestão automática: +{defaultMonths} meses a partir da revisão (editável)
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label className="modal-label" htmlFor="rev-date">Data da Revisão *</label>
                <input
                  id="rev-date"
                  type="date"
                  className="modal-input"
                  value={revisionDate}
                  onChange={(e) => handleRevisionDateChange(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="modal-label" htmlFor="rev-validity">Nova Validade *</label>
                <input
                  id="rev-validity"
                  type="date"
                  className="modal-input"
                  value={newValidityDate}
                  onChange={(e) => setNewValidityDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="modal-label" htmlFor="rev-notes">Motivo / Observação (opcional)</label>
              <input
                id="rev-notes"
                type="text"
                className="modal-input"
                placeholder="Ex.: Inclusão de novo setor / atualização de riscos"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {historyList.length > 0 && (
              <div style={{
                borderTop: '1px solid var(--border)',
                paddingTop: '0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem'
              }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Histórico de revisões ({historyList.length})
                </span>
                <div style={{ maxHeight: '130px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {historyList.map((rev, idx) => (
                    <div
                      key={rev.id || `${rev.date}-${idx}`}
                      style={{
                        padding: '0.45rem 0.65rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--background)',
                        border: '1px solid var(--border)',
                        fontSize: '0.76rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.15rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                        <span>Revisão em {formatDateBR(rev.date)}</span>
                        {rev.newValidityDate && (
                          <span style={{ color: 'var(--primary)' }}>Validade: {formatDateBR(rev.newValidityDate)}</span>
                        )}
                      </div>
                      {rev.notes && (
                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>{rev.notes}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !revisionDate || !newValidityDate}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Check size={15} />
              {saving ? 'Salvando...' : 'Salvar Revisão'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddRevisionModal;
