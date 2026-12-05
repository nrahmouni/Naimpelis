/**
 * @module src/hooks/useRiffan2026PerfAndUrl
 * @description 2026 Performance & URL-State Architecture hooks powered by:
 * - `@tanstack/react-pacer` (type-safe debouncing, throttling & async concurrency queues)
 * - `nuqs` (type-safe URL query parameter state for shareable filters, tabs & search)
 */
import { useDebouncedValue, useThrottledCallback, useAsyncQueuer } from '@tanstack/react-pacer';
import { parseAsString, useQueryState } from 'nuqs';

/**
 * Smoothly paces rapid search/filter typing with TanStack Pacer so heavy catalog
 * filtering and upstream API requests never fire on every keystroke.
 */
export function usePacedSearchValue(rawValue: string, waitMs = 220): string {
  const [debounced] = useDebouncedValue(rawValue, { wait: waitMs });
  return debounced;
}

/**
 * Throttles rapid UI/player callbacks (seek drags, resize, live scoreboard polls).
 */
export function useRiffanThrottledCallback<TFn extends (...args: any[]) => any>(
  fn: TFn,
  waitMs = 150
) {
  return useThrottledCallback(fn, { wait: waitMs });
}

/**
 * Concurrency-bounded async task queue powered by TanStack Pacer for stream probing,
 * subtitle fetching, and Studio batch operations.
 */
export function useRiffanAsyncStreamQueue<TItem, TResult = void>(
  worker: (item: TItem) => Promise<TResult>,
  concurrency = 3
) {
  return useAsyncQueuer(worker, { concurrency });
}

/**
 * Type-safe URL-synced catalog & sports filters via `nuqs`.
 * Keeps search queries, active genre, audio language, and world tab bookmarkable
 * and synced with browser back/forward history without boilerplate.
 */
export function useRiffanCatalogUrlState() {
  const [query, setQuery] = useQueryState('q', parseAsString.withDefault(''));
  const [genre, setGenre] = useQueryState('genre', parseAsString.withDefault('all'));
  const [audioLang, setAudioLang] = useQueryState('lang', parseAsString.withDefault('all'));
  const [tab, setTab] = useQueryState('tab', parseAsString.withDefault(''));

  return {
    query,
    setQuery,
    genre,
    setGenre,
    audioLang,
    setAudioLang,
    tab,
    setTab,
  };
}
