// Tipos mínimos de DeliverablesViewer.jsx para os módulos em TypeScript (hoje: src/vendas).
import type { ReactElement } from 'react';
import type { EntregavelSistema } from '../services/storageService';

export interface DeliverablesViewerProps {
  companyId?: string;
  onUpdate?: () => void;
  /** mostra só estes entregáveis (ex.: os de uma venda) */
  onlyIds?: string[] | null;
  /** chamado com os entregáveis cadastrados pelo formulário "Registrar Entregável" */
  onAdded?: ((criados: EntregavelSistema[]) => void | Promise<void>) | null;
}

declare function DeliverablesViewer(props: DeliverablesViewerProps): ReactElement;
export default DeliverablesViewer;
