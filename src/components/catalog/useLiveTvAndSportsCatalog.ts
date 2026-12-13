import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppLanguage,
  ChannelLiveEpg,
  EpgProgramItem,
  FavoriteChannelItem,
  SpanishTdtChannel,
  TdtCategory,
} from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { buildChannelFavId, sanitizeItemKey } from '../../utils/storage';
import { isGoogleTvEnvironment, isTizenTvRuntime } from '../../utils/tvSpatialNav';
import { isWebOsTvRuntime } from '../../utils/webosRuntime';
import { getChannelRegionMeta, type TvRegionId } from '../ui/ChannelLogoBadge';
import type { CatalogSection } from './catalogConstants';

export type FootballBrandFilter =
  | 'all'
  | 'bein_arabic'
  | 'china_football'
  | 'uk_sports'
  | 'beinsports'
  | 'espn'
  | 'dsports'
  | 'tnt_space'
  | 'movistar'
  | 'dazn'
  | 'hk_tw_sports'
  | 'world_cricket'
  | 'rbtv_sports';

interface UseLiveTvAndSportsCatalogArgs {
  lang?: AppLanguage;
  worldMode?: 'cine' | 'futbol' | 'tv' | 'youtube';
  activeSection: CatalogSection;
  externalSearchQuery?: string;
  favoriteChannels: FavoriteChannelItem[];
  onResetWatchlistOnly: () => void;
}

const LIVE_TV_SNAPSHOT_STORAGE_KEY = 'riffan_live_tv_snapshot_v1';

