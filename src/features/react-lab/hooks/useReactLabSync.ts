import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEmptyLabState,
  deriveUserCodeFromSeed,
  generateRandomUserCode,
  mergeReactLabStates,
  migrateReactLabState,
  normalizeReactLabUserCode,
  type GoogleAccountBinding,
  type ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import type { SyncStatusBadge } from '../types';

export const REACT_LAB_STORAGE_KEY = 'rtv_react_lab_v1';
const WRITE_SECRETS_STORAGE_KEY = 'rtv_react_lab_write_secrets_v1';
const LEGACY_PROFILE_KEY_V2 = 'naim_cinema_user_profile_v2';
const LEGACY_PROFILE_KEY_V1 = 'naimcine_profile_v1';
const SYNC_CHANNEL_NAME = 'rtv_react_lab_sync_channel';

function readWriteSecretsMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WRITE_SECRETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (typeof v === 'string' && v.trim()) out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

function storeWriteSecret(userCode: string, secret: string): void {
  if (typeof window === 'undefined' || !userCode || !secret.trim()) return;
  try {
    const map = readWriteSecretsMap();
    map[userCode] = secret.trim();
    localStorage.setItem(WRITE_SECRETS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // quota handled by caller if needed
  }
}

function detectInitialUserCode(): string {
  if (typeof window === 'undefined') return generateRandomUserCode();
  try {
    const rawV2 = localStorage.getItem(LEGACY_PROFILE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as { friendCode?: string; id?: string };
      if (parsed?.friendCode) {
        const normalized = normalizeReactLabUserCode(parsed.friendCode);
        if (normalized) return normalized;
        return deriveUserCodeFromSeed(parsed.friendCode);
      }
      if (parsed?.id) return deriveUserCodeFromSeed(parsed.id);
    }
    const rawV1 = localStorage.getItem(LEGACY_PROFILE_KEY_V1);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as { friendCode?: string; id?: string };
      if (parsed?.friendCode) {
        const normalized = normalizeReactLabUserCode(parsed.friendCode);
        if (normalized) return normalized;
        return deriveUserCodeFromSeed(parsed.friendCode);
      }
      if (parsed?.id) return deriveUserCodeFromSeed(parsed.id);
    }
  } catch {
    // ignore storage errors
  }
  return generateRandomUserCode();
}

