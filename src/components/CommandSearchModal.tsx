import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, CornerDownLeft, Film, Loader2, Search, Sparkles, Trophy, Tv, Wand2, X } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SpanishTdtChannel } from '../types';
import type { ProviderLiveItem, ProviderMovieItem, ProviderSeriesItem } from '../types/providers';
import { pickLang } from '../utils/i18n';
import { useGlobalEscape } from '../utils/useGlobalEscape';
import { useBackInterceptor } from '../lib/backInterceptor';
import { useAppStore } from '../store/useAppStore';
import { mergeAndRankCatalogResults, compactSearchText, normalizeSearchText } from '../utils/catalogSearchRank';
import { BottomSheet, StandardInput } from './ui/DesignSystem';
import { PosterImage } from './ui/PosterImage';
import { ChannelLogoBadge } from './ui/ChannelLogoBadge';

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang?: AppLanguage;
  movies: CatalogMovie[];
  series: CatalogMovie[];
  tdtChannels: SpanishTdtChannel[];
  onSelectCatalogItem: (item: CatalogMovie) => void;
  onSelectChannel?: (ch: SpanishTdtChannel) => void;
  onSearchWithAi?: (query: string, mediaType?: 'all' | 'movie' | 'tv') => void;
}

const RECENT_SEARCHES_KEY = 'naimcine_recent_searches_v1';

