import React, { useState, useEffect } from 'react';
import {
  ChevronLeft, ChevronRight, Plus, Clock, User, Users,
  CheckCircle, PauseCircle, XCircle, Calendar as CalendarIcon,
  Trash2, Edit2, Sunrise, Sun, FileText
} from 'lucide-react';
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, isSameMonth, isSameDay, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getTrainingsByCompany, addTraining, updateTraining, deleteTraining, getProfiles, getCompanies } from '../services/storageService';
import AddTrainingModal from './AddTrainingModal';
import EditTrainingModal from './EditTrainingModal';
import ScheduleModal from './ScheduleModal';
import { getActivityTypeMeta, resolveActivityType, stripActivityTypeTag } from '../utils/activityTypes';

const getPeriod = (timeStr) => {
  if (!timeStr) return 'manha';
  const match = timeStr.match(/(\d{1,2})[:h]/i);
  if (match) {
    const hour = parseInt(match[1], 10);
    if (hour >= 12) return 'tarde';
  }
  return 'manha';
};

const STATUS_CONFIG = {
  agendado: { label: 'Agendado', color: 'var(--primary)', bg: 'var(--primary-light)', icon: <CalendarIcon size={14} /> },
  concluido: { label: 'Concluído', color: 'var(--secondary-hover)', bg: 'var(--secondary-light)', icon: <CheckCircle size={14} /> },
  adiado: { label: 'Adiado', color: '#b45309', bg: '#fef3c7', icon: <PauseCircle size={14} /> },
  nao_feito: { label: 'Não Feito', color: 'var(--danger)', bg: '#fee2e2', icon: <XCircle size={14} /> },
};

