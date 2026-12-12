import { create } from 'zustand';
import type {
  AppNotificationItem,
  NotificationCategory,
  NotificationPreferences,
} from '../types';

const PREFS_KEY = 'riffan_notif_prefs_v1';
const ITEMS_KEY = 'riffan_notif_items_v1';

const DEFAULT_PREFERENCES: NotificationPreferences = {
  invites: true,
  football: true,
  series: true,
  updates: true,
  soundEnabled: true,
  quietHoursEnabled: false,
  quietStart: '23:00',
  quietEnd: '08:00',
  osPushEnabled: false,
};

function loadPreferences(): NotificationPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<NotificationPreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function loadNotifications(): AppNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AppNotificationItem[]).slice(0, 80) : [];
  } catch {
    return [];
  }
}

function persistNotifications(items: AppNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items.slice(0, 80)));
  } catch {
    // ignore
  }
}

export interface NotificationStoreState {
  notifications: AppNotificationItem[];
  preferences: NotificationPreferences;
  activeFilter: NotificationCategory;
  pushNotification: (
    item: Omit<AppNotificationItem, 'id' | 'createdAt' | 'read'> & {
      id?: string;
      createdAt?: number;
      read?: boolean;
    }
  ) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotification: (id: string) => void;
  clearAll: () => void;
  setActiveFilter: (filter: NotificationCategory) => void;
  updatePreferences: (patch: Partial<NotificationPreferences>) => void;
}

export const useNotificationStore = create<NotificationStoreState>((set) => ({
  notifications: loadNotifications(),
  preferences: loadPreferences(),
  activeFilter: 'all',

  pushNotification: (item) =>
    set((state) => {
      const entry: AppNotificationItem = {
        ...item,
        id: item.id || `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: item.createdAt ?? Date.now(),
        read: Boolean(item.read),
      };
      const next = [entry, ...state.notifications.filter((n) => n.id !== entry.id)].slice(0, 80);
      persistNotifications(next);
      return { notifications: next };
    }),

  markRead: (id) =>
    set((state) => {
      const next = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
      persistNotifications(next);
      return { notifications: next };
    }),

  markAllRead: () =>
    set((state) => {
      const next = state.notifications.map((n) => ({ ...n, read: true }));
      persistNotifications(next);
      return { notifications: next };
    }),

  dismissNotification: (id) =>
    set((state) => {
      const next = state.notifications.filter((n) => n.id !== id);
      persistNotifications(next);
      return { notifications: next };
    }),

  clearAll: () =>
    set(() => {
      persistNotifications([]);
      return { notifications: [] };
    }),

  setActiveFilter: (activeFilter) => set({ activeFilter }),

  updatePreferences: (patch) =>
    set((state) => {
      const next = { ...state.preferences, ...patch };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(PREFS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return { preferences: next };
    }),
}));
