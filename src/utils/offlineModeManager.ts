import { useCallback, useEffect, useState } from 'react';

const FORCE_OFFLINE_KEY = 'riffan_force_offline_v1';
export const FORCE_OFFLINE_CHANGED_EVENT = 'riffan:force-offline-changed';

let blockedRequestCount = 0;

export function isForceOfflineEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(FORCE_OFFLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setForceOfflineEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem(FORCE_OFFLINE_KEY, '1');
    } else {
      localStorage.removeItem(FORCE_OFFLINE_KEY);
      blockedRequestCount = 0;
    }
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent(FORCE_OFFLINE_CHANGED_EVENT, { detail: { enabled } })
  );
}

export function incrementOfflineBlockedCount(): void {
  blockedRequestCount += 1;
}

export function useForceOfflineMode(): {
  forceOffline: boolean;
  blockedCount: number;
  setForceOffline: (enabled: boolean) => void;
  toggleForceOffline: () => void;
} {
  const [forceOffline, setLocal] = useState<boolean>(() => isForceOfflineEnabled());
  const [blockedCount, setBlockedCount] = useState<number>(blockedRequestCount);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
      setLocal(typeof detail?.enabled === 'boolean' ? detail.enabled : isForceOfflineEnabled());
      setBlockedCount(blockedRequestCount);
    };
    window.addEventListener(FORCE_OFFLINE_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(FORCE_OFFLINE_CHANGED_EVENT, onChanged);
  }, []);

  const setForceOffline = useCallback((enabled: boolean) => {
    setForceOfflineEnabled(enabled);
  }, []);

  const toggleForceOffline = useCallback(() => {
    setForceOfflineEnabled(!isForceOfflineEnabled());
  }, []);

  return {
    forceOffline,
    blockedCount,
    setForceOffline,
    toggleForceOffline,
  };
}
