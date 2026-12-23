// Serviço de persistência dos Relatórios da Agenda (coluna `trainings.report_data`)
// e upload de fotos comprimidas (via `browser-image-compression`) no Supabase Storage.
import { supabase } from '../lib/supabase';
import { compressFileForUpload } from '../utils/fileCompressor';
import { uploadDocument, getDocumentUrl, deleteDocumentFromStorage, invalidateStorageCache } from './storageService';

export const PROFESSIONAL_ROLES = [
  { value: 'Técnico em Segurança do Trabalho', label: 'Técnico em Segurança do Trabalho', registerPlaceholder: 'Ex: SRTE / MTE N° 0009823/RN' },
  { value: 'Técnica em Segurança do Trabalho', label: 'Técnica em Segurança do Trabalho', registerPlaceholder: 'Ex: SRTE / MTE N° 0009823/RN' },
  { value: 'Engenheiro de Segurança do Trabalho', label: 'Engenheiro de Segurança do Trabalho', registerPlaceholder: 'Ex: CREA N° 000000/RN' },
  { value: 'Engenheira de Segurança do Trabalho', label: 'Engenheira de Segurança do Trabalho', registerPlaceholder: 'Ex: CREA N° 000000/RN' },
  { value: 'Enfermeiro', label: 'Enfermeiro', registerPlaceholder: 'Ex: COREN-RN 000000' },
  { value: 'Enfermeira', label: 'Enfermeira', registerPlaceholder: 'Ex: COREN-RN 000000' },
  { value: 'Enfermeiro do Trabalho', label: 'Enfermeiro do Trabalho', registerPlaceholder: 'Ex: COREN-RN 000000' },
  { value: 'Enfermeira do Trabalho', label: 'Enfermeira do Trabalho', registerPlaceholder: 'Ex: COREN-RN 000000' },
  { value: 'Técnico de Enfermagem', label: 'Técnico de Enfermagem', registerPlaceholder: 'Ex: COREN-RN 000000-TE' },
  { value: 'Técnica de Enfermagem', label: 'Técnica de Enfermagem', registerPlaceholder: 'Ex: COREN-RN 000000-TE' },
  { value: 'Médico do Trabalho', label: 'Médico do Trabalho', registerPlaceholder: 'Ex: CRM-RN 00000' },
  { value: 'Médica do Trabalho', label: 'Médica do Trabalho', registerPlaceholder: 'Ex: CRM-RN 00000' },
];

export const CUSTOM_ROLE_OPTION = '__OUTRO__';

/**
 * Tenta sugerir o cargo da assinatura com base no perfil do usuário logado.
 */
export function detectRoleFromProfile(userProfile) {
  const raw = String(userProfile?.role || '').trim();
  if (!raw) return 'Técnico em Segurança do Trabalho';
  const norm = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const exact = PROFESSIONAL_ROLES.find(
    (r) => r.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === norm
  );
  if (exact) return exact.value;

  if (/tec.*enferm/i.test(norm)) return /tecnica/i.test(norm) ? 'Técnica de Enfermagem' : 'Técnico de Enfermagem';
  if (/enferm.*trab/i.test(norm)) return /enfermeira/i.test(norm) ? 'Enfermeira do Trabalho' : 'Enfermeiro do Trabalho';
  if (/enferm/i.test(norm)) return /enfermeira/i.test(norm) ? 'Enfermeira' : 'Enfermeiro';
  if (/medic/i.test(norm)) return /medica/i.test(norm) ? 'Médica do Trabalho' : 'Médico do Trabalho';
  if (/engenheir/i.test(norm)) return /engenheira/i.test(norm) ? 'Engenheira de Segurança do Trabalho' : 'Engenheiro de Segurança do Trabalho';
  if (/seguranc/i.test(norm)) return /tecnica/i.test(norm) ? 'Técnica em Segurança do Trabalho' : 'Técnico em Segurança do Trabalho';
  return raw;
}

export function getRegisterPlaceholderForRole(roleValue) {
  const found = PROFESSIONAL_ROLES.find((r) => r.value === roleValue);
  return found?.registerPlaceholder || 'Ex: COREN / SRTE / CRM / CREA N° ...';
}

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Falha ao ler imagem.'));
    reader.readAsDataURL(blob);
  });
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });
}

/**
 * Comprime a foto no navegador usando `browser-image-compression` (via compressFileForUpload)
 * para economizar espaço no Supabase Storage e reduzir o peso do PDF/Word.
 */
export async function compressReportPhoto(file) {
  const result = await compressFileForUpload(file, {
    maxSizeMB: 0.35,
    maxWidthOrHeight: 1280,
    initialQuality: 0.72,
  });

  const finalFile = result.file || file;
  const dataUrl = await readBlobAsDataUrl(finalFile);
  const { width, height } = await getImageDimensions(dataUrl);

  return {
    file: finalFile,
    base64: dataUrl,
    previewUrl: dataUrl,
    description: '',
    width,
    height,
    originalSize: result.originalSize || file.size || 0,
    sizeBytes: result.compressedSize || finalFile.size || 0,
    savedPercent: result.savedPercent || 0,
    storagePath: null,
    url: null,
  };
}

/**
 * Converte uma foto (base64 local ou URL do Supabase Storage) em data URL base64
 * para ser embutida com segurança no jsPDF e no docx.
 */
