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
import type {
  RbtvLiveCatalogResponse,
  RbtvLiveMatchItem,
  RbtvMatchStreamsResponse,
  RbtvResolvedChannel,
  RbtvSportCountEntry,
} from './rbtvTypes';
import { buildRbtvProxyUrl, buildSportsMatchFromRbtv, formatKickoffTime } from './rbtvFixtureSignals';

type RbtvStatusTab = 'all' | 'live' | 'finished';

interface RbtvLiveFeedBoardProps {
  fixtures?: SportsMatch[];
  lang: AppLanguage;
  externalQuery?: string;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
}

const PINNED_SPORT_IDS = [0, 1, 2, 3, 14, 7, 6, 13, 4, 8, 9, 11, 16, 15, 12, 10, 90];
const INITIAL_VISIBLE_LIMIT = 45;

function normalizeSearch(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getSportLabel(entry: RbtvSportCountEntry, lang: AppLanguage): string {
  return pickLang(lang, {
    es: entry.labelEs,
    ca: entry.labelCa,
    en: entry.labelEn,
  });
}

function crestUrl(value?: string) {
  const url = value?.trim() || '';
  if (/^\/(?![\/\\])/.test(url)) return url;
  if (!/^(?:https?:)?\/\//i.test(url)) return '';
  try {
    const parsed = new URL(url, 'https://localhost');
    if (parsed.username || parsed.password) return '';
    parsed.protocol = 'https:';
    return parsed.href;
  } catch { return ''; }
}

function TeamCrest({ logoUrl, alternate, name }: { logoUrl: string; alternate?: string; name: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = [logoUrl, alternate].map(crestUrl).find(url => url && !failed.includes(url));
  const style = 'w-7 h-7 shrink-0 rounded-lg bg-white/10';
  return src ? (
    <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer"
      onError={() => setFailed(prev => [...prev, src])} className={style + ' object-contain p-0.5'} />
  ) : (
    <span aria-hidden="true" className={style + ' grid place-items-center text-[10px] font-bold text-zinc-200'}>
      {name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
    </span>
  );
}

export const RbtvLiveFeedBoard: React.FC<RbtvLiveFeedBoardProps> = ({
  lang,
  externalQuery = '',
  fixtures,
  onPlaySportsMatch,
  onPlaySecondaryChannel,
}) => {
  const crests = useMemo(() => {
    const result = new Map<string, string>();
    for (const match of fixtures || []) {
      const meta = match.matchMeta;
      if (meta?.homeTeam && meta.homeLogo) result.set(normalizeSearch(meta.homeTeam), meta.homeLogo);
      if (meta?.awayTeam && meta.awayLogo) result.set(normalizeSearch(meta.awayTeam), meta.awayLogo);
    }
    return result;
  }, [fixtures]);
  const [selectedSport, setSelectedSport] = useState<number>(0);
  const [statusTab, setStatusTab] = useState<RbtvStatusTab>('live');
  const [searchQuery, setSearchQuery] = useState<string>(externalQuery);
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_VISIBLE_LIMIT);

  const [catalog, setCatalog] = useState<RbtvLiveCatalogResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [resolvingMatchId, setResolvingMatchId] = useState<number | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<number | null>(null);
  const [streamsByMatchId, setStreamsByMatchId] = useState<
    Record<number, RbtvMatchStreamsResponse>
  >({});
  const [streamErrorByMatchId, setStreamErrorByMatchId] = useState<Record<number, string>>({});

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (externalQuery !== searchQuery) {
      setSearchQuery(externalQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalQuery]);

  const loadCatalog = useCallback(
    async (sportId: number, forceRefresh = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setErrorMsg(null);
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
          setErrorMsg(
            json?.error ||
              pickLang(lang, {
                es: 'No se pudo cargar la cartelera en directo de RBTV+.',
                ca: 'No s’ha pogut carregar la cartellera en directe de RBTV+.',
                en: 'Could not load RBTV+ live schedule.',
              })
          );
          return;
        }
        setCatalog(json);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setErrorMsg(
          pickLang(lang, {
            es: 'Error de conexión al consultar los partidos de RBTV+.',
            ca: 'Error de connexió en consultar els partits de RBTV+.',
            en: 'Connection error loading RBTV+ matches.',
          })
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [lang]
  );

  useEffect(() => {
    void loadCatalog(selectedSport, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [selectedSport, loadCatalog]);

  const handleSelectSport = (sportId: number) => {
    if (sportId === selectedSport) return;
    setCatalog(prev => prev ? { ...prev, matches: [] } : null);
    triggerHaptic('light');
    setSelectedSport(sportId);
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
    setExpandedMatchId(null);
    if (sportId === 0) {
      setStatusTab('live');
    } else if (statusTab === 'live') {
      // Keep 'live' when switching from Live view, unless user explicitly wants all
      setStatusTab('all');
    }
  };

  const orderedSports = useMemo(() => {
    const raw = catalog?.counts || [];
    if (raw.length === 0) return [];
    const byId = new Map<number, RbtvSportCountEntry>(raw.map((s) => [s.id, s]));
    const pinned: RbtvSportCountEntry[] = [];
    for (const id of PINNED_SPORT_IDS) {
      const entry = byId.get(id);
      if (!entry) continue;
      if (id === 0 || id === 1 || id === 2 || id === 3 || id === 90 || entry.count > 0 || id === selectedSport) {
        pinned.push(entry);
      }
    }
    return pinned;
  }, [catalog, selectedSport]);

  const statusCounts = useMemo(() => {
    const list = catalog?.matches || [];
    let live = 0;
    let finished = 0;
    for (const m of list) {
      if (m.phase === 'live') live += 1;
      else if (m.phase === 'finished') finished += 1;
    }
    return { all: list.length, live, finished };
  }, [catalog]);

  const filteredMatches = useMemo(() => {
    const list = catalog?.matches || [];
    const q = normalizeSearch(searchQuery);
    return list.filter((m) => {
      if (statusTab === 'live' && m.phase !== 'live') return false;
      if (statusTab === 'finished' && m.phase !== 'finished') return false;
      if (!q) return true;
      const hay = normalizeSearch(
        `${m.title} ${m.competitionName} ${m.countryName} ${m.homeTeam?.name || ''} ${m.awayTeam?.name || ''}`
      );
      return hay.includes(q);
    });
  }, [catalog, statusTab, searchQuery]);

  const visibleMatches = useMemo(
    () => filteredMatches.slice(0, visibleLimit),
    [filteredMatches, visibleLimit]
  );

  const groupedByCompetition = useMemo(() => {
    const groups: Array<{
      key: string;
      headerTitle: string;
      flagUrl: string;
      compLogoUrl: string;
      matches: RbtvLiveMatchItem[];
    }> = [];
    const indexByKey = new Map<string, number>();

    for (const m of visibleMatches) {
      const headerTitle = m.countryName
        ? `${m.countryName}: ${m.competitionName}`
        : m.competitionName;
      const key = `${m.sportType}:${m.competitionId || headerTitle}`;
      const existingIdx = indexByKey.get(key);
      if (existingIdx !== undefined) {
        groups[existingIdx].matches.push(m);
      } else {
        indexByKey.set(key, groups.length);
        groups.push({
          key,
          headerTitle,
          flagUrl: m.countryFlagUrl,
          compLogoUrl: m.competitionLogoUrl,
          matches: [m],
        });
      }
    }

    return groups;
  }, [visibleMatches]);

  const resolveAndPlayMatch = async (item: RbtvLiveMatchItem, autoPlay = true) => {
    triggerHaptic('medium');
    setExpandedMatchId(item.matchId);
    setStreamErrorByMatchId((prev) => {
      const copy = { ...prev };
      delete copy[item.matchId];
      return copy;
    });

    const cached = streamsByMatchId[item.matchId];
    if (cached && cached.channels.length > 0) {
      if (autoPlay) {
        onPlaySportsMatch(buildSportsMatchFromRbtv(item, cached), 0);
      }
      return;
    }

    setResolvingMatchId(item.matchId);
    try {
      const apiLang = lang === 'en' ? 'en' : 'es';
      const pathParam = item.relativePath ? `&path=${encodeURIComponent(item.relativePath)}` : '';
      const res = await fetch(
        `/api/rbtv/match-streams?matchId=${item.matchId}&sportType=${item.sportType}&lang=${apiLang}${pathParam}`
      );
      const json = (await res.json().catch(() => null)) as RbtvMatchStreamsResponse | null;
      if (!res.ok || !json?.success) {
        setStreamErrorByMatchId((prev) => ({
          ...prev,
          [item.matchId]:
            json?.error ||
            pickLang(lang, {
              es: 'Sin señal activa todavía para este partido.',
              ca: 'Sense senyal activa encara per a aquest partit.',
              en: 'No active stream available for this match yet.',
            }),
        }));
        return;
      }

      setStreamsByMatchId((prev) => ({ ...prev, [item.matchId]: json }));

      if (json.channels.length === 0) {
        setStreamErrorByMatchId((prev) => ({
          ...prev,
          [item.matchId]: pickLang(lang, {
            es: 'Este partido aún no ha iniciado transmisión.',
            ca: 'Aquest partit encara no ha iniciat transmissió.',
            en: 'Broadcast has not started yet for this match.',
          }),
        }));
        return;
      }

      if (autoPlay) {
        onPlaySportsMatch(buildSportsMatchFromRbtv(item, json), 0);
      }
    } catch {
      setStreamErrorByMatchId((prev) => ({
        ...prev,
        [item.matchId]: pickLang(lang, {
          es: 'Error de red al obtener la señal en directo.',
          ca: 'Error de xarxa en obtenir el senyal en directe.',
          en: 'Network error resolving live stream.',
        }),
      }));
    } finally {
      setResolvingMatchId((curr) => (curr === item.matchId ? null : curr));
    }
  };

  const sharedEventHandled = useRef<number | null>(null);
  const sharedEventScrolled = useRef<number | null>(null);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('event');
    if (!raw || !/^\d+$/.test(raw)) return;
    const id = Number(raw);
    if (sharedEventHandled.current === id) return;
    const item = catalog?.matches?.find((m) => m.matchId === id);
    if (!item) return;
    sharedEventHandled.current = id;
    setStatusTab('all');
    setSearchQuery('');
    setVisibleLimit(Math.max(INITIAL_VISIBLE_LIMIT, catalog?.matches?.length || 0));
    setExpandedMatchId(id);
    // Keep the shared event visible without automatically starting playback.
  }, [catalog]);

  // A shared (or APK-matched) event must be visible even when far down the board.
  useEffect(() => {
    const id = sharedEventHandled.current;
    if (id === null || id !== expandedMatchId || sharedEventScrolled.current === id) return;
    const row = document.getElementById('rbtv-event-' + id);
    if (!row) return;
    sharedEventScrolled.current = id;
    row.scrollIntoView?.({ block: 'center', behavior: 'auto' });
  }, [catalog, expandedMatchId, visibleLimit]);

  const handlePlaySpecificChannel = (
    item: RbtvLiveMatchItem,
    resolved: RbtvMatchStreamsResponse,
    channel: RbtvResolvedChannel
  ) => {
    triggerHaptic('medium');
    const sportsMatch = buildSportsMatchFromRbtv(item, resolved);
    const targetTrackId = `rbtv-live-${item.matchId}-${channel.streamId}-p`;
    const targetTrackIdx = sportsMatch.channels.findIndex((c) => c.id === targetTrackId);
    onPlaySportsMatch(sportsMatch, targetTrackIdx >= 0 ? targetTrackIdx : 0);
  };

  const handleMultiviewChannel = (
    item: RbtvLiveMatchItem,
    resolved: RbtvMatchStreamsResponse
  ) => {
    if (!onPlaySecondaryChannel) return;
    const primary = resolved.channels[0];
    if (!primary?.signedPrimaryUrl) return;
    triggerHaptic('light');
    const primaryProxyUrl = buildRbtvProxyUrl(primary.signedPrimaryUrl, primary.referer);
    const fallbacks = [
      ...primary.signedBackupUrls.map((u) => buildRbtvProxyUrl(u, primary.referer)),
      ...resolved.channels
        .slice(1)
        .filter((c) => Boolean(c.signedPrimaryUrl))
        .map((c) => buildRbtvProxyUrl(c.signedPrimaryUrl, c.referer)),
    ].filter((u) => Boolean(u && u !== primaryProxyUrl));
    onPlaySecondaryChannel({
      sourceUrl: primaryProxyUrl,
      fallbackUrls: fallbacks,
      title: item.title,
      subtitle: item.countryName ? `${item.countryName}: ${item.competitionName}` : item.competitionName,
      matchId: `rbtv-match-${item.matchId}`,
    });
  };

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Cartelera en directo RBTV+ Multi-Deporte',
        ca: 'Cartellera en directe RBTV+ Multi-Esport',
        en: 'RBTV+ Multi-Sport Live Matchboard',
      })}
      data-testid="rbtv-live-feed-board"
      className="rounded-2xl bg-[#0D0F16] border border-white/[0.08] overflow-hidden"
    >
      {/* Top header + live counter + refresh */}
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-white/[0.07] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#F59E0B] flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base sm:text-lg text-white leading-tight truncate">
              {pickLang(lang, {
                es: 'RBTV+',
                ca: 'RBTV+',
                en: 'RBTV+',
              })}
            </h2>
            <p className="text-xs text-[#A8ACB9] tabular-nums">
              {catalog
                ? pickLang(lang, {
                    es: `${catalog.totalLiveAcrossSports} eventos en vivo ahora · ${catalog.matches.length} en esta vista`,
                    ca: `${catalog.totalLiveAcrossSports} esdeveniments en directe ara · ${catalog.matches.length} en aquesta vista`,
                    en: `${catalog.totalLiveAcrossSports} live events right now · ${catalog.matches.length} in view`,
                  })
                : pickLang(lang, {
                    es: 'Conectando con partidos en directo...',
                    ca: 'Connectant amb partits en directe...',
                    en: 'Connecting to live matches...',
                  })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            void loadCatalog(selectedSport, true);
          }}
          disabled={loading}
          className="min-h-11 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#F59E0B]" />
          ) : (
            <RefreshCw className="w-4 h-4 text-[#F59E0B]" />
          )}
          <span className="sr-only sm:not-sr-only">{pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh' })}</span>
        </button>
        <details className="relative" onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false;
        }} onKeyDown={e => {
          if (e.key === 'Escape' && e.currentTarget.open) {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.open = false;
            e.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary className="list-none cursor-pointer w-11 h-11 flex items-center justify-center rounded-full bg-white/5 [&::-webkit-details-marker]:hidden"
            aria-label={pickLang(lang, { es: 'Más opciones', ca: 'Més opcions', en: 'More options' })}>•••</summary>
          <a className="absolute right-0 top-full mt-1 z-30 rounded-xl bg-zinc-800 shadow-xl px-4 py-3 whitespace-nowrap text-sm text-white"
            href="/seccion/rbtv+apk">
            {pickLang(lang, { es: 'Abrir RBTV+ APK', ca: 'Obrir RBTV+ APK', en: 'Open RBTV+ APK' })}
          </a>
        </details>
        </div>
      </div>

      {/* Sport category strip with live counters (matches FCTV33 / RBTV+ top bar) */}
      <div className="px-3 sm:px-5 pt-3 pb-2 border-b border-white/[0.06] bg-[#10131C]">
        <div
          role="tablist"
          aria-label={pickLang(lang, {
            es: 'Deportes en RBTV+',
            ca: 'Esports a RBTV+',
            en: 'RBTV+ Sports',
          })}
          className="flex items-center gap-2 overflow-x-auto pb-1.5 custom-scrollbar snap-x"
          onKeyDown={event => {
            if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
            const index = tabs.indexOf(event.target as HTMLButtonElement);
            if (index < 0) return;
            event.preventDefault();
            event.stopPropagation();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
              (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            tabs[next]?.focus();
          }}
        >
          {orderedSports.length > 0
            ? orderedSports.map((sp) => {
                const active = selectedSport === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onFocus={e => e.currentTarget.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })}
                    onClick={e => {
                      e.currentTarget.scrollIntoView?.({ inline: 'center', block: 'nearest' });
                      handleSelectSport(sp.id);
                    }}
                    className={`snap-start focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white min-h-11 px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums border ${
                      active
                        ? 'bg-[#F59E0B] border-[#F59E0B] text-black font-bold'
                        : 'bg-[#171B26] border-white/[0.06] text-zinc-200 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {sp.id === 0 && <Tv className="w-3.5 h-3.5 shrink-0" />}
                    <span>{getSportLabel(sp, lang)}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold leading-none ${
                        active
                          ? 'bg-black/20 text-black'
                          : 'bg-white/[0.08] text-[#D6DAE6]'
                      }`}
                    >
                      {sp.count}
                    </span>
                  </button>
                );
              })
            : Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-11 w-28 rounded-xl bg-white/[0.06] animate-pulse shrink-0"
                />
              ))}
        </div>

        {/* Status segmented buttons: Todas | En vivo | Terminados + Search */}
        <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div
            role="group"
            aria-label={pickLang(lang, {
              es: 'Estado del partido',
              ca: 'Estat del partit',
              en: 'Match status',
            })}
            className="grid grid-cols-3 gap-1.5 sm:w-auto sm:min-w-[300px]"
          >
            {(
              [
                {
                  id: 'all' as const,
                  label: pickLang(lang, { es: 'Todas', ca: 'Totes', en: 'All' }),
                  count: statusCounts.all,
                },
                {
                  id: 'live' as const,
                  label: pickLang(lang, { es: 'En vivo', ca: 'En directe', en: 'Live' }),
                  count: statusCounts.live,
                },
                {
                  id: 'finished' as const,
                  label: pickLang(lang, { es: 'Terminados', ca: 'Acabats', en: 'Finished' }),
                  count: statusCounts.finished,
                },
              ]
            ).map((st) => {
              const active = statusTab === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    triggerHaptic('light');
                    setStatusTab(st.id);
                    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
                  }}
                  className={`min-h-11 px-1 sm:px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-[#F59E0B] text-black'
                      : 'bg-[#1A1F2C] text-zinc-300 hover:bg-white/[0.12] hover:text-white'
                  }`}
                >
                  {st.label}
                  {catalog && <span className="block sm:inline text-[11px]"> {st.count}</span>}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_VISIBLE_LIMIT);
              }}
              placeholder={pickLang(lang, {
                es: 'Filtrar equipo, país o liga...',
                ca: 'Filtrar equip, país o lliga...',
                en: 'Filter team, country or league...',
              })}
              className="w-full min-h-10 pl-9 pr-8 rounded-xl bg-[#090B10] border border-white/[0.08] focus:border-[#F59E0B]/60 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Limpiar búsqueda', ca: 'Netejar cerca', en: 'Clear search' })}
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body: loading / error / empty / grouped competitions */}
      <div className="divide-y divide-white/[0.06]">
        {loading && !catalog ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : errorMsg && !catalog ? (
          <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-sm text-zinc-200">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadCatalog(selectedSport, true)}
              className="min-h-10 px-4 rounded-xl bg-[#F59E0B] text-black text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              {pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}
            </button>
          </div>
        ) : groupedByCompetition.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-sm text-[#A8ACB9]">
              {pickLang(lang, {
                es: 'No hay partidos en esta categoría con el filtro actual.',
                ca: 'No hi ha partits en aquesta categoria amb el filtre actual.',
                en: 'No matches found in this category for the current filter.',
              })}
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {statusTab !== 'all' && (
                <button
                  type="button"
                  onClick={() => setStatusTab('all')}
                  className="min-h-10 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
                >
                  {pickLang(lang, { es: 'Ver todas las horas', ca: 'Veure totes les hores', en: 'Show all times' })}
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-h-10 px-4 rounded-xl bg-[#F59E0B] text-black text-xs font-bold cursor-pointer"
                >
                  {pickLang(lang, { es: 'Quitar filtro', ca: 'Treure filtre', en: 'Clear filter' })}
                </button>
              )}
            </div>
          </div>
        ) : (
          groupedByCompetition.map((group) => (
            <div key={group.key}>
              {/* Competition header row */}
              <div className="px-4 py-2 bg-[#141824] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {group.flagUrl ? (
                    <img
                      src={group.flagUrl}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-5 h-3.5 object-cover rounded-[2px] shrink-0"
                    />
                  ) : group.compLogoUrl ? (
                    <img
                      src={group.compLogoUrl}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                  ) : null}
                  <h3 className="text-xs sm:text-[13px] font-bold text-[#E4E7F2] truncate">
                    {group.headerTitle}
                  </h3>
                </div>
                <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                  {group.matches.length}
                </span>
              </div>

              {/* Match rows inside this competition */}
              <div className="divide-y divide-white/[0.05]">
                {group.matches.map((m) => {
                  const isResolving = resolvingMatchId === m.matchId;
                  const isExpanded = expandedMatchId === m.matchId;
                  const resolved = streamsByMatchId[m.matchId];
                  const streamErr = streamErrorByMatchId[m.matchId];
                  const hasTwoTeams = Boolean(m.homeTeam && m.awayTeam);

                  return (
                    <div
                      key={`${m.sportType}-${m.matchId}`}
                      id={`rbtv-event-${m.matchId}`}
                      className="px-3 sm:px-4 py-2.5 hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        {/* Left: time + live minute + TV badge */}
                        <div className="w-12 sm:w-14 shrink-0 flex flex-col items-center justify-center text-center gap-0.5 tabular-nums">
                          <span className="text-[11px] font-medium text-zinc-400">
                            {formatKickoffTime(m.kickoffMs)}
                          </span>
                          {m.phase === 'live' ? (
                            <span className="text-[11px] font-bold text-emerald-400 leading-tight">
                              {m.minuteText || 'LIVE'}
                            </span>
                          ) : m.phase === 'finished' ? (
                            <span className="text-[10px] font-semibold text-zinc-500">FIN</span>
                          ) : null}
                          {m.hasStream && (
                            <Tv
                              aria-label={pickLang(lang, {
                                es: 'Señal TV en directo',
                                ca: 'Senyal TV en directe',
                                en: 'Live TV stream',
                              })}
                              className="w-3.5 h-3.5 text-[#F59E0B] mt-0.5"
                            />
                          )}
                        </div>

                        {/* Center: teams + score OR single event title */}
                        <button
                          type="button"
                          onClick={() => void resolveAndPlayMatch(m, true)}
                          className="flex-1 min-w-0 text-left cursor-pointer group"
                          aria-label={`${pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })} ${m.title}`}
                        >
                          {hasTwoTeams && m.homeTeam && m.awayTeam ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <TeamCrest
                                    logoUrl={m.homeTeam.logoUrl}
                                    alternate={m.sportType === 1 ? crests.get(normalizeSearch(m.homeTeam.name)) : undefined}
                                    name={m.homeTeam.name}
                                  />
                                  <span className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#FBBF24] truncate transition-colors">
                                    {m.homeTeam.name}
                                  </span>
                                </div>
                                {m.homeScore !== null && (
                                  <span className="text-sm font-extrabold text-white tabular-nums shrink-0 w-6 text-right">
                                    {m.homeScore}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <TeamCrest
                                    logoUrl={m.awayTeam.logoUrl}
                                    alternate={m.sportType === 1 ? crests.get(normalizeSearch(m.awayTeam.name)) : undefined}
                                    name={m.awayTeam.name}
                                  />
                                  <span className="text-xs sm:text-sm font-semibold text-zinc-200 group-hover:text-[#FBBF24] truncate transition-colors">
                                    {m.awayTeam.name}
                                  </span>
                                </div>
                                {m.awayScore !== null && (
                                  <span className="text-sm font-extrabold text-white tabular-nums shrink-0 w-6 text-right">
                                    {m.awayScore}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#FBBF24] leading-snug break-words transition-colors">
                              {m.title}
                            </p>
                          )}
                        </button>

                        {/* Right: Watch button */}
                        <div className="shrink-0 flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => void resolveAndPlayMatch(m, true)}
                            className={`min-h-10 px-3 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap active:scale-95 disabled:opacity-60 ${
                              m.hasStream || m.phase === 'live'
                                ? 'bg-[#F59E0B] hover:bg-[#D97706] text-black'
                                : 'bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200'
                            }`}
                          >
                            {isResolving ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                            )}
                            <span>
                              {isResolving
                                ? pickLang(lang, { es: 'Cargando', ca: 'Carregant', en: 'Loading' })
                                : pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Expanded resolved channels tray */}
                      {isExpanded && (resolved || streamErr) && (
                        <div className="mt-2.5 ml-14 sm:ml-16 pt-2 border-t border-white/[0.06] space-y-2">
                          {streamErr && (
                            <p className="text-xs text-amber-300">{streamErr}</p>
                          )}
                          {resolved && resolved.channels.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {resolved.channels.map((ch) => (
                                <button
                                  key={`${ch.streamId}-${ch.siteType}`}
                                  type="button"
                                  onClick={() => handlePlaySpecificChannel(m, resolved, ch)}
                                  className="min-h-9 px-2.5 py-1 rounded-lg bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/35 text-[11px] font-semibold text-[#FDE68A] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Play className="w-3 h-3 fill-current shrink-0" />
                                  <span>{ch.label}</span>
                                </button>
                              ))}
                              {onPlaySecondaryChannel && (
                                <button
                                  type="button"
                                  onClick={() => handleMultiviewChannel(m, resolved)}
                                  className="min-h-9 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Columns2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                                  <span>
                                    {pickLang(lang, {
                                      es: 'Multivista',
                                      ca: 'Multivista',
                                      en: 'Multiview',
                                    })}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination button when more matches exist */}
      {filteredMatches.length > visibleLimit && (
        <div className="p-3.5 border-t border-white/[0.07] bg-[#10131C] flex justify-center">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setVisibleLimit((prev) => prev + 50);
            }}
            className="min-h-11 px-5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-bold text-white cursor-pointer transition-colors tabular-nums"
          >
            {pickLang(lang, {
              es: `Mostrar más partidos (${filteredMatches.length - visibleLimit} restantes)`,
              ca: `Mostrar més partits (${filteredMatches.length - visibleLimit} restants)`,
              en: `Show more matches (${filteredMatches.length - visibleLimit} remaining)`,
            })}
          </button>
        </div>
      )}
    </section>
  );
};
