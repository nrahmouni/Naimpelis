import { useAppStore } from './useAppStore';

type AppState = ReturnType<typeof useAppStore.getState>;

export type PlayerStoreSlice = Pick<
  AppState,
  | 'activeServerId'
  | 'subtitleStyle'
  | 'syncOffsetMs'
  | 'miniPlayerDismissed'
  | 'isPlayerFullscreenStage'
  | 'playerFullscreenExitFn'
  | 'setActiveServerId'
  | 'updateSubtitleStyle'
  | 'setSubtitleStyle'
  | 'setSyncOffsetMs'
  | 'setMiniPlayerDismissed'
  | 'setPlayerFullscreenStage'
>;

export function usePlayerStore<T = PlayerStoreSlice>(
  selector?: (state: PlayerStoreSlice) => T
): T {
  return useAppStore((s) => (selector ? selector(s) : (s as unknown as T)));
}

usePlayerStore.getState = (): PlayerStoreSlice => useAppStore.getState();
usePlayerStore.subscribe = useAppStore.subscribe;
