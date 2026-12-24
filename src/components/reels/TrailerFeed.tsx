import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './trailerFeed.css';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  Film,
  Heart,
  Info,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Share2,
  ThumbsDown,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { getTheatricalReleaseState } from '../../utils/theatricalRelease';
import { safeFetchJson } from '../../utils/safeFetchJson';
import { shareDedicatedLink } from '../../utils/shareDedicatedLink';
import { normalizeAndValidateVideoSource } from '../../utils/videoPlaybackStateMachine';
import { TrailerVideo, type TrailerVideoHandle } from './TrailerVideo';
import {
  applyReelDislike,
  applyReelLike,
  loadReelsTasteProfile,
  markReelSeen,
  saveReelsTasteProfile,
} from './reelsTasteStore';
import type { MovieReelItem, ReelsTasteProfile } from './reelsTypes';
import { fetchClientFallbackTrailersPage } from './trailerFeedFallback';

type FeedCategory = 'trending' | 'upcoming' | 'action' | 'thriller' | 'scifi' | 'comedy' | 'animation';
type FeedMediaFilter = 'all' | 'movie' | 'tv';

interface TrailerApiItem {
  id: string;
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  year?: string;
  rating?: string;
  overview?: string;
  poster?: string;
  backdrop?: string;
  genres?: string[];
  videoId: string;
  backupVideoIds?: string[];
}

interface TrailerFeedEntry {
  movie: CatalogMovie;
  videoId: string;
  backupVideoIds: string[];
}

interface TrailerFeedResponse {
  success?: boolean;
  items?: TrailerApiItem[];
  hasMore?: boolean;
  page?: number;
}

type Props = {
  lang: AppLanguage;
  movies: CatalogMovie[];
  series?: CatalogMovie[];
  watchlist: CatalogMovie[];
  suspended: boolean;
  onPlay: (movie: CatalogMovie) => void;
  onDetails: (movie: CatalogMovie) => void;
  onSave: (movie: CatalogMovie) => void;
};

const CATEGORIES: ReadonlyArray<{
  id: FeedCategory;
  label: { es: string; ca: string; en: string };
}> = [
  { id: 'trending', label: { es: 'Para ti', ca: 'Per a tu', en: 'For you' } },
  { id: 'upcoming', label: { es: 'Estrenos', ca: 'Estrenes', en: 'Upcoming' } },
  { id: 'action', label: { es: 'Acción', ca: 'Acció', en: 'Action' } },
  { id: 'thriller', label: { es: 'Suspense', ca: 'Suspens', en: 'Thriller' } },
  { id: 'scifi', label: { es: 'Sci-Fi', ca: 'Sci-Fi', en: 'Sci-Fi' } },
  { id: 'comedy', label: { es: 'Comedia', ca: 'Comèdia', en: 'Comedy' } },
  { id: 'animation', label: { es: 'Animación', ca: 'Animació', en: 'Animation' } },
];

const MEDIA_FILTERS: ReadonlyArray<{
  id: FeedMediaFilter;
  label: { es: string; ca: string; en: string };
}> = [
  { id: 'all', label: { es: 'Todo', ca: 'Tot', en: 'All' } },
  { id: 'movie', label: { es: 'Pelis', ca: 'Pel·lis', en: 'Movies' } },
  { id: 'tv', label: { es: 'Series', ca: 'Sèries', en: 'Series' } },
];

const idOf = (m: CatalogMovie): string => {
  const mt = m.mediaType === 'tv' ? 'tv' : 'movie';
  return m.tmdbId ? `${mt}-${m.tmdbId}` : String(m.id);
};

const asReel = (m: CatalogMovie): MovieReelItem => ({
  id: idOf(m),
  title: m.title,
  genres: m.genres || [],
  mediaType: m.mediaType === 'tv' ? 'tv' : 'movie',
  clips: [],
  defaultClipIndex: 0,
  hostComment: { hook: '', whyForYou: '' },
});

