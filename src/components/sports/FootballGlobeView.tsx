/**
 * @module FootballGlobeView
 * @description Interactive 3D Earth match radar powered by globe.gl.
 * Merges real live & upcoming matches from /api/sports/football-board and
 * /api/rbtv/live-matches, maps them to real stadium coordinates, and supports
 * smooth fly-to navigation, Tour Mundial autopilot, flight arcs, and 1-click playback.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Globe, { type GlobeInstance } from 'globe.gl';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  Globe2,
  Loader2,
  LocateFixed,
  MapPin,
  Moon,
  Pause,
  Plane,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Sun,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  AppLanguage,
  FootballMatchboardItem,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { copyTextToClipboard, showAppShareToast } from '../../utils/shareDedicatedLink';
import { buildSportsMatchFromRbtv } from '../rbtv/rbtvFixtureSignals';
import type {
  RbtvLiveCatalogResponse,
  RbtvLiveMatchItem,
  RbtvMatchStreamsResponse,
} from '../rbtv/rbtvTypes';
import {
  computeDistanceKm,
  computeStadiumLocalTime,
  DEFAULT_ORIGIN_HUB,
  formatFlightTime,
  resolveMatchStadium,
  type OriginHub,
  type ResolvedMatchStadium,
  type StadiumRegion,
} from './stadiumGeoAtlas';
import {
  computePartidazoIndex,
  createLowPolyStadiumMesh,
  disposeObject3D,
  type PartidazoHeat,
} from './globeMatchEnhancements';
import type * as THREE from 'three';

type GlobeStatusFilter = 'all' | 'live' | 'upcoming';
type GlobeRegionFilter = 'all' | StadiumRegion;
type GlobeTheme = 'night' | 'day';

interface GlobeMatchEntry {
  id: string;
  source: 'board' | 'rbtv' | 'merged';
  title: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore: string;
  awayScore: string;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
  kickoffMs?: number;
  kickoffTime: string;
  leagueName: string;
  countryName: string;
  broadcasterName?: string;
  broadcasterColor?: string;
  boardItem?: FootballMatchboardItem;
  rbtvItem?: RbtvLiveMatchItem;
  hasPlayableHint: boolean;
  stadium: ResolvedMatchStadium;
  heat: PartidazoHeat;
}

interface GlobeArcDatum {
  id: string;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  color: [string, string];
  altitude: number;
  dashLength: number;
  dashGap: number;
  dashAnimateTime: number;
  stroke: number;
  label: string;
}

interface GlobeRingDatum {
  id: string;
  lat: number;
  lng: number;
  maxR: number;
  propagationSpeed: number;
  repeatPeriod: number;
  color: string;
}

interface FootballGlobeViewProps {
  lang: AppLanguage;
  activeVideoRawUrl?: string;
  loadingItemId?: string | null;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
}

const EARTH_NIGHT_URL =
  'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg';
const EARTH_DAY_URL =
  'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg';
const EARTH_BUMP_URL =
  'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png';

const AUTO_REFRESH_MS = 60_000;
const TOUR_INTERVAL_MS = 6_500;
const MAX_HTML_MARKERS = 32;
const CLOSE_ZOOM_ALTITUDE = 0.78;
const STADIUM_ZOOM_ALTITUDE = 0.56;
const MAX_3D_STADIUMS = 16;

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeTeamKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|as|ss|rcd|rc|ud|cd|sd|ca|fk|afc|club|de|la|el)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function makeMatchDedupKey(home: string, away: string): string {
  return `${normalizeTeamKey(home)}::${normalizeTeamKey(away)}`;
}

function buildShortCode(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}${words[2]?.[0] || ''}`.toUpperCase().slice(0, 3);
  }
  return name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'FC';
}

function hasObjectStringId(value: unknown): value is { id: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof (value as { id?: unknown }).id === 'string'
  );
}

function isWebGlSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function createProceduralGlobeTexture(theme: GlobeTheme): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  if (theme === 'night') {
    grad.addColorStop(0, '#070b18');
    grad.addColorStop(0.5, '#0b1224');
    grad.addColorStop(1, '#060a14');
  } else {
    grad.addColorStop(0, '#17365d');
    grad.addColorStop(0.5, '#0e4c85');
    grad.addColorStop(1, '#123052');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle =
    theme === 'night' ? 'rgba(139, 92, 246, 0.16)' : 'rgba(186, 230, 253, 0.2)';
  ctx.lineWidth = 1;

  for (let lng = -180; lng <= 180; lng += 15) {
    const x = ((lng + 180) / 360) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
}

function buildSportsMatchFromBoardItem(item: FootballMatchboardItem): SportsMatch {
  return {
    id: item.id || item.eventId,
    title: `${item.homeTeam} vs ${item.awayTeam}`,
    competition: item.leagueName,
    sport: 'soccer',
    time: item.statusLabel || item.kickoffTime,
    isLive: item.statusState === 'live',
    channels: item.channels,
    matchMeta: {
      eventId: item.eventId,
      fotmobMatchId: item.fotmobMatchId,
      leagueSlug: item.leagueSlug,
      leagueName: item.leagueName,
      homeTeam: item.homeTeam,
      awayTeam: item.awayTeam,
      homeShort: item.homeShort,
      awayShort: item.awayShort,
      homeLogo: item.homeLogo,
      awayLogo: item.awayLogo,
      homeScore: item.homeScore,
      awayScore: item.awayScore,
      statusState: item.statusState,
      statusLabel: item.statusLabel,
      kickoffMs: item.kickoffMs,
      kickoffIso: item.kickoffIso,
      kickoffTime: item.kickoffTime,
      spanishBroadcaster: item.spanishBroadcaster,
    },
  };
}

function formatClock(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '--:--';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function sanitizeMarkerText(value: string): string {
  return value.replace(/[<>]/g, '').trim();
}

export const FootballGlobeView: React.FC<FootballGlobeViewProps> = ({
  lang,
  loadingItemId,
  onPlaySportsMatch,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const globeRef = useRef<GlobeInstance | null>(null);
  const entriesByIdRef = useRef<Map<string, GlobeMatchEntry>>(new Map());
  const fetchAbortRef = useRef<AbortController | null>(null);
  const playAbortRef = useRef<AbortController | null>(null);
  const prevSelectedRef = useRef<GlobeMatchEntry | null>(null);
  const tourIndexRef = useRef<number>(0);
  const isCloseZoomRef = useRef<boolean>(false);
  const stadiumMeshesRef = useRef<THREE.Object3D[]>([]);

  const [webglReady, setWebglReady] = useState<boolean>(() => isWebGlSupported());
  const [globeError, setGlobeError] = useState<string | null>(null);
  const [isCloseZoom, setIsCloseZoom] = useState<boolean>(false);

  const [matches, setMatches] = useState<GlobeMatchEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<GlobeStatusFilter>('all');
  const [regionFilter, setRegionFilter] = useState<GlobeRegionFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [theme, setTheme] = useState<GlobeTheme>('night');
  const [showArcs, setShowArcs] = useState<boolean>(true);
  const [isTourActive, setIsTourActive] = useState<boolean>(false);
  const [originHub, setOriginHub] = useState<OriginHub>(DEFAULT_ORIGIN_HUB);
  const [locatingHub, setLocatingHub] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flightFrom, setFlightFrom] = useState<GlobeMatchEntry | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);

  const loadMatches = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setDataError(null);
      }

      const dateStr = getTodayDateString();
      const apiLang = lang === 'en' ? 'en' : lang === 'ca' ? 'ca' : 'es';
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';

      try {
        const [boardResult, rbtvResult] = await Promise.allSettled([
          fetch(
            `/api/sports/football-board?date=${encodeURIComponent(dateStr)}&lang=${encodeURIComponent(apiLang)}&tz=${encodeURIComponent(tz)}`,
            { signal: controller.signal }
          ).then(async (res) => {
            if (!res.ok) throw new Error(`board_http_${res.status}`);
            const json = (await res.json()) as { matches?: FootballMatchboardItem[] };
            return Array.isArray(json.matches) ? json.matches : [];
          }),
          fetch(
            `/api/rbtv/live-matches?sportType=1&lang=${apiLang === 'en' ? 'en' : 'es'}`,
            { signal: controller.signal }
          ).then(async (res) => {
            if (!res.ok) throw new Error(`rbtv_http_${res.status}`);
            const json = (await res.json()) as RbtvLiveCatalogResponse;
            return Array.isArray(json.matches) ? json.matches : [];
          }),
        ]);

        if (controller.signal.aborted) return;

        const boardItems =
          boardResult.status === 'fulfilled' ? boardResult.value : [];
        const rbtvItems =
          rbtvResult.status === 'fulfilled' ? rbtvResult.value : [];

        if (boardItems.length === 0 && rbtvItems.length === 0) {
          if (boardResult.status === 'rejected' && rbtvResult.status === 'rejected') {
            setDataError(
              pickLang(lang, {
                es: 'No se pudieron cargar los partidos para el globo 3D.',
                ca: 'No s’han pogut carregar els partits per al globus 3D.',
                en: 'Could not load matches for the 3D globe.',
              })
            );
          }
          setMatches([]);
          return;
        }

        const merged = new Map<string, GlobeMatchEntry>();

        for (const item of boardItems) {
          if (!item.homeTeam || !item.awayTeam) continue;
          if (item.statusState === 'finished') continue;
          const id = `board:${item.id || item.eventId}`;
          const key = makeMatchDedupKey(item.homeTeam, item.awayTeam);
          const stadium = resolveMatchStadium({
            id,
            homeTeam: item.homeTeam,
            awayTeam: item.awayTeam,
            countryName: item.regionName,
            leagueName: item.leagueName,
          });
          merged.set(key, {
            id,
            source: 'board',
            title: `${item.homeTeam} vs ${item.awayTeam}`,
            homeTeam: item.homeTeam,
            awayTeam: item.awayTeam,
            homeShort: item.homeShort || buildShortCode(item.homeTeam),
            awayShort: item.awayShort || buildShortCode(item.awayTeam),
            homeLogo: item.homeLogo,
            awayLogo: item.awayLogo,
            homeScore: item.homeScore ?? '',
            awayScore: item.awayScore ?? '',
            statusState: item.statusState,
            statusLabel: item.statusLabel || item.kickoffTime,
            kickoffMs: item.kickoffMs,
            kickoffTime: item.kickoffTime || formatClock(item.kickoffMs),
            leagueName: item.leagueName,
            countryName: item.regionName || stadium.country,
            broadcasterName: item.spanishBroadcaster?.name,
            broadcasterColor: item.spanishBroadcaster?.badgeColor,
            boardItem: item,
            hasPlayableHint: item.channels.length > 0,
            stadium,
            heat: computePartidazoIndex({
              homeTeam: item.homeTeam,
              awayTeam: item.awayTeam,
              leagueName: item.leagueName,
              statusState: item.statusState,
              statusLabel: item.statusLabel,
              matchdayLabel: item.matchdayLabel,
              homeScore: item.homeScore,
              awayScore: item.awayScore,
              homeRedCards: item.homeRedCards,
              awayRedCards: item.awayRedCards,
            }),
          });
        }

        for (const item of rbtvItems) {
          if (item.sportType !== 1 || item.phase === 'finished') continue;
          const homeName = item.homeTeam?.name || '';
          const awayName = item.awayTeam?.name || '';
          if (!homeName || !awayName) continue;

          const key = makeMatchDedupKey(homeName, awayName);
          const existing = merged.get(key);
          if (existing) {
            existing.source = 'merged';
            existing.rbtvItem = item;
            if (existing.statusState !== 'live' && item.phase === 'live') {
              existing.statusState = 'live';
              existing.statusLabel = item.minuteText || item.statusLabel || 'LIVE';
              existing.heat = computePartidazoIndex({
                homeTeam: existing.homeTeam,
                awayTeam: existing.awayTeam,
                leagueName: existing.leagueName,
                statusState: existing.statusState,
                statusLabel: existing.statusLabel,
                matchdayLabel: existing.boardItem?.matchdayLabel,
                homeScore: existing.homeScore,
                awayScore: existing.awayScore,
                homeRedCards: existing.boardItem?.homeRedCards,
                awayRedCards: existing.boardItem?.awayRedCards,
              });
            }
            if (!existing.homeLogo && item.homeTeam?.logoUrl) {
              existing.homeLogo = item.homeTeam.logoUrl;
            }
            if (!existing.awayLogo && item.awayTeam?.logoUrl) {
              existing.awayLogo = item.awayTeam.logoUrl;
            }
            if (item.hasStream) {
              existing.hasPlayableHint = true;
            }
            continue;
          }

          const id = `rbtv:${item.matchId}`;
          const stadium = resolveMatchStadium({
            id,
            homeTeam: homeName,
            awayTeam: awayName,
            countryName: item.countryName,
            leagueName: item.competitionName,
          });
          const homeScoreStr = item.homeScore !== null ? String(item.homeScore) : '';
          const awayScoreStr = item.awayScore !== null ? String(item.awayScore) : '';
          const statusLabelStr = item.minuteText || item.statusLabel || formatClock(item.kickoffMs);
          merged.set(key, {
            id,
            source: 'rbtv',
            title: `${homeName} vs ${awayName}`,
            homeTeam: homeName,
            awayTeam: awayName,
            homeShort: buildShortCode(homeName),
            awayShort: buildShortCode(awayName),
            homeLogo: item.homeTeam?.logoUrl || undefined,
            awayLogo: item.awayTeam?.logoUrl || undefined,
            homeScore: homeScoreStr,
            awayScore: awayScoreStr,
            statusState: item.phase,
            statusLabel: statusLabelStr,
            kickoffMs: item.kickoffMs,
            kickoffTime: formatClock(item.kickoffMs),
            leagueName: item.competitionName,
            countryName: item.countryName || stadium.country,
            rbtvItem: item,
            hasPlayableHint: item.hasStream || item.phase === 'live',
            stadium,
            heat: computePartidazoIndex({
              homeTeam: homeName,
              awayTeam: awayName,
              leagueName: item.competitionName,
              statusState: item.phase,
              statusLabel: statusLabelStr,
              homeScore: homeScoreStr,
              awayScore: awayScoreStr,
            }),
          });
        }

        const list = Array.from(merged.values()).sort((a, b) => {
          if (a.statusState === 'live' && b.statusState !== 'live') return -1;
          if (b.statusState === 'live' && a.statusState !== 'live') return 1;
          if (b.heat.score !== a.heat.score) return b.heat.score - a.heat.score;
          if (a.stadium.precision === 'stadium' && b.stadium.precision !== 'stadium') return -1;
          if (b.stadium.precision === 'stadium' && a.stadium.precision !== 'stadium') return 1;
          if (a.hasPlayableHint && !b.hasPlayableHint) return -1;
          if (b.hasPlayableHint && !a.hasPlayableHint) return 1;
          return (a.kickoffMs ?? 0) - (b.kickoffMs ?? 0);
        });

        setMatches(list);
        setDataError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'unknown_error';
        if (!silent) {
          setDataError(
            `${pickLang(lang, {
              es: 'Error cargando partidos del radar',
              ca: 'Error carregant partits del radar',
              en: 'Error loading radar matches',
            })} (${message})`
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
    void loadMatches();
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadMatches({ silent: true });
      }
    }, AUTO_REFRESH_MS);

    return () => {
      window.clearInterval(timer);
      fetchAbortRef.current?.abort();
      playAbortRef.current?.abort();
    };
  }, [loadMatches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

    return matches.filter((m) => {
      if (statusFilter === 'live' && m.statusState !== 'live') return false;
      if (statusFilter === 'upcoming' && m.statusState !== 'upcoming') return false;
      if (regionFilter !== 'all' && m.stadium.region !== regionFilter) return false;
      if (!q) return true;
      const haystack = `${m.homeTeam} ${m.awayTeam} ${m.leagueName} ${m.stadium.stadium} ${m.stadium.city} ${m.countryName}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return haystack.includes(q);
    });
  }, [matches, statusFilter, regionFilter, searchQuery]);

  const liveCount = useMemo(
    () => matches.filter((m) => m.statusState === 'live').length,
    [matches]
  );
  const stadiumExactCount = useMemo(
    () => matches.filter((m) => m.stadium.precision === 'stadium').length,
    [matches]
  );

  const selectedMatch = useMemo(() => {
    if (!selectedId) return null;
    return filteredMatches.find((m) => m.id === selectedId) ?? matches.find((m) => m.id === selectedId) ?? null;
  }, [filteredMatches, matches, selectedId]);

  useEffect(() => {
    const map = new Map<string, GlobeMatchEntry>();
    for (const m of filteredMatches) {
      map.set(m.id, m);
    }
    entriesByIdRef.current = map;
  }, [filteredMatches]);

  const flyToMatch = useCallback(
    (entry: GlobeMatchEntry, altitude = 1.05, durationMs = 1450) => {
      const prev = prevSelectedRef.current;
      if (prev && prev.id !== entry.id) {
        setFlightFrom(prev);
      }
      prevSelectedRef.current = entry;
      setSelectedId(entry.id);
      setPlayError(null);

      const globe = globeRef.current;
      if (!globe) return;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      globe.pointOfView(
        {
          lat: entry.stadium.lat,
          lng: entry.stadium.lng,
          altitude,
        },
        prefersReduced ? 0 : durationMs
      );
    },
    []
  );

  const resetGlobalView = useCallback(() => {
    setIsTourActive(false);
    setSelectedId(null);
    setFlightFrom(null);
    prevSelectedRef.current = null;
    const globe = globeRef.current;
    if (!globe) return;
    globe.pointOfView({ lat: 34, lng: -4, altitude: 2.1 }, 1200);
  }, []);

  const stepMatch = useCallback(
    (delta: number) => {
      if (filteredMatches.length === 0) return;
      const idx = selectedId
        ? filteredMatches.findIndex((m) => m.id === selectedId)
        : -1;
      const nextIdx =
        idx < 0
          ? 0
          : (idx + delta + filteredMatches.length) % filteredMatches.length;
      tourIndexRef.current = nextIdx;
      triggerHaptic('light');
      flyToMatch(filteredMatches[nextIdx]);
    },
    [filteredMatches, selectedId, flyToMatch]
  );

  // Initialize globe.gl instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglReady) return;

    let destroyed = false;
    let instance: GlobeInstance | null = null;

    try {
      const initialWidth = Math.max(280, container.clientWidth);
      const initialHeight = Math.max(360, container.clientHeight);
      const fallbackTex = createProceduralGlobeTexture('night');

      instance = new Globe(container, {
        animateIn: true,
        waitForGlobeReady: false,
        rendererConfig: {
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        },
      });

      instance
        .width(initialWidth)
        .height(initialHeight)
        .backgroundColor('#04060c')
        .showGlobe(true)
        .showAtmosphere(true)
        .atmosphereColor('#8b5cf6')
        .atmosphereAltitude(0.18)
        .globeImageUrl(fallbackTex)
        .pointLat((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lat : 0;
        })
        .pointLng((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lng : 0;
        })
        .pointAltitude((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          if (!entry) return 0.02;
          if (entry.statusState === 'live') return 0.14;
          return entry.stadium.precision === 'stadium' ? 0.07 : 0.04;
        })
        .pointRadius((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          if (!entry) return 0.35;
          return entry.statusState === 'live' ? 0.58 : 0.38;
        })
        .pointColor((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          if (!entry) return '#94a3b8';
          return entry.statusState === 'live' ? '#10b981' : '#a78bfa';
        })
        .pointsMerge(false)
        .pointsTransitionDuration(450)
        .ringLat((obj) => (obj as GlobeRingDatum).lat)
        .ringLng((obj) => (obj as GlobeRingDatum).lng)
        .ringColor((obj) => (obj as GlobeRingDatum).color)
        .ringMaxRadius((obj) => (obj as GlobeRingDatum).maxR)
        .ringPropagationSpeed((obj) => (obj as GlobeRingDatum).propagationSpeed)
        .ringRepeatPeriod((obj) => (obj as GlobeRingDatum).repeatPeriod)
        .arcStartLat((obj) => (obj as GlobeArcDatum).startLat)
        .arcStartLng((obj) => (obj as GlobeArcDatum).startLng)
        .arcEndLat((obj) => (obj as GlobeArcDatum).endLat)
        .arcEndLng((obj) => (obj as GlobeArcDatum).endLng)
        .arcColor((obj) => (obj as GlobeArcDatum).color)
        .arcAltitude((obj) => (obj as GlobeArcDatum).altitude)
        .arcStroke((obj) => (obj as GlobeArcDatum).stroke)
        .arcDashLength((obj) => (obj as GlobeArcDatum).dashLength)
        .arcDashGap((obj) => (obj as GlobeArcDatum).dashGap)
        .arcDashAnimateTime((obj) => (obj as GlobeArcDatum).dashAnimateTime)
        .arcLabel((obj) => (obj as GlobeArcDatum).label)
        .htmlLat((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lat : 0;
        })
        .htmlLng((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lng : 0;
        })
        .htmlAltitude((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry?.statusState === 'live' ? 0.16 : 0.09;
        })
        .objectLat((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lat : 0;
        })
        .objectLng((obj) => {
          const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
          return entry ? entry.stadium.lng : 0;
        })
        .objectAltitude(0.005)
        .objectFacesSurface(true)
        .onObjectClick((obj) => {
          if (!hasObjectStringId(obj)) return;
          const entry = entriesByIdRef.current.get(obj.id);
          if (!entry) return;
          setIsTourActive(false);
          triggerHaptic('light');
          flyToMatch(entry, STADIUM_ZOOM_ALTITUDE, 950);
        })
        .onPointClick((obj) => {
          if (!hasObjectStringId(obj)) return;
          const entry = entriesByIdRef.current.get(obj.id);
          if (!entry) return;
          setIsTourActive(false);
          triggerHaptic('light');
          flyToMatch(entry);
        })
        .onZoom((pov) => {
          const nextClose = pov.altitude <= CLOSE_ZOOM_ALTITUDE;
          if (nextClose !== isCloseZoomRef.current) {
            isCloseZoomRef.current = nextClose;
            setIsCloseZoom(nextClose);
          }
        });

      const controls = instance.controls();
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.32;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 118;
      controls.maxDistance = 470;

      instance.pointOfView({ lat: 36, lng: -4, altitude: 2.05 }, 0);
      globeRef.current = instance;
      setGlobeError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'webgl_init_failed';
      setGlobeError(msg);
      setWebglReady(false);
      return;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      if (destroyed || !globeRef.current) return;
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(360, Math.floor(entry.contentRect.height));
        globeRef.current.width(w).height(h);
      }
    });
    resizeObserver.observe(container);

    const handleVisibility = () => {
      const g = globeRef.current;
      if (!g) return;
      if (document.hidden) {
        g.pauseAnimation();
      } else {
        g.resumeAnimation();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      destroyed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      resizeObserver.disconnect();
      for (const mesh of stadiumMeshesRef.current) {
        disposeObject3D(mesh);
      }
      stadiumMeshesRef.current = [];
      if (globeRef.current) {
        globeRef.current._destructor();
        globeRef.current = null;
      }
    };
  }, [webglReady, flyToMatch]);

  // Swap Earth texture cleanly (procedural fallback -> real CDN texture once loaded)
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;

    let cancelled = false;
    const isNight = theme === 'night';
    const targetUrl = isNight ? EARTH_NIGHT_URL : EARTH_DAY_URL;
    const fallbackUrl = createProceduralGlobeTexture(theme);

    globe
      .backgroundColor(isNight ? '#04060c' : '#0b192c')
      .atmosphereColor(isNight ? '#8b5cf6' : '#60a5fa')
      .atmosphereAltitude(isNight ? 0.18 : 0.21)
      .globeImageUrl(fallbackUrl);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !globeRef.current) return;
      globeRef.current.globeImageUrl(targetUrl).bumpImageUrl(EARTH_BUMP_URL);
    };
    img.src = targetUrl;

    return () => {
      cancelled = true;
      img.onload = null;
    };
  }, [theme]);

  // Pause auto-rotation when a match is focused or Tour Mundial is active
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;
    const controls = globe.controls();
    controls.autoRotate = !selectedMatch && !isTourActive;
  }, [selectedMatch, isTourActive]);

  // Feed points, pulsing rings, flight arcs, and floating HTML pins
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) return;

    // Select which matches swap their pillar for an illuminated low-poly 3D stadium at close zoom
    const stadiumEntries: GlobeMatchEntry[] = [];
    const stadiumIdSet = new Set<string>();
    if (isCloseZoom) {
      if (selectedMatch) {
        stadiumEntries.push(selectedMatch);
        stadiumIdSet.add(selectedMatch.id);
      }
      for (const m of filteredMatches) {
        if (stadiumEntries.length >= MAX_3D_STADIUMS) break;
        if (stadiumIdSet.has(m.id)) continue;
        if (m.stadium.precision === 'stadium' || m.statusState === 'live' || m.heat.score >= 22) {
          stadiumEntries.push(m);
          stadiumIdSet.add(m.id);
        }
      }
    }

    // Dispose previous 3D stadium geometries/materials cleanly before replacing
    for (const prevMesh of stadiumMeshesRef.current) {
      disposeObject3D(prevMesh);
    }
    stadiumMeshesRef.current = [];

    globe
      .objectsData(stadiumEntries)
      .objectThreeObject((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        const mesh = createLowPolyStadiumMesh({
          accentColor: entry ? entry.heat.pillarColor : '#a78bfa',
          isLive: entry?.statusState === 'live',
          isSelected: Boolean(selectedMatch && entry && selectedMatch.id === entry.id),
          heatTier: entry ? entry.heat.tier : 'normal',
        });
        stadiumMeshesRef.current.push(mesh);
        return mesh;
      });

    // Partidazo Index pillars (hidden cleanly where a 3D miniature stadium is shown)
    globe
      .pointsData(filteredMatches)
      .pointAltitude((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        if (!entry) return 0.02;
        if (stadiumIdSet.has(entry.id)) return 0.001;
        const base =
          entry.statusState === 'live'
            ? 0.12
            : entry.stadium.precision === 'stadium'
            ? 0.065
            : 0.04;
        const selBoost = selectedMatch && entry.id === selectedMatch.id ? 0.09 : 0;
        return base + entry.heat.pillarAltitudeBoost + selBoost;
      })
      .pointRadius((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        if (!entry) return 0.35;
        if (stadiumIdSet.has(entry.id)) return 0.01;
        const base = entry.statusState === 'live' ? 0.5 : 0.34;
        const selBoost = selectedMatch && entry.id === selectedMatch.id ? 0.2 : 0;
        return base + entry.heat.pillarRadiusBoost + selBoost;
      })
      .pointColor((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        if (!entry) return '#94a3b8';
        if (selectedMatch && entry.id === selectedMatch.id) return '#fbbf24';
        return entry.heat.pillarColor;
      });

    // Pulsing tension rings (faster/wider crimson & gold rings for derbies, finals, goals & red cards)
    const rings: GlobeRingDatum[] = filteredMatches
      .filter(
        (m) =>
          m.statusState === 'live' ||
          m.heat.tier === 'fire' ||
          m.heat.tier === 'derby' ||
          m.id === selectedMatch?.id
      )
      .slice(0, 28)
      .map((m) => {
        const isSel = m.id === selectedMatch?.id;
        return {
          id: m.id,
          lat: m.stadium.lat,
          lng: m.stadium.lng,
          maxR: isSel ? Math.max(7.6, m.heat.ringMaxRadius) : m.heat.ringMaxRadius,
          propagationSpeed: isSel ? Math.max(2.9, m.heat.ringSpeed) : m.heat.ringSpeed,
          repeatPeriod: isSel ? Math.min(780, m.heat.ringRepeatMs) : m.heat.ringRepeatMs,
          color: isSel && m.heat.tier !== 'fire' ? '#fbbf24' : m.heat.ringColor,
        };
      });
    globe.ringsData(rings);

    const arcs: GlobeArcDatum[] = [];
    if (showArcs) {
      if (selectedMatch) {
        arcs.push({
          id: `hub-${selectedMatch.id}`,
          startLat: originHub.lat,
          startLng: originHub.lng,
          endLat: selectedMatch.stadium.lat,
          endLng: selectedMatch.stadium.lng,
          color: ['#a78bfa', selectedMatch.heat.pillarColor],
          altitude: 0.24,
          dashLength: 0.45,
          dashGap: 0.2,
          dashAnimateTime: selectedMatch.heat.tier === 'fire' ? 1150 : 1650,
          stroke: selectedMatch.heat.tier === 'fire' ? 0.95 : 0.75,
          label: `${originHub.label} → ${selectedMatch.stadium.city}`,
        });
        if (flightFrom && flightFrom.id !== selectedMatch.id) {
          arcs.push({
            id: `flight-${flightFrom.id}-${selectedMatch.id}`,
            startLat: flightFrom.stadium.lat,
            startLng: flightFrom.stadium.lng,
            endLat: selectedMatch.stadium.lat,
            endLng: selectedMatch.stadium.lng,
            color: ['#fbbf24', '#38bdf8'],
            altitude: 0.32,
            dashLength: 0.65,
            dashGap: 0.16,
            dashAnimateTime: 1350,
            stroke: 0.9,
            label: `${flightFrom.stadium.city} → ${selectedMatch.stadium.city}`,
          });
        }
      } else {
        for (const m of filteredMatches.slice(0, 12)) {
          const dist = computeDistanceKm(originHub, m.stadium);
          if (dist < 40) continue;
          arcs.push({
            id: `overview-${m.id}`,
            startLat: originHub.lat,
            startLng: originHub.lng,
            endLat: m.stadium.lat,
            endLng: m.stadium.lng,
            color:
              m.heat.tier === 'fire'
                ? ['rgba(255,77,109,0.55)', 'rgba(255,77,109,1)']
                : m.statusState === 'live'
                ? ['rgba(167,139,250,0.45)', 'rgba(16,185,129,0.95)']
                : ['rgba(148,163,184,0.22)', 'rgba(167,139,250,0.6)'],
            altitude: Math.min(0.42, 0.1 + dist / 24000),
            dashLength: 0.38,
            dashGap: 0.32,
            dashAnimateTime: m.heat.tier === 'fire' ? 1450 : m.statusState === 'live' ? 2100 : 3400,
            stroke: m.heat.tier === 'fire' ? 0.72 : m.statusState === 'live' ? 0.55 : 0.32,
            label: `${m.homeShort} vs ${m.awayShort} · ${m.stadium.city}`,
          });
        }
      }
    }
    globe.arcsData(arcs);

    const pinnedList: GlobeMatchEntry[] = [];
    if (selectedMatch) pinnedList.push(selectedMatch);
    for (const m of filteredMatches) {
      if (pinnedList.length >= MAX_HTML_MARKERS) break;
      if (selectedMatch && m.id === selectedMatch.id) continue;
      pinnedList.push(m);
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    globe
      .htmlAltitude((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        if (!entry) return 0.08;
        if (stadiumIdSet.has(entry.id)) return 0.085;
        const base = entry.statusState === 'live' ? 0.14 : 0.08;
        return base + entry.heat.pillarAltitudeBoost;
      })
      .htmlElementsData(pinnedList)
      .htmlElement((obj) => {
        const entry = hasObjectStringId(obj) ? entriesByIdRef.current.get(obj.id) : undefined;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.pointerEvents = 'auto';
        btn.style.cursor = 'pointer';
        btn.style.transform = 'translate(-50%, -115%)';
        btn.style.fontFamily = 'inherit';

        if (!entry) return btn;

        const isSel = selectedMatch?.id === entry.id;
        const isLive = entry.statusState === 'live';
        const isFire = entry.heat.tier === 'fire';
        const isDerby = entry.heat.tier === 'derby';

        const ringBorderColor = isSel
          ? '#fbbf24'
          : isLive
          ? '#10b981'
          : isFire
          ? '#ff4d6d'
          : isDerby
          ? '#f59e0b'
          : 'rgba(167,139,250,0.65)';

        btn.style.display = 'inline-flex';
        btn.style.alignItems = 'center';
        btn.style.gap = '5px';
        btn.style.padding = isSel ? '3px 8px 3px 3px' : '2px 6px 2px 2px';
        btn.style.borderRadius = '999px';
        btn.style.fontSize = isSel ? '11px' : '10px';
        btn.style.fontWeight = '700';
        btn.style.letterSpacing = '0.02em';
        btn.style.whiteSpace = 'nowrap';
        btn.style.border = `1.5px solid ${ringBorderColor}`;
        btn.style.backgroundColor = isSel
          ? '#1e1830'
          : isFire
          ? '#240b14'
          : isLive
          ? '#071c16'
          : '#0e0e18';
        btn.style.color = isSel ? '#fde68a' : '#f4f4f5';
        btn.style.boxShadow = isFire
          ? '0 0 18px rgba(255,77,109,0.55), 0 4px 14px rgba(0,0,0,0.8)'
          : isSel
          ? '0 0 16px rgba(251,191,36,0.45), 0 4px 14px rgba(0,0,0,0.8)'
          : isLive
          ? '0 0 12px rgba(16,185,129,0.4), 0 3px 10px rgba(0,0,0,0.75)'
          : '0 2px 10px rgba(0,0,0,0.72)';

        // Home club crest badge with monogram fallback
        const crestWrap = document.createElement('span');
        crestWrap.style.width = isSel ? '24px' : '20px';
        crestWrap.style.height = isSel ? '24px' : '20px';
        crestWrap.style.borderRadius = '999px';
        crestWrap.style.flexShrink = '0';
        crestWrap.style.display = 'inline-flex';
        crestWrap.style.alignItems = 'center';
        crestWrap.style.justifyContent = 'center';
        crestWrap.style.overflow = 'hidden';
        crestWrap.style.backgroundColor = '#141422';
        crestWrap.style.border = `1.5px solid ${isLive ? '#10b981' : ringBorderColor}`;
        crestWrap.style.fontSize = '8px';
        crestWrap.style.fontWeight = '800';
        crestWrap.style.color = '#e4e4e7';

        const appendFallbackMonogram = () => {
          crestWrap.textContent = sanitizeMarkerText(entry.homeShort.slice(0, 3));
        };

        if (entry.homeLogo) {
          const img = document.createElement('img');
          img.src = entry.homeLogo;
          img.alt = sanitizeMarkerText(entry.homeTeam);
          img.loading = 'lazy';
          img.decoding = 'async';
          img.style.width = '78%';
          img.style.height = '78%';
          img.style.objectFit = 'contain';
          img.addEventListener('error', () => {
            img.remove();
            appendFallbackMonogram();
          });
          crestWrap.appendChild(img);
        } else {
          appendFallbackMonogram();
        }

        const label = document.createElement('span');
        const scorePart =
          isLive && entry.homeScore !== '' && entry.awayScore !== ''
            ? `${entry.homeScore}-${entry.awayScore}`
            : entry.homeLogo
            ? sanitizeMarkerText(entry.awayShort)
            : sanitizeMarkerText(`${entry.homeShort}–${entry.awayShort}`);
        const prefix = isFire ? '🔥 ' : isDerby ? '⚡ ' : '';
        label.textContent = sanitizeMarkerText(`${prefix}${scorePart}`);

        btn.appendChild(crestWrap);
        btn.appendChild(label);

        // Subtle pulse animation for hot derbies / finals
        if (!prefersReducedMotion && (isFire || isDerby) && typeof btn.animate === 'function') {
          btn.animate(
            [
              { boxShadow: `0 0 10px ${isFire ? 'rgba(255,77,109,0.45)' : 'rgba(245,158,11,0.4)'}, 0 3px 10px rgba(0,0,0,0.8)` },
              { boxShadow: `0 0 24px ${isFire ? 'rgba(255,77,109,0.9)' : 'rgba(245,158,11,0.82)'}, 0 4px 16px rgba(0,0,0,0.85)` },
              { boxShadow: `0 0 10px ${isFire ? 'rgba(255,77,109,0.45)' : 'rgba(245,158,11,0.4)'}, 0 3px 10px rgba(0,0,0,0.8)` },
            ],
            {
              duration: isFire ? 1150 : 1650,
              iterations: Infinity,
              easing: 'ease-in-out',
            }
          );
        }

        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setIsTourActive(false);
          triggerHaptic('light');
          flyToMatch(entry);
        });

        return btn;
      });
  }, [filteredMatches, selectedMatch, flightFrom, showArcs, originHub, isCloseZoom, flyToMatch]);

  // Tour Mundial autopilot timer
  useEffect(() => {
    if (!isTourActive || filteredMatches.length === 0) return;

    const advance = () => {
      if (document.hidden) return;
      const list = filteredMatches;
      if (list.length === 0) return;
      const next = tourIndexRef.current % list.length;
      tourIndexRef.current = (next + 1) % list.length;
      flyToMatch(list[next], 0.95, 1850);
    };

    advance();
    const timer = window.setInterval(advance, TOUR_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isTourActive, filteredMatches, flyToMatch]);

  // Keyboard shortcuts (arrows, Space, Escape)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setIsTourActive(false);
        stepMatch(1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setIsTourActive(false);
        stepMatch(-1);
      } else if (ev.key === ' ') {
        ev.preventDefault();
        setIsTourActive((prev) => !prev);
      } else if (ev.key === 'Escape' && selectedMatch) {
        ev.preventDefault();
        resetGlobalView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepMatch, selectedMatch, resetGlobalView]);

  const handleUseMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      showAppShareToast(
        pickLang(lang, {
          es: 'Geolocalización no disponible en este dispositivo.',
          ca: 'Geolocalització no disponible en aquest dispositiu.',
          en: 'Geolocation unavailable on this device.',
        })
      );
      return;
    }
    setLocatingHub(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginHub({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: pickLang(lang, { es: 'Tu ubicación', ca: 'La teva ubicació', en: 'Your location' }),
        });
        setLocatingHub(false);
        triggerHaptic('success');
      },
      () => {
        setLocatingHub(false);
        showAppShareToast(
          pickLang(lang, {
            es: 'No se pudo obtener tu ubicación. Usando Madrid.',
            ca: 'No s’ha pogut obtenir la teva ubicació. Usant Madrid.',
            en: 'Could not read your location. Using Madrid.',
          })
        );
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  }, [lang]);

  const handlePlayMatch = useCallback(
    async (entry: GlobeMatchEntry) => {
      setPlayError(null);
      triggerHaptic('light');

      if (entry.boardItem && entry.boardItem.channels.length > 0) {
        const matchObj = buildSportsMatchFromBoardItem(entry.boardItem);
        onPlaySportsMatch(matchObj, 0);
        return;
      }

      if (!entry.rbtvItem) {
        setPlayError(
          pickLang(lang, {
            es: 'Este partido aún no tiene señal directa activa.',
            ca: 'Aquest partit encara no té senyal directe actiu.',
            en: 'This match has no active live signal yet.',
          })
        );
        return;
      }

      playAbortRef.current?.abort();
      const controller = new AbortController();
      playAbortRef.current = controller;
      setResolvingId(entry.id);

      try {
        const apiLang = lang === 'en' ? 'en' : 'es';
        const r = entry.rbtvItem;
        const url = `/api/rbtv/match-streams?matchId=${encodeURIComponent(String(r.matchId))}&sportType=${encodeURIComponent(String(r.sportType))}&lang=${apiLang}&path=${encodeURIComponent(r.relativePath || '')}`;
        const res = await fetch(url, { signal: controller.signal });
        const json = (await res.json().catch(() => null)) as RbtvMatchStreamsResponse | null;
        if (controller.signal.aborted) return;

        if (!res.ok || !json?.success || json.channels.length === 0) {
          setPlayError(
            pickLang(lang, {
              es: 'Señal no disponible todavía para este estadio.',
              ca: 'Senyal no disponible encara per a aquest estadi.',
              en: 'Signal not available yet for this stadium.',
            })
          );
          return;
        }

        const built = buildSportsMatchFromRbtv(r, json);
        if (built.channels.length === 0) {
          setPlayError(
            pickLang(lang, {
              es: 'No se encontraron enlaces reproducibles.',
              ca: 'No s’han trobat enllaços reproduïbles.',
              en: 'No playable streams found.',
            })
          );
          return;
        }

        onPlaySportsMatch(built, 0);
      } catch {
        if (controller.signal.aborted) return;
        setPlayError(
          pickLang(lang, {
            es: 'Error resolviendo la señal del partido.',
            ca: 'Error resolent el senyal del partit.',
            en: 'Error resolving match stream.',
          })
        );
      } finally {
        if (!controller.signal.aborted) {
          setResolvingId(null);
        }
      }
    },
    [lang, onPlaySportsMatch]
  );

  const handleShareFlight = useCallback(
    async (entry: GlobeMatchEntry) => {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const distKm = computeDistanceKm(originHub, entry.stadium);
      const summary = `${entry.homeTeam} vs ${entry.awayTeam} · ${entry.stadium.stadium} (${entry.stadium.city}, ${distKm.toLocaleString()} km) · ${origin}/deportes/globo`;
      await copyTextToClipboard(summary);
      triggerHaptic('success');
      showAppShareToast(
        pickLang(lang, {
          es: 'Vuelo copiado para compartir',
          ca: 'Vol copiat per compartir',
          en: 'Flight link copied to share',
        })
      );
    },
    [lang, originHub]
  );

  const selectedDistanceKm = selectedMatch
    ? computeDistanceKm(originHub, selectedMatch.stadium)
    : 0;
  const legDistanceKm =
    selectedMatch && flightFrom && flightFrom.id !== selectedMatch.id
      ? computeDistanceKm(flightFrom.stadium, selectedMatch.stadium)
      : null;

  const isPlayingSelected = Boolean(
    selectedMatch && (resolvingId === selectedMatch.id || loadingItemId === selectedMatch.boardItem?.id)
  );

  return (
    <section className="space-y-3" aria-label={pickLang(lang, { es: 'Radar Global 3D de Fútbol', ca: 'Radar Global 3D de Futbol', en: '3D Global Football Radar' })}>
      {/* Top control strip */}
      <div className="rounded-2xl bg-[#0B0B12] border border-white/[0.08] p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#9146FF]/20 border border-[#9146FF]/40 flex items-center justify-center shrink-0">
              <Globe2 className="w-5 h-5 text-[#C4B5FD]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-[15px] sm:text-base text-white leading-tight truncate">
                {pickLang(lang, { es: 'Radar Global 3D', ca: 'Radar Global 3D', en: '3D Global Radar' })}
              </h2>
              <p className="text-[11px] sm:text-xs text-zinc-400 tabular-nums truncate">
                {liveCount} {pickLang(lang, { es: 'en directo', ca: 'en directe', en: 'live' })} · {matches.length}{' '}
                {pickLang(lang, { es: 'partidos', ca: 'partits', en: 'matches' })} · {stadiumExactCount}{' '}
                {pickLang(lang, { es: 'estadios exactos', ca: 'estadis exactes', en: 'exact stadiums' })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsTourActive((prev) => !prev);
              }}
              disabled={filteredMatches.length === 0}
              className={`min-h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 ${
                isTourActive
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-[#9146FF] border-[#9146FF] text-white hover:bg-[#7c3aed]'
              }`}
            >
              {isTourActive ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Plane className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isTourActive ? pickLang(lang, { es: 'Pausar Tour', ca: 'Pausar Tour', en: 'Pause Tour' }) : pickLang(lang, { es: 'Tour Mundial', ca: 'Tour Mundial', en: 'World Tour' })}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowArcs((prev) => !prev);
              }}
              aria-pressed={showArcs}
              className={`min-h-9 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                showArcs
                  ? 'bg-white/[0.12] border-white/[0.2] text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{pickLang(lang, { es: 'Arcos', ca: 'Arcs', en: 'Arcs' })}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setTheme((prev) => (prev === 'night' ? 'day' : 'night'));
              }}
              aria-label={theme === 'night' ? 'Switch to day globe' : 'Switch to night globe'}
              className="min-h-9 min-w-9 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              {theme === 'night' ? (
                <Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locatingHub}
              title={originHub.label}
              className="min-h-9 min-w-9 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
            >
              {locatingHub ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                resetGlobalView();
              }}
              aria-label={pickLang(lang, { es: 'Vista global', ca: 'Vista global', en: 'Global view' })}
              className="min-h-9 min-w-9 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void loadMatches({ silent: true })}
              disabled={refreshing}
              aria-label={pickLang(lang, { es: 'Actualizar partidos', ca: 'Actualitzar partits', en: 'Refresh matches' })}
              className="min-h-9 min-w-9 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Filters + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {([
              { id: 'all', label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }) },
              { id: 'live', label: pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' }) },
              { id: 'upcoming', label: pickLang(lang, { es: 'Próximos', ca: 'Propers', en: 'Upcoming' }) },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setStatusFilter(tab.id);
                }}
                className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === tab.id
                    ? tab.id === 'live'
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#9146FF]/25 border-[#9146FF]/60 text-white'
                    : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}

            <span className="h-4 w-px bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

            {([
              { id: 'all', label: pickLang(lang, { es: 'Planeta', ca: 'Planeta', en: 'Planet' }) },
              { id: 'spain', label: pickLang(lang, { es: 'España', ca: 'Espanya', en: 'Spain' }) },
              { id: 'europe', label: pickLang(lang, { es: 'Europa', ca: 'Europa', en: 'Europe' }) },
              { id: 'americas', label: pickLang(lang, { es: 'América', ca: 'Amèrica', en: 'Americas' }) },
              { id: 'world', label: pickLang(lang, { es: 'Mundo', ca: 'Món', en: 'World' }) },
            ] as const).map((reg) => (
              <button
                key={reg.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setRegionFilter(reg.id);
                }}
                className={`min-h-8 px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer transition-colors ${
                  regionFilter === reg.id
                    ? 'bg-white/[0.15] border-white/[0.25] text-white'
                    : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white'
                }`}
              >
                {reg.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 lg:max-w-[260px] lg:ml-auto">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={pickLang(lang, {
                es: 'Equipo, estadio, ciudad...',
                ca: 'Equip, estadi, ciutat...',
                en: 'Team, stadium, city...',
              })}
              className="w-full min-h-8 pl-8 pr-7 rounded-lg bg-[#14141f] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9146FF]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main split layout: 3D Globe + Match flight deck */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-3 items-stretch">
        {/* Globe viewport (solid overlays only over WebGL canvas) */}
        <div className="relative rounded-2xl overflow-hidden border border-white/[0.1] bg-[#04060c] min-h-[430px] sm:min-h-[540px] xl:min-h-[600px]">
          {webglReady ? (
            <div ref={containerRef} className="absolute inset-0 w-full h-full" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <Globe2 className="w-10 h-10 text-[#A78BFA]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">
                {pickLang(lang, {
                  es: 'WebGL no está disponible en este navegador',
                  ca: 'WebGL no està disponible en aquest navegador',
                  en: 'WebGL is unavailable in this browser',
                })}
              </p>
              <p className="text-xs text-zinc-400 max-w-sm">
                {globeError ||
                  pickLang(lang, {
                    es: 'Activa la aceleración por hardware para ver el globo 3D. La lista lateral sigue funcionando.',
                    ca: 'Activa l’acceleració per maquinari per veure el globus 3D. La llista lateral segueix funcionant.',
                    en: 'Enable hardware acceleration to view the 3D globe. The match list still works.',
                  })}
              </p>
            </div>
          )}

          {/* Subtle solid loading pill */}
          {loading && (
            <div className="absolute top-3 left-3 z-20 px-3 py-1.5 rounded-full bg-[#0E0E18] border border-white/[0.14] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Trazando estadios...', ca: 'Traçant estadis...', en: 'Mapping stadiums...' })}</span>
            </div>
          )}

          {/* Top-right compact legend */}
          <div className="absolute top-3 right-3 z-20 hidden sm:flex items-center gap-2.5 px-2.5 py-1.5 rounded-full bg-[#0E0E18] border border-white/[0.12] text-[10px] font-semibold text-zinc-300">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              {pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live' })}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#ff4d6d]" />
              {pickLang(lang, { es: 'Partidazo', ca: 'Partidàs', en: 'Hot' })}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              {pickLang(lang, { es: 'Derbi', ca: 'Derbi', en: 'Derby' })}
            </span>
            {isCloseZoom && (
              <span className="inline-flex items-center gap-1 text-sky-300 pl-1 border-l border-white/[0.12]">
                {pickLang(lang, { es: 'Estadio 3D', ca: 'Estadi 3D', en: '3D Stadium' })}
              </span>
            )}
          </div>

          {/* Flight Telemetry Card (bottom overlay, opaque dark surface) */}
          {selectedMatch && (
            <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-[390px] z-20 rounded-2xl bg-[#0D0D16] border border-white/[0.16] shadow-[0_18px_42px_rgba(0,0,0,0.85)] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                    {selectedMatch.statusState === 'live' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <Radio className="w-3 h-3" aria-hidden="true" />
                        {selectedMatch.statusLabel || 'LIVE'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#C4B5FD]">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {selectedMatch.kickoffTime}
                      </span>
                    )}
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-300 truncate">{selectedMatch.leagueName}</span>
                    {(selectedMatch.heat.tier === 'fire' || selectedMatch.heat.tier === 'derby') && (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-extrabold shrink-0 ${
                          selectedMatch.heat.tier === 'fire'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                            : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        }`}
                      >
                        <Flame className="w-2.5 h-2.5" aria-hidden="true" />
                        {selectedMatch.heat.score}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepMatch(-1)}
                    aria-label="Previous match"
                    className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepMatch(1)}
                    aria-label="Next match"
                    className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTourActive(false);
                      setSelectedId(null);
                    }}
                    aria-label="Close card"
                    className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Matchup row */}
              <div className="flex items-center justify-between gap-2 py-1">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {selectedMatch.homeLogo ? (
                    <img
                      src={selectedMatch.homeLogo}
                      alt={selectedMatch.homeTeam}
                      className="w-7 h-7 object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-white/[0.08] text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                      {selectedMatch.homeShort}
                    </div>
                  )}
                  <span className="text-xs font-bold text-white truncate">{selectedMatch.homeTeam}</span>
                </div>

                <div className="px-2.5 py-1 rounded-lg bg-[#161625] border border-white/[0.08] font-display font-extrabold text-sm text-white tabular-nums shrink-0">
                  {selectedMatch.homeScore !== '' && selectedMatch.awayScore !== ''
                    ? `${selectedMatch.homeScore} - ${selectedMatch.awayScore}`
                    : 'VS'}
                </div>

                <div className="flex items-center justify-end gap-2 min-w-0 flex-1">
                  <span className="text-xs font-bold text-white truncate text-right">{selectedMatch.awayTeam}</span>
                  {selectedMatch.awayLogo ? (
                    <img
                      src={selectedMatch.awayLogo}
                      alt={selectedMatch.awayTeam}
                      className="w-7 h-7 object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-white/[0.08] text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                      {selectedMatch.awayShort}
                    </div>
                  )}
                </div>
              </div>

              {/* Stadium telemetry */}
              <div className="rounded-xl bg-[#131320] border border-white/[0.06] px-3 py-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200 min-w-0">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{selectedMatch.stadium.stadium}</span>
                  </span>
                  {selectedMatch.stadium.capacity && (
                    <span className="inline-flex items-center gap-1 text-zinc-400 tabular-nums shrink-0">
                      <Users className="w-3 h-3" aria-hidden="true" />
                      {selectedMatch.stadium.capacity.toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-zinc-400">
                  <span className="truncate">
                    {selectedMatch.stadium.city}, {selectedMatch.stadium.country}
                  </span>
                  <span className="tabular-nums text-zinc-300">
                    {computeStadiumLocalTime(selectedMatch.stadium.lng, selectedMatch.stadium.utcOffsetHours)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-zinc-300 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Plane className="w-3 h-3 text-[#A78BFA]" aria-hidden="true" />
                    {originHub.label}: {selectedDistanceKm.toLocaleString()} km · {formatFlightTime(selectedDistanceKm)}
                  </span>
                  {legDistanceKm !== null && legDistanceKm > 0 && (
                    <span className="text-[10px] text-sky-300">
                      {pickLang(lang, { es: 'Salto', ca: 'Salt', en: 'Hop' })}: {legDistanceKm.toLocaleString()} km
                    </span>
                  )}
                </div>
              </div>

              {playError && (
                <p className="text-[11px] font-medium text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-lg px-2.5 py-1.5">
                  {playError}
                </p>
              )}

              {/* Action buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePlayMatch(selectedMatch)}
                  disabled={isPlayingSelected}
                  className="flex-1 min-h-9 px-3 rounded-xl bg-[#9146FF] hover:bg-[#7c3aed] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isPlayingSelected ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  )}
                  <span>
                    {pickLang(lang, { es: 'Ver partido', ca: 'Veure partit', en: 'Watch match' })}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    flyToMatch(selectedMatch, STADIUM_ZOOM_ALTITUDE, 950);
                  }}
                  aria-label={pickLang(lang, { es: 'Zoom estadio 3D', ca: 'Zoom estadi 3D', en: 'Zoom 3D stadium' })}
                  title={pickLang(lang, { es: 'Zoom estadio 3D', ca: 'Zoom estadi 3D', en: 'Zoom 3D stadium' })}
                  className="min-h-9 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-sky-300 text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareFlight(selectedMatch)}
                  aria-label={pickLang(lang, { es: 'Compartir vuelo', ca: 'Compartir vol', en: 'Share flight' })}
                  className="min-h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{pickLang(lang, { es: 'Compartir', ca: 'Compartir', en: 'Share' })}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right flight deck list */}
        <aside className="rounded-2xl bg-[#0B0B12] border border-white/[0.08] flex flex-col max-h-[600px] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              {pickLang(lang, { es: 'Destinos del día', ca: 'Destins del dia', en: "Today's destinations" })}
            </span>
            <span className="text-[11px] font-semibold text-zinc-400 tabular-nums">
              {filteredMatches.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {dataError ? (
              <div className="p-4 text-center space-y-2">
                <p className="text-xs text-rose-300">{dataError}</p>
                <button
                  type="button"
                  onClick={() => void loadMatches()}
                  className="min-h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
                >
                  {pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}
                </button>
              </div>
            ) : !loading && filteredMatches.length === 0 ? (
              <div className="p-5 text-center text-xs text-zinc-400">
                {pickLang(lang, {
                  es: 'No hay partidos para este filtro en el globo.',
                  ca: 'No hi ha partits per a aquest filtre al globus.',
                  en: 'No matches for this filter on the globe.',
                })}
              </div>
            ) : (
              filteredMatches.map((entry) => {
                const isSelected = selectedMatch?.id === entry.id;
                const isLive = entry.statusState === 'live';
                const dist = computeDistanceKm(originHub, entry.stadium);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setIsTourActive(false);
                      triggerHaptic('light');
                      flyToMatch(entry);
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-[#1c1630] border-amber-400/60'
                        : 'bg-[#12121b] hover:bg-[#191926] border-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className={isLive ? 'text-emerald-400' : 'text-[#A78BFA]'}>
                          {isLive ? `● ${entry.statusLabel || 'LIVE'}` : entry.kickoffTime}
                        </span>
                        {(entry.heat.tier === 'fire' || entry.heat.tier === 'derby') && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9px] font-extrabold ${
                              entry.heat.tier === 'fire'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            <Flame className="w-2.5 h-2.5" aria-hidden="true" />
                            {entry.heat.score}
                          </span>
                        )}
                      </span>
                      <span className="text-zinc-500 truncate">{entry.stadium.city}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {entry.homeTeam} vs {entry.awayTeam}
                      </span>
                      {entry.homeScore !== '' && entry.awayScore !== '' && (
                        <span className="text-[11px] font-bold text-zinc-200 tabular-nums shrink-0">
                          {entry.homeScore}-{entry.awayScore}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                      <span className="truncate">{entry.stadium.stadium}</span>
                      <span className="tabular-nums shrink-0">{dist.toLocaleString()} km</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </section>
  );
};
