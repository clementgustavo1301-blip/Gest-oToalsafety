// Tipos mínimos de AuthContext.jsx para os módulos em TypeScript (hoje: src/totalsafety).
import type { ReactNode } from 'react';

export interface VinculoUsuario {
  id: string;
  sector: string;
  role: string;
  status: string;
}

export interface Autenticacao {
  session: { user?: { id: string; email?: string } } | null;
  user?: { id: string; email?: string };
  userProfile?: { id?: string; name?: string; [campo: string]: unknown } | null;
  userLinks: VinculoUsuario[];
  activeLink: VinculoUsuario | null;
  hasAccess: (allowedSectors?: string[], allowedRoles?: string[]) => boolean;
  [campo: string]: unknown;
}

export function useAuth(): Autenticacao;
export function AuthProvider(props: { children: ReactNode }): ReactNode;
