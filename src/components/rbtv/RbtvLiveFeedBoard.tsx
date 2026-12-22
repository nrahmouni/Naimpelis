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

type RbtvStatusTab = 'all' | 'live' | 'upcoming' | 'finished';

interface RbtvLiveFeedBoardProps {
  lang: AppLanguage;
  externalQuery?: string;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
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

function getTeamMonogram(name: string): string {
  const words = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(fc|cf|cd|sc|ac|rcd|ud|sd)$/i.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return String(words[0] || name || '?').slice(0, 2).toUpperCase();
}

interface TeamCrestProps {
  logoUrl: string;
  name: string;
}

const TeamCrest: React.FC<TeamCrestProps> = React.memo(({ logoUrl, name }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  if (!logoUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className="w-6 h-6 rounded-lg bg-white/[0.08] border border-white/[0.08] text-[10px] font-bold text-zinc-200 flex items-center justify-center shrink-0 tracking-tight"
      >
        {getTeamMonogram(name)}
      </span>
    );
  }
  return (
    <img
      src={logoUrl}
      alt={name}
      width={24}
      height={24}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-6 h-6 object-contain shrink-0"
    />
  );
});
TeamCrest.displayName = 'TeamCrest';

export const RbtvLiveFeedBoard: React.FC<RbtvLiveFeedBoardProps> = ({
  lang,
  externalQuery = '',
  onPlaySportsMatch,
  onPlaySecondaryChannel,
}) => {
  const [selectedSport, setSelectedSport] = useState<number>(0);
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

  const handleSelectSport = (sportId: number) => {
    triggerHaptic('light');
    setSelectedSport(sportId);
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
    setExpandedMatchId(null);
    setHasUserPickedTab(false);
    setStatusTab(sportId === 0 ? 'live' : 'all');
  };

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

  const statusCounts = useMemo(() => {
    let live = 0;
    let upcoming = 0;
    let finished = 0;
    for (const m of normalizedMatches) {
      if (m.phase === 'live') live += 1;
      else if (m.phase === 'upcoming') upcoming += 1;
      else if (m.phase === 'finished') finished += 1;
    }
    return { all: normalizedMatches.length, live, upcoming, finished };
  }, [normalizedMatches]);

  // Default to 'live' when live matches exist, else 'all' (zero empty default views)
  useEffect(() => {
    if (hasUserPickedTab || !catalog) return;
    setStatusTab(selectedSport === 0 && statusCounts.live > 0 ? 'live' : 'all');
  }, [catalog, selectedSport, statusCounts.live, hasUserPickedTab]);

  const filteredMatches = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return normalizedMatches.filter((m) => {
      if (statusTab !== 'all' && m.phase !== statusTab) return false;
      if (!q) return true;
      const hay = normalizeSearch(
        `${m.title} ${m.competitionName} ${m.countryName} ${m.homeTeam?.name || ''} ${m.awayTeam?.name || ''}`
      );
      return hay.includes(q);
    });
  }, [normalizedMatches, statusTab, searchQuery]);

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
      items: RbtvLiveMatchItem[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const m of visibleMatches) {
      const key = `${m.competitionId || 0}:${m.competitionName || m.countryName || 'Fútbol'}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          competitionName: m.competitionName || m.countryName || 'Fútbol',
          countryName: m.countryName || '',
          logoUrl: m.competitionLogoUrl || m.countryFlagUrl || '',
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
    channelIndex: number
  ) => {
    triggerHaptic('success');
    const sportsMatch = buildSportsMatchFromRbtv(match, streamsResponse);
    onPlaySportsMatch(sportsMatch, channelIndex);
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
      {/* Sport selector bar (all active RBTV+ sports preserved) */}
      {orderedSports.length > 0 && (
        <div
          role="tablist"
          aria-label={pickLang(lang, { es: 'Deportes en RBTV+', ca: 'Esports a RBTV+', en: 'RBTV+ sports' })}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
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
                onClick={() => handleSelectSport(sport.id)}
                className={`min-h-10 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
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
                onClick={() => {
                  triggerHaptic('light');
                  setHasUserPickedTab(true);
                  setStatusTab(tab.id);
                  setVisibleLimit(INITIAL_VISIBLE_LIMIT);
                }}
                className={`min-h-10 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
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
              className="w-full min-h-10 pl-8.5 pr-8 rounded-xl bg-[#0D0D14] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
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
            className="min-w-10 min-h-10 rounded-xl bg-[#0D0D14] hover:bg-[#171722] border border-white/[0.09] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading || refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Loading skeleton (CLS = 0) */}
      {loading && !catalog ? (
        <div className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={`rbtv-sk-${idx}`}
              aria-hidden="true"
              className="h-[78px] rounded-xl bg-[#0C0C12] border border-white/[0.06] skeleton-shimmer"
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
            className="min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0"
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
          {(statusTab !== 'all' || searchQuery) && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                setHasUserPickedTab(true);
                setStatusTab('all');
                setSearchQuery('');
              }}
              className="min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer"
            >
              {pickLang(lang, { es: 'Ver toda la cartelera', ca: 'Veure tota la cartellera', en: 'Show all matches' })}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByCompetition.map((group) => (
            <div key={group.key} className="space-y-2">
              <div className="px-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {group.logoUrl && (
                    <img
                      src={group.logoUrl}
                      alt=""
                      width={18}
                      height={18}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-4.5 h-4.5 object-contain shrink-0"
                    />
                  )}
                  <h3 className="font-display text-xs sm:text-sm font-bold text-zinc-200 truncate">
                    {group.countryName && !group.competitionName.toLowerCase().includes(group.countryName.toLowerCase())
                      ? `${group.countryName} · ${group.competitionName}`
                      : group.competitionName}
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-zinc-500 tabular-nums shrink-0">
                  {group.items.length}
                </span>
              </div>

              <div className="space-y-2">
                {group.items.map((match) => {
                  const isLive = match.phase === 'live';
                  const isFinished = match.phase === 'finished';
                  const isUpcoming = match.phase === 'upcoming';
                  const isResolving = resolvingMatchId === match.matchId;
                  const isExpanded = expandedMatchId === match.matchId;
                  const resolvedData = streamsByMatchId[match.matchId];
                  const streamErr = streamErrorByMatchId[match.matchId];
                  const kickoffClock = formatCanonicalKickoffTime(match.kickoffMs, localTimeZone, '--:--');
                  const hasScore =
                    !isUpcoming &&
                    match.homeScore !== null &&
                    match.awayScore !== null &&
                    Number.isFinite(match.homeScore) &&
                    Number.isFinite(match.awayScore);

                  return (
                    <article
                      key={`rbtv-m-${match.matchId}`}
                      className={`rounded-xl border transition-colors ${
                        isLive
                          ? 'bg-[#101018] border-white/[0.12]'
                          : 'bg-[#0B0B10] border-white/[0.07] hover:bg-[#12121A]'
                      }`}
                    >
                      <div className="p-3 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center gap-3">
                        {/* Status / kickoff column */}
                        <div className="flex sm:flex-col items-center sm:items-start justify-between sm:justify-center gap-1 sm:w-24 shrink-0">
                          {isLive ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF4D57] tabular-nums">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#E50914] animate-pulse shrink-0" aria-hidden="true" />
                              <span>{match.minuteText || match.statusLabel}</span>
                            </span>
                          ) : isFinished ? (
                            <span className="text-xs font-semibold text-zinc-400">
                              {match.statusLabel}
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-white tabular-nums">
                              {kickoffClock}
                            </span>
                          )}
                          {match.streamCount > 0 && !isFinished && (
                            <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1 tabular-nums">
                              <Radio className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              <span>
                                {match.streamCount}{' '}
                                {match.streamCount === 1
                                  ? pickLang(lang, { es: 'señal', ca: 'senyal', en: 'feed' })
                                  : pickLang(lang, { es: 'señales', ca: 'senyals', en: 'feeds' })}
                              </span>
                            </span>
                          )}
                        </div>

                        {/* Teams & Scoreboard */}
                        <div className="flex-1 min-w-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                          <div className="min-w-0 flex items-center justify-end gap-2 text-right">
                            <span className="text-[13px] sm:text-sm font-semibold text-white truncate">
                              {match.homeTeam?.name || match.title}
                            </span>
                            {match.homeTeam && (
                              <TeamCrest logoUrl={match.homeTeam.logoUrl} name={match.homeTeam.name} />
                            )}
                          </div>

                          <div className="px-2.5 py-1 rounded-lg bg-black/70 border border-white/[0.08] text-xs sm:text-sm font-extrabold tabular-nums text-center min-w-[54px]">
                            {hasScore ? (
                              <span className={isLive ? 'text-white' : 'text-zinc-200'}>
                                {match.homeScore} – {match.awayScore}
                              </span>
                            ) : (
                              <span className="text-zinc-400 font-semibold">vs</span>
                            )}
                          </div>

                          <div className="min-w-0 flex items-center justify-start gap-2 text-left">
                            {match.awayTeam && (
                              <TeamCrest logoUrl={match.awayTeam.logoUrl} name={match.awayTeam.name} />
                            )}
                            <span className="text-[13px] sm:text-sm font-semibold text-white truncate">
                              {match.awayTeam?.name || ''}
                            </span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-end gap-2 shrink-0">
                          {!isFinished && (
                            <>
                              <button
                                type="button"
                                data-tv-focusable="true"
                                disabled={isResolving}
                                onClick={() => void handleQuickPlayMatch(match)}
                                className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60 ${
                                  isLive
                                    ? 'bg-white hover:bg-zinc-200 text-black'
                                    : 'bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/[0.1]'
                                }`}
                              >
                                {isResolving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 fill-current" />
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
                                onClick={() => void handleToggleStreamsDrawer(match)}
                                aria-expanded={isExpanded}
                                aria-label={pickLang(lang, {
                                  es: 'Ver señales disponibles',
                                  ca: 'Veure senyals disponibles',
                                  en: 'View available feeds',
                                })}
                                className={`min-w-10 min-h-10 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                                  isExpanded
                                    ? 'bg-[#9146FF]/20 border-[#9146FF]/50 text-white'
                                    : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.08] text-zinc-300'
                                }`}
                              >
                                <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Expandable verified stream list */}
                      {isExpanded && (
                        <div className="px-3.5 pb-3 pt-2 border-t border-white/[0.06] bg-black/40 space-y-2">
                          {isResolving && !resolvedData ? (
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
                          ) : streamErr ? (
                            <p className="text-xs text-zinc-400 py-1">{streamErr}</p>
                          ) : resolvedData && resolvedData.channels.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {resolvedData.channels.map((ch, cIdx) => (
                                <div
                                  key={`${match.matchId}-${ch.streamId}-${cIdx}`}
                                  className="inline-flex items-center gap-1 rounded-xl bg-[#14141E] border border-white/[0.1] p-1"
                                >
                                  <button
                                    type="button"
                                    data-tv-focusable="true"
                                    onClick={() =>
                                      handlePlaySpecificChannel(match, resolvedData, cIdx)
                                    }
                                    className="min-h-8 px-2.5 rounded-lg hover:bg-white hover:text-black text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                  >
                                    <Play className="w-3 h-3 fill-current" />
                                    <span>{ch.label || `Señal ${cIdx + 1}`}</span>
                                  </button>
                                  {onPlaySecondaryChannel && (
                                    <button
                                      type="button"
                                      data-tv-focusable="true"
                                      onClick={() => handlePlaySecondary(match, ch)}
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
                                      className="w-8 h-8 rounded-lg hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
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
                    </article>
                  );
                })}
              </div>
            </div>
          ))}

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
