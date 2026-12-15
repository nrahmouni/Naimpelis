import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Clock, Film, Landmark, Loader2, Music2, Scale, Search, Sparkles, Tv, X } from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import type { MusicArtistRef, MusicRadioStation, MusicTrack } from '../../types/music';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { RiffanDiceIcon, RiffanFootballIcon } from '../ui/RiffanIcons';
import { SkeletonPosterGrid } from '../ui/DesignSystem';
import { mergeAndRankCatalogResults, normalizeSearchText } from '../../utils/catalogSearchRank';
import { useSuppressFloatingBubble } from '../../utils/useSuppressFloatingBubble';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useAppStore } from '../../store/useAppStore';
import {
  HALLMARK_GAMES,
  type AiSearchJobState,
  type SearchCategoryFilter,
} from './homeSearchTypes';
import { UniversalSearchAiCard } from './UniversalSearchAiCard';
import { UniversalSearchResultsList } from './UniversalSearchResultsList';

export type { SearchCategoryFilter };

interface UniversalHomeSearchProps {
  lang: AppLanguage;
  movies: CatalogMovie[];
  series: CatalogMovie[];
  tdtChannels: SpanishTdtChannel[];
  liveMatches?: SportsMatch[];
  suppressOverlay?: boolean;
  onOpenMovieDetails: (movie: CatalogMovie) => void;
  onOpenSeriesPage: (series: CatalogMovie) => void;
  onPlayChannel: (channel: SpanishTdtChannel) => void;
  onPlayMatch: (match: SportsMatch) => void;
  onSelectGame: (gameId: string) => void;
  onOpenMusicWorld?: () => void;
}

const RECENT_SEARCHES_KEY = 'riffantv_home_recent_searches_v1';
const REMOTE_SEARCH_CACHE_TTL_MS = 60_000;
const REMOTE_SEARCH_CACHE_MAX = 40;
const remoteSearchCache = new Map<
  string,
  {
    ts: number;
    movies: CatalogMovie[];
    series: CatalogMovie[];
    music: { tracks: MusicTrack[]; artists: MusicArtistRef[]; radios: MusicRadioStation[] };
  }
