// Tipos mínimos de DeliverablesViewer.jsx para os módulos em TypeScript (hoje: src/totalsafety).
import type { ReactElement } from 'react';
import type { EntregavelSistema } from '../services/storageService';

export interface DeliverablesViewerProps {
  companyId?: string;
  onUpdate?: () => void;
  /** mostra só estes entregáveis (ex.: os de um Totalsafety) */
  onlyIds?: string[] | null;
  /** chamado com os entregáveis cadastrados pelo formulário "Registrar Entregável" */
  onAdded?: ((criados: EntregavelSistema[]) => void | Promise<void>) | null;
  /** abre o arquivo do entregável na própria tela em vez de aba nova */
  onOpenFile?: ((url: string, titulo: string) => void) | null;
}

/** Etiquetas de status dos cartões (rótulo, ícone e cores). */
export const STATUS_CONFIG: Record<string, { label: string; icon: ReactElement; color: string; bg: string }>;

declare function DeliverablesViewer(props: DeliverablesViewerProps): ReactElement;
export default DeliverablesViewer;
