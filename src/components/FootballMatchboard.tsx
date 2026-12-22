import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Play, Radio } from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  FootballMatchDetails,
  FootballMatchboardItem,
  MultiScreenSourceInput,
  SportsMatch,
  StreamTrack,
} from '../types';
import { useAppStore } from '../store/useAppStore';
import { slugify } from '../shared/dedicatedRoutes';
import { triggerHaptic } from '../utils/haptics';
import { pickLang } from '../utils/i18n';
import { buildChannelFavId } from '../utils/storage';
import {
  FootballMatchDetailSheet,
  RegionFlagImg,
  computeDayOffsetFromIsoDate,
  formatOffsetDateKey,
  toSportsMatch,
  type MatchSheetTab,
} from './sports/FootballMatchboardParts';
import {
  getClubHighlightTier,
  getLeaguePriorityRank,
  isBarcaOrRealMadridMatch,
  isPrioritySpanishHighlightMatch,
  isSpainNationalTeamMatch,
  matchesFootballSearchFilter,
  normalizeFootballText,
  pickPreferredChannelIndex,
  resolveActiveCalendarScope,
} from './sports/FootballMatchboardHelpers';
import {
  formatLocalKickoffDateLabel,
  formatLocalKickoffTime,
  getDeviceTimeZone,
} from '../utils/localMatchTime';
import { FootballMatchRow } from './sports/FootballMatchRow';
import { formatLocalizedCompetitionTitle } from './sports/competitionLabel';
import {
  queryClient,
  readCachedFootballBoardSnapshotWithMeta,
  writeCachedFootballBoardSnapshot,
} from '../hooks/useCatalogQueries';
import { ErrorState } from './ui/ErrorState';
import { mergeRbtvFootballSignals, resolveRbtvFootballSignals } from './rbtv/rbtvFixtureSignals';
import { isNativeRbtvSignal, fixtureKickoffMs, scheduledFixture } from '../../shared/footballFixtureIdentity';

interface FootballMatchboardProps {
  lang: AppLanguage;
  shareRoomId?: string;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  langFilter?: 'all' | 'ZH';
  leagueFilter?: string;
  onSelectLeagueFilter?: (val: string) => void;
  brandFilter?: string;
  favoritesOnly?: boolean;
  onClearCalendarScope?: () => void;
  onResetFilters?: () => void;
  onOpenDial54?: () => void;
  onOpenSportsChannels?: () => void;
  activeVideoRawUrl?: string;
  activeMultiUrls?: string[];
  loadingItemId?: string | null;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (match: SportsMatch, channelIndex: number) => void;
  onAddToMultiScreen?: (source: MultiScreenSourceInput) => void;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (item: Omit<FavoriteChannelItem, 'addedAt'>) => void;
}

type StatusTab = 'live' | 'upcoming' | 'all';

