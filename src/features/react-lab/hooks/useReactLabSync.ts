import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEmptyLabState,
  deriveUserCodeFromSeed,
  generateRandomUserCode,
  mergeReactLabStates,
  migrateReactLabState,
  normalizeReactLabUserCode,
  type GoogleAccountBinding,
  type LearningActivityEvent,
  type ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import type { SyncStatusBadge } from '../types';

export const REACT_LAB_STORAGE_KEY = 'rtv_react_lab_v1';
const WRITE_SECRETS_STORAGE_KEY = 'rtv_react_lab_write_secrets_v1';
const LEGACY_PROFILE_KEY_V2 = 'naim_cinema_user_profile_v2';
const LEGACY_PROFILE_KEY_V1 = 'naimcine_profile_v1';
const LEGACY_ADAPTIVE_QUIZ_KEY = 'rtv_quiz_adaptive_state';
const SYNC_CHANNEL_NAME = 'rtv_react_lab_sync_channel';

function getTodayDateKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function withLearningActivity(
  state: ReactLabPersistedState,
  event: Omit<LearningActivityEvent, 'id' | 'timestamp'> & { timestamp?: number; id?: string }
): ReactLabPersistedState {
  const ts = event.timestamp ?? Date.now();
  const entry: LearningActivityEvent = {
    id: event.id || `act-${ts}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: ts,
    kind: event.kind,
    targetId: event.targetId,
    title: event.title,
    score: Math.round(event.score),
    durationSec: Math.max(0, Math.round(event.durationSec)),
    passed: event.passed,
    detail: event.detail,
  };
  const nextHistory = [entry, ...(state.learningHistory || [])]
    .filter((item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx)
    .slice(0, 200);
  return {
    ...state,
    learningHistory: nextHistory,
    updatedAt: ts,
  };
}

export function withStudyTimeAdded(
  state: ReactLabPersistedState,
  seconds: number,
  challengeId?: string,
  timestamp = Date.now()
): ReactLabPersistedState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const rounded = Math.round(seconds);
  const dayKey = getTodayDateKey(timestamp);
  const nextDayTotal = (state.studyTimeByDay?.[dayKey] || 0) + rounded;
  const nextChallengeMap = challengeId
    ? {
        ...(state.challengeStudyTimeSec || {}),
        [challengeId]: ((state.challengeStudyTimeSec || {})[challengeId] || 0) + rounded,
      }
    : state.challengeStudyTimeSec || {};
  return {
    ...state,
    studyTimeByDay: {
      ...(state.studyTimeByDay || {}),
      [dayKey]: nextDayTotal,
    },
    challengeStudyTimeSec: nextChallengeMap,
    updatedAt: timestamp,
  };
}

export function computeUnlockedAchievements(state: ReactLabPersistedState): Record<string, number> {
  const next: Record<string, number> = { ...(state.achievements || {}) };
  const now = Date.now();
  const unlock = (id: string, condition: boolean) => {
    if (condition && !next[id]) next[id] = now;
  };

  const solvedChallenges = Object.values(state.challengeProgress || {}).filter((c) => c.passed).length;
  const completedBootcampDays = Object.values(state.bootcamp?.sessions || {}).filter((s) => s.passed).length;
  const passedStateScenarios = Object.values(state.stateLab?.scenarios || {}).filter((s) => s.passed).length;
  const passedArchWorkspaces = Object.values(state.architectureLab?.workspaces || {}).filter((w) => w.passed).length;
  const completedMocks = (state.mockInterviews || []).length;
  const totalStudySec = Object.values(state.studyTimeByDay || {}).reduce((acc, v) => acc + v, 0);

  unlock('first-challenge', solvedChallenges >= 1);
  unlock('five-challenges', solvedChallenges >= 5);
  unlock('fifteen-challenges', solvedChallenges >= 15);
  unlock('all-thirty-challenges', solvedChallenges >= 30);
  unlock('bootcamp-starter', Boolean(state.bootcamp?.enrolled));
  unlock('bootcamp-halfway', completedBootcampDays >= 3);
  unlock('bootcamp-graduate', completedBootcampDays >= 6 && (state.bootcamp?.finalReports?.length || 0) >= 1);
  unlock('state-architect', passedStateScenarios >= 5);
  unlock('system-designer', passedArchWorkspaces >= 4);
  unlock('mock-veteran', completedMocks >= 2);
  unlock('deep-work-5h', totalStudySec >= 5 * 3600);

  return next;
}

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

function absorbLegacyAdaptiveQuiz(state: ReactLabPersistedState): ReactLabPersistedState {
  if (typeof window === 'undefined') return state;
  try {
    const rawQuiz = localStorage.getItem(LEGACY_ADAPTIVE_QUIZ_KEY);
    if (!rawQuiz) return state;
    const parsed = JSON.parse(rawQuiz) as {
      answeredQuestions?: Record<string, { selectedOptionIds: string[]; isCorrect: boolean; timestamp: number }>;
      failedQueue?: string[];
      streak?: number;
      bestStreak?: number;
      totalScore?: number;
    };
    const existingCount = Object.keys(state.adaptiveQuiz?.answeredQuestions || {}).length;
    const legacyCount = Object.keys(parsed?.answeredQuestions || {}).length;
    if (legacyCount > existingCount) {
      return {
        ...state,
        adaptiveQuiz: {
          answeredQuestions: parsed.answeredQuestions || {},
          failedQueue: Array.isArray(parsed.failedQueue) ? parsed.failedQueue : [],
          streak: parsed.streak || 0,
          bestStreak: Math.max(state.adaptiveQuiz?.bestStreak || 0, parsed.bestStreak || 0),
          totalScore: Math.max(state.adaptiveQuiz?.totalScore || 0, parsed.totalScore || 0),
          updatedAt: state.updatedAt || Date.now(),
        },
      };
    }
  } catch {
    // ignore parse failure
  }
  return state;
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
      return absorbLegacyAdaptiveQuiz(migrateReactLabState(parsed, fallbackCode));
    }
  } catch {
    // recover gracefully
  }
  const initial = absorbLegacyAdaptiveQuiz(createEmptyLabState(fallbackCode));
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
    mode: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'saved',
    label:
      typeof navigator !== 'undefined' && !navigator.onLine
        ? 'Offline · pendiente de sincronizar'
        : 'Guardado (local)',
    lastSyncedAt: Date.now(),
    pendingCloudSync: false,
  }));
  const [crossTabConflict, setCrossTabConflict] = useState<ReactLabPersistedState | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [activeWriteSecret, setActiveWriteSecret] = useState<string>(
    () => readWriteSecretsMap()[labState.userCode] || ''
  );

  const labStateRef = useRef(labState);
  labStateRef.current = labState;
  const dirtyLocalRef = useRef<boolean>(false);
  const pendingCloudRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const persistLocalNow = useCallback((next: ReactLabPersistedState): boolean => {
    if (typeof window === 'undefined') return true;
    try {
      localStorage.setItem(REACT_LAB_STORAGE_KEY, JSON.stringify(next));
      dirtyLocalRef.current = false;
      setStorageWarning(null);
      channelRef.current?.postMessage({
        type: 'state_saved',
        updatedAt: next.updatedAt,
        userCode: next.userCode,
        deviceId: next.deviceId,
      });
      return true;
    } catch (err) {
      const isQuota =
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.code === 22);
      setStorageWarning(
        isQuota
          ? 'Cuota de localStorage llena: exporta un backup JSON o limpia snapshots antiguos para evitar pérdida de cambios.'
          : 'No se pudo escribir el progreso en localStorage.'
      );
      setSyncStatus({
        mode: 'error',
        label: 'Error al guardar',
        lastSyncedAt: null,
        pendingCloudSync: pendingCloudRef.current,
        detail: 'Fallo al guardar en almacenamiento local',
      });
      return false;
    }
  }, []);

  const syncToCloudNow = useCallback(
    async (targetState?: ReactLabPersistedState): Promise<void> => {
      const stateToSync = targetState || labStateRef.current;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pendingCloudRef.current = true;
        setSyncStatus((prev) => ({
          mode: 'offline',
          label: 'Offline · pendiente de sincronizar',
          lastSyncedAt: prev.lastSyncedAt,
          pendingCloudSync: true,
        }));
        return;
      }
      setSyncStatus((prev) => ({
        ...prev,
        mode: 'saving',
        label: 'Guardando...',
        pendingCloudSync: true,
      }));
      setCloudError(null);
      try {
        const secrets = readWriteSecretsMap();
        const secret = secrets[stateToSync.userCode] || '';
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (secret) {
          headers['X-Lab-Write-Secret'] = secret;
        }
        const res = await fetch(
          `/api/react-lab/sync/${encodeURIComponent(stateToSync.userCode)}`,
          {
            method: 'PUT',
            headers,
            body: JSON.stringify({ state: stateToSync }),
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
          storeWriteSecret(stateToSync.userCode, json.issuedWriteSecret);
          setActiveWriteSecret(json.issuedWriteSecret);
        }
        pendingCloudRef.current = false;
        if (json.success && json.state) {
          const merged = mergeReactLabStates(labStateRef.current, json.state);
          merged.revision = json.revision || merged.revision;
          setLabState(merged);
          persistLocalNow(merged);
          setSyncStatus({
            mode: 'saved',
            label: 'Guardado',
            lastSyncedAt: Date.now(),
            pendingCloudSync: false,
          });
        } else {
          setSyncStatus({
            mode: 'saved',
            label: 'Guardado',
            lastSyncedAt: Date.now(),
            pendingCloudSync: false,
          });
        }
      } catch (err) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        const message = err instanceof Error ? err.message : 'Error de sincronización';
        pendingCloudRef.current = true;
        setSyncStatus({
          mode: offline ? 'offline' : 'error',
          label: offline ? 'Offline · pendiente de sincronizar' : 'Error al guardar',
          lastSyncedAt: null,
          pendingCloudSync: true,
          detail: message,
        });
        setCloudError(message);
      }
    },
    [persistLocalNow]
  );

  const flushLocalSyncNow = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const ok = persistLocalNow(labStateRef.current);
    if (ok && (typeof navigator === 'undefined' || navigator.onLine)) {
      if (pendingCloudRef.current) {
        void syncToCloudNow(labStateRef.current);
      }
    }
  }, [persistLocalNow, syncToCloudNow]);

  const updateLabState = useCallback(
    (
      updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
      opts?: { syncCloud?: boolean; immediate?: boolean }
    ) => {
      let stampedState: ReactLabPersistedState | null = null;
      setLabState((prev) => {
        const updated = updater(prev);
        const withAchievements = computeUnlockedAchievements(updated);
        const stamped: ReactLabPersistedState = {
          ...updated,
          achievements: withAchievements,
          updatedAt: Date.now(),
        };
        stampedState = stamped;
        return stamped;
      });

      const target = stampedState || labStateRef.current;
      dirtyLocalRef.current = true;
      pendingCloudRef.current = opts?.syncCloud !== false;

      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setSyncStatus((prev) => ({
        mode: offline ? 'offline' : 'saving',
        label: offline ? 'Offline · pendiente de sincronizar' : 'Guardando...',
        lastSyncedAt: prev.lastSyncedAt,
        pendingCloudSync: pendingCloudRef.current,
      }));

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);

      if (opts?.immediate) {
        const localOk = persistLocalNow(target);
        if (localOk && opts?.syncCloud !== false) {
          void syncToCloudNow(target);
        } else if (localOk) {
          setSyncStatus({
            mode: offline ? 'offline' : 'saved',
            label: offline ? 'Offline · pendiente de sincronizar' : 'Guardado (local)',
            lastSyncedAt: Date.now(),
            pendingCloudSync: false,
          });
        }
        return;
      }

      debounceTimerRef.current = setTimeout(() => {
        const latest = labStateRef.current;
        const ok = persistLocalNow(latest);
        if (ok && opts?.syncCloud === false) {
          setSyncStatus({
            mode: offline ? 'offline' : 'saved',
            label: offline ? 'Offline · pendiente de sincronizar' : 'Guardado (local)',
            lastSyncedAt: Date.now(),
            pendingCloudSync: false,
          });
        }
      }, 400);

      if (opts?.syncCloud !== false) {
        cloudSyncTimerRef.current = setTimeout(() => {
          void syncToCloudNow(labStateRef.current);
        }, 1000);
      }
    },
    [persistLocalNow, syncToCloudNow]
  );

  // Pull remote workspace silently on initial mount if online
  useEffect(() => {
    let active = true;
    const code = labStateRef.current.userCode;
    setActiveWriteSecret(readWriteSecretsMap()[code] || '');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus({
        mode: 'offline',
        label: 'Offline · pendiente de sincronizar',
        lastSyncedAt: null,
        pendingCloudSync: true,
      });
      return undefined;
    }
    void fetch(`/api/react-lab/sync/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { success?: boolean; found?: boolean; state?: ReactLabPersistedState } | null) => {
        if (!active) return;
        if (!data?.success) return;
        if (data.found && data.state) {
          const merged = mergeReactLabStates(labStateRef.current, data.state);
          setLabState(merged);
          persistLocalNow(merged);
          setSyncStatus({
            mode: 'saved',
            label: 'Guardado',
            lastSyncedAt: Date.now(),
            pendingCloudSync: false,
          });
        }
      })
      .catch(() => {
        // Keep local saved status cleanly when server is unreachable during offline start
      });
    return () => {
      active = false;
    };
  }, [persistLocalNow]);

  // Periodic 30s safety flush & visibility/unload persistence
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const interval = setInterval(() => {
      if (dirtyLocalRef.current) {
        persistLocalNow(labStateRef.current);
      }
      if (pendingCloudRef.current && navigator.onLine) {
        void syncToCloudNow(labStateRef.current);
      }
    }, 30_000);

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        persistLocalNow(labStateRef.current);
      }
    };
    const onBeforeUnload = () => {
      persistLocalNow(labStateRef.current);
    };

    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [persistLocalNow, syncToCloudNow]);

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
      setSyncStatus((prev) => ({
        mode: 'offline',
        label: 'Offline · pendiente de sincronizar',
        lastSyncedAt: prev.lastSyncedAt,
        pendingCloudSync: true,
      }));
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
    void syncToCloudNow(merged);
  }, [crossTabConflict, persistLocalNow, syncToCloudNow]);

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
        setSyncStatus({
          mode: 'saved',
          label: 'Guardado · Google',
          lastSyncedAt: Date.now(),
          pendingCloudSync: false,
        });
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
