export const ACTIVITY_TYPES = [
  {
    id: 'treinamento',
    label: 'Treinamento',
    color: '#0284c7',
    bg: '#e0f2fe',
    border: '#7dd3fc',
    placeholder: 'Ex: NR-35 Trabalho em Altura / Brigada de Incêndio',
  },
  {
    id: 'pericia_judicial',
    label: 'Perícia Judicial',
    color: '#7c3aed',
    bg: '#f3e8ff',
    border: '#d8b4fe',
    placeholder: 'Ex: Perícia Judicial - Processo / Vara do Trabalho',
  },
  {
    id: 'monitoramento',
    label: 'Monitoramento',
    color: '#0d9488',
    bg: '#ccfbf1',
    border: '#5eead4',
    placeholder: 'Ex: Monitoramento Ambiental / Ruído / Calor',
  },
  {
    id: 'visita',
    label: 'Visita',
    color: '#15803d',
    bg: '#dcfce7',
    border: '#86efac',
    placeholder: 'Ex: Visita Técnica Mensal / Inspeção de Segurança',
  },
  {
    id: 'atendimento_exames',
    label: 'Atendimento in Loco (Exames Complementares)',
    color: '#b45309',
    bg: '#fef3c7',
    border: '#fcd34d',
    placeholder: 'Ex: Exames Complementares in Loco (Audiometria, ECG...)',
  },
  {
    id: 'atendimento_aso',
    label: 'Atendimento in Loco (ASO)',
    color: '#0e7490',
    bg: '#cffafe',
    border: '#67e8f9',
    placeholder: 'Ex: Atendimento Médico in Loco - Emissão de ASO',
  },
  {
    id: 'dds',
    label: 'DDS',
    color: '#c2410c',
    bg: '#ffedd5',
    border: '#fdba74',
    placeholder: 'Ex: DDS - Uso Correto de EPI / Prevenção de Acidentes',
  },
  {
    id: 'mes_em_cores',
    label: 'Mês em Cores',
    color: '#be185d',
    bg: '#fce7f3',
    border: '#f9a8d4',
    placeholder: 'Ex: Outubro Rosa / Novembro Azul / Setembro Amarelo',
  },
];

const ACTIVITY_TYPES_BY_ID = new Map(ACTIVITY_TYPES.map((t) => [t.id, t]));

export function getActivityTypeMeta(typeId) {
  if (!typeId) return null;
  return ACTIVITY_TYPES_BY_ID.get(String(typeId).trim()) || null;
}

export function extractActivityTypeFromDescription(desc) {
  if (!desc || typeof desc !== 'string') return '';
  const match = desc.match(/\[ACTIVITY_TYPE:([^\]]+)\]/);
  return match ? match[1].trim() : '';
}

export function stripActivityTypeTag(desc) {
  if (!desc || typeof desc !== 'string') return '';
  return desc.replace(/\[ACTIVITY_TYPE:[^\]]+\]/g, '').trim();
}

export function upsertActivityTypeTag(desc, typeId) {
  const cleaned = stripActivityTypeTag(desc || '');
  const meta = getActivityTypeMeta(typeId);
  if (!meta) return cleaned;
  return cleaned ? `${cleaned}\n[ACTIVITY_TYPE:${meta.id}]` : `[ACTIVITY_TYPE:${meta.id}]`;
}

export function resolveActivityType(item) {
  if (!item) return '';
  return item.activityType || item.activity_type || extractActivityTypeFromDescription(item.description) || '';
}
