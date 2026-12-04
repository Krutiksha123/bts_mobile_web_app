import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUser, LoginResponse } from '@bts/shared';
import { listenForTaps, registerForPush, unregisterPush } from './push';
import { http, sessionStore } from './api';

type Me = AuthUser & { mustChangePassword: boolean };

interface AuthState {
  user: Me | null;
  ready: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  reload(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    if (!sessionStore.get()) return setUser(null);
    try {
      setUser(await http.get<Me>('/auth/me'));
    } catch {
      setUser(null);
    }
  }, []);

  // Register for push once someone is signed in; tapping a push opens the matching screen.
  useEffect(() => {
    if (user && !user.mustChangePassword) registerForPush();
  }, [user]);
  useEffect(() => listenForTaps(), []);

  useEffect(() => {
    sessionStore.onLoggedOut(() => setUser(null));
    sessionStore.load().then(reload).finally(() => setReady(true));
  }, [reload]);

  const login = async (email: string, password: string) => {
    const res = await http.post<LoginResponse>('/auth/login', { email: email.trim(), password });
    await sessionStore.set({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    await reload();
  };

  const logout = async () => {
    await unregisterPush();
    const s = sessionStore.get();
    if (s) await http.post('/auth/logout', { refreshToken: s.refreshToken }).catch(() => undefined);
    await sessionStore.set(null);
    setUser(null);
  };

  return <Ctx.Provider value={{ user, ready, login, logout, reload }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
