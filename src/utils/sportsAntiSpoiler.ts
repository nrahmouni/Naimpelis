import { useCallback, useEffect, useState } from 'react';

export const ANTI_SPOILER_STORAGE_KEY = 'riffan_sports_anti_spoiler_v1';
const ANTI_SPOILER_EVENT = 'riffan:anti-spoiler-change';

export function getSportsAntiSpoilerEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ANTI_SPOILER_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSportsAntiSpoilerEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANTI_SPOILER_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<boolean>(ANTI_SPOILER_EVENT, { detail: enabled }));
}

export function useSportsAntiSpoiler(): [boolean, (next?: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(getSportsAntiSpoilerEnabled);

  useEffect(() => {
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setEnabled(detail);
      } else {
        setEnabled(getSportsAntiSpoilerEnabled());
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === ANTI_SPOILER_STORAGE_KEY) {
        setEnabled(getSportsAntiSpoilerEnabled());
      }
    };
    window.addEventListener(ANTI_SPOILER_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ANTI_SPOILER_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggle = useCallback((next?: boolean) => {
    const resolved = typeof next === 'boolean' ? next : !getSportsAntiSpoilerEnabled();
    setSportsAntiSpoilerEnabled(resolved);
    setEnabled(resolved);
  }, []);

  return [enabled, toggle];
}
