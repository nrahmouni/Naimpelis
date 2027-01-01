/**
 * @module store/searchHistory
 * @description MEJORA 63 — Zustand store (manual persistence, no `persist`
 * middleware, same pattern as `useNotificationStore`) holding the last 20
 * search queries of the global search surfaces.
 *
 * Storage key: `riffan-search-history-v1`.
 * Legacy migration: on first load, if the new store is empty and the old
 * `naimcine_recent_searches_v1` key (max 6 plain strings) exists, its entries
 * are imported (oldest last) and the legacy key is removed.
 */

import { create } from 'zustand';

export const SEARCH_HISTORY_STORAGE_KEY = 'riffan-search-history-v1';
export const LEGACY_RECENT_SEARCHES_KEY = 'naimcine_recent_searches_v1';

export const SEARCH_HISTORY_MAX_ENTRIES = 20;

export interface SearchHistoryEntry {
  query: string;
  timestamp: number;
}

interface SearchHistoryState {
  history: SearchHistoryEntry[];
  addHistory: (query: string) => void;
  getHistory: () => SearchHistoryEntry[];
  removeHistoryEntry: (query: string) => void;
  clearHistory: () => void;
  /** Migrates the legacy `naimcine_recent_searches_v1` list when needed. */
  migrateLegacyHistory: () => void;
}

function readStoredHistory(): SearchHistoryEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter(
        (entry): entry is SearchHistoryEntry =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as SearchHistoryEntry).query === 'string' &&
          (entry as SearchHistoryEntry).query.trim().length >= 2
      )
      .map((entry) => ({
        query: entry.query.trim(),
        timestamp:
          typeof entry.timestamp === 'number' && Number.isFinite(entry.timestamp)
            ? entry.timestamp
            : now,
      }))
      .slice(0, SEARCH_HISTORY_MAX_ENTRIES);
  } catch {
    return [];
  }
}

function persistHistory(history: SearchHistoryEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      SEARCH_HISTORY_STORAGE_KEY,
      JSON.stringify(history.slice(0, SEARCH_HISTORY_MAX_ENTRIES))
    );
  } catch {
    // ignore storage quota / privacy-mode errors
  }
}

function readLegacyRecentSearches(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LEGACY_RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string' && x.trim().length >= 2)
      .map((x) => x.trim())
      .slice(0, 6);
  } catch {
    return [];
  }
}

const initialHistory = readStoredHistory();

export const useSearchHistoryStore = create<SearchHistoryState>((set, get) => ({
  history: initialHistory,

  addHistory: (rawQuery) => {
    const query = String(rawQuery || '').trim();
    if (query.length < 2) return;
    const rest = get().history.filter(
      (entry) => entry.query.toLowerCase() !== query.toLowerCase()
    );
    const next = [{ query, timestamp: Date.now() }, ...rest].slice(
      0,
      SEARCH_HISTORY_MAX_ENTRIES
    );
    set({ history: next });
    persistHistory(next);
  },

  getHistory: () => get().history,

  removeHistoryEntry: (rawQuery) => {
    const query = String(rawQuery || '').trim().toLowerCase();
    if (!query) return;
    const next = get().history.filter((entry) => entry.query.toLowerCase() !== query);
    if (next.length === get().history.length) return;
    set({ history: next });
    persistHistory(next);
  },

  clearHistory: () => {
    set({ history: [] });
    persistHistory([]);
  },

  migrateLegacyHistory: () => {
    if (typeof localStorage === 'undefined') return;
    // Never overwrite a store that already has entries.
    if (get().history.length > 0) return;
    const legacy = readLegacyRecentSearches();
    try {
      if (legacy.length > 0) {
        const now = Date.now();
        const migrated: SearchHistoryEntry[] = legacy.map((query, idx) => ({
          query,
          timestamp: now - idx * 1000,
        }));
        set({ history: migrated.slice(0, SEARCH_HISTORY_MAX_ENTRIES) });
        persistHistory(migrated.slice(0, SEARCH_HISTORY_MAX_ENTRIES));
      }
      // Legacy key is always dropped after migration (even if empty/invalid).
      localStorage.removeItem(LEGACY_RECENT_SEARCHES_KEY);
    } catch {
      // ignore storage errors
    }
  },
}));

/** Convenience: run the legacy migration once at module load (idempotent). */
useSearchHistoryStore.getState().migrateLegacyHistory();