export async function resolvePhotoBase64(photo) {
  if (!photo) return '';
  if (typeof photo.base64 === 'string' && photo.base64.startsWith('data:image/')) {
    return photo.base64;
  }
  const sourceUrl = photo.url || (photo.storagePath ? getDocumentUrl(photo.storagePath) : '');
  if (!sourceUrl) return '';
  try {
    const resp = await fetch(sourceUrl);
    if (!resp.ok) return '';
    const blob = await resp.blob();
    return await readBlobAsDataUrl(blob);
  } catch (err) {
    console.warn('Não foi possível baixar foto do Storage para gerar o documento:', err);
    return '';
  }
}

/**
 * Busca o relatório salvo diretamente na coluna `report_data` do agendamento (`trainings`).
 * Retorna `null` se não houver relatório salvo ou se a coluna ainda não existir.
 */
export async function getAgendaReportByTrainingId(trainingId) {
  if (!trainingId) return null;
  try {
    const { data, error } = await supabase
      .from('trainings')
      .select('id, report_data')
      .eq('id', trainingId)
      .maybeSingle();

    if (error) {
      if (error.code === '42703') return null;
      throw error;
    }
    const reportData = data?.report_data;
    if (!reportData || typeof reportData !== 'object') return null;

    const actions = Array.isArray(reportData.actions)
      ? reportData.actions.map((action, idx) => ({
          id: action.id ?? idx + 1,
          actionText: action.actionText || '',
          justificationText: action.justificationText || '',
          irregularities: action.irregularities || '',
          recommendations: action.recommendations || '',
          photos: Array.isArray(action.photos)
            ? action.photos.map((photo) => {
                const resolvedUrl = photo.url || (photo.storagePath ? getDocumentUrl(photo.storagePath) : '');
                return {
                  storagePath: photo.storagePath || null,
                  url: resolvedUrl || null,
                  previewUrl: resolvedUrl || null,
                  description: photo.description || '',
                  width: photo.width || 0,
                  height: photo.height || 0,
                  sizeBytes: photo.sizeBytes || 0,
                  savedPercent: 0,
                };
              })
            : [],
        }))
      : [];

    return {
      id: data.id,
      ...reportData,
      actions,
    };
  } catch (err) {
    console.warn('Falha ao carregar relatório salvo da agenda:', err);
    return null;
  }
}

/**
 * Envia fotos novas (já comprimidas) para o Supabase Storage em `agenda-reports/<trainingId>/`
 * e salva o relatório na coluna `public.trainings.report_data` sem armazenar base64 no banco.
 */
export async function saveAgendaReport({
  event = null,
  formData,
  actions = [],
  removedStoragePaths = [],
}) {
  if (!event?.id) {
    throw new Error('Este relatório precisa estar vinculado a um agendamento para ser salvo.');
  }

  const folder = `agenda-reports/${event.id}`;
  const persistedActions = [];
  const stateActions = [];

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];
    const dbPhotos = [];
    const uiPhotos = [];
    const photos = Array.isArray(action.photos) ? action.photos : [];

    for (let j = 0; j < photos.length; j += 1) {
      const photo = photos[j];
      let storagePath = photo.storagePath || null;
      let url = photo.url || (storagePath ? getDocumentUrl(storagePath) : null);

      if (!storagePath && photo.file) {
        const uploadedPath = await uploadDocument(photo.file, folder, { skipCompression: true });
        if (!uploadedPath) {
          throw new Error('Não foi possível enviar uma das fotos para o Supabase Storage.');
        }
        storagePath = uploadedPath;
        url = getDocumentUrl(uploadedPath);
      }

      if (storagePath) {
        dbPhotos.push({
          storagePath,
          url: url || getDocumentUrl(storagePath),
          description: photo.description || '',
          width: photo.width || 0,
          height: photo.height || 0,
          sizeBytes: photo.sizeBytes || 0,
        });
      }

      uiPhotos.push({
        ...photo,
        storagePath,
        url: url || photo.url || null,
        previewUrl: photo.previewUrl || photo.base64 || url || null,
        file: null,
      });
    }

    const baseAction = {
      id: action.id ?? i + 1,
      actionText: action.actionText || '',
      justificationText: action.justificationText || '',
      irregularities: action.irregularities || '',
      recommendations: action.recommendations || '',
    };

    persistedActions.push({ ...baseAction, photos: dbPhotos });
    stateActions.push({ ...baseAction, photos: uiPhotos });
  }

  let userId = null;
  try {
    const { data: userData } = await supabase.auth.getUser();
    userId = userData?.user?.id || null;
  } catch {
    userId = null;
  }

  const reportData = {
    report_title: formData.reportTitle || 'RELATÓRIO DE AÇÕES DE SST',
    report_number: formData.reportNumber || null,
    report_date: formData.date || null,
    company_name: formData.companyName || null,
    site_name: formData.siteName || null,
    observation: formData.observation || null,
    technician_name: formData.technicianName || null,
    technician_role: formData.technicianRole || null,
    technician_register: formData.technicianRegister || null,
    actions: persistedActions,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };

  const { data, error } = await supabase
    .from('trainings')
    .update({ report_data: reportData })
    .eq('id', event.id)
    .select('id, report_data')
    .single();
  if (error) throw error;

  invalidateStorageCache(['trainings']);

  // Limpa fotos antigas removidas do relatório (best-effort)
  const pathsToDelete = [...new Set((removedStoragePaths || []).filter(Boolean))];
  if (pathsToDelete.length > 0) {
    await Promise.allSettled(pathsToDelete.map((p) => deleteDocumentFromStorage(p)));
  }

  return {
    report: { id: data.id, ...(data.report_data || reportData) },
    actions: stateActions,
  };
}
