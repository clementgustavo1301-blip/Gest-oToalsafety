// Tipos mínimos de deliverableTiming.js para os módulos em TypeScript (hoje: src/totalsafety).
// Só declara o que é usado em .ts/.tsx; o JavaScript do sistema não é afetado.
type ItemEntregavel = { title?: string; type?: string; status?: string; [campo: string]: unknown };

export function isDelivered(d: ItemEntregavel): boolean;
export function isPcaPprAet(item: ItemEntregavel): boolean;
export function isProgram(item: ItemEntregavel): boolean;
export function isItemExpired(d: ItemEntregavel, refDate?: Date): boolean;
export function getEffectiveValidityDate(d: ItemEntregavel): Date | null;
