import { triggerPostLoginStreamWarmup } from './utils/streamPrewarm';

export interface AppAuthProviderInfo {
  providerId: string;
  email: string | null;
}

export interface AppAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
  tenantId: string | null;
  role?: 'user' | 'admin';
  providerData: AppAuthProviderInfo[];
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export type User = AppAuthUser;

interface ServerUserPayload {
  uid: string;
  email: string;
  displayName: string;
  avatar?: string;
  color?: string;
  role?: 'user' | 'admin';
  emailVerified?: boolean;
}

type AuthStateListener = (user: AppAuthUser | null) => void;
type ModalRequestListener = (mode: 'login' | 'register') => void;

// Strict in-memory token store (never persisted to localStorage/sessionStorage)
let currentToken = '';
let currentUserRef: AppAuthUser | null = null;
let sessionHydrated = false;
let hydratePromise: Promise<AppAuthUser | null> | null = null;

const authListeners = new Set<AuthStateListener>();
const modalListeners = new Set<ModalRequestListener>();
let pendingModalResolvers: Array<(user: AppAuthUser | null) => void> = [];

function buildAuthUser(payload: ServerUserPayload): AppAuthUser {
  return {
    uid: payload.uid,
    email: payload.email || null,
    displayName: payload.displayName || payload.email?.split('@')[0] || 'Cineasta',
    photoURL: null,
    emailVerified: payload.emailVerified !== false,
    isAnonymous: false,
    tenantId: null,
    role: payload.role === 'admin' ? 'admin' : 'user',
    providerData: [{ providerId: 'local-jwt', email: payload.email || null }],
    getIdToken: async () => currentToken,
  };
}

function notifyAuthListeners(): void {
  for (const listener of authListeners) {
    try {
      listener(currentUserRef);
    } catch {
      // keep notifying other listeners
    }
  }
}

export function setLocalAuthSession(user: ServerUserPayload | null, token: string): AppAuthUser | null {
  currentToken = token ? String(token).trim() : '';
  currentUserRef = user ? buildAuthUser(user) : null;
  sessionHydrated = true;
  if (currentUserRef) {
    triggerPostLoginStreamWarmup();
  }
  notifyAuthListeners();
  return currentUserRef;
}

export function getInMemoryAuthToken(): string {
  return currentToken;
}

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (currentToken) {
    headers.Authorization = `Bearer ${currentToken}`;
  }
  return headers;
}

export async function hydrateLocalSession(): Promise<AppAuthUser | null> {
  if (typeof window === 'undefined') {
    sessionHydrated = true;
    return null;
  }
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: buildAuthHeaders(),
      });
      if (!res.ok) {
        setLocalAuthSession(null, '');
        return null;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        authenticated?: boolean;
        user?: ServerUserPayload | null;
        token?: string;
      };
      if (data?.authenticated && data.user) {
        return setLocalAuthSession(data.user, data.token || currentToken);
      }
      setLocalAuthSession(null, '');
      return null;
    } catch {
      sessionHydrated = true;
      notifyAuthListeners();
      return currentUserRef;
    } finally {
      hydratePromise = null;
    }
  })();

  return hydratePromise;
}

export async function loginLocalAccount(
  email: string,
  password: string
): Promise<{ ok: true; user: AppAuthUser } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: ServerUserPayload;
      token?: string;
      error?: string;
    };
    if (!res.ok || !data?.ok || !data.user || !data.token) {
      return { ok: false, error: data?.error || 'Credenciales incorrectas.' };
    }
    const user = setLocalAuthSession(data.user, data.token);
    if (!user) return { ok: false, error: 'Error al iniciar sesión.' };
    return { ok: true, user };
  } catch {
    return { ok: false, error: 'No se pudo conectar con el servidor.' };
  }
}

export async function registerLocalAccount(params: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ ok: true; user: AppAuthUser } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email.trim(),
        password: params.password,
        displayName: params.displayName?.trim() || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: ServerUserPayload;
      token?: string;
      error?: string;
    };
    if (!res.ok || !data?.ok || !data.user || !data.token) {
      return { ok: false, error: data?.error || 'No se pudo crear la cuenta.' };
    }
    const user = setLocalAuthSession(data.user, data.token);
    if (!user) return { ok: false, error: 'Error al crear la cuenta.' };
    return { ok: true, user };
  } catch {
    return { ok: false, error: 'No se pudo conectar con el servidor.' };
  }
}

export async function logoutLocalAccount(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    });
  } catch {
    // clear local session regardless of network failure
  }
  setLocalAuthSession(null, '');
}

export function onLocalAuthModalRequested(listener: ModalRequestListener): () => void {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}

export function resolveLocalAuthModal(user: AppAuthUser | null): void {
  const resolvers = pendingModalResolvers;
  pendingModalResolvers = [];
  for (const resolve of resolvers) {
    resolve(user);
  }
}

export function requestLocalAuthModal(mode: 'login' | 'register' = 'login'): Promise<AppAuthUser | null> {
  if (typeof window === 'undefined' || modalListeners.size === 0) {
    return Promise.resolve(currentUserRef);
  }
  return new Promise<AppAuthUser | null>((resolve) => {
    pendingModalResolvers.push(resolve);
    for (const listener of modalListeners) {
      listener(mode);
    }
  });
}

export const auth = {
  get currentUser(): AppAuthUser | null {
    return currentUserRef;
  },
  onAuthStateChanged(listener: AuthStateListener): () => void {
    authListeners.add(listener);
    if (sessionHydrated) {
      listener(currentUserRef);
    } else {
      void hydrateLocalSession();
    }
    return () => {
      authListeners.delete(listener);
    };
  },
  updateDisplayName(displayName: string): void {
    if (!currentUserRef) return;
    currentUserRef = { ...currentUserRef, displayName };
    notifyAuthListeners();
  },
};

if (typeof window !== 'undefined') {
  void hydrateLocalSession();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function isTransientFirestoreError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('network') || msg.includes('failed to fetch') || msg.includes('offline');
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Local Sync Error:', { operationType, path, message });
  throw new Error(message);
}
