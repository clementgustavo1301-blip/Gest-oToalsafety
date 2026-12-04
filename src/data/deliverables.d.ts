// Tipos de deliverables.js para os módulos em TypeScript (hoje: src/totalsafety).
export interface EntregavelPadrao {
  value: string;
  label: string;
  defaultType: string;
  defaultStatus: string;
}

export const STANDARD_DELIVERABLES: EntregavelPadrao[];
