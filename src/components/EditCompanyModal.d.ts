// Tipos mínimos de EditCompanyModal.jsx para os módulos em TypeScript (hoje: src/totalsafety).
import type { ReactElement } from 'react';
import type { EmpresaSistema, GrupoSistema } from '../services/storageService';

export interface EditCompanyModalProps {
  company: EmpresaSistema;
  group?: GrupoSistema | null;
  onClose: () => void;
  onSave: (companyId: string, updates: Record<string, unknown>) => void | Promise<void>;
}

declare function EditCompanyModal(props: EditCompanyModalProps): ReactElement;
export default EditCompanyModal;
