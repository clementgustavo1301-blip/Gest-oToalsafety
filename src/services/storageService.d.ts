// Tipos mínimos de storageService.js para os módulos em TypeScript (hoje: src/vendas).
// Só declara o que é usado em .ts/.tsx; o JavaScript do sistema não é afetado.

export interface GrupoSistema {
  id: string;
  name: string;
  [campo: string]: unknown;
}

export interface EmpresaSistema {
  id: string;
  name: string;
  cnpj: string;
  groupId?: string;
  groupName?: string;
  [campo: string]: unknown;
}

export interface EntregavelSistema {
  id: string;
  companyId?: string;
  title: string;
  type: string;
  status: string;
  dueDate?: string | null;
  dataEmissao?: string | null;
  validityDate?: string | null;
  deliveredDate?: string | null;
  dataEnvio?: string | null;
  fileName?: string | null;
  ultimaRevisao?: string | null;
  [campo: string]: unknown;
}

export function getGroups(options?: Record<string, unknown>): Promise<GrupoSistema[]>;
export function addGroup(group: { name: string; supervisor?: string; tecnicoResponsavel?: string; visitasTecnicas?: string }): Promise<GrupoSistema | null>;
export function getCompanies(options?: Record<string, unknown>): Promise<EmpresaSistema[]>;
export function addCompany(company: {
  name: string;
  cnpj: string;
  groupId?: string;
  category?: string;
  region?: string;
  phone?: string;
  [campo: string]: unknown;
}): Promise<EmpresaSistema | null>;
export function getDeliverablesByCompany(companyId: string): Promise<EntregavelSistema[]>;
export function addDeliverable(deliverable: {
  companyId: string;
  title: string;
  type: string;
  status?: string;
  [campo: string]: unknown;
}): Promise<EntregavelSistema | null>;
export function uploadDocument(file: File, folderPath: string, options?: { skipCompression?: boolean }): Promise<string | null>;
export function getDocumentUrl(filePath: string): string;
export function invalidateStorageCache(keys?: string[] | null): void;

export interface ContratoSistema {
  id: string;
  companyId: string;
  contractNumber: string;
  description?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status?: string | null;
  value?: string | number | null;
  filePath?: string | null;
}
export function addContract(contract: {
  companyId: string;
  contractNumber: string;
  description?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
  value?: string | null;
  filePath?: string | null;
}): Promise<ContratoSistema | null>;
export function updateContract(
  contractId: string,
  updates: { status?: string; filePath?: string | null; startDate?: string | null; endDate?: string | null },
): Promise<ContratoSistema | null>;
