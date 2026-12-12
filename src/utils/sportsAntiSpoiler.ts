import { useCallback, useEffect, useState } from 'react';

const ANTI_SPOILER_KEY = 'riffan_sports_anti_spoiler_v1';
const ANTI_SPOILER_EVENT = 'riffan:sports-anti-spoiler-changed';

function readAntiSpoiler(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(ANTI_SPOILER_KEY) === '1';
  } catch {
    return false;
  }
}

export function useSportsAntiSpoiler(): [boolean, () => void, (enabled: boolean) => void] {
  const [enabled, setEnabledState] = useState<boolean>(() => readAntiSpoiler());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSync = () => setEnabledState(readAntiSpoiler());
    window.addEventListener(ANTI_SPOILER_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(ANTI_SPOILER_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    if (typeof window !== 'undefined') {
      try {
        if (next) localStorage.setItem(ANTI_SPOILER_KEY, '1');
        else localStorage.removeItem(ANTI_SPOILER_KEY);
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event(ANTI_SPOILER_EVENT));
    }
    setEnabledState(next);
  }, []);

  const toggle = useCallback(() => {
    setEnabled(!readAntiSpoiler());
  }, [setEnabled]);

  return [enabled, toggle, setEnabled];
}
