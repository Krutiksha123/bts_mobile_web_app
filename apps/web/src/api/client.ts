import type { LoginResponse } from '@bts/shared';

const BASE = import.meta.env.VITE_API_URL ?? '/api/v1';
const STORE_KEY = 'bts.session';

interface Session {
  accessToken: string;
  refreshToken: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let session: Session | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
  } catch {
    return null;
  }
})();
let onLoggedOut: () => void = () => {};

export const sessionStore = {
  get: () => session,
  set(s: Session | null) {
    session = s;
    try {
      if (s) localStorage.setItem(STORE_KEY, JSON.stringify(s));
      else localStorage.removeItem(STORE_KEY);
    } catch {
      /* storage unavailable */
    }
  },
  onLoggedOut(cb: () => void) {
    onLoggedOut = cb;
  },
};

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!session) return false;
  refreshing ??= (async () => {
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session!.refreshToken }),
    });
    if (!res.ok) return false;
    const data: LoginResponse = await res.json();
    sessionStore.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);
  const res = await fetch(`${BASE}${path}`, { ...init, headers });

  if (res.status === 401 && retry && session && !path.startsWith('/auth/login')) {
    if (await refresh()) return api<T>(path, init, false);
    sessionStore.set(null);
    onLoggedOut();
  }
  if (!res.ok) {
    let message = res.statusText;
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
  put: <T>(p: string, body: unknown) => api<T>(p, { method: 'PUT', body: JSON.stringify(body) }),
  del: <T>(p: string) => api<T>(p, { method: 'DELETE' }),
  upload: <T>(p: string, form: FormData) => api<T>(p, { method: 'POST', body: form }),
};

/** Fetch a protected file with the session token and hand it to the browser as a download. */
export async function downloadFile(path: string, name: string, retry = true): Promise<void> {
  const res = await fetch(`${BASE}${path}`, { headers: session ? { Authorization: `Bearer ${session.accessToken}` } : {} });
  if (res.status === 401 && retry && (await refresh())) return downloadFile(path, name, false);
  if (!res.ok) throw new ApiError(res.status, res.status === 404 ? 'File not found' : res.statusText);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