type FlatSearchAction =
  | { kind: 'movie' | 'series'; key: string; label: string; item: CatalogMovie }
  | { kind: 'channel'; key: string; label: string; channel: SpanishTdtChannel };

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  isOpen,
  onClose,
  lang = 'es',
  movies,
  series,
  tdtChannels,
  onSelectCatalogItem,
  onSelectChannel,
  onSearchWithAi,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
    } catch {
      return [];
    }
  });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useGlobalEscape(onClose, isOpen);
  useBackInterceptor(isOpen, 'command-search-modal', onClose, { priority: 10 });

  useEffect(() => {
    useAppStore.getState().setMobileSearchActive(isOpen);
    return () => {
      useAppStore.getState().setMobileSearchActive(false);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const recordQuery = (q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    const next = [clean, ...recentQueries.filter((r) => r !== clean)].slice(0, 6);
    setRecentQueries(next);
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const [remoteMovies, setRemoteMovies] = useState<CatalogMovie[]>([]);
  const [remoteSeries, setRemoteSeries] = useState<CatalogMovie[]>([]);
  const [providerHits, setProviderHits] = useState<{
    live: ProviderLiveItem[];
    movies: ProviderMovieItem[];
    series: ProviderSeriesItem[];
  }>({ live: [], movies: [], series: [] });
  const [loadingRemote, setLoadingRemote] = useState(false);

  useEffect(() => {
    const clean = query.trim();
    if (!isOpen || clean.length < 2 || /^https?:\/\//i.test(clean)) {
      setRemoteMovies((prev) => (prev.length === 0 ? prev : []));
      setRemoteSeries((prev) => (prev.length === 0 ? prev : []));
      setProviderHits((prev) =>
        prev.live.length === 0 && prev.movies.length === 0 && prev.series.length === 0
          ? prev
          : { live: [], movies: [], series: [] }
      );
      setLoadingRemote((prev) => (prev ? false : prev));
      return;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingRemote(true);
    let hardTimeoutId: number | null = null;

    const timer = window.setTimeout(() => {
      hardTimeoutId = window.setTimeout(() => {
        if (active) {
          controller.abort();
          setLoadingRemote(false);
        }
      }, 10_500);

      let pendingPrimary = 2;
      let fastMovies: CatalogMovie[] = [];
      let fastSeries: CatalogMovie[] = [];
      let primaryMovies: CatalogMovie[] = [];
      let primarySeries: CatalogMovie[] = [];

      const syncMovies = () => {
        if (!active) return;
        const merged = primaryMovies.length > 0 ? [...primaryMovies, ...fastMovies] : fastMovies;
        if (merged.length > 0) {
          setRemoteMovies(merged);
        }
      };

      const syncSeries = () => {
        if (!active) return;
        const merged = primarySeries.length > 0 ? [...primarySeries, ...fastSeries] : fastSeries;
        if (merged.length > 0) {
          setRemoteSeries(merged);
        }
      };

      const donePrimary = () => {
        pendingPrimary -= 1;
        if (active && pendingPrimary <= 0) {
          if (hardTimeoutId !== null) {
            window.clearTimeout(hardTimeoutId);
            hardTimeoutId = null;
          }
          if (primaryMovies.length === 0 && fastMovies.length === 0) setRemoteMovies([]);
          if (primarySeries.length === 0 && fastSeries.length === 0) setRemoteSeries([]);
          setLoadingRemote(false);
        }
      };

      // Instant PG + Redis + warm index v1 fast-lane (< 50ms)
      fetch(`/api/v1/catalog/search?q=${encodeURIComponent(clean)}&limit=12`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          let gotFastHits = false;
          if (Array.isArray(data.movies) && data.movies.length > 0) {
            fastMovies = data.movies.slice(0, 12).map((m: Record<string, unknown>, idx: number) => ({
              id: String(m.id || `pg-m-${idx}`),
              tmdbId: typeof m.tmdbId === 'number' ? m.tmdbId : undefined,
              mediaType: 'movie' as const,
              title: String(m.title || 'Sin título'),
              poster: String(m.posterUrl || ''),
              backdrop: String(m.backdropUrl || m.posterUrl || ''),
              year: m.year ? String(m.year) : '',
              rating: m.rating ? String(m.rating) : '',
              overview: String(m.overview || ''),
              languages: Array.isArray(m.languages) ? (m.languages as string[]) : ['ES'],
            }));
            syncMovies();
            gotFastHits = true;
          }
          if (Array.isArray(data.series) && data.series.length > 0) {
            fastSeries = data.series.slice(0, 12).map((s: Record<string, unknown>, idx: number) => ({
              id: String(s.id || `pg-s-${idx}`),
              tmdbId: typeof s.tmdbId === 'number' ? s.tmdbId : undefined,
              mediaType: 'tv' as const,
              title: String(s.title || 'Sin título'),
              poster: String(s.posterUrl || ''),
              backdrop: String(s.backdropUrl || s.posterUrl || ''),
              year: s.year ? String(s.year) : 'TV',
              rating: s.rating ? String(s.rating) : '',
              overview: String(s.overview || ''),
              languages: Array.isArray(s.languages) ? (s.languages as string[]) : ['ES'],
            }));
            syncSeries();
            gotFastHits = true;
          }
          if (gotFastHits) {
            setLoadingRemote(false);
          }
        })
        .catch(() => undefined);

      fetch(
        `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(clean)}`,
        { signal: controller.signal }
      )
        .then((r) => (r.ok ? r.json() : { movies: [] }))
        .then((data) => {
          if (!active) return;
          const list = Array.isArray(data?.movies)
            ? data.movies
            : Array.isArray(data?.items)
            ? data.items
            : [];
          primaryMovies = list.slice(0, 14);
          syncMovies();
          if (primaryMovies.length > 0) setLoadingRemote(false);
        })
        .catch(() => undefined)
        .finally(donePrimary);

      fetch(
        `/api/catalog/series?provider=all&category=trending&page=1&lang=${lang === 'en' ? 'en' : 'es'}&query=${encodeURIComponent(clean)}`,
        { signal: controller.signal }
      )
        .then((r) => (r.ok ? r.json() : { series: [] }))
        .then((data) => {
          if (!active) return;
          const list = Array.isArray(data?.series)
            ? data.series
            : Array.isArray(data?.items)
            ? data.items
            : [];
          primarySeries = list.slice(0, 14);
          syncSeries();
          if (primarySeries.length > 0) setLoadingRemote(false);
        })
        .catch(() => undefined)
        .finally(donePrimary);

      fetch(`/api/providers/search?q=${encodeURIComponent(clean)}&limit=10`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active) return;
          setProviderHits({
            live: Array.isArray(data?.live) ? data.live.slice(0, 8) : [],
            movies: Array.isArray(data?.movies) ? data.movies.slice(0, 8) : [],
            series: Array.isArray(data?.series) ? data.series.slice(0, 8) : [],
          });
        })
        .catch(() => undefined);
    }, 260);

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
      controller.abort();
    };
  }, [isOpen, query, lang]);

  const normText = normalizeSearchText;
  const normCompact = compactSearchText;

  const normQuery = normText(query);
  const compactQuery = normCompact(query);

  const matchedMovies = useMemo(() => {
    if (!normQuery) return movies.slice(0, 6);
    const providerExtras: CatalogMovie[] = providerHits.movies.map((pm) => ({
      id: `provider-vod-${pm.id}`,
      mediaType: 'movie',
      title: pm.name,
      year: pm.year || 'HD',
      rating: '',
      overview: pm.categoryName || pm.providerName,
      poster: pm.poster || '',
      backdrop: pm.poster || '',
      bingetrixUrl: pm.playbackUrl,
      languages: ['ES'],
      platform: pm.providerName,
    }));
    return mergeAndRankCatalogResults([...remoteMovies, ...providerExtras], movies, query, {
      limit: 12,
      minLocalScore: 40,
      expectedMediaType: 'movie',
    });
  }, [movies, remoteMovies, providerHits.movies, normQuery, query]);

  const matchedSeries = useMemo(() => {
    if (!normQuery) return series.slice(0, 6);
    const providerExtras: CatalogMovie[] = providerHits.series.map((ps) => ({
      id: `provider-series-${ps.id}`,
      mediaType: 'tv',
      title: ps.name,
      year: ps.year || 'HD',
      rating: '',
      overview: ps.plot || ps.categoryName || ps.providerName,
      poster: ps.poster || '',
      backdrop: ps.poster || '',
      languages: ['ES'],
      platform: ps.providerName,
    }));
    return mergeAndRankCatalogResults([...remoteSeries, ...providerExtras], series, query, {
      limit: 12,
      minLocalScore: 40,
      expectedMediaType: 'tv',
    });
  }, [series, remoteSeries, providerHits.series, normQuery, query]);

  const matchedChannels = useMemo(() => {
    if (!normQuery) return tdtChannels.slice(0, 4);
    const base = tdtChannels
      .filter((c) => {
        const hay = `${c.name} ${c.network} ${c.shortMark}`;
        return (
          normText(hay).includes(normQuery) ||
          (compactQuery.length >= 2 && normCompact(hay).includes(compactQuery))
        );
      })
      .slice(0, 6);
    if (providerHits.live.length === 0) return base;
    const seen = new Set(base.map((c) => normText(c.name)));
    const extras: SpanishTdtChannel[] = [];
    for (const item of providerHits.live) {
      const k = normText(item.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      extras.push({
        id: item.id,
        dial: 0,
        name: item.name,
        category: 'entretenimiento',
        network: item.providerName,
        quality: 'HD',
        description: item.categoryName,
        shortMark: item.name.slice(0, 3).toUpperCase(),
        brandTone: '#8B5CF6',
        logoUrl: item.logo || undefined,
        channels: [
          {
            id: `${item.id}-hls`,
            label: `${item.providerName} · ${item.categoryName}`,
            lang: 'ES',
            sourceUrl: item.playbackUrl,
            resolverType: 'tdt_hls',
          },
        ],
      });
    }
    return [...base, ...extras].slice(0, 10);
  }, [tdtChannels, providerHits.live, normQuery, compactQuery]);

  const flatActions = useMemo<FlatSearchAction[]>(() => {
    const list: FlatSearchAction[] = [];
    for (const m of matchedMovies) {
      list.push({ kind: 'movie', key: `m-${m.id}`, label: m.title, item: m });
    }
    for (const s of matchedSeries) {
      list.push({ kind: 'series', key: `s-${s.id}`, label: s.title, item: s });
    }
    if (onSelectChannel) {
      for (const ch of matchedChannels) {
        list.push({ kind: 'channel', key: `c-${ch.id}`, label: ch.name, channel: ch });
      }
    }
    return list;
  }, [matchedMovies, matchedSeries, matchedChannels, onSelectChannel]);

  useEffect(() => {
    setActiveIndex(0);
  }, [normQuery]);

  const executeAction = (action: FlatSearchAction) => {
    recordQuery(query || action.label);
    if (action.kind === 'channel') {
      onSelectChannel?.(action.channel);
    } else {
      onSelectCatalogItem(action.item);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (flatActions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatActions.length) % flatActions.length);
    } else if (e.key === 'Enter') {
      const target = flatActions[activeIndex];
      if (target) {
        e.preventDefault();
        executeAction(target);
      }
    }
  };

  let runningIdx = 0;

  const searchResultsBody = (
    <>
      {!normQuery && (
          <div className="rtv-query-history flex flex-wrap items-center gap-1.5">
            {recentQueries.length > 0 ? (
              <>
                <span className="text-xs font-medium text-[var(--text-secondary)] mr-1">
                  {pickLang(lang, { es: 'Recientes:', ca: 'Recents:', en: 'Recent:' })}
                </span>
                {recentQueries.map((rq) => (
                  <button
                    key={rq}
                    type="button"
                    onClick={() => setQuery(rq)}
                    className="min-h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 cursor-pointer transition-colors"
                  >
                    {rq}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setRecentQueries([]);
                    try {
                      localStorage.removeItem(RECENT_SEARCHES_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                  className="min-h-9 px-2.5 rounded-full text-xs font-medium text-zinc-400 hover:text-white cursor-pointer transition-colors"
                >
                  {pickLang(lang, { es: 'Borrar', ca: 'Esborrar', en: 'Clear' })}
                </button>
              </>
            ) : (
              <>
                <span className="text-xs font-medium text-[var(--text-secondary)] mr-1">
                  {pickLang(lang, { es: 'Sugerencias:', ca: 'Suggeriments:', en: 'Suggestions:' })}
                </span>
                {['Champions', 'La 1', 'Estrenos'].map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setQuery(sug)}
                    className="min-h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.11] text-xs font-medium text-zinc-200 cursor-pointer transition-colors"
                  >
                    {sug}
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {loadingRemote && (
          <div className="space-y-2.5">
            <div className="px-4 py-2 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center gap-2 text-xs text-zinc-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
              <span>
                {pickLang(lang, {
                  es: 'Buscando en todo el catálogo...',
                  ca: 'Cercant a tot el catàleg...',
                  en: 'Searching full catalog...',
                })}
              </span>
            </div>
            {flatActions.length === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] skeleton-shimmer"
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {!loadingRemote && flatActions.length === 0 ? (
          <div className="py-8 text-center space-y-3 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] px-4">
            <Sparkles className="w-6 h-6 text-zinc-300 mx-auto" />
            <p className="text-sm font-semibold text-white">
              {pickLang(lang, {
                es: query.trim().length >= 2
                  ? `No encontramos «${query.trim()}»`
                  : 'Sin coincidencias rápidas',
                ca: query.trim().length >= 2
                  ? `No hem trobat «${query.trim()}»`
                  : 'Sense coincidències ràpides',
                en: query.trim().length >= 2
                  ? `No results for "${query.trim()}"`
                  : 'No quick matches',
              })}
            </p>
            {onSearchWithAi && query.trim().length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const cleanQ = query.trim();
                  recordQuery(cleanQ);
                  onClose();
                  onSearchWithAi(cleanQ, 'all');
                }}
                className="min-h-11 px-5 rounded-full rtv-cta-primary text-xs font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
              >
                <Wand2 className="w-4 h-4 shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: `Buscar «${query.trim()}»`,
                    ca: `Cercar «${query.trim()}»`,
                    en: `Find "${query.trim()}"`,
                  })}
                </span>
              </button>
            )}
          </div>
        ) : flatActions.length > 0 ? (
          <div className="space-y-4">
            {matchedMovies.length > 0 && (
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-[#B48EFF]" />
                  <span>
                    {pickLang(lang, {
                      es: `Películas (${matchedMovies.length})`,
                      ca: `Pel·lícules (${matchedMovies.length})`,
                      en: `Movies (${matchedMovies.length})`,
                    })}
                  </span>
                </h4>
                <div className="rtv-query-grid grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchedMovies.map((item) => {
                    const idx = runningIdx++;
                    const isFocused = idx === activeIndex;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || item.title);
                          onSelectCatalogItem(item);
                          onClose();
                        }}
                        className={`p-2 rounded-xl flex items-center gap-3.5 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09]'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="w-14 shrink-0 rounded-lg overflow-hidden shadow-md">
                          <PosterImage
                            src={item.poster || '/icon.svg'}
                            alt={item.title}
                            fallbackTitle={item.title}
                            aspect="poster"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-semibold text-white leading-snug line-clamp-2">{item.title}</div>
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {item.year} {item.rating ? `· ★ ${item.rating}` : ''}
                          </div>
                        </div>
                        {isFocused && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-white shrink-0 mr-1" />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            )}

            {matchedSeries.length > 0 && (
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Tv className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>
                    {pickLang(lang, {
                      es: `Series (${matchedSeries.length})`,
                      ca: `Sèries (${matchedSeries.length})`,
                      en: `Series (${matchedSeries.length})`,
                    })}
                  </span>
                </h4>
                <div className="rtv-query-grid grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchedSeries.map((item) => {
                    const idx = runningIdx++;
                    const isFocused = idx === activeIndex;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || item.title);
                          onSelectCatalogItem(item);
                          onClose();
                        }}
                        className={`p-2 rounded-xl flex items-center gap-3.5 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09]'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="w-14 shrink-0 rounded-lg overflow-hidden shadow-md">
                          <PosterImage
                            src={item.poster || '/icon.svg'}
                            alt={item.title}
                            fallbackTitle={item.title}
                            aspect="poster"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-semibold text-white leading-snug line-clamp-2">{item.title}</div>
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {pickLang(lang, { es: 'Serie', ca: 'Sèrie', en: 'Series' })}{' '}
                            {item.year ? `· ${item.year}` : ''}
                          </div>
                        </div>
                        {isFocused && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-white shrink-0 mr-1" />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            )}

            {matchedChannels.length > 0 && onSelectChannel && (
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {pickLang(lang, {
                      es: `En directo (${matchedChannels.length})`,
                      ca: `En directe (${matchedChannels.length})`,
                      en: `Live (${matchedChannels.length})`,
                    })}
                  </span>
                </h4>
                <div className="rtv-query-grid grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchedChannels.map((ch) => {
                    const idx = runningIdx++;
                    const isFocused = idx === activeIndex;
                    return (
                      <motion.button
                        key={ch.id}
                        type="button"
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || ch.name);
                          onSelectChannel(ch);
                          onClose();
                        }}
                        className={`min-h-14 p-2.5 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09]'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <ChannelLogoBadge channel={ch} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white leading-snug truncate">{ch.name}</div>
                          <div className="text-xs text-emerald-400 font-medium">
                            {pickLang(lang, {
                              es: 'En directo',
                              ca: 'En directe',
                              en: 'Live',
                            })}
                          </div>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </section>
            )}
            {onSearchWithAi && query.trim().length >= 2 && !loadingRemote && (
              <div className="pt-1">
                <div className="p-3.5 rounded-lg bg-white/[0.03] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      {pickLang(lang, {
                        es: '¿No encuentras el título?',
                        ca: 'No trobes el títol?',
                        en: 'Cannot find the title?',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const cleanQ = query.trim();
                      recordQuery(cleanQ);
                      onClose();
                      onSearchWithAi(cleanQ, 'all');
                    }}
                    className="min-h-11 px-4 rounded-lg rtv-cta-primary text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
                  >
                    <Wand2 className="w-4 h-4 shrink-0" />
                    <span>
                      {pickLang(lang, {
                        es: 'Buscar título',
                        ca: 'Cercar títol',
                        en: 'Find title',
                      })}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
    </>
  );

  if (isMobileViewport) {
    if (!isOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={pickLang(lang, { es: 'Búsqueda global', ca: 'Cerca global', en: 'Global search' })}
        onKeyDown={handleKeyDown}
        className="rtv-command-search fixed inset-0 z-[220] bg-[#000000] flex flex-col pt-safe"
      >
        <div
          data-testid="mobile-search-takeover"
          role="search"
          className="sticky top-0 z-20 w-full h-14 px-2 bg-[#000000]/98 backdrop-blur-xl border-b border-white/[0.08] flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            data-testid="mobile-search-back"
            onClick={() => {
              inputRef.current?.blur();
              onClose();
            }}
            aria-label={pickLang(lang, {
              es: 'Salir de búsqueda',
              ca: 'Sortir de la cerca',
              en: 'Exit search',
            })}
            className="min-w-11 min-h-11 w-11 h-11 rounded-xl hover:bg-white/[0.08] flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer active:scale-95 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5 pointer-events-none" aria-hidden="true" />
          </button>

          <div className="relative flex-1 min-w-0 h-10 rounded-xl bg-[#13131A] border border-white/[0.12] focus-within:border-[#A78BFA]/80 focus-within:ring-2 focus-within:ring-[#A78BFA]/35 flex items-center transition-colors">
            <Search className="w-4 h-4 text-zinc-400 ml-3 mr-2 shrink-0 pointer-events-none" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={pickLang(lang, {
                es: 'Título, género o canal...',
                ca: 'Títol, gènere o canal...',
                en: 'Title, genre or channel...',
              })}
              className="flex-1 min-w-0 h-full bg-transparent text-base text-white placeholder:text-[#9CA3B5] !outline-none focus:!outline-none focus-visible:!outline-none pr-1"
            />
            {query.length > 0 && (
              <button
                type="button"
                data-testid="mobile-search-clear"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label={pickLang(lang, {
                  es: 'Limpiar texto',
                  ca: 'Netejar text',
                  en: 'Clear text',
                })}
                className="min-w-10 min-h-10 w-10 h-10 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-4 pb-8">
          {searchResultsBody}
        </div>
      </div>
    );
  }

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      lang={lang}
      title={pickLang(lang, {
        es: 'Buscar',
        ca: 'Cercar',
        en: 'Search',
      })}
      subtitle={pickLang(lang, {
        es: 'Películas, series y directos',
        ca: 'Pel·lícules, sèries i directes',
        en: 'Movies, series & live TV',
      })}
      icon={<Search className="w-5 h-5" />}
      maxWidth="sm:max-w-2xl"
    >
      <div onKeyDown={handleKeyDown} className="space-y-4">
        <StandardInput
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={pickLang(lang, {
            es: 'Título, género o canal...',
            ca: 'Títol, gènere o canal...',
            en: 'Title, genre or channel...',
          })}
          icon={<Search className="w-4 h-4" />}
          rightElement={
            query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="min-h-11 min-w-11 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label={pickLang(lang, {
                  es: 'Limpiar búsqueda',
                  ca: 'Netejar cerca',
                  en: 'Clear search',
                })}
              >
                <X className="w-4 h-4" />
              </button>
            ) : undefined
          }
        />

        {searchResultsBody}
      </div>
    </BottomSheet>
  );
};
