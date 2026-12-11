import { useAppStore } from './useAppStore';

type AppState = ReturnType<typeof useAppStore.getState>;

export type UIStoreSlice = Pick<
  AppState,
  | 'activeNavSection'
  | 'activeWorld'
  | 'worldHistoryStack'
  | 'worldScrollPositions'
  | 'lastUsedWorld'
  | 'requestedMovieModal'
  | 'requestedSeriesModal'
  | 'requestedCatalaModal'
  | 'requestedProviderSeriesModal'
  | 'requestedEpgChannel'
  | 'requestedMatchSlug'
  | 'playbackReturnContext'
  | 'pendingScrollRestore'
  | 'showDesignSystem'
  | 'showLegalModal'
  | 'showNotificationCenter'
  | 'showCommandSearch'
  | 'showSurpriseModal'
  | 'setActiveNavSection'
  | 'setActiveWorld'
  | 'pushWorldHistory'
  | 'popWorldHistory'
  | 'clearWorldHistory'
  | 'saveWorldScrollPosition'
  | 'setRequestedMovieModal'
  | 'setRequestedSeriesModal'
  | 'setRequestedCatalaModal'
  | 'setRequestedProviderSeriesModal'
  | 'setRequestedEpgChannel'
  | 'setRequestedMatchSlug'
  | 'setPlaybackReturnContext'
  | 'setPendingScrollRestore'
  | 'setShowDesignSystem'
  | 'setShowLegalModal'
  | 'setShowNotificationCenter'
  | 'setShowCommandSearch'
  | 'setShowSurpriseModal'
>;

export function useUIStore(): UIStoreSlice;
export function useUIStore<T>(selector: (state: UIStoreSlice) => T): T;
export function useUIStore<T = UIStoreSlice>(
  selector?: (state: UIStoreSlice) => T
): T {
  return useAppStore((s) => (selector ? selector(s) : (s as unknown as T)));
}

useUIStore.getState = (): UIStoreSlice => useAppStore.getState();
useUIStore.subscribe = useAppStore.subscribe;