export const FootballMatchboard: React.FC<FootballMatchboardProps> = ({
  lang,
  shareRoomId,
  searchQuery,
  onSearchQueryChange,
  langFilter = 'all',
  leagueFilter = '',
  onSelectLeagueFilter,
  brandFilter = 'all',
  favoritesOnly = false,
  onClearCalendarScope,
  onResetFilters,
  onOpenDial54,
  onOpenSportsChannels,
  activeVideoRawUrl,
  activeMultiUrls = [],
  loadingItemId,
  onPlaySportsMatch,
  onPlaySecondaryChannel,
  onAddToMultiScreen,
  isChannelFavorited,
  onToggleChannelFavorite,
}) => {
  const dayOffset = useAppStore((s) => s.futbolDayOffset);
  const setDayOffsetStore = useAppStore((s) => s.setFutbolDayOffset);
  const setDayOffset = useCallback(
    (valOrUpdater: number | ((prev: number) => number)) => {
      const curr = useAppStore.getState().futbolDayOffset;
      const next = typeof valOrUpdater === 'function' ? valOrUpdater(curr) : valOrUpdater;
      setDayOffsetStore(next);
    },
    [setDayOffsetStore]
  );

  const statusTab = useAppStore((s) => s.futbolStatusTab);
  const setStatusTabStore = useAppStore((s) => s.setFutbolStatusTab);
  const setStatusTab = useCallback(
    (valOrUpdater: StatusTab | ((prev: StatusTab) => StatusTab)) => {
      const curr = useAppStore.getState().futbolStatusTab;
      const next = typeof valOrUpdater === 'function' ? valOrUpdater(curr) : valOrUpdater;
      setStatusTabStore(next);
    },
    [setStatusTabStore]
  );

  const requestedMatchSlug = useAppStore((s) => s.requestedMatchSlug);
  const setRequestedMatchSlug = useAppStore((s) => s.setRequestedMatchSlug);
  const handledMatchSlugRef = useRef<string | null>(null);

  const activeDateInfo = useMemo(() => formatOffsetDateKey(dayOffset), [dayOffset]);
  const activeDateLabel = pickLang(lang, {
    es: activeDateInfo.labelEs,
    ca: activeDateInfo.labelCa,
    en: activeDateInfo.labelEn,
  });

  const calendarScope = useMemo(
    () => resolveActiveCalendarScope(leagueFilter, searchQuery),
    [leagueFilter, searchQuery]
  );

  const hydrateBoardMatches = useCallback(
    (
      dKey: string,
      scope: string,
      lCode: string
    ): { matches: FootballMatchboardItem[]; isLiveScoreStale: boolean } => {
      const snapMeta = readCachedFootballBoardSnapshotWithMeta(dKey, scope, lCode);
      if (snapMeta.matches.length > 0) {
        return { matches: snapMeta.matches, isLiveScoreStale: snapMeta.isLiveScoreStale };
      }
      if (scope === 'daily' && dKey === formatOffsetDateKey(0).dateKey) {
        const tz = getDeviceTimeZone();
        const homeCached = queryClient.getQueryData<SportsMatch[]>([
          'sports',
          'football-board-home',
          lCode,
          tz,
        ]);
        if (Array.isArray(homeCached) && homeCached.length > 0) {
          const queryState = queryClient.getQueryState([
            'sports',
            'football-board-home',
            lCode,
            tz,
          ]);
          const ageMs = queryState?.dataUpdatedAt ? Date.now() - queryState.dataUpdatedAt : 120_000;
          return {
            isLiveScoreStale: ageMs > 60_000,
            matches: homeCached.map((m) => ({
              id: m.id,
              eventId: m.matchMeta?.eventId || m.id,
              fotmobMatchId: m.matchMeta?.fotmobMatchId,
              leagueSlug: m.matchMeta?.leagueSlug || '',
              regionName: '',
              regionFlagUrl: '',
              leagueName: m.matchMeta?.leagueName || m.competition,
              groupTitle: m.competition,
              kickoffIso: m.matchMeta?.kickoffIso || '',
              kickoffTime: m.matchMeta?.kickoffTime || m.time,
              kickoffMs: m.matchMeta?.kickoffMs || 0,
              statusState: m.matchMeta?.statusState || (m.isLive ? 'live' : 'upcoming'),
              statusLabel: m.matchMeta?.statusLabel || m.time,
              homeTeam: m.matchMeta?.homeTeam || m.title.split(' vs ')[0] || m.title,
              awayTeam: m.matchMeta?.awayTeam || m.title.split(' vs ')[1] || '',
              homeShort: m.matchMeta?.homeShort || '',
              awayShort: m.matchMeta?.awayShort || '',
              homeLogo: m.matchMeta?.homeLogo,
              awayLogo: m.matchMeta?.awayLogo,
              homeScore: m.matchMeta?.homeScore || '-',
              awayScore: m.matchMeta?.awayScore || '-',
              channels: m.channels || [],
              spanishBroadcaster: m.matchMeta?.spanishBroadcaster,
            })),
          };
        }
      }
      return { matches: [], isLiveScoreStale: false };
    },
    []
  );

  const initialHydrated = useMemo(
    () => hydrateBoardMatches(activeDateInfo.dateKey, calendarScope || 'daily', lang),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [matches, setMatches] = useState<FootballMatchboardItem[]>(initialHydrated.matches);
  // Supplemental sources are intentionally kept out of the persisted board/cache.
  const [nativeSignals, setNativeSignals] = useState<Record<string, { kickoffMs?: number; tracks: StreamTrack[] }>>({});
  const [nativeLoading, setNativeLoading] = useState<Record<string, boolean>>({});
  const nativeJobs = useRef(new Map<string, Promise<StreamTrack[]>>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const loadNativeSignals = useCallback((item: FootballMatchboardItem): Promise<StreamTrack[]> => {
    if (item.statusState !== 'live') return Promise.resolve([]);
    const kickoff = fixtureKickoffMs(item);
    const key = item.id + ':' + kickoff + ':' + lang;
    const pending = nativeJobs.current.get(key);
    if (pending) return pending;
    setNativeLoading(prev => ({ ...prev, [item.id]: true }));
    const job = resolveRbtvFootballSignals(item, lang)
      .then(tracks => {
        if (mounted.current) setNativeSignals(prev => {
          if (!tracks.length && prev[item.id]?.kickoffMs === kickoff && prev[item.id]?.tracks.length) return prev;
          return { ...prev, [item.id]: { kickoffMs: kickoff, tracks } };
        });
        return tracks;
      }).catch(() => {
        // Original match signals remain available when RBTV is slow or unavailable.
        // A transient error must not erase the last successfully matched list.
        return [];
      }).finally(() => {
        nativeJobs.current.delete(key);
        if (mounted.current) setNativeLoading(prev => ({ ...prev, [item.id]: false }));
      });
    nativeJobs.current.set(key, job);
    return job;
  }, [lang]);
  const displayMatches = useMemo(() => matches.map(raw => {
    const item = scheduledFixture(raw);
    const source = nativeSignals[item.id];
    if (item.statusState !== 'live' || !source || source.kickoffMs !== fixtureKickoffMs(item)) return item;
    return { ...item, channels: mergeRbtvFootballSignals(item.channels, source.tracks) };
  }), [matches, nativeSignals]);

  const [snapshotLiveScoreStale, setSnapshotLiveScoreStale] = useState<boolean>(
    initialHydrated.isLiveScoreStale
  );
  const [loading, setLoading] = useState<boolean>(initialHydrated.matches.length === 0);
  const [fetchError, setFetchError] = useState<boolean>(false);
  const hasAutoSelectedTabRef = useRef<boolean>(false);
  const statusTabRef = useRef<StatusTab>(statusTab);
  statusTabRef.current = statusTab;
  const dayOffsetRef = useRef<number>(dayOffset);
  dayOffsetRef.current = dayOffset;
  const searchQueryRef = useRef<string>(searchQuery);
  searchQueryRef.current = searchQuery;
  const leagueFilterRef = useRef<string>(leagueFilter);
  leagueFilterRef.current = leagueFilter;
  const requestedMatchSlugRef = useRef<string | null>(requestedMatchSlug);
  requestedMatchSlugRef.current = requestedMatchSlug;
  const boardSeqRef = useRef<number>(0);
  const activeFetchCtrlRef = useRef<AbortController | null>(null);

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [sheetTab, setSheetTab] = useState<MatchSheetTab>('signals');
  const [detailsMap, setDetailsMap] = useState<Record<string, FootballMatchDetails>>({});
  const detailsMapRef = useRef<Record<string, FootballMatchDetails>>(detailsMap);
  detailsMapRef.current = detailsMap;
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);

  const isTeamCalendarScope =
    calendarScope === 'barcelona' ||
    calendarScope === 'real_madrid' ||
    calendarScope === 'atletico' ||
    calendarScope === 'barca_madrid' ||
    calendarScope === 'espana';

  useEffect(() => {
    if (leagueFilter || calendarScope) {
      setStatusTab((prev) => (prev === 'live' ? 'all' : prev));
    }
  }, [leagueFilter, calendarScope, setStatusTab]);

  const fetchBoard = useCallback(
    async (silent = false) => {
      // Never let a background poll abort or stall an interactive tab switch
      if (silent && activeFetchCtrlRef.current) return;

      const seq = ++boardSeqRef.current;
      const scopeKey = calendarScope || 'daily';

      if (activeFetchCtrlRef.current) {
        try {
          activeFetchCtrlRef.current.abort();
        } catch {
          // ignore
        }
      }
      let timedOut = false;
      const ctrl = new AbortController();
      activeFetchCtrlRef.current = ctrl;
      const timeoutHandle = setTimeout(() => {
        timedOut = true;
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
      }, 8500);

      const warm = hydrateBoardMatches(activeDateInfo.dateKey, scopeKey, lang);
      if (warm.matches.length > 0) {
        setMatches(warm.matches);
        setSnapshotLiveScoreStale(warm.isLiveScoreStale);
        setLoading(false);
        setFetchError(false);
      } else if (!silent) {
        setMatches([]);
        setLoading(true);
        setFetchError(false);
      }
      try {
        const deviceTz = getDeviceTimeZone();
        const params = new URLSearchParams({
          date: activeDateInfo.dateKey,
          lang,
          tz: deviceTz,
        });
        if (calendarScope) {
          params.set('calendar', calendarScope);
        }
        const res = await fetch(`/api/sports/football-board?${params.toString()}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (seq !== boardSeqRef.current) return;
        if (!Array.isArray(data?.matches)) throw new Error('Invalid football board response');
        const rawIncoming: FootballMatchboardItem[] = data.matches;
        const dedupMap = new Map<string, FootballMatchboardItem>();
        for (const raw of rawIncoming) {
          const item = scheduledFixture(raw);
          const kickoffInput = item.kickoffMs || item.kickoffIso;
          const localKickoffTime = formatLocalKickoffTime(kickoffInput, item.kickoffTime, deviceTz);
          const localKickoffDateLabel = formatLocalKickoffDateLabel(
            kickoffInput,
            item.kickoffDateLabel,
            Date.now(),
            deviceTz
          );
          const baseKey = String(item.id || `${item.eventId}-${localKickoffTime}`);
          const uniqueKey = dedupMap.has(baseKey) ? `${baseKey}-${dedupMap.size}` : baseKey;
          dedupMap.set(uniqueKey, {
            ...item,
            id: uniqueKey,
            kickoffTime: localKickoffTime,
            kickoffDateLabel: localKickoffDateLabel,
          });
        }
        const incoming = Array.from(dedupMap.values());
        if (!incoming.length && !calendarScope && dayOffset === 0 && !silent) {
          const nextDate = formatOffsetDateKey(1, deviceTz);
          params.set('date', nextDate.dateKey);
          const nextBoard = await fetch(`/api/sports/football-board?${params}`, {
            signal: ctrl.signal,
          }).catch(() => null);
          if (nextBoard && nextBoard.ok) {
            const next = await nextBoard.json();
            if (seq !== boardSeqRef.current) return;
            if (Array.isArray(next.matches) && next.matches.length) {
              writeCachedFootballBoardSnapshot(nextDate.dateKey, 'daily', lang, next.matches);
              setDayOffset(1);
              return;
            }
          }
        }
        if (seq !== boardSeqRef.current) return;
        if (incoming.length > 0) {
          writeCachedFootballBoardSnapshot(activeDateInfo.dateKey, scopeKey, lang, incoming);
          setMatches(incoming);
        } else if (warm.matches.length === 0) {
          setMatches([]);
        }
        setSnapshotLiveScoreStale(false);
        setFetchError(false);
        if (!hasAutoSelectedTabRef.current) {
          if (statusTabRef.current !== 'all') {
            setStatusTab('all');
          }
          hasAutoSelectedTabRef.current = true;
        }
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (seq === boardSeqRef.current && !silent) {
          if (warm.matches.length === 0) {
            setMatches([]);
            if (!isAbort || timedOut) setFetchError(true);
          }
        }
      } finally {
        clearTimeout(timeoutHandle);
        if (activeFetchCtrlRef.current === ctrl) {
          activeFetchCtrlRef.current = null;
        }
        if (seq === boardSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [activeDateInfo.dateKey, calendarScope, dayOffset, lang, setDayOffset, setStatusTab, hydrateBoardMatches]
  );

  useEffect(() => {
    void fetchBoard(false);
    const interval = setInterval(() => {
      void fetchBoard(true);
    }, 20000);
    return () => {
      clearInterval(interval);
      if (activeFetchCtrlRef.current) {
        try {
          activeFetchCtrlRef.current.abort();
        } catch {
          // ignore
        }
        activeFetchCtrlRef.current = null;
      }
    };
  }, [fetchBoard]);

  const loadMatchDetails = useCallback(
    async (item: FootballMatchboardItem, force = false) => {
      if (!force && detailsMapRef.current[item.id] && item.statusState === 'finished') {
        return;
      }
      setLoadingDetailId(item.id);
      try {
        const params = new URLSearchParams({
          eventId: item.eventId,
          leagueSlug: item.leagueSlug,
          homeTeam: item.homeTeam,
          awayTeam: item.awayTeam,
          date: activeDateInfo.dateKey,
        });
        if (item.fotmobMatchId) {
          params.set('fotmobMatchId', item.fotmobMatchId);
        }
        const res = await fetch(`/api/sports/match-details?${params.toString()}`);
        const data = await res.json();
        if (data?.details) {
          setDetailsMap((prev) => ({ ...prev, [item.id]: data.details }));
        }
      } catch {
        // ignore transient network errors
      } finally {
        setLoadingDetailId((curr) => (curr === item.id ? null : curr));
      }
    },
    [activeDateInfo.dateKey]
  );

  const selectedMatchObj = useMemo(
    () => displayMatches.find((m) => m.id === selectedMatchId) || null,
    [displayMatches, selectedMatchId]
  );

  useEffect(() => {
    if (!selectedMatchObj || selectedMatchObj.statusState !== 'live') return;
    void loadNativeSignals(selectedMatchObj);
    const timer = setInterval(() => { void loadNativeSignals(selectedMatchObj); }, 20000);
    return () => clearInterval(timer);
    // Refresh on fixture identity changes, not on each channel enrichment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMatchObj?.id, selectedMatchObj?.kickoffMs, selectedMatchObj?.kickoffIso, selectedMatchObj?.statusState, loadNativeSignals]);

  useEffect(() => {
    if (!selectedMatchObj || selectedMatchObj.statusState !== 'live') return;
    const timer = setInterval(() => {
      loadMatchDetails(selectedMatchObj, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [selectedMatchObj, loadMatchDetails]);

  useEffect(() => {
    if (!requestedMatchSlug) {
      handledMatchSlugRef.current = null;
      return;
    }
    if (handledMatchSlugRef.current === requestedMatchSlug || matches.length === 0) return;

    const cleanParam = decodeURIComponent(requestedMatchSlug).trim();
    const cleanSlug = slugify(cleanParam);
    const leadingId = cleanParam.match(/^((?:fb-)?[a-z0-9]+)-/i)?.[1] || cleanParam;
    const rawLow = cleanParam.toLowerCase();
    const leadLow = leadingId.toLowerCase();

    const matched = matches.find((m) => {
      const mId = String(m.id || '').toLowerCase();
      const mEvId = String(m.eventId || '').toLowerCase();
      const mFmId = String(m.fotmobMatchId || '').toLowerCase();

      if (
        mId === rawLow ||
        mEvId === rawLow ||
        mFmId === rawLow ||
        mId === `fb-${rawLow}` ||
        mId === leadLow ||
        mEvId === leadLow ||
        mId === `fb-${leadLow}`
      ) {
        return true;
      }

      if (m.homeTeam && m.awayTeam) {
        const vsSlug = slugify(`${m.homeTeam}-vs-${m.awayTeam}`);
        if (vsSlug && (cleanSlug === vsSlug || cleanSlug.endsWith(vsSlug))) {
          return true;
        }
      }
      return false;
    });

    if (matched) {
      handledMatchSlugRef.current = requestedMatchSlug;
      setSheetTab('signals');
      setSelectedMatchId(matched.id);
      loadMatchDetails(matched, true);
    }
  }, [requestedMatchSlug, matches, loadMatchDetails]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredMatches = useMemo(() => {
    const lf = normalizeFootballText(leagueFilter);
    return displayMatches.filter((m) => {
      if (statusTab === 'live' && m.statusState !== 'live') return false;
      if (statusTab === 'upcoming' && m.statusState !== 'upcoming') return false;
      if (langFilter === 'ZH') {
        const hasZh = m.channels.some((c) => c.lang === 'ZH' || /中文/.test(c.label || ''));
        if (!hasZh) return false;
      }
      if (brandFilter && brandFilter !== 'all') {
        if (brandFilter === 'movistar') {
          const isM =
            m.spanishBroadcaster?.brand === 'movistar' ||
            m.spanishBroadcaster?.brand === 'dazn_mplus' ||
            m.channels.some((c) => /movistar|m\+/i.test(c.label || ''));
          if (!isM) return false;
        } else if (brandFilter === 'dazn') {
          const isD =
            m.spanishBroadcaster?.brand === 'dazn' ||
            m.spanishBroadcaster?.brand === 'dazn_mplus' ||
            m.channels.some((c) => /dazn/i.test(c.label || ''));
          if (!isD) return false;
        } else if (brandFilter === 'china_football') {
          const hasZh = m.channels.some((c) => c.lang === 'ZH' || /中文/.test(c.label || ''));
          if (!hasZh) return false;
        }
      }
      if (lf) {
        const hayLeague = normalizeFootballText(
          `${m.groupTitle} ${m.leagueSlug} ${m.leagueName} ${m.regionName}`
        );
        const hayCompact = hayLeague.replace(/\s+/g, '');
        const lfCompact = lf.replace(/[\s_-]+/g, '');
        if (lf === 'barca_madrid') {
          if (!isBarcaOrRealMadridMatch(m.homeTeam, m.awayTeam)) return false;
        } else if (lf === 'espana') {
          if (!isSpainNationalTeamMatch(m.homeTeam, m.awayTeam)) return false;
        } else if (lf === 'champions') {
          if (
            calendarScope !== 'champions' &&
            !/champions|uefa\.champions|liga de campeones|\bucl\b/i.test(hayLeague)
          ) {
            return false;
          }
        } else if (lf === 'laliga' || lf === 'esp.1') {
          if (
            calendarScope !== 'laliga' &&
            !/laliga|la liga|esp\.1|primera|ea sports/i.test(hayLeague)
          ) {
            return false;
          }
        } else if (lf === 'hypermotion') {
          if (!/hypermotion|segunda|la\s*liga\s*2|esp\.2/.test(hayLeague)) return false;
        } else if (lf === 'europa') {
          if (!/europa league|uefa\.europa|europa/.test(hayLeague)) return false;
        } else if (lf === 'world') {
          if (!/world|fifa|nations|liga de naciones|euro|qualif|copa america|mundial|internacional|selecciones|friendly|amistoso/.test(hayLeague)) {
            return false;
          }
        } else if (!calendarScope && !hayLeague.includes(lf) && !hayCompact.includes(lfCompact)) {
          return false;
        }
      }
      if (!matchesFootballSearchFilter(m, deferredSearchQuery)) return false;
      if (favoritesOnly) {
        const prefIdx = pickPreferredChannelIndex(m.channels, lang, langFilter === 'ZH');
        const primaryCh = prefIdx >= 0 ? m.channels[prefIdx] : m.channels[0];
        const favId = buildChannelFavId(
          primaryCh?.sourceUrl || m.eventId || m.id,
          `${m.homeTeam} vs ${m.awayTeam}`
        );
        if (!isChannelFavorited(favId)) return false;
      }
      return true;
    });
  }, [
    displayMatches,
    statusTab,
    deferredSearchQuery,
    langFilter,
    leagueFilter,
    calendarScope,
    brandFilter,
    favoritesOnly,
    isChannelFavorited,
    lang,
  ]);

  const groupedCompetitions = useMemo(() => {
    const getKickoffMs = (m: FootballMatchboardItem) => {
      if (typeof m.kickoffMs === 'number' && m.kickoffMs > 0) return m.kickoffMs;
      const parsed = Date.parse(m.kickoffIso || '');
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    if (isTeamCalendarScope && filteredMatches.length > 0) {
      const timelineTitle =
        calendarScope === 'espana'
          ? pickLang(lang, {
              es: 'Selección Española · Calendario de toda la temporada',
              ca: 'Selecció Espanyola · Calendari de tota la temporada',
              en: 'Spain National Team · Full-Season Schedule',
              zh: '西班牙国家队 · 全赛季赛程',
              rif: 'Tarbaεt n Spanya · Lbaramij n ussegwas',
            })
          : calendarScope === 'barca_madrid'
          ? pickLang(lang, {
              es: 'Calendario FC Barcelona y Real Madrid · Toda la temporada',
              ca: 'Calendari FC Barcelona i Real Madrid · Tota la temporada',
              en: 'FC Barcelona & Real Madrid · Full-Season Schedule',
              zh: '巴塞罗那与皇家马德里 · 全赛季赛程',
              rif: 'Barça d Real Madrid · Lbaramij n ussegwas',
            })
          : calendarScope === 'barcelona'
          ? pickLang(lang, {
              es: 'Calendario FC Barcelona · Todos los próximos partidos',
              ca: 'Calendari FC Barcelona · Tots els pròxims partits',
              en: 'FC Barcelona Schedule · All upcoming fixtures',
            })
          : pickLang(lang, {
              es: 'Calendario Real Madrid · Todos los próximos partidos',
              ca: 'Calendari Real Madrid · Tots els pròxims partits',
              en: 'Real Madrid Schedule · All upcoming fixtures',
            });

      const sortedTimeline = [...filteredMatches].sort((a, b) => {
        const stateRank = (s: string) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
        if (stateRank(a.statusState) !== stateRank(b.statusState)) {
          return stateRank(a.statusState) - stateRank(b.statusState);
        }
        const aMs = getKickoffMs(a);
        const bMs = getKickoffMs(b);
        if (a.statusState === 'finished') {
          if (aMs !== bMs) return bMs - aMs;
        } else if (aMs !== bMs) {
          return aMs - bMs;
        }
        return a.kickoffTime.localeCompare(b.kickoffTime);
      });

      return [
        {
          key: `team-timeline-${calendarScope}`,
          groupTitle: timelineTitle,
          regionName: 'España',
          regionFlagUrl: 'https://flagcdn.com/w40/es.png',
          items: sortedTimeline,
        },
      ];
    }

    const groups: {
      key: string;
      groupTitle: string;
      regionName: string;
      regionFlagUrl: string;
      items: FootballMatchboardItem[];
    }[] = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const item of filteredMatches) {
      const key = `${item.leagueSlug}-${item.groupTitle}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          groupTitle: item.groupTitle,
          regionName: item.regionName,
          regionFlagUrl: item.regionFlagUrl,
          items: [],
        };
        map.set(key, grp);
        groups.push(grp);
      }
      grp.items.push(item);
    }

    for (const grp of groups) {
      grp.items.sort((a, b) => {
        if (a.statusState === 'live' && b.statusState !== 'live') return -1;
        if (b.statusState === 'live' && a.statusState !== 'live') return 1;

        const aMs = getKickoffMs(a);
        const bMs = getKickoffMs(b);
        const aDay = a.kickoffIso?.slice(0, 10) || '';
        const bDay = b.kickoffIso?.slice(0, 10) || '';
        if (calendarScope && aDay && bDay && aDay !== bDay) {
          return aMs - bMs;
        }

        const aClubTier = getClubHighlightTier(a.homeTeam, a.awayTeam);
        const bClubTier = getClubHighlightTier(b.homeTeam, b.awayTeam);
        if (aClubTier !== bClubTier) return bClubTier - aClubTier;
        const aHasEs = a.spanishBroadcaster ? 1 : 0;
        const bHasEs = b.spanishBroadcaster ? 1 : 0;
        if (aHasEs !== bHasEs) return bHasEs - aHasEs;
        if (aMs !== bMs) return aMs - bMs;
        return a.kickoffTime.localeCompare(b.kickoffTime);
      });
    }

    groups.sort((a, b) => {
      const aLive = a.items.some((m) => m.statusState === 'live') ? 1000 : 0;
      const bLive = b.items.some((m) => m.statusState === 'live') ? 1000 : 0;
      const aFeat = a.items.some((m) => isPrioritySpanishHighlightMatch(m.homeTeam, m.awayTeam)) ? 260 : 0;
      const bFeat = b.items.some((m) => isPrioritySpanishHighlightMatch(m.homeTeam, m.awayTeam)) ? 260 : 0;
      const aBest = a.items.reduce(
        (max, m) => Math.max(max, getLeaguePriorityRank(m.leagueSlug, a.groupTitle, m.homeTeam, m.awayTeam)),
        0
      );
      const bBest = b.items.reduce(
        (max, m) => Math.max(max, getLeaguePriorityRank(m.leagueSlug, b.groupTitle, m.homeTeam, m.awayTeam)),
        0
      );
      return bLive + bFeat + bBest - (aLive + aFeat + aBest);
    });

    return groups;
  }, [filteredMatches, isTeamCalendarScope, calendarScope, lang]);

  const handleOpenMatchSheet = useCallback(
    (item: FootballMatchboardItem, defaultTab: MatchSheetTab = 'signals') => {
      triggerHaptic('light');
      setSheetTab(defaultTab);
      setSelectedMatchId(item.id);
      loadMatchDetails(item, true);
    },
    [loadMatchDetails]
  );

  const handleQuickWatch = useCallback(
    async (e: React.MouseEvent, item: FootballMatchboardItem, channelIndex = 0, preferNative = false) => {
      e.stopPropagation();
      triggerHaptic('medium');
      // The central player resolves missing RBTV sources on every initial playback.
      // Do not wait twice here; if the row has no feeds, its sheet still starts the lookup.
      if (item.channels.length > 0) {
        const nativeIdx = item.channels.findIndex(t => isNativeRbtvSignal(t) && t.health?.status !== 'down');
        // A primary Watch action starts at index zero so central enrichment can
        // prioritize RBTV even when the row's original health ranking chose another index.
        const preferred = preferNative && nativeIdx >= 0 ? nativeIdx : channelIndex;
        const chosen = item.channels[preferred];
        const channels = preferNative && nativeIdx < 0 && chosen && preferred !== 0
          ? [chosen, ...item.channels.filter((_, idx) => idx !== preferred)] : item.channels;
        onPlaySportsMatch(toSportsMatch({ ...item, channels }, lang),
          preferNative && nativeIdx < 0 ? 0 : preferred);
      } else {
        handleOpenMatchSheet(item, 'signals');
      }
    },
    [onPlaySportsMatch, lang, handleOpenMatchSheet]
  );

  const selectedSportsMatch = selectedMatchObj ? toSportsMatch(selectedMatchObj, lang) : null;
  const selectedMatchDetails = selectedMatchObj ? detailsMap[selectedMatchObj.id] || null : null;

  const competitionTabs = useMemo(
    () => [
      { id: '', label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All', zh: '全部', rif: 'Akk' }) },
      { id: 'laliga', label: 'LaLiga' },
      { id: 'champions', label: 'Champions' },
      { id: 'barca_madrid', label: pickLang(lang, { es: 'Barça y Madrid', ca: 'Barça i Madrid', en: 'Barça & Madrid', zh: '巴萨与皇马', rif: 'Barça d Madrid' }) },
      { id: 'espana', label: pickLang(lang, { es: 'Selección', ca: 'Selecció', en: 'Spain NT', zh: '西班牙队', rif: 'Spanya' }) },
      { id: 'premier', label: 'Premier' },
      { id: 'europa', label: 'Europa' },
      { id: 'serie a', label: 'Serie A' },
      { id: 'bundesliga', label: 'Bundesliga' },
    ],
    [lang]
  );

  return (
    <>
      <div className="space-y-3">
        {/* Single unified OLED competition carousel + compact date selector */}
        <div className="rtv-fixture-toolbar">
          <div data-testid="football-filter-rail" className="rtv-fixture-competitions rtv-scroll-fade-x no-scrollbar" role="group" aria-label={pickLang(lang,{es:'Competiciones',ca:'Competicions',en:'Competitions'})}>
            {competitionTabs.map((comp) => {
              const isActive =
                comp.id === ''
                  ? !leagueFilter && !calendarScope
                  : leagueFilter === comp.id || calendarScope === comp.id;
              return (
                <button
                  key={comp.id || 'all-competitions'}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    triggerHaptic('light');
                    setStatusTab('all');
                    if (comp.id === '') {
                      if (onClearCalendarScope) {
                        onClearCalendarScope();
                      } else {
                        onSelectLeagueFilter?.('');
                        onSearchQueryChange('');
                      }
                      setDayOffset(0);
                    } else {
                      onSearchQueryChange('');
                      onSelectLeagueFilter?.(comp.id);
                    }
                  }}
                  className={`min-h-11 px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors ${
                    isActive
                      ? 'bg-white text-black shadow-sm'
                      : 'bg-[#121218] text-[#C2C6D4] hover:text-white hover:bg-[#1a1a22]'
                  }`}
                >
                  {comp.label}
                </button>
              );
            })}
          </div>

          {calendarScope ? (
            dayOffset !== 0 ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setDayOffset(0);
                  setStatusTab('all');
                }}
                className="min-h-10 px-3.5 rounded-xl bg-[#121218] text-xs font-semibold text-zinc-100 hover:bg-[#1a1a22] whitespace-nowrap cursor-pointer shrink-0 inline-flex items-center gap-1.5 transition-colors"
              >
                <Calendar className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: 'Volver a hoy',
                    ca: 'Tornar a avui',
                    en: 'Back to today',
                    zh: '返回今天',
                    rif: 'Uɣal ɣer assa',
                  })}
                </span>
              </button>
            ) : (
              <span className="min-h-10 px-3 rounded-xl bg-[#121218] text-[11px] font-semibold text-zinc-400 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: 'Próximos 30 días',
                    ca: 'Pròxims 30 dies',
                    en: 'Next 30 days',
                  })}
                </span>
              </span>
            )
          ) : (
            <div className="rtv-fixture-date inline-flex items-center gap-0.5 rounded-xl bg-[#121218] p-1 shrink-0 max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setDayOffset((d) => Math.max(-30, d - 1));
                  setStatusTab('all');
                }}
                aria-label={pickLang(lang, {
                  es: 'Día anterior',
                  ca: 'Dia anterior',
                  en: 'Previous day',
                  zh: '前一天',
                  rif: 'Ass iɛeddan',
                })}
                className="min-w-11 min-h-11 rounded-lg flex items-center justify-center text-[#C2C6D4] hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-0.5">
                {([-1, 0, 1] as const).map((offsetVal) => {
                  const lbl =
                    offsetVal === -1
                      ? pickLang(lang, { es: 'Ayer', ca: 'Ahir', en: 'Yesterday' })
                      : offsetVal === 0
                      ? pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today' })
                      : pickLang(lang, { es: 'Mañana', ca: 'Demà', en: 'Tomorrow' });
                  const selected = dayOffset === offsetVal;
                  return (
                    <button
                      key={offsetVal}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setDayOffset(offsetVal);
                        setStatusTab('all');
                      }}
                      className={`min-h-11 px-3 rounded-lg text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        selected
                          ? 'bg-white text-black'
                          : 'text-[#C2C6D4] hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <label className="relative px-2.5 min-w-11 min-h-11 rounded-lg flex items-center justify-center gap-1.5 text-[13px] font-semibold text-white whitespace-nowrap cursor-pointer hover:bg-white/[0.07] transition-colors shrink-0">
                <Calendar className="w-4 h-4 text-[#A78BFA] shrink-0" />
                {!(dayOffset >= -1 && dayOffset <= 1) && <span>{activeDateLabel}</span>}
                <input
                  type="date"
                  value={activeDateInfo.isoDate}
                  aria-label={pickLang(lang, {
                    es: 'Elegir fecha del calendario',
                    ca: 'Triar data del calendari',
                    en: 'Pick calendar date',
                    zh: '选择赛季日期',
                    rif: 'Fren ass deg lbaramij',
                  })}
                  onChange={(e) => {
                    const offset = computeDayOffsetFromIsoDate(e.target.value);
                    if (offset !== null) {
                      triggerHaptic('light');
                      setDayOffset(Math.max(-30, Math.min(365, offset)));
                      setStatusTab('all');
                    }
                  }}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setDayOffset((d) => Math.min(365, d + 1));
                  setStatusTab('all');
                }}
                aria-label={pickLang(lang, {
                  es: 'Día siguiente',
                  ca: 'Dia següent',
                  en: 'Next day',
                  zh: '下一天',
                  rif: 'Ass i d-yegguren',
                })}
                className="min-w-11 min-h-11 rounded-lg flex items-center justify-center text-[#C2C6D4] hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {loading && matches.length === 0 ? (
          <div className="space-y-3" role="status" aria-busy="true">
            <div className="px-4 py-2.5 rounded-xl bg-[#121218] flex items-center gap-2.5 text-xs font-semibold text-[#B0B3C0]">
              <span className="w-2 h-2 rounded-full bg-[#9146FF] animate-pulse shrink-0" />
              <span>
                {calendarScope
                  ? pickLang(lang, {
                      es: 'Cargando próximos partidos de esta competición...',
                      ca: 'Carregant pròxims partits d’aquesta competició...',
                      en: 'Loading upcoming fixtures for this competition...',
                    })
                  : pickLang(lang, {
                      es: 'Cargando agenda deportiva...',
                      ca: 'Carregant agenda esportiva...',
                      en: 'Loading sports schedule...',
                    })}
              </span>
            </div>
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-[#121218] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 skeleton-shimmer"
                >
                  <div className="flex-1 space-y-3">
                    <div className="w-28 h-3 rounded bg-white/[0.07]" />
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 flex-1">
                        <div className="w-9 h-9 rounded-full bg-white/[0.08] shrink-0" />
                        <div className="w-28 h-4 rounded bg-white/[0.08]" />
                      </div>
                      <div className="w-16 h-8 rounded-lg bg-white/[0.06] shrink-0" />
                      <div className="flex items-center gap-2.5 flex-1 justify-end">
                        <div className="w-28 h-4 rounded bg-white/[0.08]" />
                        <div className="w-9 h-9 rounded-full bg-white/[0.08] shrink-0" />
                      </div>
                    </div>
                  </div>
                  <div className="lg:w-[240px] h-11 rounded-xl bg-white/[0.08] shrink-0" />
                </div>
              ))}
            </div>
          </div>
        ) : groupedCompetitions.length === 0 ? (
          fetchError ? (
            <ErrorState
              lang={lang}
              title={pickLang(lang, {
                es: 'No se pudo cargar la cartelera de partidos',
                ca: 'No s’ha pogut carregar la cartellera de partits',
                en: 'Could not load the match schedule',
              })}
              cause={pickLang(lang, {
                es: 'Comprueba tu conexión e inténtalo de nuevo.',
                ca: 'Comprova la connexió i torna-ho a provar.',
                en: 'Check your connection and try again.',
              })}
              onRetry={() => {
                triggerHaptic('light');
                void fetchBoard(false);
              }}
            />
          ) : (
            <div className="rtv-fixture-empty text-center space-y-4">
              <Calendar aria-hidden="true" className="mx-auto w-9 h-9 text-[#C4B5FD]" />
              <p className="text-sm text-zinc-200 font-semibold">
                {favoritesOnly
                  ? pickLang(lang, {
                      es: 'No tienes partidos favoritos guardados para este filtro.',
                      ca: 'No tens partits favorits desats per a aquest filtre.',
                      en: 'No favorite matches saved for this filter.',
                    })
                  : statusTab === 'live'
                  ? pickLang(lang, {
                      es: 'No hay partidos en directo ahora mismo.',
                      ca: 'No hi ha partits en directe ara mateix.',
                      en: 'No live matches right now.',
                    })
                  : calendarScope
                  ? pickLang(lang, {
                      es: 'No hay partidos programados en las próximas fechas con estos filtros.',
                      ca: 'No hi ha partits programats en les pròximes dates amb aquests filtres.',
                      en: 'No scheduled fixtures found in upcoming dates with these filters.',
                    })
                  : !searchQuery.trim() && !leagueFilter && brandFilter === 'all'
                  ? pickLang(lang, {
                      es: 'No hay partidos este día.',
                      ca: 'No hi ha partits aquest dia.',
                      en: 'No matches scheduled on this day.',
                    })
                  : pickLang(lang, {
                      es: 'No hay partidos con estos filtros.',
                      ca: 'No hi ha partits amb aquests filtres.',
                      en: 'No matches match these filters.',
                    })}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!calendarScope && !favoritesOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setDayOffset((d) => Math.min(365, d + 1));
                      setStatusTab('all');
                    }}
                    className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-[13px] font-bold cursor-pointer active:scale-95 transition-all"
                  >
                    {pickLang(lang, {
                      es: 'Ir al próximo día',
                      ca: 'Anar al pròxim dia',
                      en: 'Jump to next day',
                    })}
                  </button>
                )}
                {statusTab !== 'all' && matches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setStatusTab('all')}
                    className="min-h-11 px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[#8B5CF6] text-white text-[13px] font-bold cursor-pointer active:scale-95 transition-all"
                  >
                    {pickLang(lang, {
                      es: 'Ver todos los partidos',
                      ca: 'Veure tots els partits',
                      en: 'View all matches',
                    })}
                  </button>
                )}
                {(Boolean(searchQuery.trim()) ||
                  Boolean(leagueFilter) ||
                  brandFilter !== 'all' ||
                  langFilter === 'ZH' ||
                  favoritesOnly ||
                  dayOffset !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setDayOffset(0);
                      setStatusTab('all');
                      if (onResetFilters) {
                        onResetFilters();
                      } else if (onClearCalendarScope) {
                        onClearCalendarScope();
                      } else {
                        onSearchQueryChange('');
                      }
                    }}
                    className="min-h-11 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-[13px] font-bold cursor-pointer active:scale-95 transition-all"
                  >
                    {pickLang(lang, {
                      es: 'Limpiar filtros',
                      ca: 'Netejar filtres',
                      en: 'Clear filters',
                    })}
                  </button>
                )}
              </div>

              {/* Guaranteed 1-tap football fallback: Movistar LaLiga TV DIAL 54 & Sports TV Channels */}
              <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-2.5">
                {onOpenDial54 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onOpenDial54();
                    }}
                    className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-[13px] font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Movistar LaLiga TV · DIAL 54</span>
                  </button>
                )}
                {onOpenSportsChannels && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenSportsChannels();
                    }}
                    className="min-h-11 px-4 rounded-xl bg-[#151518] hover:bg-[#1e1e24] border border-white/15 text-zinc-100 text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                  >
                    <Radio className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>{pickLang(lang, { es: 'Ver Canales TV Deportivos', ca: 'Veure Canals TV Esportius', en: 'Watch Sports TV Channels' })}</span>
                  </button>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-4">
            {groupedCompetitions.map((group) => (
              <section key={group.key} className="space-y-2.5">
                <div className="px-0.5 pt-2 flex items-center gap-2.5">
                  <RegionFlagImg
                    src={group.regionFlagUrl}
                    alt={group.regionName}
                    groupTitle={group.groupTitle}
                  />
                  <h3 className="font-display text-sm sm:text-base font-bold text-white leading-snug tracking-tight break-words">
                    {formatLocalizedCompetitionTitle(group.groupTitle, lang)}
                  </h3>
                </div>

                <div className="space-y-3">
                  {group.items.map((item) => (
                    <FootballMatchRow
                      key={item.id}
                      item={item}
                      lang={lang}
                      shareRoomId={shareRoomId}
                      isLiveScoreStale={snapshotLiveScoreStale && item.statusState === 'live'}
                      showLeagueBadge={isTeamCalendarScope}
                      showZhIndicator={langFilter === 'ZH' || brandFilter === 'china_football'}
                      activeVideoRawUrl={activeVideoRawUrl}
                      activeMultiUrls={activeMultiUrls}
                      loadingItemId={loadingItemId}
                      isChannelFavorited={isChannelFavorited}
                      onToggleChannelFavorite={onToggleChannelFavorite}
                      onOpenMatchSheet={(m) => handleOpenMatchSheet(m, 'signals')}
                      onQuickWatch={handleQuickWatch}
                      onLoadNativeSignals={loadNativeSignals}
                      nativeSignalsLoading={Boolean(nativeLoading[item.id])}
                      onAddToMultiScreen={onAddToMultiScreen}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <FootballMatchDetailSheet
        lang={lang}
        shareRoomId={shareRoomId}
        showZhIndicator={langFilter === 'ZH' || brandFilter === 'china_football'}
        selectedMatchObj={selectedMatchObj}
        selectedSportsMatch={selectedSportsMatch}
        selectedMatchDetails={selectedMatchDetails}
        sheetTab={sheetTab}
        setSheetTab={setSheetTab}
        activeVideoRawUrl={activeVideoRawUrl}
        loadingItemId={loadingItemId}
        loadingDetailId={loadingDetailId}
        nativeSignalsLoading={Boolean(selectedMatchId && nativeLoading[selectedMatchId])}
        onClose={() => {
          setSelectedMatchId(null);
          setRequestedMatchSlug(null);
        }}
        onLoadDetails={loadMatchDetails}
        onPlaySportsMatch={onPlaySportsMatch}
        onPlaySecondaryChannel={onPlaySecondaryChannel}
      />
    </>
  );
};