const TrainingCalendar = ({ companyId, onUpdate }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showModal, setShowModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedEvents, setSelectedEvents] = useState([]);
  
  const [trainings, setTrainings] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadData() {
    setLoading(true);
    const [tData, pData, cData] = await Promise.all([
      getTrainingsByCompany(companyId),
      getProfiles(),
      getCompanies()
    ]);
    setTrainings(tData || []);
    setProfiles(pData || []);
    setCompanies(cData || []);
    setLoading(false);
    if (selectedDate) {
      setSelectedEvents(tData.filter(t => t.date === selectedDate));
    }
  }

  useEffect(() => {
    if (companyId) loadData();
  }, [companyId]);

  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));

  const handleAddTraining = async (dataOrArray) => {
    const items = Array.isArray(dataOrArray) ? dataOrArray : [dataOrArray];
    for (const data of items) {
      const res = await addTraining({ ...data, companyId });
      if (!res) {
        throw new Error('Não foi possível salvar o agendamento no banco de dados. Verifique a conexão e tente novamente.');
      }
    }
    setShowModal(false);
    await loadData();
    if (onUpdate) onUpdate();
  };

  const handleStatusChange = async (trainingId, newStatus) => {
    await updateTraining(trainingId, { status: newStatus });
    await loadData();
    if (onUpdate) onUpdate();
  };

  const handleDeleteTraining = async (trainingId) => {
    if (window.confirm('Deseja realmente cancelar este agendamento? Ele voltará para a lista de pendentes.')) {
      await deleteTraining(trainingId);
      await loadData();
      if (onUpdate) onUpdate();
    }
  };

  const handleDayClick = (day) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    setSelectedDate(dateStr);
    const dayTrainings = trainings.filter(t => t.date === dateStr);
    setSelectedEvents(dayTrainings);
  };

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '2rem' }}>Carregando calendário...</div>;
  }

  const cleanDescription = (desc) => {
    if (!desc) return '';
    return stripActivityTypeTag(
      desc.replace(/\[NO_TRAVEL\]/g, '').replace(/\[SHARED_TRIP\]/g, '').replace(/\[RESP2_ID:[^\]]+\]/g, '').trim()
    );
  };
  const getSecondaryResponsible = (desc) => {
    if (!desc) return null;
    const match = desc.match(/\[RESP2_ID:([^\]]+)\]/);
    return match ? match[1] : null;
  };

  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const calStart = startOfWeek(monthStart);
  const calEnd = endOfWeek(monthEnd);

  const rows = [];
  let days = [];
  let day = calStart;

  while (day <= calEnd) {
    for (let i = 0; i < 7; i++) {
      const cloneDay = day;
      const dateStr = format(day, 'yyyy-MM-dd');
      const dayTrainings = trainings.filter(t => t.date === dateStr);
      const isToday = isSameDay(day, new Date());
      const isCurrentMonth = isSameMonth(day, monthStart);
      const isSelected = selectedDate === dateStr;

      days.push(
        <div
          key={dateStr}
          className="calendar-day-cell"
          onClick={() => handleDayClick(cloneDay)}
          style={{
            backgroundColor: !isCurrentMonth ? 'var(--background)' : isSelected ? 'var(--primary-light)' : 'var(--surface)',
            opacity: isCurrentMonth ? 1 : 0.5,
          }}
          onMouseEnter={(e) => {
            if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--primary-light)';
          }}
          onMouseLeave={(e) => {
            if (!isSelected) e.currentTarget.style.backgroundColor = isCurrentMonth ? 'var(--surface)' : 'var(--background)';
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <span style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: '19px', height: '19px', borderRadius: '50%',
              backgroundColor: isToday ? 'var(--primary)' : 'transparent',
              color: isToday ? 'white' : 'inherit',
              fontWeight: isToday ? 'bold' : 'normal', fontSize: '0.68rem'
            }}>
              {format(day, 'd')}
            </span>
          </div>
          {/* Day Events grouped by Manhã / Tarde */}
          {(() => {
            const manhaEvents = dayTrainings.filter(t => getPeriod(t.time) === 'manha');
            const tardeEvents = dayTrainings.filter(t => getPeriod(t.time) === 'tarde');

            if (dayTrainings.length === 0) return null;

            const renderItem = (t) => {
              const sc = STATUS_CONFIG[t.status] || STATUS_CONFIG.agendado;
              return (
                <div key={t.id} className="calendar-event-item" style={{
                  backgroundColor: sc.bg, color: sc.color,
                  borderRadius: '3px', borderLeft: `2.5px solid ${sc.color}`,
                  overflow: 'hidden', fontWeight: '500', padding: '1px 3px'
                }}>
                  <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="calendar-event-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '0.58rem' }}>{t.title}</span>
                    {t.time && <span className="calendar-event-time" style={{ opacity: 0.8, marginLeft: '0.2rem', flexShrink: 0, fontSize: '0.52rem' }}>{t.time.split(' ')[0]}</span>}
                  </div>
                </div>
              );
            };

            return (
              <div style={{ marginTop: '0.15rem', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                {manhaEvents.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                    <div className="calendar-period-label" style={{ fontSize: '0.52rem', fontWeight: '700', color: 'var(--primary)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.15rem', opacity: 0.9 }}>
                      <Sunrise size={9} /> Manhã
                    </div>
                    {manhaEvents.map(renderItem)}
                  </div>
                )}
                {tardeEvents.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                    <div className="calendar-period-label" style={{ fontSize: '0.52rem', fontWeight: '700', color: '#d97706', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.15rem', opacity: 0.9 }}>
                      <Sun size={9} /> Tarde
                    </div>
                    {tardeEvents.map(renderItem)}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      );
      day = addDays(day, 1);
    }
    rows.push(
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }} key={day.toString()}>
        {days}
      </div>
    );
    days = [];
  }

  const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  // Stats
  const agendados = trainings.filter(t => t.status === 'agendado').length;
  const concluidos = trainings.filter(t => t.status === 'concluido').length;
  const adiados = trainings.filter(t => t.status === 'adiado').length;
  const naoFeitos = trainings.filter(t => t.status === 'nao_feito').length;

  return (
    <div>
      {/* Stats */}
      <div className="grid-responsive-stats" style={{ marginBottom: '0.75rem' }}>
        {[
          { label: 'Agendados', value: agendados, ...STATUS_CONFIG.agendado },
          { label: 'Concluídos', value: concluidos, ...STATUS_CONFIG.concluido },
          { label: 'Adiados', value: adiados, ...STATUS_CONFIG.adiado },
          { label: 'Não Feitos', value: naoFeitos, ...STATUS_CONFIG.nao_feito },
        ].map((s, i) => (
          <div key={i} className="card" style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.5rem 0.75rem' }}>
            <div style={{
              width: '28px', height: '28px', borderRadius: '50%',
              backgroundColor: s.bg, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: s.color, flexShrink: 0
            }}>
              {s.icon}
            </div>
            <div>
              <span style={{ fontSize: '1.05rem', fontWeight: '700', color: s.color }}>{s.value}</span>
              <span style={{ display: 'block', fontSize: '0.64rem', color: 'var(--text-secondary)', fontWeight: '500' }}>{s.label}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1rem' }}>
        {/* Calendar Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0.6rem 0.85rem', borderBottom: '1px solid var(--border)'
        }}>
          <h2 className="text-h2" style={{ textTransform: 'capitalize', fontSize: '0.95rem', margin: 0 }}>
            {format(currentDate, 'MMMM yyyy', { locale: ptBR })}
          </h2>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button onClick={prevMonth} className="btn btn-secondary" style={{ padding: '0.25rem 0.4rem' }}>
              <ChevronLeft size={15} />
            </button>
            <button onClick={() => setCurrentDate(new Date())} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}>
              Hoje
            </button>
            <button onClick={nextMonth} className="btn btn-secondary" style={{ padding: '0.25rem 0.4rem' }}>
              <ChevronRight size={15} />
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setShowScheduleModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.25rem 0.6rem', fontSize: '0.74rem' }}
              title="Gerar Cronograma desta Empresa em Formato Calendário A4 ou Tabela"
            >
              <FileText size={13} /> Gerar Cronograma (A4)
            </button>
            <button
              className="btn btn-primary"
              onClick={() => { setSelectedDate(format(new Date(), 'yyyy-MM-dd')); setShowModal(true); }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.25rem 0.6rem', fontSize: '0.74rem' }}
            >
              <Plus size={14} /> Agendar
            </button>
          </div>
        </div>

        <div className="calendar-scroll-area">
          <div className="calendar-scroll-inner">
            {/* Weekday Headers */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              borderBottom: '1px solid var(--border)', backgroundColor: 'var(--background)'
            }}>
              {weekDays.map(d => (
                <div key={d} style={{
                  padding: '0.35rem', textAlign: 'center', fontWeight: '600',
                  fontSize: '0.72rem', color: 'var(--text-secondary)'
                }}>
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div>{rows}</div>
          </div>
        </div>
      </div>

      {/* Event Detail Panel with Status Controls */}
      {selectedEvents.length > 0 && (
        (() => {
          const manha = selectedEvents.filter(e => getPeriod(e.time) === 'manha');
          const tarde = selectedEvents.filter(e => getPeriod(e.time) === 'tarde');

          const renderCard = (event, periodLabel, periodColor, PeriodIcon) => {
            const sc = STATUS_CONFIG[event.status] || STATUS_CONFIG.agendado;
            const activityMeta = getActivityTypeMeta(resolveActivityType(event));
            return (
              <div key={event.id} className="card" style={{ animation: 'fadeIn 0.2s ease' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontWeight: '600', fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                      {event.title}
                    </h3>
                    <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.375rem',
                        fontSize: '0.75rem', padding: '0.125rem 0.5rem', borderRadius: '1rem',
                        backgroundColor: sc.bg, color: sc.color, fontWeight: '600'
                      }}>
                        {sc.icon} {sc.label}
                      </span>
                      <span style={{
                        fontSize: '0.6875rem', padding: '0.125rem 0.5rem', borderRadius: '1rem',
                        backgroundColor: periodColor === 'var(--primary)' ? 'var(--primary-light)' : '#fef3c7',
                        color: periodColor, fontWeight: '600', display: 'inline-flex', alignItems: 'center', gap: '0.25rem'
                      }}>
                        <PeriodIcon size={12} /> {periodLabel}
                      </span>
                      {activityMeta && (
                        <span style={{
                          fontSize: '0.6875rem', padding: '0.125rem 0.5rem', borderRadius: '1rem',
                          backgroundColor: activityMeta.bg, color: activityMeta.color, border: `1px solid ${activityMeta.border}`, fontWeight: '700'
                        }}>
                          {activityMeta.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <button 
                    onClick={() => setEditingEvent(event)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', padding: '0.25rem' }}
                    title="Editar Agendamento"
                  >
                    <Edit2 size={14} /> Editar
                  </button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                      <Clock size={14} /> {event.date ? new Date(event.date).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : ''} • {event.time}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                      <User size={14} /> {event.instructor || 'Sem instrutor'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                      <Users size={14} /> Responsável: {[profiles.find(p => p.id === event.responsibleId)?.name, getSecondaryResponsible(event.description) ? profiles.find(p => p.id === getSecondaryResponsible(event.description))?.name : null].filter(Boolean).join(' e ') || 'Nenhum'}
                    </div>
                  </div>
                  <button
                    className="btn"
                    onClick={() => alert('Em breve: Relatório de Treinamento (Em elaboração)')}
                    style={{
                      padding: '0.375rem 0.5rem', fontSize: '0.65rem',
                      backgroundColor: 'var(--info-light)', color: 'var(--info)',
                      border: '1px solid var(--info)', borderRadius: 'var(--radius-md)',
                      fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem',
                      flexShrink: 0
                    }}
                    title="Gerar Relatório de Treinamento"
                  >
                    <FileText size={12} /> Relatório de Treinamento
                  </button>
                </div>

                {cleanDescription(event.description) && (
                  <div style={{
                    fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '1rem',
                    padding: '0.5rem', backgroundColor: 'var(--surface)', borderRadius: 'var(--radius-sm)',
                    borderLeft: '2px solid var(--border)'
                  }}>
                    {cleanDescription(event.description)}
                  </div>
                )}

                {/* Status Actions */}
                <div style={{
                  display: 'flex', gap: '0.5rem', paddingTop: '0.75rem',
                  borderTop: '1px solid var(--border)', flexWrap: 'wrap'
                }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600', alignSelf: 'center', marginRight: '0.25rem' }}>
                    Ações:
                  </span>
                  {event.status !== 'concluido' && (
                    <button
                      className="btn"
                      onClick={() => handleStatusChange(event.id, 'concluido')}
                      style={{
                        padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                        backgroundColor: 'var(--secondary-light)', color: 'var(--secondary-hover)',
                        border: '1px solid var(--secondary)', borderRadius: 'var(--radius-md)',
                        fontWeight: '600', gap: '0.375rem'
                      }}
                    >
                      <CheckCircle size={12} /> Concluir
                    </button>
                  )}
                  {event.status !== 'adiado' && (
                    <button
                      className="btn"
                      onClick={() => handleStatusChange(event.id, 'adiado')}
                      style={{
                        padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                        backgroundColor: '#fef3c7', color: '#b45309',
                        border: '1px solid #f59e0b', borderRadius: 'var(--radius-md)',
                        fontWeight: '600', gap: '0.375rem'
                      }}
                    >
                      <PauseCircle size={12} /> Adiar
                    </button>
                  )}
                  {event.status !== 'nao_feito' && (
                    <button
                      className="btn"
                      onClick={() => handleStatusChange(event.id, 'nao_feito')}
                      style={{
                        padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                        backgroundColor: '#fee2e2', color: 'var(--danger)',
                        border: '1px solid var(--danger)', borderRadius: 'var(--radius-md)',
                        fontWeight: '600', gap: '0.375rem'
                      }}
                    >
                      <XCircle size={12} /> Não Feito
                    </button>
                  )}
                  {event.status !== 'agendado' && (
                    <button
                      className="btn"
                      onClick={() => handleStatusChange(event.id, 'agendado')}
                      style={{
                        padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                        backgroundColor: 'var(--primary-light)', color: 'var(--primary)',
                        border: '1px solid var(--primary)', borderRadius: 'var(--radius-md)',
                        fontWeight: '600', gap: '0.375rem'
                      }}
                    >
                      <CalendarIcon size={12} /> Reagendar
                    </button>
                  )}
                  {event.status !== 'agendado' && (
                    <button
                      className="btn"
                      onClick={() => handleStatusChange(event.id, 'agendado')}
                      style={{
                        padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                        backgroundColor: '#fef3c7', color: '#b45309',
                        border: '1px solid #f59e0b', borderRadius: 'var(--radius-md)',
                        fontWeight: '600', gap: '0.375rem'
                      }}
                      title="Voltar status para Agendado"
                    >
                      <Clock size={12} /> Tornar Agendado
                    </button>
                  )}
                  <button
                    className="btn"
                    onClick={() => handleDeleteTraining(event.id)}
                    style={{
                      padding: '0.375rem 0.75rem', fontSize: '0.75rem',
                      backgroundColor: 'transparent', color: 'var(--danger)',
                      border: '1px solid var(--danger)', borderRadius: 'var(--radius-md)',
                      fontWeight: '600', gap: '0.375rem', marginLeft: 'auto'
                    }}
                    title="Remover do calendário e voltar para pendentes"
                  >
                    <Trash2 size={12} /> Cancelar Agendamento
                  </button>
                </div>
              </div>
            );
          };

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {manha.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem', fontWeight: '700', color: 'var(--primary)', borderBottom: '2px solid var(--primary-light)', paddingBottom: '0.25rem' }}>
                    <Sunrise size={16} /> Turno da Manhã ({manha.length})
                  </div>
                  {manha.map(e => renderCard(e, 'Manhã', 'var(--primary)', Sunrise))}
                </div>
              )}
              {tarde.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem', fontWeight: '700', color: '#d97706', borderBottom: '2px solid #fef3c7', paddingBottom: '0.25rem' }}>
                    <Sun size={16} /> Turno da Tarde ({tarde.length})
                  </div>
                  {tarde.map(e => renderCard(e, 'Tarde', '#d97706', Sun))}
                </div>
              )}
            </div>
          );
        })()
      )}

      {/* No events for selected day */}
      {selectedDate && selectedEvents.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', animation: 'fadeIn 0.2s ease' }}>
          <CalendarIcon size={32} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
          <p style={{ fontSize: '0.875rem' }}>Nenhum treinamento neste dia.</p>
          <button
            className="btn btn-primary"
            style={{ marginTop: '0.75rem' }}
            onClick={() => setShowModal(true)}
          >
            <Plus size={14} /> Agendar para esta data
          </button>
        </div>
      )}

      {showModal && (
        <AddTrainingModal
          defaultDate={selectedDate}
          companyId={companyId}
          onClose={() => { setShowModal(false); }}
          onSave={handleAddTraining}
        />
      )}

      {editingEvent && (
        <EditTrainingModal
          training={editingEvent}
          onClose={() => setEditingEvent(null)}
          onSave={() => { setEditingEvent(null); loadData(); if (onUpdate) onUpdate(); }}
        />
      )}

      {showScheduleModal && (
        <ScheduleModal
          onClose={() => setShowScheduleModal(false)}
          initialDate={currentDate}
          trainings={trainings}
          companies={companies}
          groups={[]}
          profiles={profiles}
          initialScope="empresa"
          initialCompanyId={companyId}
        />
      )}
    </div>
  );
};

export default TrainingCalendar;
