import { useEffect, useRef, useState } from 'react';
import type { AppLanguage, CatalogMovie } from '../types';
import { mergeAndRankUniversalItems } from '../shared/universalSearch';

export interface UniversalLiveHit {
  id: string;
  name: string;
  category: string;
  logo?: string;
  streamUrl: string;
  backupUrls?: string[];
  providerId?: string;
  providerName?: string;
  quality?: string;
  isLive: true;
}

export interface UseUniversalSearchOptions {
  query: string;
  enabled?: boolean;
  type?: 'all' | 'movie' | 'tv' | 'live';
  lang?: AppLanguage;
  limit?: number;
  prefer4k?: boolean;
  debounceMs?: number;
  retryNonce?: number;
}

export interface UseUniversalSearchResult {
  movies: CatalogMovie[];
  series: CatalogMovie[];
  live: UniversalLiveHit[];
  loading: boolean;
  loadingFast: boolean;
  loadingExternal: boolean;
  complete: boolean;
  degradedSources: string[];
  pendingSources: string[];
  error: string | null;
}

interface SearchCacheEntry {
  movies: CatalogMovie[];
  series: CatalogMovie[];
  live: UniversalLiveHit[];
  expiresAt: number;
}

interface UniversalSearchJsonPayload {
  ok?: boolean;
  complete?: boolean;
  cacheable?: boolean;
  degradedSources?: string[];
  pendingSources?: string[];
  movies?: CatalogMovie[];
  series?: CatalogMovie[];
  live?: UniversalLiveHit[];
}

const COMPLETE_CACHE_TTL_MS = 3 * 60 * 1000;
const COMPLETE_CACHE_MAX = 48;
const completeClientCache = new Map<string, SearchCacheEntry>();

function readCompleteCache(key: string): SearchCacheEntry | null {
  const hit = completeClientCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    completeClientCache.delete(key);
    return null;
  }
  return hit;
}

function writeCompleteCache(key: string, entry: Omit<SearchCacheEntry, 'expiresAt'>): void {
  if (completeClientCache.size >= COMPLETE_CACHE_MAX) {
    const oldest = completeClientCache.keys().next().value;
    if (oldest) completeClientCache.delete(oldest);
  }
  completeClientCache.set(key, {
    ...entry,
    expiresAt: Date.now() + COMPLETE_CACHE_TTL_MS,
  });
}

export function clearUniversalClientSearchCache(): void {
  completeClientCache.clear();
}

function mergeLiveHits(prev: UniversalLiveHit[], next: UniversalLiveHit[], limit: number): UniversalLiveHit[] {
  const byKey = new Map<string, UniversalLiveHit>();
  for (const item of [...prev, ...next]) {
    if (!item || !item.name || !item.streamUrl) continue;
    const key = `${item.id || item.name.toLowerCase()}|${item.streamUrl}`;
    if (!byKey.has(key)) byKey.set(key, item);
  }
  return Array.from(byKey.values()).slice(0, limit);
}

const EMPTY_LIVE: UniversalLiveHit[] = [];
const EMPTY_MOVIES: CatalogMovie[] = [];