function readPersistedLiveTvSnapshot(): SpanishTdtChannel[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LIVE_TV_SNAPSHOT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { ts?: number; channels?: SpanishTdtChannel[] } | null;
    if (
      parsed &&
      Array.isArray(parsed.channels) &&
      parsed.channels.length > 0 &&
      Date.now() - Number(parsed.ts || 0) < 24 * 60 * 60 * 1000
    ) {
      return parsed.channels;
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function writePersistedLiveTvSnapshot(channels: SpanishTdtChannel[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined' || channels.length === 0) {
    return;
  }
  try {
    const slim = channels.slice(0, 320).map((ch) => ({
      ...ch,
      channels: Array.isArray(ch.channels) ? ch.channels.slice(0, 3) : [],
    }));
    localStorage.setItem(
      LIVE_TV_SNAPSHOT_STORAGE_KEY,
      JSON.stringify({ ts: Date.now(), channels: slim })
    );
  } catch {
    // Ignore quota errors
  }
}

let cachedLiveTvChannels: SpanishTdtChannel[] = readPersistedLiveTvSnapshot();

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 12000
): Promise<{ iptvMeta?: { warmProviderCount?: number }; channels?: SpanishTdtChannel[] } | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return null;
    return (await res.json()) as {
      iptvMeta?: { warmProviderCount?: number };
      channels?: SpanishTdtChannel[];
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useLiveTvAndSportsCatalog({
  lang = 'es',
  worldMode,
  activeSection,
  externalSearchQuery,
  favoriteChannels,
  onResetWatchlistOnly,
}: UseLiveTvAndSportsCatalogArgs) {
  const initialNeedsTdt =
    worldMode === 'tv' ||
    worldMode === 'futbol' ||
    activeSection === 'home' ||
    activeSection === 'tdt' ||
    activeSection === 'sports';
  const [tdtChannels, setTdtChannels] = useState<SpanishTdtChannel[]>(() => cachedLiveTvChannels);
  const [loadingTdt, setLoadingTdt] = useState(
    () => cachedLiveTvChannels.length === 0 && initialNeedsTdt
  );
  const tdtCategory = useAppStore((s) => s.tdtCategory) as 'all' | 'tdt_all' | TdtCategory;
  const setTdtCategory = useAppStore((s) => s.setTdtCategory) as (
    cat: 'all' | 'tdt_all' | TdtCategory
  ) => void;
  const tvRegion = useAppStore((s) => s.tvRegion) as TvRegionId;
  const setTvRegion = useAppStore((s) => s.setTvRegion) as (reg: TvRegionId) => void;
  const adrarCountryFilter = useAppStore((s) => s.adrarCountryFilter);
  const setAdrarCountryFilter = useAppStore((s) => s.setAdrarCountryFilter);
  const tvFavOnly = useAppStore((s) => s.tvFavOnly);
  const setTvFavOnly = useAppStore((s) => s.setTvFavOnly);
  const [tdtSearch, setTdtSearch] = useState(() =>
    worldMode === 'tv' ? (externalSearchQuery || '') : ''
  );
  const [epgMap, setEpgMap] = useState<Record<string, ChannelLiveEpg>>({});
  const [epgMadridClock, setEpgMadridClock] = useState<string>('');
  const [loadingEpg, setLoadingEpg] = useState(false);
  const epgFilter = useAppStore((s) => s.tvEpgFilter);
  const setEpgFilter = useAppStore((s) => s.setTvEpgFilter);
  const [selectedEpgChannel, setSelectedEpgChannel] = useState<SpanishTdtChannel | null>(null);
  const requestedEpgChannel = useAppStore((s) => s.requestedEpgChannel);
  useEffect(() => {
    if (!requestedEpgChannel) return;
    setSelectedEpgChannel((prev) => (prev === requestedEpgChannel ? prev : requestedEpgChannel));
  }, [requestedEpgChannel]);
  const [epgClockMs, setEpgClockMs] = useState<number>(() => Date.now());

  const footballLiveBrand = useAppStore((s) => s.footballLiveBrand) as FootballBrandFilter;
  const setFootballLiveBrand = useAppStore((s) => s.setFootballLiveBrand) as (
    b: FootballBrandFilter
  ) => void;
  const sportsSearch = useAppStore((s) => s.futbolSearchQuery);
  const setSportsSearch = useAppStore((s) => s.setFutbolSearchQuery);
  const [futbolFiltersOpen, setFutbolFiltersOpen] = useState(false);
  const futbolLangFilter = useAppStore((s) => s.futbolLangFilter);
  const setFutbolLangFilter = useAppStore((s) => s.setFutbolLangFilter);
  const rawFutbolLeagueFilter = useAppStore((s) => s.futbolLeagueFilter);
  const futbolLeagueFilter = rawFutbolLeagueFilter === 'all' ? '' : rawFutbolLeagueFilter;
  const setFutbolLeagueFilter = useAppStore((s) => s.setFutbolLeagueFilter);
  const [tvFiltersOpen, setTvFiltersOpen] = useState(false);
  const prevExternalSearchRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (externalSearchQuery === undefined) return;
    if (prevExternalSearchRef.current === externalSearchQuery) return;
    prevExternalSearchRef.current = externalSearchQuery;
    if (worldMode === 'futbol') {
      setSportsSearch(externalSearchQuery);
    } else if (worldMode === 'tv') {
      setTdtSearch(externalSearchQuery);
    }
  }, [externalSearchQuery, worldMode, setSportsSearch]);

  useEffect(() => {
    if (activeSection === 'home' && !worldMode) {
      setTdtCategory('all');
      setEpgFilter('all');
      onResetWatchlistOnly();
    }
  }, [activeSection, worldMode, onResetWatchlistOnly, setTdtCategory, setEpgFilter]);

  const tdtRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tdtRetryCountRef = useRef(0);
  const warmReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warmReloadAttemptRef = useRef(0);
  const fetchTdtInFlightRef = useRef<Promise<void> | null>(null);
  const needsTdtCatalog =
    worldMode === 'tv' ||
    worldMode === 'futbol' ||
    activeSection === 'home' ||
    activeSection === 'tdt' ||
    activeSection === 'sports';
  const needsTdtRef = useRef(needsTdtCatalog);
  needsTdtRef.current = needsTdtCatalog;

  const fetchTdtCatalog = useCallback(async () => {
    if (tdtRetryTimerRef.current) {
      clearTimeout(tdtRetryTimerRef.current);
      tdtRetryTimerRef.current = null;
    }
    if (warmReloadTimerRef.current) {
      clearTimeout(warmReloadTimerRef.current);
      warmReloadTimerRef.current = null;
    }
    if (fetchTdtInFlightRef.current) {
      return fetchTdtInFlightRef.current;
    }

    const run = (async () => {
      if (cachedLiveTvChannels.length === 0) {
        setLoadingTdt(true);
      }
      const buckets: {
        base: SpanishTdtChannel[];
        rbtv: SpanishTdtChannel[];
        belix: SpanishTdtChannel[];
        world: SpanishTdtChannel[];
      } = {
        base: [],
        rbtv: [],
        belix: [],
        world: [],
      };
      let resolvedCount = 0;

      const previousCached = cachedLiveTvChannels;
      let baseResolved = false;

      const emitMerged = () => {
        const baseOrFallback = buckets.base.length > 0 ? buckets.base : previousCached;
        const combined = [...baseOrFallback, ...buckets.rbtv, ...buckets.belix, ...buckets.world];
        if (combined.length === 0) return;
        const seenIds = new Set<string>();
        const merged: SpanishTdtChannel[] = [];
        for (const ch of combined) {
          if (!ch?.id || seenIds.has(ch.id)) continue;
          seenIds.add(ch.id);
          merged.push(ch);
        }
        if (merged.length > 0) {
          resolvedCount = merged.length;
          cachedLiveTvChannels = merged;
          if (buckets.base.length > 0) {
            writePersistedLiveTvSnapshot(merged);
          }
          tdtRetryCountRef.current = 0;
          setTdtChannels(merged);
          if (baseResolved || previousCached.length > 0) {
            setLoadingTdt(false);
          }
        }
      };

      try {
        const fetchBucket = (url: string, key: keyof typeof buckets) =>
          fetchJsonWithTimeout(url, 12000).then((json) => {
            if (key === 'base') {
              baseResolved = true;
            }
            if (Array.isArray(json?.channels) && json.channels.length > 0) {
              buckets[key] = json.channels;
              emitMerged();
            } else if (key === 'base' && resolvedCount > 0) {
              setLoadingTdt(false);
            }
            if (key === 'base' && json?.iptvMeta) {
              const warmCount = Number(json.iptvMeta.warmProviderCount || 0);
              if (warmCount > 0) {
                warmReloadAttemptRef.current = 0;
              } else if (needsTdtRef.current && warmReloadAttemptRef.current < 2) {
                warmReloadAttemptRef.current += 1;
                warmReloadTimerRef.current = setTimeout(() => {
                  warmReloadTimerRef.current = null;
                  if (needsTdtRef.current) {
                    void fetchTdtCatalog();
                  }
                }, 3_500);
              }
            }
          });

        const tdtCatalogUrl = isGoogleTvEnvironment()
          ? `/api/catalog/tdt?device=tv&platform=${
              isTizenTvRuntime() ? 'tizen' : isWebOsTvRuntime() ? 'webos' : 'tv'
            }`
          : '/api/catalog/tdt';

        await Promise.allSettled([
          fetchBucket(tdtCatalogUrl, 'base'),
          fetchBucket('/api/rbtv/channels', 'rbtv'),
          fetchBucket('/api/belix/channels', 'belix'),
        ]);
        if (buckets.base.length > 0 || resolvedCount > 0) {
          setLoadingTdt(false);
        }
        // Load international channels in background so mobile TV & Cine remain instant
        void fetchBucket('/api/catalog/world-tv', 'world').catch(() => {});
      } catch {
        // Keep cached channels
      } finally {
        fetchTdtInFlightRef.current = null;
        const missingBase = buckets.base.length === 0 && previousCached.length === 0;
        const shouldRetry =
          (resolvedCount === 0 || missingBase) &&
          needsTdtRef.current &&
          tdtRetryCountRef.current < 3;
        if (shouldRetry) {
          const delayMs = 1500 * Math.pow(2, tdtRetryCountRef.current);
          tdtRetryCountRef.current += 1;
          tdtRetryTimerRef.current = setTimeout(() => {
            tdtRetryTimerRef.current = null;
            if (needsTdtRef.current) {
              void fetchTdtCatalog();
            } else {
              setLoadingTdt(false);
            }
          }, delayMs);
        } else {
          setLoadingTdt(false);
        }
      }
    })();

    fetchTdtInFlightRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    return () => {
      if (tdtRetryTimerRef.current) {
        clearTimeout(tdtRetryTimerRef.current);
        tdtRetryTimerRef.current = null;
      }
      if (warmReloadTimerRef.current) {
        clearTimeout(warmReloadTimerRef.current);
        warmReloadTimerRef.current = null;
      }
    };
  }, []);

  const fetchLiveEpg = useCallback(async (forceRefresh = false) => {
    setLoadingEpg(true);
    try {
      const res = await fetch(forceRefresh ? '/api/epg/live?refresh=1' : '/api/epg/live');
      const data = await res.json();
      if (data?.epg && typeof data.epg === 'object') {
        setEpgMap(data.epg);
      }
      if (typeof data?.madridTimeLabel === 'string') {
        setEpgMadridClock(data.madridTimeLabel);
      }
      setEpgClockMs(Date.now());
    } catch {
      // Keep previous EPG snapshot
    } finally {
      setLoadingEpg(false);
    }
  }, []);

  useEffect(() => {
    const tick = setInterval(() => {
      const now = Date.now();
      setEpgClockMs(now);
      try {
        setEpgMadridClock(
          new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(new Date(now))
        );
      } catch {
        // Ignore Intl fallback
      }
    }, 30000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const needsEpg =
      worldMode === 'tv' ||
      activeSection === 'home' ||
      activeSection === 'tdt' ||
      activeSection === 'catala';
    if (!needsEpg) return;

    fetchLiveEpg(false);
    const refreshTimer = setInterval(() => fetchLiveEpg(false), 180000);
    return () => clearInterval(refreshTimer);
  }, [worldMode, activeSection, fetchLiveEpg]);

  useEffect(() => {
    const onBelixSynced = () => {
      void fetchTdtCatalog();
    };
    window.addEventListener('belix-channels-synced', onBelixSynced);
    return () => window.removeEventListener('belix-channels-synced', onBelixSynced);
  }, [fetchTdtCatalog]);

  const initialFetchStartedRef = useRef(false);
  useEffect(() => {
    if (needsTdtCatalog && !initialFetchStartedRef.current) {
      initialFetchStartedRef.current = true;
      void fetchTdtCatalog();
    } else if (needsTdtCatalog && tdtChannels.length === 0) {
      void fetchTdtCatalog();
    }
  }, [needsTdtCatalog, tdtChannels.length, fetchTdtCatalog]);

  const getChannelLiveEpg = useCallback(
    (channelId: string): ChannelLiveEpg | null => {
      const raw = epgMap[channelId];
      if (!raw) return null;
      const schedule: EpgProgramItem[] =
        Array.isArray(raw.upcoming) && raw.upcoming.length > 0
          ? raw.upcoming
          : ([raw.now, raw.next].filter(Boolean) as EpgProgramItem[]);
      if (schedule.length === 0) return raw;

      const activeIdx = schedule.findIndex(
        (p) => p.startMs <= epgClockMs && p.stopMs > epgClockMs
      );
      if (activeIdx === -1) {
        const nextUpcoming = schedule.find((p) => p.startMs > epgClockMs) || null;
        return {
          ...raw,
          now: raw.now && raw.now.stopMs > epgClockMs ? raw.now : null,
          next: nextUpcoming,
        };
      }

      const nowProg = schedule[activeIdx];
      const nextProg = schedule[activeIdx + 1] || null;
      const duration = Math.max(60000, nowProg.stopMs - nowProg.startMs);
      const elapsed = Math.max(0, Math.min(duration, epgClockMs - nowProg.startMs));
      const progressPct = Math.max(2, Math.min(100, Math.round((elapsed / duration) * 100)));
      const remainingMin = Math.max(1, Math.ceil((nowProg.stopMs - epgClockMs) / 60000));

      return {
        channelId,
        now: nowProg,
        next: nextProg,
        progressPct,
        remainingMin,
        upcoming: schedule.filter((p) => p.stopMs > epgClockMs),
      };
    },
    [epgMap, epgClockMs]
  );

  const favoriteKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const c of favoriteChannels) {
      set.add(sanitizeItemKey(c.favId));
    }
    return set;
  }, [favoriteChannels]);

  const isChannelFavorited = useCallback(
    (favId: string) => favoriteKeySet.has(sanitizeItemKey(favId)),
    [favoriteKeySet]
  );

  const normalizeForSearch = (s: string) =>
    s ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : '';

  const indexedTdtChannels = useMemo(() => {
    return tdtChannels.map((ch) => ({
      ch,
      favIdKey: sanitizeItemKey(buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name)),
      region: getChannelRegionMeta(ch).region,
      normSportKey: normalizeForSearch(`${ch.name} ${ch.shortMark} ${ch.network}`),
      normFullKey: normalizeForSearch(
        `${ch.name} ${ch.shortMark} ${ch.network} ${ch.description || ''} ${ch.dial || ''}`
      ),
    }));
  }, [tdtChannels]);

  const deferredSportsSearch = useDeferredValue(sportsSearch);
  const deferredTdtSearch = useDeferredValue(tdtSearch);

  const footballSectionLiveChannels = useMemo(() => {
    const allowedCats = new Set([
      'dazn',
      'movistar',
      'bein_arabic',
      'hk_tw_sports',
      'china_football',
      'uk_sports',
      'beinsports',
      'espn',
      'dsports',
      'tnt_space',
      'world_cricket',
      'rbtv_sports',
    ]);
    const trimmedSearch = deferredSportsSearch.trim();
    const normQuery = trimmedSearch ? normalizeForSearch(trimmedSearch) : '';
    const useQueryFilter =
      Boolean(normQuery) &&
      /chiringuito|inside|mega|elta|hami|chunghwa|taiwan|hong kong|cctv|china|chino|zh|guangdong|fengyun|xinshijue|tianjin|sky|uk|premier|eurosport|mutv|talksport|fifa|bein|arab|arabe|arryadia|maroc|marruecos|fox|espn|dsport|directv|tnt|space|movistar|dazn|laliga|campeones|vamos|f1|motor|fight|cricket|willow|sony|star sport|bahrain|rta|iraqia|aci|ekol|famelack|sportzfy/i.test(
        normQuery
      );

    const filtered: SpanishTdtChannel[] = [];
    for (const { ch, normSportKey } of indexedTdtChannels) {
      const isExtraSportCh =
        ch.id === 'ma-arryadia' ||
        ch.id === 'us-fox-sports1' ||
        ch.id === 'chiringuito-inside-live' ||
        ch.id === 'chiringuito-jugones-tv' ||
        ch.id === 'tdt-mega';
      const isBelixSport =
        ch.category === 'belix_live' &&
        /futbol|fútbol|deport|sport|dazn|movistar|laliga|champions|bein|espn|f1|moto|chiringuito/i.test(
          `${ch.name} ${ch.network}`
        );
      if (!allowedCats.has(ch.category) && !isExtraSportCh && !isBelixSport) continue;
      if (
        ch.category === 'movistar' &&
        (ch.id === 'mplus-estrenos' || ch.id === 'mplus-accion' || ch.id === 'mplus-series')
      ) {
        continue;
      }
      if (footballLiveBrand !== 'all' && ch.category !== footballLiveBrand) continue;
      if (useQueryFilter && !normSportKey.includes(normQuery)) continue;
      filtered.push(ch);
    }

    const catRank = (cat: string) => {
      if (lang === 'en') {
        if (cat === 'uk_sports') return 0;
        if (cat === 'beinsports' || cat === 'espn' || cat === 'world_cricket') return 1;
        if (cat === 'dazn' || cat === 'movistar') return 2;
        return 3;
      }
      if (lang === 'zh') {
        if (cat === 'china_football') return 0;
        if (cat === 'hk_tw_sports') return 1;
        if (cat === 'dazn' || cat === 'movistar') return 2;
        if (cat === 'uk_sports') return 3;
        return 4;
      }
      return cat === 'dazn' ? 0 : cat === 'movistar' ? 1 : 2;
    };
    return filtered.sort((a, b) => catRank(a.category) - catRank(b.category));
  }, [indexedTdtChannels, footballLiveBrand, deferredSportsSearch, lang]);

  const trimmedTdtSearch = deferredTdtSearch.trim();
  const needsEpgForFilter = epgFilter !== 'all' || trimmedTdtSearch.length > 0;

  const indexedEpgSearchByChannelId = useMemo(() => {
    const map = new Map<
      string,
      { normHaystack: string; isAiringSports: boolean; isAiringCinema: boolean }
    >();
    const channelIds = Object.keys(epgMap);
    for (let i = 0; i < channelIds.length; i++) {
      const channelId = channelIds[i];
      const chEpg = getChannelLiveEpg(channelId);
      if (!chEpg) continue;
      const rawHaystack = `${chEpg.now?.title || ''} ${chEpg.now?.category || ''} ${
        chEpg.now?.description || ''
      } ${chEpg.next?.title || ''}`;
      const normHaystack = normalizeForSearch(rawHaystack);
      if (!normHaystack) continue;
      map.set(channelId, {
        normHaystack,
        isAiringSports:
          /deporte|futbol|laliga|champions|f1|formula|motogp|tenis|baloncesto|nba|acb|ciclismo|golf|motor|directo|liga|cricket/.test(
            normHaystack
          ),
        isAiringCinema:
          /cine|pelicula|serie|thriller|drama|comedia|accion|ficcion|temporada|episodio|capitulo/.test(
            normHaystack
          ),
      });
    }
    return map;
  }, [epgMap, getChannelLiveEpg]);

  const filteredTdtChannels = useMemo(() => {
    const nonTdtCats = new Set([
      'movistar',
      'dazn',
      'uk_sports',
      'hk_tw_sports',
      'china_football',
      'beinsports',
      'bein_arabic',
      'marruecos',
      'documentales',
      'usa_tv',
      'europa_tv',
      'noticias_intl',
      'espn',
      'dsports',
      'tnt_space',
      'world_cricket',
      'elahmad_mena',
      'adrar_europa',
      'famelack_movies',
      'kids_world',
      'belix_live',
      'rbtv_sports',
    ]);
    const normQuery = trimmedTdtSearch ? normalizeForSearch(trimmedTdtSearch) : '';
    const out: SpanishTdtChannel[] = [];

    for (const item of indexedTdtChannels) {
      const { ch, favIdKey, region, normFullKey } = item;

      if (tvFavOnly && !favoriteKeySet.has(favIdKey)) continue;

      const isExplicitCategory = tdtCategory !== 'all' && tdtCategory !== 'tdt_all';
      if (tvRegion !== 'all' && !isExplicitCategory) {
        if (region !== tvRegion) continue;
        if (tvRegion === 'adrar_europa' && adrarCountryFilter !== 'all') {
          const cCode = (ch.countryCode || '').toLowerCase();
          if (cCode !== adrarCountryFilter && !ch.id.includes(`-${adrarCountryFilter}-`)) {
            continue;
          }
        }
      }

      if (tdtCategory === 'tdt_all') {
        if (nonTdtCats.has(ch.category)) continue;
      } else if (tdtCategory !== 'all' && ch.category !== tdtCategory) {
        continue;
      }

      const epgMeta = needsEpgForFilter ? indexedEpgSearchByChannelId.get(ch.id) : undefined;

      if (epgFilter === 'sports_now') {
        const isSportsChannel =
          ch.category === 'dazn' ||
          ch.category === 'uk_sports' ||
          ch.category === 'hk_tw_sports' ||
          ch.category === 'china_football' ||
          ch.category === 'beinsports' ||
          ch.category === 'espn' ||
          ch.category === 'dsports' ||
          ch.category === 'world_cricket' ||
          ch.category === 'rbtv_sports' ||
          ch.id === 'tnt-sports' ||
          ch.id.includes('laliga') ||
          ch.id.includes('champions') ||
          ch.id.includes('campeones') ||
          ch.id.includes('deportes') ||
          ch.id.includes('vamos') ||
          ch.id.includes('golf') ||
          ch.id.includes('tdp') ||
          ch.id.includes('gol') ||
          ch.id.includes('rmtv');
        if (!isSportsChannel && !epgMeta?.isAiringSports) continue;
      } else if (epgFilter === 'cinema_now') {
        const isCinemaChannel =
          ch.category === 'cine_series' ||
          ch.category === 'famelack_movies' ||
          ch.id === 'tnt-vivo' ||
          ch.id === 'space-vivo' ||
          ch.id === 'mplus-estrenos' ||
          ch.id === 'mplus-accion' ||
          ch.id === 'mplus-series';
        if (!isCinemaChannel && !epgMeta?.isAiringCinema) continue;
      }

      if (normQuery) {
        const matchesMeta = normFullKey.includes(normQuery);
        const matchesEpg =
          !matchesMeta && Boolean(epgMeta && epgMeta.normHaystack.includes(normQuery));
        if (!matchesMeta && !matchesEpg) continue;
      }

      out.push(ch);
    }
    if (lang === 'zh' && tvRegion === 'all' && tdtCategory === 'all') {
      const zhRegionRank = (ch: SpanishTdtChannel) => {
        const reg = getChannelRegionMeta(ch).region;
        if (reg === 'cn') return 0;
        if (reg === 'hk_tw') return 1;
        return 2;
      };
      out.sort((a, b) => zhRegionRank(a) - zhRegionRank(b));
    }
    return out;
  }, [
    indexedTdtChannels,
    tvFavOnly,
    favoriteKeySet,
    tvRegion,
    adrarCountryFilter,
    tdtCategory,
    needsEpgForFilter,
    indexedEpgSearchByChannelId,
    epgFilter,
    trimmedTdtSearch,
    lang,
  ]);

  const tvCategoryCounts = useMemo(() => {
    const perCategory: Record<string, number> = {};
    const perRegion: Record<string, number> = {};
    for (const { ch, region } of indexedTdtChannels) {
      perCategory[ch.category] = (perCategory[ch.category] || 0) + 1;
      perRegion[region] = (perRegion[region] || 0) + 1;
    }
    return { perCategory, perRegion };
  }, [indexedTdtChannels]);

  const footballNetworkCounts = useMemo(() => {
    const allowedCats = new Set([
      'bein_arabic',
      'hk_tw_sports',
      'china_football',
      'uk_sports',
      'beinsports',
      'espn',
      'dsports',
      'tnt_space',
      'movistar',
      'dazn',
      'world_cricket',
      'rbtv_sports',
    ]);
    const counts: Record<string, number> = { all: 0 };
    for (const ch of tdtChannels) {
      const isExtraSportCh = ch.id === 'ma-arryadia' || ch.id === 'us-fox-sports1';
      if (!allowedCats.has(ch.category) && !isExtraSportCh) continue;
      if (
        ch.category === 'movistar' &&
        (ch.id === 'mplus-estrenos' || ch.id === 'mplus-accion' || ch.id === 'mplus-series')
      ) {
        continue;
      }
      counts.all += 1;
      counts[ch.category] = (counts[ch.category] || 0) + 1;
    }
    return counts;
  }, [tdtChannels]);

  return {
    tdtChannels,
    loadingTdt,
    fetchTdtCatalog,
    tdtCategory,
    setTdtCategory,
    tvRegion,
    setTvRegion,
    adrarCountryFilter,
    setAdrarCountryFilter,
    tvFavOnly,
    setTvFavOnly,
    epgMadridClock,
    loadingEpg,
    fetchLiveEpg,
    epgFilter,
    setEpgFilter,
    selectedEpgChannel,
    setSelectedEpgChannel,
    epgClockMs,
    getChannelLiveEpg,
    isChannelFavorited,
    filteredTdtChannels,
    tvCategoryCounts,
    footballLiveBrand,
    setFootballLiveBrand,
    sportsSearch,
    setSportsSearch,
    futbolFiltersOpen,
    setFutbolFiltersOpen,
    futbolLangFilter,
    setFutbolLangFilter,
    futbolLeagueFilter,
    setFutbolLeagueFilter,
    tvFiltersOpen,
    setTvFiltersOpen,
    footballSectionLiveChannels,
    footballNetworkCounts,
  };
}
