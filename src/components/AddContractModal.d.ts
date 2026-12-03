// Tipos mínimos de AddContractModal.jsx para os módulos em TypeScript (hoje: src/totalsafety).
import type { ReactElement } from 'react';

export interface DadosContratoModal {
  contractNumber: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
  value: string | null;
  file: File | null;
}

export interface AddContractModalProps {
  onClose: () => void;
  onSave: (dados: DadosContratoModal) => void | Promise<void>;
  /** valores iniciais dos campos */
  initial?: { contractNumber?: string; description?: string; startDate?: string; endDate?: string; value?: string };
}

declare function AddContractModal(props: AddContractModalProps): ReactElement;
export default AddContractModal;
