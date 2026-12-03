import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { hasPermission, type AuthUser, type LoginResponse, type Permission } from '@bts/shared';
import { http, sessionStore } from '../api/client';

type Me = AuthUser & { mustChangePassword: boolean };

interface AuthState {
  user: Me | null;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  reload(): Promise<void>;
  can(p: Permission): boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!sessionStore.get()) {
      setUser(null);
      return;
    }
    try {
      setUser(await http.get<Me>('/auth/me'));
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    sessionStore.onLoggedOut(() => setUser(null));
    reload().finally(() => setLoading(false));
  }, [reload]);

  const login = async (email: string, password: string) => {
    const res = await http.post<LoginResponse>('/auth/login', { email, password });
    sessionStore.set({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    await reload();
  };

  const logout = async () => {
    const s = sessionStore.get();
    if (s) await http.post('/auth/logout', { refreshToken: s.refreshToken }).catch(() => undefined);
    sessionStore.set(null);
    setUser(null);
  };

  const can = (p: Permission) => !!user && hasPermission(user.roles, p);

  return <Ctx.Provider value={{ user, loading, login, logout, reload, can }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
