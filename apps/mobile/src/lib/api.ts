import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { LoginResponse } from '@bts/shared';

/**
 * API base URL. Set EXPO_PUBLIC_API_URL for a real device or server.
 * Default 10.0.2.2 reaches the host machine from the Android emulator.
 */
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  'http://10.0.2.2:3000/api/v1';

const KEY = 'bts.session';
type Session = { accessToken: string; refreshToken: string };

// SecureStore is not available on web (used only for quick previews).
const store = {
  async get(): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(v: string | null) {
    if (Platform.OS === 'web') {
      if (v) globalThis.localStorage?.setItem(KEY, v);
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (v) await SecureStore.setItemAsync(KEY, v);
    else await SecureStore.deleteItemAsync(KEY);
  },
};

let session: Session | null = null;
let loggedOutListener: () => void = () => {};

export const sessionStore = {
  async load() {
    try {
      const raw = await store.get();
      session = raw ? JSON.parse(raw) : null;
    } catch {
      session = null;
    }
    return session;
  },
  get: () => session,
  async set(s: Session | null) {
    session = s;
    await store.set(s ? JSON.stringify(s) : null);
  },
  onLoggedOut(cb: () => void) {
    loggedOutListener = cb;
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  if (!session) return Promise.resolve(false);
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session!.refreshToken }),
      });
      if (!res.ok) return false;
      const data: LoginResponse = await res.json();
      await sessionStore.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Client': 'mobile' };
  if (init.body) headers['Content-Type'] = 'application/json';
  if (session) headers.Authorization = `Bearer ${session.accessToken}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection.');
  }
  if (res.status === 401 && retry && session && !path.startsWith('/auth/login')) {
    if (await refresh()) return api<T>(path, init, false);
    await sessionStore.set(null);
    loggedOutListener();
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = Array.isArray(body.message) ? body.message.join('. ') : body.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const http = {
  get: <T>(p: string) => api<T>(p),
  post: <T>(p: string, body?: unknown) => api<T>(p, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(p: string, body: unknown) => api<T>(p, { method: 'PATCH', body: JSON.stringify(body) }),
  del: <T>(p: string) => api<T>(p, { method: 'DELETE' }),
};
