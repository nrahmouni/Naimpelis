import { useAppStore } from './useAppStore';

type AppState = ReturnType<typeof useAppStore.getState>;

export type PartyStoreSlice = Pick<
  AppState,
  | 'isFloatingRoomOpen'
  | 'floatingBubbleSuppressCount'
  | 'typingUsers'
  | 'tacticalVisionEnabled'
  | 'scheduledRooms'
  | 'setIsFloatingRoomOpen'
  | 'pushBubbleSuppression'
  | 'popBubbleSuppression'
  | 'setTypingUser'
  | 'setTacticalVisionEnabled'
  | 'toggleTacticalVision'
  | 'addScheduledRoom'
  | 'removeScheduledRoom'
>;

export function usePartyStore<T = PartyStoreSlice>(
  selector?: (state: PartyStoreSlice) => T
): T {
  return useAppStore((s) => (selector ? selector(s) : (s as unknown as T)));
}

usePartyStore.getState = (): PartyStoreSlice => useAppStore.getState();
usePartyStore.subscribe = useAppStore.subscribe;
