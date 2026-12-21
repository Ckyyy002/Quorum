import { createContext, use } from 'react';
import type { Me } from './auth-api';

export type AuthState =
  | { status: 'loading' }
  // loggedOut: the user pressed Keluar, so the next login must not return to their last page.
  | { status: 'anonymous'; loggedOut?: true }
  | { status: 'authenticated'; user: Me };

export interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Replaces the signed-in user after a profile change, so the header updates without a reload. */
  setUser: (user: Me) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