>();

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((q): q is string => typeof q === 'string' && q.trim().length >= 2).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export const UniversalHomeSearch: React.FC<UniversalHomeSearchProps> = ({
  lang,
  movies,
  series,
  tdtChannels,
  liveMatches = [],
  suppressOverlay = false,
  onOpenMovieDetails,
  onOpenSeriesPage,
  onPlayChannel,
  onPlayMatch,
  onSelectGame,
  onOpenMusicWorld,
}) => {
  const query = useAppStore((s) => s.homeSearchQuery);
  const setQuery = useAppStore((s) => s.setHomeSearchQuery);
  const activeCategory = useAppStore((s) => s.homeSearchCategory);
  const setActiveCategory = useAppStore((s) => s.setHomeSearchCategory);
  const overlayDismissed = useAppStore((s) => s.homeSearchOverlayDismissed);
  const setOverlayDismissed = useAppStore((s) => s.setHomeSearchOverlayDismissed);

  const [remoteMovies, setRemoteMovies] = useState<CatalogMovie[]>([]);
  const [remoteSeries, setRemoteSeries] = useState<CatalogMovie[]>([]);
  const [remoteMusic, setRemoteMusic] = useState<{
    tracks: MusicTrack[];
    artists: MusicArtistRef[];
    radios: MusicRadioStation[];
  }>({ tracks: [], artists: [], radios: [] });
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [searchFocusedOpen, setSearchFocusedOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(readRecentSearches);

  const [aiJob, setAiJob] = useState<AiSearchJobState>({
    status: 'idle',
    progressLabel: '',
    item: null,
  });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const prevOverlayOpenRef = useRef<boolean>(false);
  const lastAutoAiQueryRef = useRef<string>('');
  const aiPollRef = useRef<number | null>(null);

  const norm = normalizeSearchText;

  const cleanQuery = query.trim();
  const deferredCleanQuery = useDeferredValue(cleanQuery);
  const deferredNormQuery = norm(deferredCleanQuery);
  const deferredHasMinQuery = deferredCleanQuery.length >= 2;
  const hasMinQuery = cleanQuery.length >= 2;
  const isSearchActive = cleanQuery.length > 0;
  const showOverlay = (isSearchActive || searchFocusedOpen) && !suppressOverlay && !overlayDismissed;

  useSuppressFloatingBubble(showOverlay);

  useEffect(() => {
    const openHomeSearch = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== 'entry') return;
      event.preventDefault();
      setOverlayDismissed(false);
      setSearchFocusedOpen(true);
    };
    window.addEventListener('rtv:open-section-search', openHomeSearch);
    return () => window.removeEventListener('rtv:open-section-search', openHomeSearch);
  }, [setOverlayDismissed]);

  useEffect(() => {
    useAppStore.getState().setMobileSearchActive(showOverlay);
    return () => {
      useAppStore.getState().setMobileSearchActive(false);
    };
  }, [showOverlay]);

  const clearAiPoll = useCallback(() => {
    if (aiPollRef.current !== null) {
      window.clearInterval(aiPollRef.current);
      aiPollRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAiPoll(), [clearAiPoll]);

  const dismissSearchOverlay = useCallback(() => {
    clearAiPoll();
    overlayInputRef.current?.blur();
    inputRef.current?.blur();
    setSearchFocusedOpen(false);
    setQuery('');
    setActiveCategory('all');
    setOverlayDismissed(false);
    lastAutoAiQueryRef.current = '';
    setAiJob({ status: 'idle', progressLabel: '', item: null });
    useAppStore.getState().setMobileSearchActive(false);
  }, [clearAiPoll, setQuery, setActiveCategory, setOverlayDismissed]);

  const closeSearchOverlay = useCallback(() => {
    clearAiPoll();
    setSearchFocusedOpen(false);
    setQuery('');
    setActiveCategory('all');
    setOverlayDismissed(false);
    lastAutoAiQueryRef.current = '';
    setAiJob({ status: 'idle', progressLabel: '', item: null });
    useAppStore.getState().setMobileSearchActive(false);
  }, [clearAiPoll, setQuery, setActiveCategory, setOverlayDismissed]);

  const saveRecentSearch = useCallback((rawTerm: string) => {
    const cleaned = rawTerm.trim();
    if (cleaned.length < 2) return;
    setRecentSearches((prev) => {
      const next = [cleaned, ...prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const snapshotSearchOriginBeforeDirectPlay = useCallback(() => {
    const store = useAppStore.getState();
    saveRecentSearch(store.homeSearchQuery);
    store.setPlaybackReturnContext({
      world: store.activeWorld,
      cineTab: store.cineTab,
      cineSpecialPortal: store.cineSpecialPortal,
      futbolTab: store.futbolTab,
      homeSearchQuery: store.homeSearchQuery,
      homeSearchCategory: store.homeSearchCategory,
    });
    clearAiPoll();
  }, [clearAiPoll, saveRecentSearch]);

  useBackInterceptor(showOverlay, 'entry-universal-search', dismissSearchOverlay, {
    priority: 8,
    lockScroll: true,
  });

  useEffect(() => {
    const store = useAppStore.getState();
    const cameFromInlineBar =
      typeof document !== 'undefined' && document.activeElement === inputRef.current;
    const shouldAutoFocus =
      showOverlay &&
      !prevOverlayOpenRef.current &&
      !store.requestedMovieModal &&
      !store.requestedSeriesModal &&
      (cameFromInlineBar || searchFocusedOpen || cleanQuery.length <= 2);
    prevOverlayOpenRef.current = showOverlay;
    if (shouldAutoFocus) {
      const raf = window.requestAnimationFrame(() => {
        overlayInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [showOverlay, searchFocusedOpen, cleanQuery.length]);

  useEffect(() => {
    if (cleanQuery.length < 2) {
      setRemoteMovies((prev) => (prev.length === 0 ? prev : []));
      setRemoteSeries((prev) => (prev.length === 0 ? prev : []));
      setRemoteMusic((prev) =>
        prev.tracks.length === 0 && prev.artists.length === 0 && prev.radios.length === 0
          ? prev
          : { tracks: [], artists: [], radios: [] }
      );
      setLoadingRemote((prev) => (prev ? false : prev));
      return;
    }

    const cacheKey = `${lang === 'en' ? 'en' : 'es'}:${cleanQuery.toLowerCase()}`;
    const cachedHit = remoteSearchCache.get(cacheKey);
    if (cachedHit && Date.now() - cachedHit.ts < REMOTE_SEARCH_CACHE_TTL_MS) {
      setRemoteMovies(cachedHit.movies);
      setRemoteSeries(cachedHit.series);
      setRemoteMusic(cachedHit.music);
      setLoadingRemote(false);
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
      let pendingCatalog = 2;
      let fastMovies: CatalogMovie[] = [];
      let fastSeries: CatalogMovie[] = [];
      let nextMovies: CatalogMovie[] = [];
      let nextSeries: CatalogMovie[] = [];
      let nextMusic: {
        tracks: MusicTrack[];
        artists: MusicArtistRef[];
        radios: MusicRadioStation[];
      } = { tracks: [], artists: [], radios: [] };

      const commitMovies = () => {
        if (!active) return;
        const merged = nextMovies.length > 0 ? [...nextMovies, ...fastMovies] : fastMovies;
        if (merged.length > 0) setRemoteMovies(merged);
      };

      const commitSeries = () => {
        if (!active) return;
        const merged = nextSeries.length > 0 ? [...nextSeries, ...fastSeries] : fastSeries;
        if (merged.length > 0) setRemoteSeries(merged);
      };

      const doneCatalogOne = () => {
        pendingCatalog -= 1;
        if (active && pendingCatalog <= 0) {
          if (hardTimeoutId !== null) {
            window.clearTimeout(hardTimeoutId);
            hardTimeoutId = null;
          }
          const finalMovies = nextMovies.length > 0 ? [...nextMovies, ...fastMovies] : fastMovies;
          const finalSeries = nextSeries.length > 0 ? [...nextSeries, ...fastSeries] : fastSeries;
          setRemoteMovies(finalMovies);
          setRemoteSeries(finalSeries);
          setLoadingRemote(false);
          if (finalMovies.length > 0 || finalSeries.length > 0) {
            if (remoteSearchCache.size >= REMOTE_SEARCH_CACHE_MAX) {
              const oldestKey = remoteSearchCache.keys().next().value;
              if (oldestKey) remoteSearchCache.delete(oldestKey);
            }
            remoteSearchCache.set(cacheKey, {
              ts: Date.now(),
              movies: finalMovies,
              series: finalSeries,
              music: nextMusic,
            });
          }
        }
      };

      // Instant PG + Redis + warm index v1 local fast-lane (< 50ms) paints results immediately
      fetch(`/api/v1/catalog/search?q=${encodeURIComponent(cleanQuery)}&limit=12`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          let gotHits = false;
          if (Array.isArray(data.movies) && data.movies.length > 0) {
            fastMovies = data.movies.slice(0, 12).map((m: Record<string, unknown>, idx: number) => ({
              id: String(m.id || `pg-hm-${idx}`),
              tmdbId: typeof m.tmdbId === 'number' ? m.tmdbId : undefined,
              mediaType: 'movie',
              title: String(m.title || 'Sin título'),
              poster: String(m.posterUrl || ''),
              backdrop: String(m.backdropUrl || m.posterUrl || ''),
              year: m.year ? String(m.year) : '',
              rating: m.rating ? String(m.rating) : '',
              overview: String(m.overview || ''),
              languages: Array.isArray(m.languages) ? (m.languages as string[]) : ['ES'],
            }));
            commitMovies();
            gotHits = true;
          }
          if (Array.isArray(data.series) && data.series.length > 0) {
            fastSeries = data.series.slice(0, 12).map((s: Record<string, unknown>, idx: number) => ({
              id: String(s.id || `pg-hs-${idx}`),
              tmdbId: typeof s.tmdbId === 'number' ? s.tmdbId : undefined,
              mediaType: 'tv',
              title: String(s.title || 'Sin título'),
              poster: String(s.posterUrl || ''),
              backdrop: String(s.backdropUrl || s.posterUrl || ''),
              year: s.year ? String(s.year) : 'TV',
              rating: s.rating ? String(s.rating) : '',
              overview: String(s.overview || ''),
              languages: Array.isArray(s.languages) ? (s.languages as string[]) : ['ES'],
            }));
            commitSeries();
            gotHits = true;
          }
          if (gotHits) {
            setLoadingRemote(false);
          }
        })
        .catch(() => undefined);

      fetch(
        `/api/catalog/movies?provider=all&category=trending&page=1&query=${encodeURIComponent(cleanQuery)}`,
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
          nextMovies = list.slice(0, 16);
          commitMovies();
          if (nextMovies.length > 0) setLoadingRemote(false);
        })
        .catch(() => undefined)
        .finally(doneCatalogOne);

      fetch(
        `/api/catalog/series?provider=all&category=trending&page=1&lang=${lang === 'en' ? 'en' : 'es'}&query=${encodeURIComponent(cleanQuery)}`,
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
          nextSeries = list.slice(0, 16);
          commitSeries();
          if (nextSeries.length > 0) setLoadingRemote(false);
        })
        .catch(() => undefined)
        .finally(doneCatalogOne);

      // Non-blocking music enrichment: never blocks Movies/Series loading indicator or skeletons
      fetch(`/api/music/search?q=${encodeURIComponent(cleanQuery)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active) return;
          nextMusic = {
            tracks: Array.isArray(data?.tracks) ? data.tracks.slice(0, 10) : [],
            artists: Array.isArray(data?.artists) ? data.artists.slice(0, 8) : [],
            radios: Array.isArray(data?.radios) ? data.radios.slice(0, 6) : [],
          };
          setRemoteMusic(nextMusic);
        })
        .catch(() => undefined);
    }, 260);

    return () => {
      active = false;
      window.clearTimeout(timer);
      if (hardTimeoutId !== null) window.clearTimeout(hardTimeoutId);
      controller.abort();
    };
  }, [cleanQuery, lang]);

  const triggerAiWebSearch = useCallback(
    async (qToSearch: string) => {
      const q = qToSearch.trim();
      if (q.length < 2) return;
      clearAiPoll();

      const aiMediaType =
        activeCategory === 'movies' ? 'movie' : activeCategory === 'series' ? 'tv' : 'all';

      setAiJob({
        status: 'searching',
        progressLabel: pickLang(lang, {
          es: 'Analizando con IA y buscando en fuentes web...',
          ca: 'Analitzant amb IA i cercant a fonts web...',
          en: 'AI is analyzing query and searching web sources...',
        }),
        item: null,
      });

      try {
        const res = await fetch('/api/ai/request-movie', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q, mediaType: aiMediaType, lang }),
        });
        const data = await res.json();
        const job = data?.job;

        if (data?.success && job) {
          if (job.status === 'found' && job.item) {
            setAiJob({
              status: 'found',
              progressLabel: pickLang(lang, {
                es: '¡Encontrado y listo para ver!',
                ca: 'Trobat i llest per veure!',
                en: 'Found and ready to stream!',
              }),
              item: job.item,
            });
            return;
          }

          if (
            job.status === 'searching_ai' ||
            job.status === 'checking_catalog' ||
            job.status === 'verifying_sources'
          ) {
            setAiJob((prev) => ({
              ...prev,
              status: 'verifying',
              progressLabel:
                job.progressLabel ||
                pickLang(lang, {
                  es: 'Verificando servidores de streaming en vivo...',
                  ca: 'Verificant servidors de reproducció...',
                  en: 'Verifying active streaming servers...',
                }),
            }));

            const pollTimer = window.setInterval(async () => {
              try {
                const pollRes = await fetch(`/api/ai/request-movie/${job.jobId}`);
                const pollData = await pollRes.json();
                const updatedJob = pollData?.job;
                if (updatedJob?.status === 'found' && updatedJob.item) {
                  clearAiPoll();
                  setAiJob({
                    status: 'found',
                    progressLabel: pickLang(lang, {
                      es: '¡Encontrado con éxito!',
                      ca: 'Trobat amb èxit!',
                      en: 'Successfully found!',
                    }),
                    item: updatedJob.item,
                  });
                } else if (updatedJob?.status === 'not_found' || updatedJob?.status === 'error') {
                  clearAiPoll();
                  setAiJob({
                    status: 'not_found',
                    progressLabel: pickLang(lang, {
                      es: 'No se encontraron enlaces activos para esta búsqueda.',
                      ca: 'No shan trobat enllaços actius.',
                      en: 'No active streams found for this query.',
                    }),
                    item: null,
                  });
                }
              } catch {
                clearAiPoll();
              }
            }, 1500);
            aiPollRef.current = pollTimer;

            window.setTimeout(() => {
              if (aiPollRef.current === pollTimer) clearAiPoll();
            }, 20000);
            return;
          }
        }

        setAiJob({
          status: 'not_found',
          progressLabel: pickLang(lang, {
            es: 'No encontramos coincidencia directa en la web.',
            ca: 'No hem trobat coincidència directa a la web.',
            en: 'No direct web stream found.',
          }),
          item: null,
        });
      } catch {
        setAiJob({
          status: 'error',
          progressLabel: pickLang(lang, {
            es: 'Error de conexión con la IA de búsqueda.',
            ca: 'Error de connexió amb la IA de cerca.',
            en: 'Connection error with AI search.',
          }),
          item: null,
        });
      }
    },
    [lang, activeCategory, clearAiPoll]
  );

  const queryMatchesFields = useCallback((fields: string[], rawNormQ: string): boolean => {
    if (!rawNormQ || rawNormQ.length < 2) return false;
    const shortStopwords = new Set(['el', 'la', 'lo', 'un', 'de', 'al', 'en', 'se', 'es', 'the', 'of', 'in', 'to']);
    const normalizedFields = fields.map((f) => norm(f)).filter(Boolean);
    if (normalizedFields.length === 0) return false;

    if (rawNormQ.length < 3) {
      if (shortStopwords.has(rawNormQ)) {
        return normalizedFields.some((f) => f === rawNormQ || f.startsWith(`${rawNormQ} `));
      }
      return normalizedFields.some((f) => f.split(' ').some((w) => w.startsWith(rawNormQ)));
    }

    return normalizedFields.some((f) => f.includes(rawNormQ));
  }, [norm]);

  const matchedMovies = useMemo(() => {
    if (!deferredHasMinQuery || !deferredNormQuery) return [];
    return mergeAndRankCatalogResults(remoteMovies, movies, deferredCleanQuery, {
      limit: 12,
      minLocalScore: 60,
      expectedMediaType: 'movie',
    });
  }, [deferredHasMinQuery, deferredNormQuery, deferredCleanQuery, movies, remoteMovies]);

  const matchedSeries = useMemo(() => {
    if (!deferredHasMinQuery || !deferredNormQuery) return [];
    return mergeAndRankCatalogResults(remoteSeries, series, deferredCleanQuery, {
      limit: 12,
      minLocalScore: 60,
      expectedMediaType: 'tv',
    });
  }, [deferredHasMinQuery, deferredNormQuery, deferredCleanQuery, series, remoteSeries]);

  const matchedSports = useMemo(() => {
    if (!deferredHasMinQuery || !deferredNormQuery) return [];
    const isGeneralFootball = /\b(futbol|partido|partidos|deporte|deportes|champions|laliga|directo|live)\b/i.test(deferredNormQuery);
    return liveMatches
      .filter((m) => {
        if (isGeneralFootball) return true;
        return queryMatchesFields(
          [
            m.title,
            m.competition,
            m.matchMeta?.homeTeam || '',
            m.matchMeta?.awayTeam || '',
          ],
          deferredNormQuery
        );
      })
      .slice(0, 6);
  }, [deferredHasMinQuery, deferredNormQuery, liveMatches, queryMatchesFields]);

  const matchedTdt = useMemo(() => {
    if (!deferredHasMinQuery || !deferredNormQuery) return [];
    const isGeneralTv = /^(tv|tdt|canal|canales|tele|television|televisión)$/i.test(deferredNormQuery);
    return tdtChannels
      .filter((ch) => {
        if (isGeneralTv) return true;
        return queryMatchesFields([ch.name, ch.network || '', ch.shortMark || ''], deferredNormQuery);
      })
      .slice(0, 14);
  }, [deferredHasMinQuery, deferredNormQuery, tdtChannels, queryMatchesFields]);

  const matchedGames = useMemo(() => {
    if (!deferredHasMinQuery || !deferredNormQuery) return [];
    const isGeneralGame = /\b(juego|juegos|game|games|partida|sala)\b/i.test(deferredNormQuery);
    return HALLMARK_GAMES.filter((g) => {
      if (isGeneralGame) return true;
      return queryMatchesFields([g.title, ...g.matchKeywords], deferredNormQuery);
    });
  }, [deferredHasMinQuery, deferredNormQuery, queryMatchesFields]);

  const matchedMusicCount =
    remoteMusic.tracks.length + remoteMusic.artists.length + remoteMusic.radios.length;

  const totalHits =
    matchedMusicCount +
    matchedMovies.length +
    matchedSeries.length +
    matchedSports.length +
    matchedTdt.length +
    matchedGames.length;

  const visibleCategoryHits = useMemo(() => {
    if (activeCategory === 'music') return matchedMusicCount;
    if (activeCategory === 'movies') return matchedMovies.length;
    if (activeCategory === 'series') return matchedSeries.length;
    if (activeCategory === 'sports') return matchedSports.length;
    if (activeCategory === 'tv') return matchedTdt.length;
    if (activeCategory === 'games') return matchedGames.length;
    return totalHits;
  }, [
    activeCategory,
    matchedMusicCount,
    matchedMovies.length,
    matchedSeries.length,
    matchedSports.length,
    matchedTdt.length,
    matchedGames.length,
    totalHits,
  ]);

  const looksLikeNaturalLanguage = useMemo(() => {
    if (cleanQuery.length > 36) return true;
    const nlPatterns = [
      /\b(esa peli|ese capitulo|donde sale|como se llama|de miedo|de risa)\b/i,
      /\b(algo de|quiero ver|recomienda|recomiendame|parecida a|similar a)\b/i,
    ];
    return nlPatterns.some((rgx) => rgx.test(cleanQuery));
  }, [cleanQuery]);

  useEffect(() => {
    if (
      !showOverlay ||
      cleanQuery.length < 3 ||
      loadingRemote ||
      aiJob.status !== 'idle' ||
      matchedSports.length > 0 ||
      matchedTdt.length > 0 ||
      matchedGames.length > 0
    ) {
      return;
    }
    const shouldAutoSearchAi =
      totalHits === 0 ||
      (looksLikeNaturalLanguage && matchedMovies.length === 0 && matchedSeries.length === 0);
    if (!shouldAutoSearchAi) return;
    const normalizedKey = norm(cleanQuery);
    if (lastAutoAiQueryRef.current === normalizedKey) return;

    const timer = window.setTimeout(() => {
      lastAutoAiQueryRef.current = normalizedKey;
      void triggerAiWebSearch(cleanQuery);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [
    showOverlay,
    cleanQuery,
    norm,
    loadingRemote,
    aiJob.status,
    totalHits,
    looksLikeNaturalLanguage,
    matchedMovies.length,
    matchedSeries.length,
    matchedSports.length,
    matchedTdt.length,
    matchedGames.length,
    triggerAiWebSearch,
  ]);

  const categories: { id: SearchCategoryFilter; label: string; count?: number; icon: React.ReactNode }[] = [
    {
      id: 'all',
      label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All' }),
      count: totalHits,
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      id: 'music',
      label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }),
      count: matchedMusicCount,
      icon: <Music2 className="w-3.5 h-3.5" />,
    },
    {
      id: 'movies',
      label: pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' }),
      count: matchedMovies.length,
      icon: <Film className="w-3.5 h-3.5" />,
    },
    {
      id: 'series',
      label: pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' }),
      count: matchedSeries.length,
      icon: <Tv className="w-3.5 h-3.5" />,
    },
    {
      id: 'sports',
      label: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }),
      count: matchedSports.length,
      icon: <RiffanFootballIcon size={14} animate="hover" />,
    },
    {
      id: 'tv',
      label: pickLang(lang, { es: 'TV en Vivo', ca: 'TV en Directe', en: 'Live TV' }),
      count: matchedTdt.length,
      icon: <Tv className="w-3.5 h-3.5" />,
    },
    {
      id: 'games',
      label: pickLang(lang, { es: 'Juegos', ca: 'Jocs', en: 'Games' }),
      count: matchedGames.length,
      icon: <RiffanDiceIcon size={14} animate="hover" />,
    },
  ];

  return (
    <div className="w-full space-y-3">
      {/* Large Tactile Smart Search Bar */}
      <div className="relative group">
        <div className="relative flex items-center min-h-[52px] sm:min-h-[56px] w-full px-3.5 sm:px-4 rounded-2xl bg-[#10121C] hover:bg-[#131624] focus-within:bg-[#151828] border border-white/[0.09] focus-within:border-[#9146FF] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_28px_rgba(0,0,0,0.42)] transition-all duration-200">
          <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-[#9146FF]/18 border border-[#9146FF]/30 text-[#A78BFA] mr-3 shrink-0">
            <Search className="w-4 h-4" />
          </div>

          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                setOverlayDismissed(false);
                setSearchFocusedOpen(true);
              } else if (cleanQuery.length > 0 && overlayDismissed) {
                setOverlayDismissed(false);
              }
            }}
            onChange={(e) => {
              clearAiPoll();
              setOverlayDismissed(false);
              setQuery(e.target.value);
              if (aiJob.status !== 'idle') {
                setAiJob({ status: 'idle', progressLabel: '', item: null });
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                dismissSearchOverlay();
              } else if (e.key === 'Enter' && cleanQuery.length >= 2) {
                e.preventDefault();
                if (aiJob.status === 'found' && aiJob.item) {
                  const chosen = aiJob.item;
                  if (chosen.mediaType === 'tv') onOpenSeriesPage(chosen);
                  else onOpenMovieDetails(chosen);
                } else if (aiJob.status === 'idle' && (totalHits === 0 || looksLikeNaturalLanguage)) {
                  lastAutoAiQueryRef.current = norm(cleanQuery);
                  void triggerAiWebSearch(cleanQuery);
                }
              }
            }}
            placeholder={pickLang(lang, {
              es: 'Buscar películas, series, música, canales...',
              ca: 'Cercar pel·lícules, sèries, música, canals...',
              en: 'Search movies, series, music, channels...',
            })}
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] font-medium text-white placeholder:text-zinc-500 focus:outline-none"
          />

          {cleanQuery ? (
            <div className="flex items-center gap-1.5 ml-2 shrink-0">
              {loadingRemote && <Loader2 className="w-4 h-4 text-[#9146FF] animate-spin shrink-0" />}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  closeSearchOverlay();
                  inputRef.current?.focus();
                }}
                className="w-8 h-8 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                aria-label={pickLang(lang, { es: 'Borrar búsqueda', ca: 'Esborrar cerca', en: 'Clear search' })}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <span
              className="ml-2 shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#9146FF]/14 border border-[#9146FF]/28 text-[10px] font-bold tracking-wide text-[#A78BFA] pointer-events-none select-none"
              aria-hidden="true"
            >
              <Sparkles className="w-3 h-3" />
              <span>{lang === 'en' ? 'AI' : 'IA'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Immersive Search Results Window Overlay */}
      <AnimatePresence>
        {showOverlay && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-[#000000]/96 backdrop-blur-2xl flex flex-col px-3.5 sm:px-8 md:px-10 pb-8 overflow-y-auto"
          >
            <div className="max-w-6xl mx-auto w-full space-y-3 sm:space-y-4">
              {/* Compact Sticky Header-Takeover Bar: [ <- ] [ Search ... X ] */}
              <div
                data-testid="mobile-search-takeover"
                role="search"
                className="sticky top-0 z-20 -mx-3.5 sm:-mx-8 md:-mx-10 px-2 sm:px-8 md:px-10 py-2 sm:py-4 bg-[#000000]/98 backdrop-blur-2xl border-b border-white/[0.08] pt-safe"
              >
                <div className="flex items-center gap-1.5 sm:gap-3">
                <button
                  type="button"
                  data-testid="mobile-search-back"
                  onClick={() => {
                    triggerHaptic('light');
                    dismissSearchOverlay();
                  }}
                  aria-label={pickLang(lang, {
                    es: 'Salir de búsqueda',
                    ca: 'Sortir de la cerca',
                    en: 'Exit search',
                  })}
                  className="min-w-11 min-h-11 w-11 h-11 rounded-xl hover:bg-white/[0.08] text-zinc-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95"
                >
                  <ArrowLeft className="w-5 h-5 pointer-events-none" aria-hidden="true" />
                </button>

                <div className="relative flex-1 min-w-0 flex items-center h-10 sm:min-h-[52px] px-3 sm:px-4 rounded-xl sm:rounded-2xl bg-[#13131A] border border-white/[0.12] focus-within:border-[#A78BFA]/70 transition-colors">
                  <Search className="w-4 h-4 text-zinc-400 mr-2 shrink-0 pointer-events-none" aria-hidden="true" />
                  <input
                    ref={overlayInputRef}
                    type="search"
                    autoFocus
                    value={query}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        dismissSearchOverlay();
                      }
                    }}
                    onChange={(e) => {
                      clearAiPoll();
                      setQuery(e.target.value);
                      if (aiJob.status !== 'idle') {
                        setAiJob({ status: 'idle', progressLabel: '', item: null });
                      }
                    }}
                    placeholder={pickLang(lang, {
                      es: 'Buscar películas, series, música, deportes, canales...',
                      ca: 'Cercar pel·lícules, sèries, música, esports, canals...',
                      en: 'Search movies, series, music, sports, channels...',
                    })}
                    className="flex-1 min-w-0 h-full bg-transparent text-base font-medium text-white placeholder:text-[#9CA3B5] !outline-none focus:!outline-none focus-visible:!outline-none"
                  />
                  <span className="sr-only" aria-live="polite" aria-atomic="true">
                    {hasMinQuery && !loadingRemote
                      ? pickLang(lang, {
                          es: `${totalHits} resultados para ${cleanQuery}`,
                          ca: `${totalHits} resultats per a ${cleanQuery}`,
                          en: `${totalHits} results for ${cleanQuery}`,
                        })
                      : ''}
                  </span>
                  {loadingRemote && (
                    <Loader2 className="w-4 h-4 text-[#9146FF] animate-spin shrink-0 mx-1.5" />
                  )}
                  {query.length > 0 && (
                    <button
                      type="button"
                      data-testid="mobile-search-clear"
                      onClick={() => {
                        triggerHaptic('light');
                        setQuery('');
                        setSearchFocusedOpen(true);
                        setAiJob({ status: 'idle', progressLabel: '', item: null });
                        overlayInputRef.current?.focus();
                      }}
                      aria-label={pickLang(lang, {
                        es: 'Limpiar texto',
                        ca: 'Netejar text',
                        en: 'Clear text',
                      })}
                      className="min-w-10 min-h-10 w-10 h-10 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                </div>
              </div>

              {!hasMinQuery ? (
                <div className="space-y-4">
                  {recentSearches.length > 0 && (
                    <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#A78BFA]" />
                          <span>
                            {pickLang(lang, {
                              es: 'Búsquedas recientes',
                              ca: 'Cerques recents',
                              en: 'Recent searches',
                            })}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={clearRecentSearches}
                          className="text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
                        >
                          {pickLang(lang, { es: 'Borrar', ca: 'Esborrar', en: 'Clear' })}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {recentSearches.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setQuery(term);
                            }}
                            className="min-h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-[#9146FF]/25 border border-white/[0.09] hover:border-[#9146FF]/55 text-xs font-semibold text-zinc-100 cursor-pointer transition-colors"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="py-8 px-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] text-center space-y-3">
                    <p className="text-sm font-semibold text-zinc-200">
                      {pickLang(lang, {
                        es: 'Escribe al menos 2 letras o prueba una búsqueda rápida',
                        ca: 'Escriu almenys 2 lletres o prova una cerca ràpida',
                        en: 'Type at least 2 characters or try a quick search',
                      })}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {[
                        { label: 'Música', q: 'Bad Bunny' },
                        { label: 'Fútbol hoy', q: 'futbol' },
                        { label: 'TV en vivo', q: 'tv' },
                        { label: 'Juegos', q: 'juegos' },
                      ].map((sug) => (
                        <button
                          key={sug.q}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setQuery(sug.q);
                          }}
                          className="min-h-9 px-3.5 rounded-xl bg-[#9146FF]/15 hover:bg-[#9146FF]/30 border border-[#9146FF]/35 text-xs font-semibold text-white cursor-pointer transition-colors"
                        >
                          {sug.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Filter Tabs */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {categories.map((cat) => {
                      const isActive = activeCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setActiveCategory(cat.id);
                          }}
                          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all border ${
                            isActive
                              ? 'bg-[#9146FF] text-white border-[#9146FF] shadow-[0_4px_20px_rgba(145,70,255,0.4)]'
                              : 'bg-white/[0.04] hover:bg-white/[0.09] text-zinc-300 border-white/[0.08] hover:text-white'
                          }`}
                        >
                          {cat.icon}
                          <span>{cat.label}</span>
                          {cat.count !== undefined && cat.count > 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums leading-none ${
                                isActive ? 'bg-black/40 text-white' : 'bg-white/10 text-zinc-300'
                              }`}
                            >
                              {cat.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Loading Status Banner & Skeletons */}
                  {loadingRemote && (
                    <div className="space-y-4">
                      <div className="px-4 py-2.5 rounded-2xl bg-[#9146FF]/12 border border-[#9146FF]/30 flex items-center gap-2.5 text-xs font-semibold text-white">
                        <Loader2 className="w-4 h-4 text-[#A78BFA] animate-spin shrink-0" />
                        <span>
                          {pickLang(lang, {
                            es: `Buscando «${cleanQuery}» en todo el catálogo...`,
                            ca: `Cercant «${cleanQuery}» a tot el catàleg...`,
                            en: `Searching "${cleanQuery}" across full catalog...`,
                          })}
                        </span>
                      </div>
                      {visibleCategoryHits === 0 && <SkeletonPosterGrid count={8} />}
                    </div>
                  )}

                  {/* Contextual AI Suggestion Card (only when finished loading or genuinely NL / requested) */}
                  {((!loadingRemote && totalHits === 0) || looksLikeNaturalLanguage || aiJob.status !== 'idle') && (
                    <UniversalSearchAiCard
                      lang={lang}
                      cleanQuery={cleanQuery}
                      aiJob={aiJob}
                      onTriggerAiSearch={(q) => void triggerAiWebSearch(q)}
                      onSelectFoundItem={(chosen) => {
                        if (chosen.mediaType === 'tv') onOpenSeriesPage(chosen);
                        else onOpenMovieDetails(chosen);
                      }}
                    />
                  )}

                  {!loadingRemote && visibleCategoryHits === 0 && totalHits > 0 && (
                    <div className="py-6 px-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-center space-y-3">
                      <p className="text-sm font-semibold text-zinc-200">
                        {pickLang(lang, {
                          es: `Sin coincidencias en esta pestaña, pero encontramos ${totalHits} resultados en el catálogo.`,
                          ca: `Sense coincidències en aquesta pestanya, però hem trobat ${totalHits} resultats al catàleg.`,
                          en: `No hits in this tab, but ${totalHits} results exist across the catalog.`,
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setActiveCategory('all');
                        }}
                        className="min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-xs font-extrabold text-black cursor-pointer"
                      >
                        {pickLang(lang, {
                          es: `Ver todos (${totalHits})`,
                          ca: `Veure tots (${totalHits})`,
                          en: `View all (${totalHits})`,
                        })}
                      </button>
                    </div>
                  )}

                  {!loadingRemote && totalHits === 0 && aiJob.status === 'idle' && (
                    <div className="py-6 px-4 rounded-2xl bg-white/[0.03] border border-white/[0.07] text-center space-y-3">
                      <p className="text-sm font-semibold text-zinc-200">
                        {pickLang(lang, {
                          es: `No hay resultados directos en el catálogo para "${cleanQuery}"`,
                          ca: `Sense resultats directes al catàleg per "${cleanQuery}"`,
                          en: `No direct catalog matches for "${cleanQuery}"`,
                        })}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {pickLang(lang, {
                          es: 'Toca "Buscar con IA" arriba o accede directamente a nuestras secciones activas:',
                          ca: 'Toca "Cercar amb IA" a dalt o accedeix directament a les seccions actives:',
                          en: 'Tap "Search with AI" above or jump directly to live content:',
                        })}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        {(() => {
                          const dial54 = tdtChannels.find((c) => c.id === 'mplus-laliga' || c.dial === 54);
                          if (!dial54) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('success');
                                snapshotSearchOriginBeforeDirectPlay();
                                onPlayChannel(dial54);
                              }}
                              className="min-h-10 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 cursor-pointer"
                            >
                              Movistar LaLiga TV · DIAL 54
                            </button>
                          );
                        })()}
                        {[
                          { label: 'LaLiga', q: 'LaLiga' },
                          { label: 'Champions', q: 'Champions' },
                          { label: 'TV en vivo', q: 'tv' },
                        ].map((chip) => (
                          <button
                            key={chip.q}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setQuery(chip.q);
                            }}
                            className="min-h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-100 cursor-pointer"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(() => {
                    const qNorm = norm(cleanQuery);
                    const matchesElection =
                      qNorm.includes('29n') ||
                      qNorm.includes('eleccion') ||
                      qNorm.includes('escrutinio') ||
                      qNorm.includes('pactometro') ||
                      qNorm.includes('pacto') ||
                      qNorm.includes('sumar') ||
                      qNorm.includes('gobierno') ||
                      qNorm.includes('congreso') ||
                      qNorm.includes('dhondt');
                    if (!matchesElection) return null;
                    return (
                      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#1A0C15] to-[#0D1320] border border-rose-500/35 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
                            <Landmark className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              Especial 29N · Escrutinio, Mapa de España y Sumar Gobierno
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              laSexta, Antena 3, La 1, 24h y calculadora interactiva de mayorías (176)
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('medium');
                              const store = useAppStore.getState();
                              store.setEleccionesTab('pactometro');
                              store.setActiveWorld('elecciones29n');
                              dismissSearchOverlay();
                            }}
                            className="min-h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>Sumar Gobierno</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('medium');
                              const store = useAppStore.getState();
                              store.setEleccionesTab('escrutinio');
                              store.setActiveWorld('elecciones29n');
                              dismissSearchOverlay();
                            }}
                            className="min-h-9 px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Abrir Escrutinio
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  <UniversalSearchResultsList
                    lang={lang}
                    cleanQuery={cleanQuery}
                    activeCategory={activeCategory}
                    matchedMusic={remoteMusic}
                    matchedSports={matchedSports}
                    matchedTdt={matchedTdt}
                    matchedGames={matchedGames}
                    matchedMovies={matchedMovies}
                    matchedSeries={matchedSeries}
                    onDismissSearch={dismissSearchOverlay}
                    onBeforeDirectPlay={snapshotSearchOriginBeforeDirectPlay}
                    onOpenMusicWorld={onOpenMusicWorld}
                    onPlayMatch={onPlayMatch}
                    onPlayChannel={onPlayChannel}
                    onSelectGame={onSelectGame}
                    onOpenMovieDetails={(m) => {
                      saveRecentSearch(cleanQuery);
                      onOpenMovieDetails(m);
                    }}
                    onOpenSeriesPage={(s) => {
                      saveRecentSearch(cleanQuery);
                      onOpenSeriesPage(s);
                    }}
                  />
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
