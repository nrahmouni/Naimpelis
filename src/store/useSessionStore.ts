import { useAppStore, type SessionMode } from './useAppStore';

export type { SessionMode };

type AppState = ReturnType<typeof useAppStore.getState>;

export type SessionStoreSlice = Pick<
  AppState,
  | 'sessionMode'
  | 'hasEnteredApp'
  | 'shareToast'
  | 'authNotice'
  | 'swUpdate'
  | 'deferredAppUpdateVersion'
  | 'setSessionMode'
  | 'setHasEnteredApp'
  | 'setShareToast'
  | 'setAuthNotice'
  | 'setSwUpdate'
  | 'setDeferredAppUpdateVersion'
  | 'applySwUpdateNow'
>;

export function useSessionStore<T = SessionStoreSlice>(
  selector?: (state: SessionStoreSlice) => T
): T {
  return useAppStore((s) => (selector ? selector(s) : (s as unknown as T)));
}

useSessionStore.getState = (): SessionStoreSlice => useAppStore.getState();
useSessionStore.subscribe = useAppStore.subscribe;
