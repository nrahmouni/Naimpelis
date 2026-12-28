/**
 * @module RbtvLiveFeedBoard
 * @description Clean, native RBTV+ dynamic Football matchboard (`sportType=1`).
 * - Exclusively football schedule with automatic 45s visibility-aware updates.
 * - Centralized canonical match state & local timezone formatting (never shows
 *   future fixtures as live, never confuses signal presence with live status).
 * - Official team crests enriched from ESPN / FotMob with clean monogram fallback.
 * - Full tactile + D-Pad/physical remote navigation (`data-tv-focusable`).
 * - Direct integration with RiffanTV's central HLS player & multi-screen mode.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Columns2,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Tv,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  FootballMatchboardItem,
  MultiScreenSourceInput,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  formatCanonicalKickoffTime,
  resolveCanonicalMatchState,
  sanitizeMatchScoreValue,
} from '../../../shared/sportsMatchState';
import type {
  RbtvLiveCatalogResponse,
  RbtvLiveMatchItem,
  RbtvMatchStreamsResponse,
  RbtvResolvedChannel,
  RbtvSportCountEntry,
} from './rbtvTypes';
import { buildRbtvProxyUrl, buildSportsMatchFromRbtv } from './rbtvFixtureSignals';
import { prioritizeRbtvChannels } from '../../../shared/rbtvChannelPriority';
import {
  matchesRbtvCompetitionFilter,
  type RbtvCompetitionFilterId,
} from '../../../shared/rbtvCompetitionFilters';
import { BentoMatchCard } from '../sports/BentoMatchCard';
import { toSportsMatch } from '../sports/FootballMatchboardParts';
import { formatLocalKickoffDateLabel, formatLocalKickoffTime } from '../../utils/localMatchTime';

type RbtvStatusTab = 'all' | 'live' | 'upcoming' | 'finished';

type UnifiedRbtvEntry =
  | {
      kind: 'rbtv';
      key: string;
      phase: 'live' | 'upcoming' | 'finished';
      kickoffMs: number;
      title: string;
      competitionName: string;
      countryName: string;
      competitionLogoUrl: string;
      homeName: string;
      homeLogoUrl: string;
      awayName: string;
      awayLogoUrl: string;
      homeScore: number | string | null;
      awayScore: number | string | null;
      minuteText: string;
      statusLabel: string;
      match: RbtvLiveMatchItem;
    }
  | {
      kind: 'calendar';
      key: string;
      phase: 'live' | 'upcoming' | 'finished';
      kickoffMs: number;
      title: string;
      competitionName: string;
      countryName: string;
      competitionLogoUrl: string;
      homeName: string;
      homeLogoUrl: string;
      awayName: string;
      awayLogoUrl: string;
      homeScore: number | string | null;
      awayScore: number | string | null;
      minuteText: string;
      statusLabel: string;
      kickoffDateLabel: string;
      kickoffClock: string;
      boardItem: FootballMatchboardItem;
    };

interface RbtvLiveFeedBoardProps {
  lang: AppLanguage;
  externalQuery?: string;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  sectionsSlot?: React.ReactNode;
}

const PINNED_SPORT_IDS = [0, 1, 2, 3, 14, 7, 6, 13, 4, 8, 9, 11, 16, 15, 12, 10, 90];
const INITIAL_VISIBLE_LIMIT = 50;
const AUTO_REFRESH_MS = 45_000;

function getSportLabel(entry: RbtvSportCountEntry, lang: AppLanguage): string {
  return pickLang(lang, {
    es: entry.labelEs,
    ca: entry.labelCa,
    en: entry.labelEn,
  });
}

function normalizeSearch(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function centerTabInScrollStrip(el: HTMLElement | null) {
  if (!el) return;
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({
    behavior: prefersReduced ? 'auto' : 'smooth',
    inline: 'center',
    block: 'nearest',
  });
}

export const RbtvLiveFeedBoard: React.FC<RbtvLiveFeedBoardProps> = ({
  lang,
  externalQuery = '',
  onPlaySportsMatch,
  onPlaySecondaryChannel,
  sectionsSlot,
}) => {
  const [selectedSport, setSelectedSport] = useState<number>(0);
  const [competitionFilter, setCompetitionFilter] = useState<RbtvCompetitionFilterId>('');
  const [calendarMatches, setCalendarMatches] = useState<FootballMatchboardItem[]>([]);
  const [loadingCalendar, setLoadingCalendar] = useState<boolean>(false);
  const [statusTab, setStatusTab] = useState<RbtvStatusTab>('all');
  const [hasUserPickedTab, setHasUserPickedTab] = useState(false);
  const [searchQuery, setSearchQuery] = useState<string>(externalQuery);
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_VISIBLE_LIMIT);

  const [catalog, setCatalog] = useState<RbtvLiveCatalogResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [resolvingMatchId, setResolvingMatchId] = useState<number | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<number | null>(null);
  const [streamsByMatchId, setStreamsByMatchId] = useState<
    Record<number, RbtvMatchStreamsResponse>
  >({});
  const [streamErrorByMatchId, setStreamErrorByMatchId] = useState<Record<number, string>>({});

  const abortRef = useRef<AbortController | null>(null);
  const calendarAbortRef = useRef<AbortController | null>(null);
  const localTimeZone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid',
    []
  );

  useEffect(() => {
    if (externalQuery && externalQuery !== searchQuery) {
      setSearchQuery(externalQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalQuery]);

  const loadCatalog = useCallback(
    async (sportId: number, opts?: { forceRefresh?: boolean; silent?: boolean }) => {
      const forceRefresh = Boolean(opts?.forceRefresh);
      const silent = Boolean(opts?.silent);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setErrorMsg(null);
      }

      try {
        const apiLang = lang === 'en' ? 'en' : 'es';
        const refreshParam = forceRefresh ? '&refresh=1' : '';
        const res = await fetch(
          `/api/rbtv/live-matches?sportType=${sportId}&lang=${apiLang}${refreshParam}`,
          { signal: controller.signal }
        );
        const json = (await res.json().catch(() => null)) as RbtvLiveCatalogResponse | null;
        if (controller.signal.aborted) return;

        if (!res.ok || !json?.success) {
          if (!silent) {
            setErrorMsg(
              json?.error ||
                pickLang(lang, {
                  es: 'No se pudo cargar la cartelera de RBTV+.',
                  ca: 'No s’ha pogut carregar la cartellera de RBTV+.',
                  en: 'Could not load RBTV+ schedule.',
                })
            );
          }
          return;
        }
        setCatalog(json);
        setErrorMsg(null);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!silent) {
          setErrorMsg(
            pickLang(lang, {
              es: 'Error de conexión al consultar los partidos de RBTV+.',
              ca: 'Error de connexió en consultar els partits de RBTV+.',
              en: 'Connection error loading RBTV+ matches.',
            })
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [lang]
  );

  useEffect(() => {
    void loadCatalog(selectedSport, { forceRefresh: false, silent: false });
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadCatalog(selectedSport, { forceRefresh: true, silent: true });
      }
    }, AUTO_REFRESH_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadCatalog(selectedSport, { forceRefresh: false, silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      abortRef.current?.abort();
    };
  }, [selectedSport, loadCatalog]);

  useEffect(() => {
    if (!competitionFilter) {
      calendarAbortRef.current?.abort();
      setCalendarMatches([]);
      setLoadingCalendar(false);
      return;
    }
    calendarAbortRef.current?.abort();
    const ctrl = new AbortController();
    calendarAbortRef.current = ctrl;
    setLoadingCalendar(true);

    const params = new URLSearchParams({
      calendar: competitionFilter,
      lang,
      tz: localTimeZone,
    });

    void fetch(`/api/sports/football-board?${params.toString()}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (ctrl.signal.aborted) return;
        const incoming: FootballMatchboardItem[] = Array.isArray(data?.matches) ? data.matches : [];
        setCalendarMatches(incoming);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCalendarMatches([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingCalendar(false);
      });

    return () => {
      ctrl.abort();
    };
  }, [competitionFilter, lang, localTimeZone]);

  const handleSelectSport = (sportId: number) => {
    triggerHaptic('light');
    setSelectedSport(sportId);
    if (sportId !== 0 && sportId !== 1) {
      setCompetitionFilter('');
    }
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
    setExpandedMatchId(null);
    setHasUserPickedTab(false);
    setStatusTab(sportId === 0 ? 'live' : 'all');
  };

  const handleSelectCompetitionFilter = (nextFilter: RbtvCompetitionFilterId) => {
    triggerHaptic('light');
    setCompetitionFilter(nextFilter);
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
    setExpandedMatchId(null);
    if (nextFilter) {
      if (selectedSport !== 1) {
        setSelectedSport(1);
      }
      setHasUserPickedTab(true);
      setStatusTab('all');
    } else {
      setHasUserPickedTab(false);
      setStatusTab(selectedSport === 0 ? 'live' : 'all');
    }
  };

  const competitionTabs = useMemo<Array<{ id: RbtvCompetitionFilterId; label: string }>>(
    () => [
      { id: '', label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All', zh: '全部', rif: 'Akk' }) },
      { id: 'laliga', label: 'LaLiga' },
      {
        id: 'barca_madrid',
        label: pickLang(lang, {
          es: 'Barça y Madrid',
          ca: 'Barça i Madrid',
          en: 'Barça & Madrid',
          zh: '巴萨与皇马',
          rif: 'Barça d Madrid',
        }),
      },
      {
        id: 'champions',
        label: pickLang(lang, {
          es: 'Champions masculino',
          ca: 'Champions masculí',
          en: "Men's Champions",
          zh: '男足欧冠',
        }),
      },
      { id: 'premier', label: 'Premier' },
      { id: 'seriea', label: 'Serie A' },
      { id: 'europa', label: 'Europa' },
      { id: 'bundesliga', label: 'Bundesliga' },
    ],
    [lang]
  );

  const orderedSports = useMemo(() => {
    const raw = catalog?.counts || [];
    if (raw.length === 0) return [];
    const byId = new Map<number, RbtvSportCountEntry>(raw.map((s) => [s.id, s]));
    const pinned: RbtvSportCountEntry[] = [];
    for (const id of PINNED_SPORT_IDS) {
      const entry = byId.get(id);
      if (!entry) continue;
      if (
        id === 0 ||
        id === 1 ||
        id === 2 ||
        id === 3 ||
        id === 90 ||
        entry.count > 0 ||
        id === selectedSport
      ) {
        pinned.push(entry);
      }
    }
    return pinned;
  }, [catalog, selectedSport]);

  // Normalize all matches (all sports) through the single centralized state engine
  const normalizedMatches = useMemo(() => {
    const raw = catalog?.matches || [];
    const nowMs = Date.now();
    return raw.map((m) => {
      const canonical = resolveCanonicalMatchState({
        rawState: m.phase,
        statusCode: m.statusCode,
        kickoffMs: m.kickoffMs,
        nowMs,
      });
      const hs = sanitizeMatchScoreValue(m.homeScore, canonical.statusState);
      const as = sanitizeMatchScoreValue(m.awayScore, canonical.statusState);
      return {
        ...m,
        phase: canonical.statusState,
        homeScore: hs === '-' ? null : Number(hs),
        awayScore: as === '-' ? null : Number(as),
        minuteText: canonical.statusState === 'upcoming' ? '' : m.minuteText,
        statusLabel:
          canonical.statusState === 'upcoming'
            ? pickLang(lang, { es: 'Por empezar', ca: 'Per començar', en: 'Scheduled' })
            : canonical.statusState === 'finished'
            ? pickLang(lang, { es: 'Final', ca: 'Final', en: 'Final' })
            : m.statusLabel || pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' }),
      };
    });
  }, [catalog, lang]);

  // Unified pool: pure RBTV when no competition filter is active;
  // RBTV live/scheduled + deduped upcoming competition calendar when a league filter is active.
  const unifiedMatches = useMemo<UnifiedRbtvEntry[]>(() => {
    const rbtvFiltered = competitionFilter
      ? normalizedMatches.filter((m) =>
          matchesRbtvCompetitionFilter(
            {
              sportType: m.sportType,
              countryName: m.countryName,
              competitionName: m.competitionName,
              homeTeam: m.homeTeam?.name,
              awayTeam: m.awayTeam?.name,
              title: m.title,
            },
            competitionFilter
          )
        )
      : normalizedMatches;

    const entries: UnifiedRbtvEntry[] = rbtvFiltered.map((m) => ({
      kind: 'rbtv',
      key: `rbtv-m-${m.matchId}`,
      phase: m.phase,
      kickoffMs: m.kickoffMs || 0,
      title: m.title,
      competitionName: m.competitionName || m.countryName || 'Fútbol',
      countryName: m.countryName || '',
      competitionLogoUrl: m.competitionLogoUrl || m.countryFlagUrl || '',
      homeName: m.homeTeam?.name || m.title,
      homeLogoUrl: m.homeTeam?.logoUrl || '',
      awayName: m.awayTeam?.name || '',
      awayLogoUrl: m.awayTeam?.logoUrl || '',
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      minuteText: m.minuteText,
      statusLabel: m.statusLabel,
      match: m,
    }));

    if (!competitionFilter || calendarMatches.length === 0) {
      return entries;
    }

    const nowMs = Date.now();
    const rbtvKeys = entries.map((e) => ({
      h: normalizeSearch(e.homeName),
      a: normalizeSearch(e.awayName),
      ms: e.kickoffMs,
    }));

    const seenCalIds = new Set<string>();
    for (const item of calendarMatches) {
      if (seenCalIds.has(item.id)) continue;
      if (
        !matchesRbtvCompetitionFilter(
          {
            sportType: 1,
            countryName: item.regionName,
            competitionName: item.leagueName || item.groupTitle,
            leagueSlug: item.leagueSlug,
            homeTeam: item.homeTeam,
            awayTeam: item.awayTeam,
            title: `${item.homeTeam} vs ${item.awayTeam}`,
          },
          competitionFilter
        )
      ) {
        continue;
      }

      const kickoffInput = item.kickoffMs || item.kickoffIso;
      const parsedKickoffMs =
        typeof item.kickoffMs === 'number' && item.kickoffMs > 0
          ? item.kickoffMs
          : item.kickoffIso
          ? Date.parse(item.kickoffIso)
          : 0;
      const safeKickoffMs = Number.isFinite(parsedKickoffMs) ? parsedKickoffMs : 0;

      const nh = normalizeSearch(item.homeTeam);
      const na = normalizeSearch(item.awayTeam);
      const alreadyInRbtv = rbtvKeys.some((rk) => {
        const sameTeams =
          (rk.h && nh && (rk.h === nh || rk.h.includes(nh) || nh.includes(rk.h))) &&
          (rk.a && na && (rk.a === na || rk.a.includes(na) || na.includes(rk.a)));
        if (!sameTeams) return false;
        if (!rk.ms || !safeKickoffMs) return true;
        return Math.abs(rk.ms - safeKickoffMs) <= 4 * 60 * 60 * 1000;
      });
      if (alreadyInRbtv) continue;
      seenCalIds.add(item.id);

      const canonical = resolveCanonicalMatchState({
        rawState: item.statusState,
        kickoffMs: safeKickoffMs || undefined,
        kickoffIso: item.kickoffIso,
        nowMs,
      });
      const hs = sanitizeMatchScoreValue(item.homeScore, canonical.statusState);
      const as = sanitizeMatchScoreValue(item.awayScore, canonical.statusState);
      const localClock = formatLocalKickoffTime(kickoffInput, item.kickoffTime, localTimeZone);
      const localDate = formatLocalKickoffDateLabel(
        kickoffInput,
        item.kickoffDateLabel,
        nowMs,
        localTimeZone
      );

      entries.push({
        kind: 'calendar',
        key: `cal-m-${item.id}`,
        phase: canonical.statusState,
        kickoffMs: safeKickoffMs,
        title: `${item.homeTeam} vs ${item.awayTeam}`,
        competitionName: item.leagueName || item.groupTitle || 'Fútbol',
        countryName: item.regionName || '',
        competitionLogoUrl: item.leagueLogoUrl || item.regionFlagUrl || '',
        homeName: item.homeTeam,
        homeLogoUrl: item.homeLogo || '',
        awayName: item.awayTeam,
        awayLogoUrl: item.awayLogo || '',
        homeScore: hs === '-' ? null : hs,
        awayScore: as === '-' ? null : as,
        minuteText: canonical.statusState === 'live' ? item.statusLabel || '' : '',
        statusLabel:
          canonical.statusState === 'upcoming'
            ? localDate || pickLang(lang, { es: 'Por empezar', ca: 'Per començar', en: 'Scheduled' })
            : canonical.statusState === 'finished'
            ? pickLang(lang, { es: 'Final', ca: 'Final', en: 'Final' })
            : item.statusLabel || pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' }),
        kickoffDateLabel: localDate,
        kickoffClock: localClock,
        boardItem: item,
      });
    }

    const phaseOrder: Record<'live' | 'upcoming' | 'finished', number> = {
      live: 0,
      upcoming: 1,
      finished: 2,
    };
    entries.sort((a, b) => {
      const po = phaseOrder[a.phase] - phaseOrder[b.phase];
      if (po !== 0) return po;
      if (a.phase === 'live' && a.kind !== b.kind) {
        return a.kind === 'rbtv' ? -1 : 1;
      }
      if (a.phase === 'finished') {
        return b.kickoffMs - a.kickoffMs;
      }
      if (a.kickoffMs && b.kickoffMs && a.kickoffMs !== b.kickoffMs) {
        return a.kickoffMs - b.kickoffMs;
      }
      return 0;
    });

    return entries;
  }, [normalizedMatches, competitionFilter, calendarMatches, lang, localTimeZone]);

  const statusCounts = useMemo(() => {
    let live = 0;
    let upcoming = 0;
    let finished = 0;
    for (const m of unifiedMatches) {
      if (m.phase === 'live') live += 1;
      else if (m.phase === 'upcoming') upcoming += 1;
      else if (m.phase === 'finished') finished += 1;
    }
    return { all: unifiedMatches.length, live, upcoming, finished };
  }, [unifiedMatches]);

  // Default to 'live' when live matches exist on All-Sports tab, else 'all'
  useEffect(() => {
    if (hasUserPickedTab || !catalog || competitionFilter) return;
    setStatusTab(selectedSport === 0 && statusCounts.live > 0 ? 'live' : 'all');
  }, [catalog, selectedSport, statusCounts.live, hasUserPickedTab, competitionFilter]);

  const filteredMatches = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return unifiedMatches.filter((m) => {
      if (statusTab !== 'all' && m.phase !== statusTab) return false;
      if (!q) return true;
      const hay = normalizeSearch(
        `${m.title} ${m.competitionName} ${m.countryName} ${m.homeName} ${m.awayName}`
      );
      return hay.includes(q);
    });
  }, [unifiedMatches, statusTab, searchQuery]);

  const visibleMatches = useMemo(
    () => filteredMatches.slice(0, visibleLimit),
    [filteredMatches, visibleLimit]
  );

  const groupedByCompetition = useMemo(() => {
    const groups: Array<{
      key: string;
      competitionName: string;
      countryName: string;
      logoUrl: string;
      items: UnifiedRbtvEntry[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const m of visibleMatches) {
      const key = `${m.competitionName || m.countryName || 'Fútbol'}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          competitionName: m.competitionName || m.countryName || 'Fútbol',
          countryName: m.countryName || '',
          logoUrl: m.competitionLogoUrl || '',
          items: [],
        };
        map.set(key, grp);
        groups.push(grp);
      }
      grp.items.push(m);
    }
    return groups;
  }, [visibleMatches]);

  const fetchStreamsForMatch = useCallback(
    async (match: RbtvLiveMatchItem): Promise<RbtvMatchStreamsResponse | null> => {
      const cached = streamsByMatchId[match.matchId];
      if (cached && cached.channels.length > 0) {
        return cached;
      }
      setResolvingMatchId(match.matchId);
      setStreamErrorByMatchId((prev) => {
        const next = { ...prev };
        delete next[match.matchId];
        return next;
      });
      try {
        const apiLang = lang === 'en' ? 'en' : 'es';
        const pathParam = match.relativePath
          ? `&path=${encodeURIComponent(match.relativePath)}`
          : '';
        const res = await fetch(
          `/api/rbtv/match-streams?matchId=${match.matchId}&sportType=${match.sportType}&lang=${apiLang}${pathParam}`
        );
        const json = (await res.json().catch(() => null)) as RbtvMatchStreamsResponse | null;
        if (!res.ok || !json?.success) {
          setStreamErrorByMatchId((prev) => ({
            ...prev,
            [match.matchId]:
              json?.error ||
              pickLang(lang, {
                es: 'No se pudieron resolver las señales de este partido.',
                ca: 'No s’han pogut resoldre els senyals d’aquest partit.',
                en: 'Could not resolve streams for this match.',
              }),
          }));
          return null;
        }
        setStreamsByMatchId((prev) => ({ ...prev, [match.matchId]: json }));
        if (json.channels.length === 0) {
          setStreamErrorByMatchId((prev) => ({
            ...prev,
            [match.matchId]: pickLang(lang, {
              es: 'Sin señal activa todavía. Se abrirá minutos antes del inicio.',
              ca: 'Sense senyal actiu encara. S’obrirà minuts abans de l’inici.',
              en: 'No active feed yet. Streams open shortly before kickoff.',
            }),
          }));
        }
        return json;
      } catch {
        setStreamErrorByMatchId((prev) => ({
          ...prev,
          [match.matchId]: pickLang(lang, {
            es: 'Error de red al buscar señales del partido.',
            ca: 'Error de xarxa en cercar senyals del partit.',
            en: 'Network error resolving match streams.',
          }),
        }));
        return null;
      } finally {
        setResolvingMatchId(null);
      }
    },
    [lang, streamsByMatchId]
  );

  const handleQuickPlayMatch = async (match: RbtvLiveMatchItem) => {
    triggerHaptic('success');
    const data = await fetchStreamsForMatch(match);
    if (!data || data.channels.length === 0) {
      setExpandedMatchId(match.matchId);
      return;
    }
    const sportsMatch = buildSportsMatchFromRbtv(match, data);
    onPlaySportsMatch(sportsMatch, 0);
  };

  const handleToggleStreamsDrawer = async (match: RbtvLiveMatchItem) => {
    triggerHaptic('light');
    if (expandedMatchId === match.matchId) {
      setExpandedMatchId(null);
      return;
    }
    setExpandedMatchId(match.matchId);
    await fetchStreamsForMatch(match);
  };

  const handlePlaySpecificChannel = (
    match: RbtvLiveMatchItem,
    streamsResponse: RbtvMatchStreamsResponse,
    channel: RbtvResolvedChannel
  ) => {
    triggerHaptic('success');
    const sportsMatch = buildSportsMatchFromRbtv(match, streamsResponse);
    const primaryId = `rbtv-live-${match.matchId}-${channel.streamId}-p`;
    const streamPrefix = `rbtv-live-${match.matchId}-${channel.streamId}-`;
    let trackIdx = sportsMatch.channels.findIndex((tr) => tr.id === primaryId);
    if (trackIdx < 0) {
      trackIdx = sportsMatch.channels.findIndex((tr) => tr.id.startsWith(streamPrefix));
    }
    onPlaySportsMatch(sportsMatch, trackIdx >= 0 ? trackIdx : 0);
  };

  const handlePlaySecondary = (match: RbtvLiveMatchItem, ch: RbtvResolvedChannel) => {
    if (!onPlaySecondaryChannel) return;
    triggerHaptic('light');
    onPlaySecondaryChannel({
      sourceUrl: buildRbtvProxyUrl(ch.signedPrimaryUrl, ch.referer),
      fallbackUrls: ch.signedBackupUrls.map((u) => buildRbtvProxyUrl(u, ch.referer)),
      title: match.title,
      subtitle: `${match.competitionName} · ${ch.label}`,
      matchId: `rbtv-live-${match.matchId}`,
    });
  };

  const statusTabs: Array<{ id: RbtvStatusTab; label: string; count: number }> = [
    { id: 'all', label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All', zh: '全部' }), count: statusCounts.all },
    { id: 'live', label: pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live', zh: '直播中' }), count: statusCounts.live },
    { id: 'upcoming', label: pickLang(lang, { es: 'Próximos', ca: 'Propers', en: 'Upcoming', zh: '未开赛' }), count: statusCounts.upcoming },
    { id: 'finished', label: pickLang(lang, { es: 'Finalizados', ca: 'Finalitzats', en: 'Finished', zh: '已结束' }), count: statusCounts.finished },
  ];

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Cartelera multideporte RBTV+',
        ca: 'Cartellera multiesport RBTV+',
        en: 'RBTV+ multi-sport schedule',
      })}
      className="space-y-3.5"
    >
      {/* Sport selector bar with optional right-pinned sections switcher */}
      {(orderedSports.length > 0 || sectionsSlot) && (
        <div className="flex items-center gap-1.5 min-w-0">
          {orderedSports.length > 0 ? (
            <div
              role="tablist"
              aria-label={pickLang(lang, { es: 'Deportes en RBTV+', ca: 'Esports a RBTV+', en: 'RBTV+ sports' })}
              className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            >
              {orderedSports.map((sport) => {
                const active = selectedSport === sport.id;
                return (
                  <button
                    key={`rbtv-sport-${sport.id}`}
                    type="button"
                    role="tab"
                    data-tv-focusable="true"
                    aria-selected={active}
                    onClick={(e) => {
                      centerTabInScrollStrip(e.currentTarget);
                      handleSelectSport(sport.id);
                    }}
                    className={`min-h-11 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      active
                        ? 'bg-white text-black'
                        : 'bg-[#101018] text-[#B8BCCB] hover:text-white hover:bg-[#171722] border border-white/[0.08]'
                    }`}
                  >
                    {sport.id === 0 && sport.count > 0 && (
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-[#E50914]' : 'bg-[#FF4D57] animate-pulse'}`}
                      />
                    )}
                    <span>{getSportLabel(sport, lang)}</span>
                    {sport.count > 0 && (
                      <span className={`tabular-nums text-[11px] ${active ? 'text-black/70' : 'text-zinc-500'}`}>
                        {sport.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 min-w-0" />
          )}

          {sectionsSlot && (
            <div className="shrink-0 pl-0.5">
              {sectionsSlot}
            </div>
          )}
        </div>
      )}

      {/* Football competition filter pills (LaLiga, Barça y Madrid, Champions masculino, Premier, Serie A...) */}
      {(selectedSport === 0 || selectedSport === 1) && (
        <div
          data-testid="rbtv-competition-filter-rail"
          role="group"
          aria-label={pickLang(lang, {
            es: 'Competiciones de fútbol',
            ca: 'Competicions de futbol',
            en: 'Football competitions',
          })}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          {competitionTabs.map((comp) => {
            const active = competitionFilter === comp.id;
            return (
              <button
                key={comp.id || 'rbtv-comp-all'}
                type="button"
                data-tv-focusable="true"
                aria-pressed={active}
                onClick={(e) => {
                  centerTabInScrollStrip(e.currentTarget);
                  handleSelectCompetitionFilter(comp.id);
                }}
                className={`min-h-11 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  active
                    ? 'bg-[#9146FF] text-white shadow-sm'
                    : 'bg-[#12121A] text-[#C2C6D4] hover:text-white hover:bg-[#1B1B26] border border-white/[0.08]'
                }`}
              >
                {comp.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Single clean toolbar: status filter pills + search + refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={pickLang(lang, { es: 'Estado del partido', ca: 'Estat del partit', en: 'Match status' })}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          {statusTabs.map((tab) => {
            const active = statusTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-tv-focusable="true"
                aria-selected={active}
                onClick={(e) => {
                  triggerHaptic('light');
                  centerTabInScrollStrip(e.currentTarget);
                  setHasUserPickedTab(true);
                  setStatusTab(tab.id);
                  setVisibleLimit(INITIAL_VISIBLE_LIMIT);
                }}
                className={`min-h-11 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-[#101018] text-[#B8BCCB] hover:text-white hover:bg-[#171722] border border-white/[0.08]'
                }`}
              >
                {tab.id === 'live' && tab.count > 0 && (
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-[#E50914]' : 'bg-[#FF4D57] animate-pulse'}`}
                  />
                )}
                <span>{tab.label}</span>
                <span className={`tabular-nums text-[11px] ${active ? 'text-black/70' : 'text-zinc-500'}`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search
              className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_VISIBLE_LIMIT);
              }}
              placeholder={pickLang(lang, {
                es: 'Equipo o liga...',
                ca: 'Equip o lliga...',
                en: 'Team or league...',
                zh: '搜索球队或联赛...',
              })}
              className="w-full min-h-11 pl-8.5 pr-8 rounded-xl bg-[#0D0D14] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={pickLang(lang, { es: 'Limpiar búsqueda', ca: 'Netejar cerca', en: 'Clear search' })}
                className="w-7 h-7 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              void loadCatalog(selectedSport, { forceRefresh: true, silent: Boolean(catalog) });
            }}
            aria-label={pickLang(lang, { es: 'Actualizar cartelera', ca: 'Actualitzar cartellera', en: 'Refresh schedule' })}
            className="min-w-11 min-h-11 rounded-xl bg-[#0D0D14] hover:bg-[#171722] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading || refreshing || loadingCalendar ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Loading skeleton (CLS = 0) */}
      {(loading && !catalog) || (loadingCalendar && visibleMatches.length === 0) ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={`rbtv-sk-${idx}`}
              aria-hidden="true"
              className="h-[172px] sm:h-[184px] rounded-[18px] bg-[#111216] border border-white/[0.06] skeleton-shimmer"
            />
          ))}
        </div>
      ) : errorMsg && !catalog ? (
        <div className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">
                {pickLang(lang, {
                  es: 'No pudimos actualizar la cartelera de RBTV+',
                  ca: 'No hem pogut actualitzar la cartellera de RBTV+',
                  en: 'Could not refresh the RBTV+ schedule',
                })}
              </p>
              <p className="text-xs text-[#A4A8B8]">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => void loadCatalog(selectedSport, { forceRefresh: true, silent: false })}
            className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
          </button>
        </div>
      ) : groupedByCompetition.length === 0 ? (
        <div className="rounded-2xl bg-[#0C0C12] border border-white/[0.08] p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-200">
            {pickLang(lang, {
              es: 'No hay partidos de fútbol para este filtro ahora mismo.',
              ca: 'No hi ha partits de futbol per a aquest filtre ara mateix.',
              en: 'No football matches for this filter right now.',
            })}
          </p>
          {(statusTab !== 'all' || searchQuery || competitionFilter !== '') && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                setHasUserPickedTab(true);
                setStatusTab('all');
                setSearchQuery('');
                setCompetitionFilter('');
              }}
              className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer"
            >
              {pickLang(lang, { es: 'Ver toda la cartelera', ca: 'Veure tota la cartellera', en: 'Show all matches' })}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {(() => {
            const expandedEntry = visibleMatches.find(
              (entry) => entry.kind === 'rbtv' && entry.match.matchId === expandedMatchId
            );
            const expandedMatch = expandedEntry?.kind === 'rbtv' ? expandedEntry.match : null;
            const expandedData = expandedMatch ? streamsByMatchId[expandedMatch.matchId] : null;
            const expandedErr = expandedMatch ? streamErrorByMatchId[expandedMatch.matchId] : '';
            const expandedResolving = expandedMatch ? resolvingMatchId === expandedMatch.matchId : false;

            return (
              <>
                {expandedMatch && (
                  <div className="rounded-2xl bg-[#111218] border border-white/[0.14] p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {expandedMatch.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {expandedMatch.competitionName || expandedMatch.countryName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedMatchId(null)}
                        aria-label={pickLang(lang, { es: 'Cerrar señales', ca: 'Tancar senyals', en: 'Close feeds' })}
                        className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {expandedResolving && !expandedData ? (
                      <div className="flex items-center gap-2 text-xs text-zinc-400 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                        <span>
                          {pickLang(lang, {
                            es: 'Resolviendo señales disponibles...',
                            ca: 'Resolent senyals disponibles...',
                            en: 'Resolving available streams...',
                          })}
                        </span>
                      </div>
                    ) : expandedErr ? (
                      <p className="text-xs text-zinc-400 py-1">{expandedErr}</p>
                    ) : expandedData && expandedData.channels.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {prioritizeRbtvChannels(expandedData.channels).map((ch, cIdx) => (
                          <div
                            key={`${expandedMatch.matchId}-${ch.streamId}-${cIdx}`}
                            className="inline-flex items-center gap-1 rounded-xl bg-black/50 border border-white/[0.1] p-1"
                          >
                            <button
                              type="button"
                              data-tv-focusable="true"
                              onClick={() =>
                                handlePlaySpecificChannel(expandedMatch, expandedData, ch)
                              }
                              className="min-h-9 px-3 rounded-lg hover:bg-white hover:text-black text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{ch.label || `Señal ${cIdx + 1}`}</span>
                            </button>
                            {onPlaySecondaryChannel && (
                              <button
                                type="button"
                                data-tv-focusable="true"
                                onClick={() => handlePlaySecondary(expandedMatch, ch)}
                                title={pickLang(lang, {
                                  es: 'Abrir en multipantalla',
                                  ca: 'Obrir en multipantalla',
                                  en: 'Open in multi-screen',
                                })}
                                aria-label={pickLang(lang, {
                                  es: 'Abrir en multipantalla',
                                  ca: 'Obrir en multipantalla',
                                  en: 'Open in multi-screen',
                                })}
                                className="w-9 h-9 rounded-lg hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <Columns2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {visibleMatches.map((entry, matchIdx) => {
                    const isTrailingMobileOrphan =
                      visibleMatches.length % 2 === 1 && matchIdx === visibleMatches.length - 1;

                    if (entry.kind === 'calendar') {
                      const item = entry.boardItem;
                      const isLive = entry.phase === 'live';
                      const isFinished = entry.phase === 'finished';
                      const hasPlayableSignals = item.channels && item.channels.length > 0;
                      const subLabel = isLive
                        ? entry.minuteText || entry.statusLabel
                        : isFinished
                        ? entry.statusLabel
                        : entry.kickoffDateLabel ||
                          pickLang(lang, { es: 'Próximo', ca: 'Proper', en: 'Upcoming' });

                      const footerSlot =
                        !isFinished && hasPlayableSignals ? (
                          <button
                            type="button"
                            data-tv-focusable="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic('success');
                              onPlaySportsMatch(toSportsMatch(item, lang), 0);
                            }}
                            className={`flex-1 min-w-0 min-h-11 px-2.5 rounded-full text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors active:scale-[0.98] border ${
                              isLive
                                ? 'bg-white/[0.11] hover:bg-white/[0.19] border-white/[0.14] text-white'
                                : 'bg-white/[0.06] hover:bg-white/[0.13] border-white/[0.08] text-zinc-100'
                            }`}
                          >
                            <Play
                              className={`w-3 h-3 fill-current shrink-0 ${
                                isLive ? 'text-[#FF4D57]' : 'text-zinc-300'
                              }`}
                            />
                            <span>
                              {isLive
                                ? pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })
                                : pickLang(lang, { es: 'Señales', ca: 'Senyals', en: 'Feeds' })}
                            </span>
                          </button>
                        ) : (
                          <span className="w-full text-center text-[11px] font-medium text-zinc-400 truncate">
                            {isFinished
                              ? entry.statusLabel
                              : [entry.kickoffDateLabel, entry.kickoffClock].filter(Boolean).join(' · ')}
                          </span>
                        );

                      return (
                        <BentoMatchCard
                          key={entry.key}
                          className={isTrailingMobileOrphan ? 'col-span-2 md:col-span-1' : ''}
                          ariaLabel={`${entry.homeName} vs ${entry.awayName} · ${subLabel}`}
                          phase={entry.phase}
                          competitionLabel={entry.competitionName}
                          competitionLogoUrl={entry.competitionLogoUrl}
                          homeName={entry.homeName}
                          homeLogoUrl={entry.homeLogoUrl}
                          awayName={entry.awayName}
                          awayLogoUrl={entry.awayLogoUrl}
                          homeScore={entry.homeScore}
                          awayScore={entry.awayScore}
                          kickoffTimeLabel={entry.kickoffClock || '--:--'}
                          subStatusLabel={subLabel}
                          footerSlot={footerSlot}
                          onCardClick={
                            !isFinished && hasPlayableSignals
                              ? () => {
                                  triggerHaptic('success');
                                  onPlaySportsMatch(toSportsMatch(item, lang), 0);
                                }
                              : undefined
                          }
                        />
                      );
                    }

                    const match = entry.match;
                    const isLive = match.phase === 'live';
                    const isFinished = match.phase === 'finished';
                    const isResolving = resolvingMatchId === match.matchId;
                    const isExpanded = expandedMatchId === match.matchId;
                    const kickoffClock = formatCanonicalKickoffTime(
                      match.kickoffMs,
                      localTimeZone,
                      '--:--'
                    );
                    const subLabel = isLive
                      ? match.minuteText || match.statusLabel
                      : isFinished
                      ? match.statusLabel
                      : formatLocalKickoffDateLabel(match.kickoffMs, undefined, Date.now(), localTimeZone) ||
                        pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today', zh: '今天' });

                    const footerSlot = !isFinished ? (
                      <>
                        <button
                          type="button"
                          data-tv-focusable="true"
                          disabled={isResolving}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickPlayMatch(match);
                          }}
                          className={`flex-1 min-w-0 min-h-11 px-2.5 rounded-full text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors active:scale-[0.98] disabled:opacity-60 border ${
                            isLive
                              ? 'bg-white/[0.11] hover:bg-white/[0.19] border-white/[0.14] text-white'
                              : 'bg-white/[0.06] hover:bg-white/[0.13] border-white/[0.08] text-zinc-100'
                          }`}
                        >
                          {isResolving ? (
                            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          ) : (
                            <Play
                              className={`w-3 h-3 fill-current shrink-0 ${
                                isLive ? 'text-[#FF4D57]' : 'text-zinc-300'
                              }`}
                            />
                          )}
                          <span>
                            {isLive
                              ? pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })
                              : pickLang(lang, { es: 'Señales', ca: 'Senyals', en: 'Feeds' })}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleStreamsDrawer(match);
                          }}
                          aria-expanded={isExpanded}
                          aria-label={pickLang(lang, {
                            es: 'Ver señales disponibles',
                            ca: 'Veure senyals disponibles',
                            en: 'View available feeds',
                          })}
                          className={`min-h-11 min-w-11 px-2 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 tabular-nums cursor-pointer transition-colors ${
                            isExpanded
                              ? 'bg-white text-black border-white'
                              : 'bg-white/[0.04] hover:bg-white/[0.11] border-white/[0.08] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {match.streamCount > 0 ? (
                            <>
                              <Radio className={`hidden sm:inline w-3 h-3 shrink-0 ${isExpanded ? 'text-black' : 'text-emerald-400'}`} aria-hidden="true" />
                              <span>{match.streamCount}</span>
                            </>
                          ) : (
                            <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      </>
                    ) : (
                      <span className="w-full text-center text-[11px] font-medium text-zinc-500">
                        {match.statusLabel}
                      </span>
                    );

                    return (
                      <BentoMatchCard
                        key={entry.key}
                        className={isTrailingMobileOrphan ? 'col-span-2 md:col-span-1' : ''}
                        ariaLabel={`${match.homeTeam?.name || match.title} vs ${match.awayTeam?.name || ''} · ${subLabel}`}
                        phase={match.phase}
                        competitionLabel={match.competitionName || match.countryName}
                        competitionLogoUrl={match.competitionLogoUrl || match.countryFlagUrl}
                        homeName={match.homeTeam?.name || match.title}
                        homeLogoUrl={match.homeTeam?.logoUrl}
                        awayName={match.awayTeam?.name || ''}
                        awayLogoUrl={match.awayTeam?.logoUrl}
                        homeScore={match.homeScore}
                        awayScore={match.awayScore}
                        kickoffTimeLabel={kickoffClock}
                        subStatusLabel={subLabel}
                        isPlaying={isExpanded}
                        footerSlot={footerSlot}
                        onCardClick={() => void handleToggleStreamsDrawer(match)}
                      />
                    );
                  })}
                </div>
              </>
            );
          })()}

          {filteredMatches.length > visibleLimit && (
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setVisibleLimit((prev) => prev + 40)}
                className="min-h-11 px-5 rounded-xl bg-[#12121A] hover:bg-[#1B1B26] border border-white/[0.1] text-xs font-semibold text-white cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {pickLang(lang, {
                  es: `Mostrar más partidos (${filteredMatches.length - visibleLimit} restantes)`,
                  ca: `Mostrar més partits (${filteredMatches.length - visibleLimit} restants)`,
                  en: `Show more matches (${filteredMatches.length - visibleLimit} more)`,
                })}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