function toEntry(item: TrailerApiItem): TrailerFeedEntry | null {
  const primary = normalizeAndValidateVideoSource(item.videoId, 'youtube');
  if (!primary.valid || !primary.normalizedUrl) return null;
  const backups = (Array.isArray(item.backupVideoIds) ? item.backupVideoIds : [])
    .map((k) => normalizeAndValidateVideoSource(k, 'youtube'))
    .filter((v) => v.valid && v.normalizedUrl && v.normalizedUrl !== primary.normalizedUrl)
    .map((v) => v.normalizedUrl);
  const movie: CatalogMovie = {
    id: item.id || `${item.mediaType}-${item.tmdbId}`,
    tmdbId: item.tmdbId,
    mediaType: item.mediaType,
    title: item.title,
    originalTitle: item.originalTitle,
    year: item.year || '',
    rating: item.rating || '',
    overview: item.overview || '',
    poster: item.poster || '',
    backdrop: item.backdrop || item.poster || '',
    genres: Array.isArray(item.genres) ? item.genres : [],
    languages: ['ES'],
  };
  return {
    movie,
    videoId: primary.normalizedUrl,
    backupVideoIds: backups,
  };
}

export function TrailerFeed({
  lang,
  movies,
  series = [],
  watchlist,
  suspended,
  onPlay,
  onDetails,
  onSave,
}: Props) {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });

  const [taste, setTaste] = useState<ReelsTasteProfile>(() => loadReelsTasteProfile(watchlist));
  const [category, setCategory] = useState<FeedCategory>('trending');
  const [mediaFilter, setMediaFilter] = useState<FeedMediaFilter>('all');
  const [feed, setFeed] = useState<TrailerFeedEntry[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Default muted=true so YouTube iframes autoplay immediately on mobile & desktop browsers.
  // One tap on "Activar sonido" unmutes the entire session cleanly.
  const [muted, setMuted] = useState(true);
  const [notice, setNotice] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [heartBurstKey, setHeartBurstKey] = useState<string | null>(null);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);

  const videoRef = useRef<TrailerVideoHandle>(null);
  const scrollportRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const settleTimerRef = useRef<number | undefined>(undefined);
  const burstTimerRef = useRef<number | undefined>(undefined);
  const lastTapRef = useRef<number>(0);
  const tasteRef = useRef(taste);
  tasteRef.current = taste;
  const activeIndexRef = useRef(index);
  activeIndexRef.current = index;
  const feedLenRef = useRef(feed.length);
  feedLenRef.current = feed.length;
  const loadingRef = useRef(false);

  const watchlistIds = useMemo(
    () =>
      new Set(
        watchlist.map((m) => String(m.tmdbId || m.id))
      ),
    [watchlist]
  );

  // Build quick fallback movie pool lookup in case a saved item carries local metadata.
  const moviesRef = useRef(movies);
  moviesRef.current = movies;
  const seriesRef = useRef(series);
  seriesRef.current = series;
  const fallbackPoolByTmdb = useMemo(() => {
    const map = new Map<number, CatalogMovie>();
    for (const m of movies) {
      if (Number(m.tmdbId) > 0) map.set(Number(m.tmdbId), m);
    }
    for (const s of series) {
      if (Number(s.tmdbId) > 0 && !map.has(Number(s.tmdbId))) map.set(Number(s.tmdbId), s);
    }
    return map;
  }, [movies, series]);
  const fallbackPoolRef = useRef(fallbackPoolByTmdb);
  fallbackPoolRef.current = fallbackPoolByTmdb;

  useEffect(() => {
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(''), 2000);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
      window.clearTimeout(settleTimerRef.current);
      window.clearTimeout(burstTimerRef.current);
    };
  }, []);

  const current = feed[index] ?? null;

  useEffect(() => {
    if (!current) return;
    const started = Date.now();
    return () => {
      const nextTaste = markReelSeen(tasteRef.current, asReel(current.movie), Date.now() - started);
      tasteRef.current = nextTaste;
    };
  }, [current]);

  const fetchTrailersPage = useCallback(
    async (opts: {
      targetPage: number;
      targetCategory: FeedCategory;
      targetMedia: FeedMediaFilter;
      replace: boolean;
    }) => {
      if (loadingRef.current && !opts.replace) return;
      requestRef.current?.abort();
      const ctrl = new AbortController();
      requestRef.current = ctrl;
      loadingRef.current = true;
      setLoading(true);
      if (opts.replace) setError(false);

      try {
        const effectiveCategory =
          opts.targetCategory === 'upcoming' && opts.targetMedia === 'tv'
            ? 'trending'
            : opts.targetCategory;
        const url =
          `/api/catalog/trailers-feed?category=${encodeURIComponent(effectiveCategory)}` +
          `&mediaType=${encodeURIComponent(opts.targetMedia)}` +
          `&page=${opts.targetPage}` +
          `&lang=${encodeURIComponent(lang)}`;
        const { ok, data } = await safeFetchJson<TrailerFeedResponse>(url, {
          signal: ctrl.signal,
          retries: 1,
          timeoutMs: 12000,
        });
        if (ctrl.signal.aborted) return;

        const profile = tasteRef.current;
        const mapped: TrailerFeedEntry[] = [];
        let nextHasMore = Boolean(data?.hasMore);

        if (ok && data?.success && Array.isArray(data.items) && data.items.length > 0) {
          const poolMap = fallbackPoolRef.current;
          for (const raw of data.items) {
            const entry = toEntry(raw);
            if (!entry) continue;
            const poolItem = raw.tmdbId ? poolMap.get(raw.tmdbId) : undefined;
            if (poolItem?.genres?.length && !entry.movie.genres?.length) {
              entry.movie.genres = poolItem.genres;
            }
            if (profile.dislikedIds.includes(idOf(entry.movie))) continue;
            mapped.push(entry);
          }
        }

        // Resilient fallback when backend feed returns empty (e.g. missing TMDB key or cold catalog)
        if (mapped.length === 0) {
          const fallbackRes = await fetchClientFallbackTrailersPage({
            movies: moviesRef.current,
            series: seriesRef.current,
            category: effectiveCategory,
            mediaFilter: opts.targetMedia,
            page: opts.targetPage,
            lang,
            signal: ctrl.signal,
          });
          if (ctrl.signal.aborted) return;
          nextHasMore = fallbackRes.hasMore;
          for (const item of fallbackRes.items) {
            if (profile.dislikedIds.includes(idOf(item.movie))) continue;
            mapped.push({
              movie: item.movie,
              videoId: item.videoId,
              backupVideoIds: item.backupVideoIds,
            });
          }
        }

        if (mapped.length === 0 && !ok && opts.replace) {
          setError(true);
          return;
        }

        // Light personalization inside the returned batch without starving fresh trailers.
        const scored = [...mapped].sort((a, b) => {
          const scoreOf = (e: TrailerFeedEntry) =>
            (e.movie.genres || []).reduce(
              (acc, g) => acc + (profile.likedGenres[g] || 0) - (profile.dislikedGenres[g] || 0),
              0
            ) - (profile.seenIds.includes(idOf(e.movie)) ? 3 : 0);
          return scoreOf(b) - scoreOf(a);
        });

        setHasMore(nextHasMore);
        setPage(opts.targetPage + 1);
        setError(false);

        if (opts.replace) {
          setFeed(scored);
          setIndex(0);
          activeIndexRef.current = 0;
          setExpandedId(null);
          if (scrollportRef.current) {
            scrollportRef.current.scrollTop = 0;
          }
        } else if (scored.length > 0) {
          setFeed((prev) => {
            const seen = new Set(prev.map((p) => idOf(p.movie)));
            const fresh = scored.filter((item) => !seen.has(idOf(item.movie)));
            return fresh.length > 0 ? [...prev, ...fresh] : prev;
          });
        }
      } catch {
        if (!ctrl.signal.aborted && opts.replace) {
          setError(true);
        }
      } finally {
        if (requestRef.current === ctrl) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [lang]
  );

  // Initial load & filter change
  useEffect(() => {
    void fetchTrailersPage({
      targetPage: 1,
      targetCategory: category,
      targetMedia: mediaFilter,
      replace: true,
    });
  }, [category, mediaFilter, fetchTrailersPage]);

  // Infinite prefetch when nearing the end of loaded trailers
  useEffect(() => {
    if (suspended || !visible || !hasMore || loading || error) return;
    if (feed.length === 0) return;
    if (feed.length - index <= 4) {
      void fetchTrailersPage({
        targetPage: page,
        targetCategory: category,
        targetMedia: mediaFilter,
        replace: false,
      });
    }
  }, [index, feed.length, hasMore, loading, error, page, category, mediaFilter, suspended, visible, fetchTrailersPage]);

  const goToIndex = useCallback((targetRaw: number) => {
    const len = feedLenRef.current;
    if (len <= 0) return;
    const target = Math.max(0, Math.min(len - 1, targetRaw));
    const el = scrollportRef.current;
    if (target !== activeIndexRef.current) {
      activeIndexRef.current = target;
      setIndex(target);
      setExpandedId(null);
    }
    if (el && el.clientHeight > 0) {
      const reduce =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top: target * el.clientHeight, behavior: reduce ? 'auto' : 'smooth' });
      } else {
        el.scrollTop = target * el.clientHeight;
      }
    }
  }, []);

  const step = useCallback(
    (delta: number) => {
      goToIndex(activeIndexRef.current + delta);
    },
    [goToIndex]
  );

  // Update active trailer only once the user genuinely moves onto the next/previous card
  // (never kill the playing YouTube iframe on 1px touch jitter!).
  const handleScroll = useCallback(() => {
    const el = scrollportRef.current;
    if (!el || !el.clientHeight || !feedLenRef.current) return;
    const ratio = el.scrollTop / el.clientHeight;
    if (Math.abs(ratio - activeIndexRef.current) > 0.55) {
      const nextIdx = Math.max(0, Math.min(feedLenRef.current - 1, Math.round(ratio)));
      if (nextIdx !== activeIndexRef.current) {
        activeIndexRef.current = nextIdx;
        setIndex(nextIdx);
        setExpandedId(null);
      }
    }
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      if (!el.clientHeight || !feedLenRef.current) return;
      const settled = Math.max(
        0,
        Math.min(feedLenRef.current - 1, Math.round(el.scrollTop / el.clientHeight))
      );
      if (settled !== activeIndexRef.current) {
        activeIndexRef.current = settled;
        setIndex(settled);
        setExpandedId(null);
      }
    }, 120);
  }, []);

  // Keep scroll position snapped on viewport resize / orientation change
  useEffect(() => {
    const el = scrollportRef.current;
    if (!el) return;
    let prevH = el.clientHeight;
    const onResize = () => {
      if (el.clientHeight === prevH) return;
      prevH = el.clientHeight;
      el.scrollTop = activeIndexRef.current * prevH;
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
    ro?.observe(el);
    window.addEventListener('resize', onResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [Boolean(current)]);

  const handleToggleMute = useCallback(() => {
    triggerHaptic('light');
    if (videoRef.current) {
      videoRef.current.toggleMute();
    } else {
      setMuted((m) => !m);
    }
  }, []);

  const handleToggleAutoAdvance = useCallback(() => {
    triggerHaptic('light');
    const nextAuto = !tasteRef.current.autoAdvance;
    const updated = { ...tasteRef.current, autoAdvance: nextAuto };
    saveReelsTasteProfile(updated);
    tasteRef.current = updated;
    setTaste(updated);
    setNotice(
      nextAuto
        ? t('Auto-avance activado', 'Auto-avanç activat', 'Auto-advance on')
        : t('Auto-avance pausado', 'Auto-avanç pausat', 'Auto-advance off')
    );
  }, [lang]);

  const handleVote = useCallback(
    (entry: TrailerFeedEntry, positive: boolean, forceLike = false) => {
      const reel = asReel(entry.movie);
      const id = idOf(entry.movie);
      const alreadyLiked = tasteRef.current.likedIds.includes(id);
      if (positive) {
        const nextLike = forceLike ? true : !alreadyLiked;
        const updated = applyReelLike(tasteRef.current, reel, nextLike);
        tasteRef.current = updated;
        setTaste(updated);
        triggerHaptic('medium');
        setNotice(
          nextLike
            ? t('Me gusta guardado', 'M’agrada desat', 'Liked')
            : t('Me gusta retirado', 'M’agrada retirat', 'Like removed')
        );
        if (nextLike) {
          setHeartBurstKey(`${id}-${Date.now()}`);
          window.clearTimeout(burstTimerRef.current);
          burstTimerRef.current = window.setTimeout(() => setHeartBurstKey(null), 680);
        }
      } else {
        const updated = applyReelDislike(tasteRef.current, reel);
        tasteRef.current = updated;
        setTaste(updated);
        triggerHaptic('light');
        setNotice(t('Verás menos de este estilo', 'Veuràs menys d’aquest estil', 'Less like this'));
        step(1);
      }
    },
    [lang, step]
  );

  const handleStageDoubleTap = (entry: TrailerFeedEntry) => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      handleVote(entry, true, true);
    }
    lastTapRef.current = now;
  };

  const handleShare = (entry: TrailerFeedEntry) => {
    triggerHaptic('light');
    if (!entry.movie.tmdbId) return;
    void shareDedicatedLink({
      target:
        entry.movie.mediaType === 'tv'
          ? { kind: 'series', tmdbId: entry.movie.tmdbId, title: entry.movie.title }
          : { kind: 'movie', tmdbId: entry.movie.tmdbId, title: entry.movie.title },
      title: `RiffanTV · ${entry.movie.title}`,
    });
  };

  const handleHandoff = (action: (m: CatalogMovie) => void) => {
    if (!current) return;
    videoRef.current?.stop();
    action(current.movie);
  };

  const handleRefresh = () => {
    triggerHaptic('light');
    void fetchTrailersPage({
      targetPage: 1,
      targetCategory: category,
      targetMedia: mediaFilter,
      replace: true,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'IFRAME' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      e.stopPropagation();
      step(1);
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      e.stopPropagation();
      step(-1);
    } else if (e.key === 'm' || e.key === 'M') {
      handleToggleMute();
    }
  };

  return (
    <section
      className="rtv-reels-shell"
      aria-label={t('Tráilers', 'Tràilers', 'Trailers')}
      onKeyDown={handleKeyDown}
    >
      {/* Compact single-row filter header */}
      <header className="rtv-reels-topbar">
        <div className="rtv-reels-cats" role="tablist" aria-label={t('Categorías', 'Categories', 'Categories')}>
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? 'is-active' : ''}
                onClick={() => {
                  triggerHaptic('light');
                  setCategory(cat.id);
                }}
              >
                {pickLang(lang, cat.label)}
              </button>
            );
          })}
        </div>

        <div className="rtv-reels-media-switch" aria-label={t('Tipo de contenido', 'Tipus de contingut', 'Content type')}>
          {MEDIA_FILTERS.map((mf) => (
            <button
              key={mf.id}
              type="button"
              className={mediaFilter === mf.id ? 'is-active' : ''}
              onClick={() => {
                triggerHaptic('light');
                setMediaFilter(mf.id);
              }}
            >
              {pickLang(lang, mf.label)}
            </button>
          ))}
        </div>
      </header>

      {/* Main vertical snap viewport */}
      {!current ? (
        <div className="rtv-reels-empty" role="status">
          {loading ? (
            <>
              <Loader2 size={32} className="animate-spin text-[#c4b5fd]" />
              <h2>{t('Cargando tráilers…', 'Carregant tràilers…', 'Loading trailers…')}</h2>
              <p>{t('Preparando avances oficiales en alta definición.', 'Preparant tràilers oficials en alta definició.', 'Preparing official HD trailers.')}</p>
            </>
          ) : (
            <>
              <Film size={36} className="text-zinc-500" />
              <h2>
                {error
                  ? t('No pudimos cargar los tráilers', 'No hem pogut carregar els tràilers', 'Could not load trailers')
                  : t('No hay tráilers en esta categoría', 'No hi ha tràilers en aquesta categoria', 'No trailers in this category')}
              </h2>
              <p>
                {error
                  ? t('Comprueba la conexión e inténtalo de nuevo.', 'Comprova la connexió i torna-ho a provar.', 'Check your connection and try again.')
                  : t('Prueba otra categoría o actualiza el feed.', 'Prova una altra categoria o actualitza el feed.', 'Try another category or refresh.')}
              </p>
              <button type="button" onClick={handleRefresh}>
                <RefreshCw size={16} />
                {t('Reintentar', 'Reintentar', 'Retry')}
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="rtv-reels-body">
          <div
            ref={scrollportRef}
            onScroll={handleScroll}
            tabIndex={0}
            className="rtv-reels-scrollport"
            aria-label={t('Desliza verticalmente para cambiar de tráiler', 'Llisca verticalment per canviar de tràiler', 'Scroll vertically to switch trailer')}
          >
            {feed.map((entry, position) => {
              const keyId = idOf(entry.movie);
              const active = position === index;
              const isNear = Math.abs(position - index) <= 2;
              if (!isNear) {
                return <article key={keyId} className="rtv-reels-card rtv-reels-placeholder" aria-hidden="true" />;
              }

              const isTv = entry.movie.mediaType === 'tv';
              const liked = taste.likedIds.includes(keyId);
              const saved = watchlistIds.has(String(entry.movie.tmdbId || entry.movie.id));
              const theatrical = !isTv ? getTheatricalReleaseState(entry.movie, lang)?.isTheatricalOnly : false;
              const artUrl = entry.movie.backdrop || entry.movie.poster;
              const showBurst = Boolean(heartBurstKey && heartBurstKey.startsWith(`${keyId}-`));

              return (
                <article
                  key={keyId}
                  className="rtv-reels-card"
                  aria-label={entry.movie.title}
                  aria-hidden={!active}
                  onPointerUp={() => handleStageDoubleTap(entry)}
                >
                  {artUrl && <img className="rtv-reels-bg" src={artUrl} alt="" loading="lazy" decoding="async" />}
                  <div className="rtv-reels-scrim" aria-hidden="true" />

                  {/* Top subtle status row inside card */}
                  <div className="rtv-reels-card-head">
                    <span className="rtv-reels-counter">
                      {String(position + 1).padStart(2, '0')}
                      <span> / {String(feed.length).padStart(2, '0')}</span>
                    </span>
                    {active && muted && (
                      <button
                        type="button"
                        className="rtv-reels-unmute-hint"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleMute();
                        }}
                      >
                        <VolumeX size={15} />
                        {t('Activar sonido', 'Activar so', 'Tap for sound')}
                      </button>
                    )}
                  </div>

                  {/* Centered 16:9 trailer stage with full-bleed ambient blur behind it */}
                  <div className="rtv-reels-player-slot">
                    <div className="rtv-reels-player-frame">
                      {active ? (
                        <TrailerVideo
                          key={`${keyId}:${entry.videoId}`}
                          ref={videoRef}
                          videoId={entry.videoId}
                          backupVideoIds={entry.backupVideoIds}
                          title={entry.movie.title}
                          lang={lang}
                          poster={artUrl}
                          active={!suspended && visible}
                          muted={muted}
                          onMuteChange={setMuted}
                          onEnded={() => {
                            if (tasteRef.current.autoAdvance) {
                              step(1);
                            }
                          }}
                        />
                      ) : (
                        <div className="rtv-reels-preview" aria-hidden="true">
                          {artUrl && <img src={artUrl} alt="" loading="lazy" decoding="async" />}
                          <div className="rtv-reels-preview-play">
                            <Play size={26} fill="currentColor" />
                          </div>
                        </div>
                      )}

                      {showBurst && (
                        <div className="rtv-reels-heart-burst" aria-hidden="true">
                          <Heart size={64} fill="currentColor" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bottom editorial copy + vertical action rail */}
                  <div className="rtv-reels-footer">
                    <div className="rtv-reels-info">
                      <p className="rtv-reels-eyebrow">
                        {isTv ? <Tv size={12} /> : <Film size={12} />}
                        <span>{isTv ? t('Serie', 'Sèrie', 'Series') : t('Película', 'Pel·lícula', 'Movie')}</span>
                        {entry.movie.year && <span>· {entry.movie.year}</span>}
                        {entry.movie.rating && <span className="rtv-reels-star">· ★ {entry.movie.rating}</span>}
                      </p>

                      <h2 className="rtv-reels-title">{entry.movie.title}</h2>

                      {entry.movie.genres && entry.movie.genres.length > 0 && (
                        <p className="rtv-reels-genres">{entry.movie.genres.slice(0, 3).join(' · ')}</p>
                      )}

                      {entry.movie.overview && (
                        <>
                          <p className={`rtv-reels-synopsis ${expandedId === keyId ? 'is-expanded' : ''}`}>
                            {entry.movie.overview}
                          </p>
                          {entry.movie.overview.length > 100 && (
                            <button
                              type="button"
                              className="rtv-reels-more"
                              aria-expanded={expandedId === keyId}
                              onClick={() => setExpandedId((v) => (v === keyId ? null : keyId))}
                            >
                              {expandedId === keyId
                                ? t('Ver menos', 'Veure menys', 'Less')
                                : t('Más info', 'Més info', 'More')}
                            </button>
                          )}
                        </>
                      )}

                      <div className="rtv-reels-cta-row">
                        <button
                          type="button"
                          className="rtv-reels-cta-primary"
                          onClick={() => handleHandoff(theatrical ? onDetails : onPlay)}
                        >
                          <Play size={16} fill="currentColor" />
                          <span>
                            {theatrical
                              ? t('Ver ficha', 'Veure fitxa', 'View details')
                              : isTv
                              ? t('Ver episodios', 'Veure episodis', 'Watch episodes')
                              : t('Ver película', 'Veure pel·lícula', 'Watch movie')}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="rtv-reels-cta-icon"
                          aria-label={t('Detalles', 'Detalls', 'Details')}
                          onClick={() => handleHandoff(onDetails)}
                        >
                          <Info size={18} />
                        </button>
                      </div>
                    </div>

                    <div className="rtv-reels-rail">
                      <button
                        type="button"
                        aria-pressed={liked}
                        className={liked ? 'is-liked' : ''}
                        onClick={() => handleVote(entry, true)}
                      >
                        <span className="rtv-reels-rail-icon">
                          <Heart size={22} fill={liked ? 'currentColor' : 'none'} />
                        </span>
                        <span>{t('Me gusta', 'M’agrada', 'Like')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleVote(entry, false)}
                      >
                        <span className="rtv-reels-rail-icon">
                          <ThumbsDown size={20} />
                        </span>
                        <span>{t('Pasar', 'Passar', 'Skip')}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={saved}
                        className={saved ? 'is-saved' : ''}
                        onClick={() => {
                          triggerHaptic('light');
                          onSave(entry.movie);
                        }}
                      >
                        <span className="rtv-reels-rail-icon">
                          {saved ? <Check size={22} /> : <Plus size={22} />}
                        </span>
                        <span>{t('Mi lista', 'Llista', 'List')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleMute}
                        aria-label={muted ? t('Activar sonido', 'Activar so', 'Unmute') : t('Silenciar', 'Silenciar', 'Mute')}
                      >
                        <span className="rtv-reels-rail-icon">
                          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
                        </span>
                        <span>{muted ? t('Mudo', 'Mut', 'Muted') : t('Sonido', 'So', 'Sound')}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={taste.autoAdvance}
                        className={taste.autoAdvance ? 'is-saved' : ''}
                        onClick={handleToggleAutoAdvance}
                      >
                        <span className="rtv-reels-rail-icon">
                          <FastForward size={18} />
                        </span>
                        <span>{t('Auto', 'Auto', 'Auto')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShare(entry)}
                        aria-label={t('Compartir', 'Compartir', 'Share')}
                      >
                        <span className="rtv-reels-rail-icon">
                          <Share2 size={18} />
                        </span>
                        <span>{t('Enviar', 'Enviar', 'Share')}</span>
                      </button>
                    </div>
                  </div>

                  {active && notice && (
                    <div className="rtv-reels-toast" role="status">
                      {notice}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Desktop vertical navigation rail */}
          <nav className="rtv-reels-desktop-nav" aria-label={t('Navegar tráilers', 'Navegar tràilers', 'Navigate trailers')}>
            <button
              type="button"
              disabled={index === 0}
              onClick={() => step(-1)}
              aria-label={t('Anterior', 'Anterior', 'Previous')}
            >
              <ChevronUp size={22} />
            </button>
            <button
              type="button"
              disabled={index >= feed.length - 1}
              onClick={() => step(1)}
              aria-label={t('Siguiente', 'Següent', 'Next')}
            >
              <ChevronDown size={22} />
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              aria-label={t('Actualizar', 'Actualitzar', 'Refresh')}
            >
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>
          </nav>
        </div>
      )}
    </section>
  );
}