export function loadLocalReactLabState(): ReactLabPersistedState {
  if (typeof window === 'undefined') {
    return createEmptyLabState('RTV-LAB1-0001');
  }
  const fallbackCode = detectInitialUserCode();
  try {
    const raw = localStorage.getItem(REACT_LAB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      return migrateReactLabState(parsed, fallbackCode);
    }
  } catch {
    // recover gracefully
  }
  const initial = createEmptyLabState(fallbackCode);
  try {
    localStorage.setItem(REACT_LAB_STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // handled gracefully on write
  }
  return initial;
}

export function useReactLabSync() {
  const [labState, setLabState] = useState<ReactLabPersistedState>(() => loadLocalReactLabState());
  const [syncStatus, setSyncStatus] = useState<SyncStatusBadge>(() => ({
    mode: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'local',
    label: typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'Local',
    lastSyncedAt: null,
  }));
  const [crossTabConflict, setCrossTabConflict] = useState<ReactLabPersistedState | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [activeWriteSecret, setActiveWriteSecret] = useState<string>(
    () => readWriteSecretsMap()[labState.userCode] || ''
  );

  const labStateRef = useRef(labState);
  labStateRef.current = labState;
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const persistLocalNow = useCallback((next: ReactLabPersistedState) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(REACT_LAB_STORAGE_KEY, JSON.stringify(next));
      setStorageWarning(null);
      channelRef.current?.postMessage({
        type: 'state_saved',
        updatedAt: next.updatedAt,
        userCode: next.userCode,
        deviceId: next.deviceId,
      });
    } catch (err) {
      const isQuota =
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.code === 22);
      setStorageWarning(
        isQuota
          ? 'Cuota de localStorage llena: exporta un backup JSON o limpia snapshots antiguos para evitar pérdida de cambios.'
          : 'No se pudo escribir el progreso en localStorage.'
      );
    }
  }, []);

  const flushLocalSyncNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    persistLocalNow(labStateRef.current);
  }, [persistLocalNow]);

  const syncToCloudNow = useCallback(
    async (targetState: ReactLabPersistedState): Promise<void> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus({ mode: 'offline', label: 'Offline', lastSyncedAt: null });
        return;
      }
      setSyncStatus((prev) => ({ ...prev, mode: 'syncing', label: 'Sincronizando' }));
      setCloudError(null);
      try {
        const secrets = readWriteSecretsMap();
        const secret = secrets[targetState.userCode] || '';
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (secret) {
          headers['X-Lab-Write-Secret'] = secret;
        }
        const res = await fetch(
          `/api/react-lab/sync/${encodeURIComponent(targetState.userCode)}`,
          {
            method: 'PUT',
            headers,
            body: JSON.stringify({ state: targetState }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          state?: ReactLabPersistedState;
          revision?: number;
          issuedWriteSecret?: string;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || `HTTP ${res.status}`);
        }
        if (json.issuedWriteSecret) {
          storeWriteSecret(targetState.userCode, json.issuedWriteSecret);
          setActiveWriteSecret(json.issuedWriteSecret);
        }
        if (json.success && json.state) {
          const merged = mergeReactLabStates(labStateRef.current, json.state);
          merged.revision = json.revision || merged.revision;
          setLabState(merged);
          persistLocalNow(merged);
          setSyncStatus({
            mode: 'cloud',
            label: 'Nube',
            lastSyncedAt: Date.now(),
          });
        }
      } catch (err) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setSyncStatus({
          mode: offline ? 'offline' : 'local',
          label: offline ? 'Offline' : 'Local',
          lastSyncedAt: null,
        });
        setCloudError(err instanceof Error ? err.message : 'Error de sincronización');
      }
    },
    [persistLocalNow]
  );

  const updateLabState = useCallback(
    (
      updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
      opts?: { syncCloud?: boolean }
    ) => {
      setLabState((prev) => {
        const updated = updater(prev);
        const stamped: ReactLabPersistedState = {
          ...updated,
          updatedAt: Date.now(),
        };
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
          persistLocalNow(stamped);
        }, 400);

        if (opts?.syncCloud !== false) {
          if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
          cloudSyncTimerRef.current = setTimeout(() => {
            void syncToCloudNow(stamped);
          }, 1200);
        }
        return stamped;
      });
    },
    [persistLocalNow, syncToCloudNow]
  );

  // Pull remote workspace silently on initial mount if online
  useEffect(() => {
    let active = true;
    const code = labStateRef.current.userCode;
    setActiveWriteSecret(readWriteSecretsMap()[code] || '');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus({ mode: 'offline', label: 'Offline', lastSyncedAt: null });
      return undefined;
    }
    void fetch(`/api/react-lab/sync/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { success?: boolean; found?: boolean; state?: ReactLabPersistedState } | null) => {
        if (!active || !data?.success || !data.found || !data.state) return;
        const merged = mergeReactLabStates(labStateRef.current, data.state);
        setLabState(merged);
        persistLocalNow(merged);
        setSyncStatus({ mode: 'cloud', label: 'Nube', lastSyncedAt: Date.now() });
      })
      .catch(() => {
        // stay Local gracefully
      });
    return () => {
      active = false;
    };
  }, [persistLocalNow]);

  // Listen for online/offline & cross-tab edits with single cleaned BroadcastChannel
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = ch;
      ch.onmessage = (ev: MessageEvent<{ type?: string; updatedAt?: number; deviceId?: string }>) => {
        if (
          ev.data?.type === 'state_saved' &&
          ev.data.deviceId !== labStateRef.current.deviceId &&
          typeof ev.data.updatedAt === 'number' &&
          ev.data.updatedAt > labStateRef.current.updatedAt
        ) {
          const fresh = loadLocalReactLabState();
          setCrossTabConflict(fresh);
          setSyncStatus((prev) => ({ ...prev, mode: 'conflict', label: 'Conflicto de pestaña' }));
        }
      };
    }

    const onOnline = () => {
      void syncToCloudNow(labStateRef.current);
    };
    const onOffline = () => {
      setSyncStatus({ mode: 'offline', label: 'Offline', lastSyncedAt: null });
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== REACT_LAB_STORAGE_KEY || !ev.newValue) return;
      try {
        const incoming = migrateReactLabState(JSON.parse(ev.newValue), labStateRef.current.userCode);
        if (incoming && incoming.updatedAt > labStateRef.current.updatedAt) {
          setCrossTabConflict(incoming);
          setSyncStatus((prev) => ({ ...prev, mode: 'conflict', label: 'Conflicto de pestaña' }));
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', onStorage);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, [syncToCloudNow]);

  const resolveCrossTabConflict = useCallback(() => {
    if (!crossTabConflict) return;
    const merged = mergeReactLabStates(labStateRef.current, crossTabConflict);
    setLabState(merged);
    persistLocalNow(merged);
    setCrossTabConflict(null);
    setSyncStatus({ mode: 'local', label: 'Local', lastSyncedAt: Date.now() });
  }, [crossTabConflict, persistLocalNow]);

  const linkUserCode = useCallback(
    async (
      rawCode: string,
      optionalWriteSecret?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const normalized = normalizeReactLabUserCode(rawCode);
      if (!normalized) {
        return { ok: false, error: 'Formato inválido. Usa RTV-XXXX-XXXX.' };
      }
      if (optionalWriteSecret && optionalWriteSecret.trim()) {
        storeWriteSecret(normalized, optionalWriteSecret.trim());
        setActiveWriteSecret(optionalWriteSecret.trim());
      } else {
        setActiveWriteSecret(readWriteSecretsMap()[normalized] || '');
      }
      setCloudError(null);
      try {
        const res = await fetch(`/api/react-lab/sync/${encodeURIComponent(normalized)}`);
        const json = (await res.json()) as {
          success?: boolean;
          found?: boolean;
          state?: ReactLabPersistedState;
          error?: string;
        };
        if (!res.ok || !json.success) {
          return { ok: false, error: json.error || 'No se pudo cargar el código.' };
        }
        const localClone = { ...labStateRef.current, userCode: normalized };
        const merged =
          json.found && json.state
            ? mergeReactLabStates(localClone, json.state)
            : localClone;
        merged.userCode = normalized;
        setLabState(merged);
        persistLocalNow(merged);
        await syncToCloudNow(merged);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Error de red vinculando código',
        };
      }
    },
    [persistLocalNow, syncToCloudNow]
  );

  const authenticateWithGoogleCredential = useCallback(
    async (
      credential: string
    ): Promise<{ ok: boolean; error?: string; account?: GoogleAccountBinding | null }> => {
      setCloudError(null);
      try {
        const res = await fetch('/api/react-lab/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            credential,
            preferredUserCode: labStateRef.current.userCode,
            localState: labStateRef.current,
          }),
        });
        const json = (await res.json()) as {
          success?: boolean;
          userCode?: string;
          googleAccount?: GoogleAccountBinding;
          state?: ReactLabPersistedState;
          issuedWriteSecret?: string;
          error?: string;
        };
        if (!res.ok || !json.success || !json.state) {
          return { ok: false, error: json.error || 'No se pudo verificar con Google.' };
        }
        const resolvedCode = json.userCode || labStateRef.current.userCode;
        if (json.issuedWriteSecret) {
          storeWriteSecret(resolvedCode, json.issuedWriteSecret);
          setActiveWriteSecret(json.issuedWriteSecret);
        }
        const merged = mergeReactLabStates(
          { ...labStateRef.current, userCode: resolvedCode },
          json.state
        );
        setLabState(merged);
        persistLocalNow(merged);
        setSyncStatus({ mode: 'cloud', label: 'Nube · Google', lastSyncedAt: Date.now() });
        return { ok: true, account: json.googleAccount || merged.googleAccount };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error Google Auth' };
      }
    },
    [persistLocalNow]
  );

  const importJsonState = useCallback(
    (rawJson: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        if (!parsed || typeof parsed !== 'object') {
          return { ok: false, error: 'Archivo JSON inválido.' };
        }
        const rawObj = parsed as { userCode?: unknown; writeSecret?: unknown; state?: unknown };
        const candidateState = rawObj.state && typeof rawObj.state === 'object' ? rawObj.state : parsed;
        const migrated = migrateReactLabState(candidateState, labStateRef.current.userCode);
        if (typeof rawObj.writeSecret === 'string' && rawObj.writeSecret.trim()) {
          storeWriteSecret(migrated.userCode, rawObj.writeSecret.trim());
          setActiveWriteSecret(rawObj.writeSecret.trim());
        }
        const merged = mergeReactLabStates(labStateRef.current, migrated);
        setLabState(merged);
        persistLocalNow(merged);
        void syncToCloudNow(merged);
        return { ok: true };
      } catch {
        return { ok: false, error: 'JSON mal formado.' };
      }
    },
    [persistLocalNow, syncToCloudNow]
  );

  return {
    labState,
    syncStatus,
    cloudError,
    storageWarning,
    activeWriteSecret,
    crossTabConflict,
    updateLabState,
    syncToCloudNow,
    linkUserCode,
    authenticateWithGoogleCredential,
    importJsonState,
    resolveCrossTabConflict,
    flushLocalSyncNow,
  };
}