export function useUniversalSearch(options: UseUniversalSearchOptions): UseUniversalSearchResult {
  const {
    query,
    enabled = true,
    type = 'all',
    lang = 'es',
    limit = 20,
    prefer4k = false,
    debounceMs = 170,
    retryNonce = 0,
  } = options;

  const cleanQuery = query.trim();
  const normalizedLang: 'es' | 'en' = lang === 'en' ? 'en' : 'es';

  const [movies, setMovies] = useState<CatalogMovie[]>(EMPTY_MOVIES);
  const [series, setSeries] = useState<CatalogMovie[]>(EMPTY_MOVIES);
  const [live, setLive] = useState<UniversalLiveHit[]>(EMPTY_LIVE);
  const [loadingFast, setLoadingFast] = useState(false);
  const [loadingExternal, setLoadingExternal] = useState(false);
  const [complete, setComplete] = useState(false);
  const [degradedSources, setDegradedSources] = useState<string[]>([]);
  const [pendingSources, setPendingSources] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const seqRef = useRef(0);

  useEffect(() => {
    const seq = ++seqRef.current;

    if (!enabled || cleanQuery.length < 2) {
      setMovies(EMPTY_MOVIES);
      setSeries(EMPTY_MOVIES);
      setLive(EMPTY_LIVE);
      setLoadingFast(false);
      setLoadingExternal(false);
      setComplete(false);
      setDegradedSources([]);
      setPendingSources([]);
      setError(null);
      return;
    }

    const cacheKey = `${type}|${normalizedLang}|${limit}|${prefer4k ? '4k' : 'std'}|${cleanQuery.toLowerCase()}`;
    if (retryNonce === 0) {
      const cached = readCompleteCache(cacheKey);
      if (cached) {
        setMovies(cached.movies);
        setSeries(cached.series);
        setLive(cached.live);
        setLoadingFast(false);
        setLoadingExternal(false);
        setComplete(true);
        setDegradedSources([]);
        setPendingSources([]);
        setError(null);
        return;
      }
    }

    setMovies(EMPTY_MOVIES);
    setSeries(EMPTY_MOVIES);
    setLive(EMPTY_LIVE);
    setLoadingFast(true);
    setLoadingExternal(true);
    setComplete(false);
    setDegradedSources([]);
    setPendingSources(['tmdb', 'authorized_vod', 'movidy', 'gnula']);
    setError(null);

    let activeEventSource: EventSource | null = null;
    const abortController = new AbortController();
    let settled = false;

    const closeStream = () => {
      if (activeEventSource) {
        activeEventSource.close();
        activeEventSource = null;
      }
    };

    const runTwoPhaseJsonFallback = async () => {
      const baseParams = new URLSearchParams({
        q: cleanQuery,
        type,
        lang: normalizedLang,
        limit: String(limit),
      });
      if (prefer4k) baseParams.set('sort', '4k');

      let fastMovies: CatalogMovie[] = [];
      let fastSeries: CatalogMovie[] = [];
      let fastLive: UniversalLiveHit[] = [];

      const fastPromise = fetch(`/api/v1/search/universal?${baseParams.toString()}&phase=fast`, {
        signal: abortController.signal,
      })
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as UniversalSearchJsonPayload;
        })
        .then((payload) => {
          if (!payload || seq !== seqRef.current || settled) return;
          fastMovies = Array.isArray(payload.movies) ? payload.movies : [];
          fastSeries = Array.isArray(payload.series) ? payload.series : [];
          fastLive = Array.isArray(payload.live) ? payload.live : [];
          setMovies((prev) =>
            fastMovies.length > 0 ? mergeAndRankUniversalItems(prev, fastMovies, cleanQuery, { limit }) : prev
          );
          setSeries((prev) =>
            fastSeries.length > 0 ? mergeAndRankUniversalItems(prev, fastSeries, cleanQuery, { limit }) : prev
          );
          setLive((prev) => (fastLive.length > 0 ? mergeLiveHits(prev, fastLive, limit) : prev));
          setLoadingFast(false);
        })
        .catch(() => {
          if (seq === seqRef.current) setLoadingFast(false);
        });

      const fullPromise = fetch(`/api/v1/search/universal?${baseParams.toString()}&phase=full`, {
        signal: abortController.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return (await res.json()) as UniversalSearchJsonPayload;
        })
        .then((payload) => {
          if (seq !== seqRef.current) return;
          settled = true;
          const nextMovies = mergeAndRankUniversalItems(
            fastMovies,
            Array.isArray(payload.movies) ? payload.movies : [],
            cleanQuery,
            { limit }
          );
          const nextSeries = mergeAndRankUniversalItems(
            fastSeries,
            Array.isArray(payload.series) ? payload.series : [],
            cleanQuery,
            { limit }
          );
          const nextLive = mergeLiveHits(
            fastLive,
            Array.isArray(payload.live) ? payload.live : [],
            limit
          );
          const isComplete = Boolean(payload.complete);
          const degraded = Array.isArray(payload.degradedSources) ? payload.degradedSources : [];

          setMovies(nextMovies);
          setSeries(nextSeries);
          setLive(nextLive);
          setLoadingFast(false);
          setLoadingExternal(false);
          setComplete(isComplete);
          setDegradedSources(degraded);
          setPendingSources([]);
          setError(null);

          if (isComplete && degraded.length === 0 && (nextMovies.length > 0 || nextSeries.length > 0 || nextLive.length > 0)) {
            writeCompleteCache(cacheKey, {
              movies: nextMovies,
              series: nextSeries,
              live: nextLive,
            });
          }
        })
        .catch((err: unknown) => {
          if (seq !== seqRef.current || abortController.signal.aborted) return;
          settled = true;
          setLoadingFast(false);
          setLoadingExternal(false);
          setComplete(false);
          setPendingSources([]);
          setError(err instanceof Error ? err.message : 'Search failed');
        });

      await Promise.allSettled([fastPromise, fullPromise]);
    };

    const timer = window.setTimeout(() => {
      if (seq !== seqRef.current) return;

      const params = new URLSearchParams({
        q: cleanQuery,
        type,
        lang: normalizedLang,
        limit: String(limit),
      });
      if (prefer4k) params.set('sort', '4k');

      if (typeof EventSource === 'undefined') {
        void runTwoPhaseJsonFallback();
        return;
      }

      let receivedAnyFrame = false;
      let receivedDone = false;
      let fallbackTriggered = false;
      let sseStallTimer: number | null = null;
      let latestMovies: CatalogMovie[] = [];
      let latestSeries: CatalogMovie[] = [];
      let latestLive: UniversalLiveHit[] = [];

      const clearSseStallTimer = () => {
        if (sseStallTimer !== null) {
          window.clearTimeout(sseStallTimer);
          sseStallTimer = null;
        }
      };

      try {
        const es = new EventSource(`/api/v1/search/universal/stream?${params.toString()}`);
        activeEventSource = es;

        sseStallTimer = window.setTimeout(() => {
          sseStallTimer = null;
          if (!receivedAnyFrame && !receivedDone && !fallbackTriggered && seq === seqRef.current) {
            fallbackTriggered = true;
            closeStream();
            void runTwoPhaseJsonFallback();
          }
        }, 550);

        es.addEventListener('batch', (event) => {
          receivedAnyFrame = true;
          clearSseStallTimer();
          if (seq !== seqRef.current) {
            closeStream();
            return;
          }
          try {
            const data = JSON.parse(String((event as MessageEvent).data || '{}')) as UniversalSearchJsonPayload;
            const incomingMovies = Array.isArray(data.movies) ? data.movies : [];
            const incomingSeries = Array.isArray(data.series) ? data.series : [];
            const incomingLive = Array.isArray(data.live) ? data.live : [];

            latestMovies = mergeAndRankUniversalItems(latestMovies, incomingMovies, cleanQuery, { limit });
            latestSeries = mergeAndRankUniversalItems(latestSeries, incomingSeries, cleanQuery, { limit });
            latestLive = mergeLiveHits(latestLive, incomingLive, limit);

            setMovies(latestMovies);
            setSeries(latestSeries);
            setLive(latestLive);
            setLoadingFast(false);
            if (Array.isArray(data.degradedSources)) setDegradedSources(data.degradedSources);
            if (Array.isArray(data.pendingSources)) setPendingSources(data.pendingSources);
          } catch {
            // Ignore malformed SSE frame and wait for next batch/done
          }
        });

        es.addEventListener('done', (event) => {
          receivedAnyFrame = true;
          receivedDone = true;
          clearSseStallTimer();
          settled = true;
          closeStream();
          if (seq !== seqRef.current) return;

          try {
            const data = JSON.parse(String((event as MessageEvent).data || '{}')) as UniversalSearchJsonPayload;
            const finalMovies = Array.isArray(data.movies)
              ? mergeAndRankUniversalItems(latestMovies, data.movies, cleanQuery, { limit })
              : latestMovies;
            const finalSeries = Array.isArray(data.series)
              ? mergeAndRankUniversalItems(latestSeries, data.series, cleanQuery, { limit })
              : latestSeries;
            const finalLive = Array.isArray(data.live)
              ? mergeLiveHits(latestLive, data.live, limit)
              : latestLive;
            const isComplete = Boolean(data.complete);
            const degraded = Array.isArray(data.degradedSources) ? data.degradedSources : [];

            setMovies(finalMovies);
            setSeries(finalSeries);
            setLive(finalLive);
            setLoadingFast(false);
            setLoadingExternal(false);
            setComplete(isComplete);
            setDegradedSources(degraded);
            setPendingSources([]);
            setError(null);

            if (
              isComplete &&
              degraded.length === 0 &&
              (finalMovies.length > 0 || finalSeries.length > 0 || finalLive.length > 0)
            ) {
              writeCompleteCache(cacheKey, {
                movies: finalMovies,
                series: finalSeries,
                live: finalLive,
              });
            }
          } catch {
            setLoadingFast(false);
            setLoadingExternal(false);
            setPendingSources([]);
          }
        });

        es.onerror = () => {
          clearSseStallTimer();
          closeStream();
          if (receivedDone || fallbackTriggered || seq !== seqRef.current) return;
          fallbackTriggered = true;
          void runTwoPhaseJsonFallback();
        };
      } catch {
        clearSseStallTimer();
        closeStream();
        void runTwoPhaseJsonFallback();
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      closeStream();
      abortController.abort();
    };
  }, [cleanQuery, enabled, type, normalizedLang, limit, prefer4k, debounceMs, retryNonce]);

  return {
    movies,
    series,
    live,
    loading: loadingFast || loadingExternal,
    loadingFast,
    loadingExternal,
    complete,
    degradedSources,
    pendingSources,
    error,
  };
}
