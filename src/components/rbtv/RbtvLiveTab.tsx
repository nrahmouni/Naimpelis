import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Code2,
  Columns2,
  Globe,
  Heart,
  Loader2,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Tv,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import stadiumBackdrop from '../../assets/images/sports_stadium_backdrop_1794353709543.webp';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';
import type {
  RbtvDohResolveResult,
  RbtvHostEntry,
  RbtvLiveOverviewResponse,
  RbtvProbeResult,
} from './rbtvTypes';
import {
  RBTV_LEAGUE_INTERESTS,
  RBTV_SUGGESTED_TEAMS,
  useRbtvPreferences,
  type RbtvLeaguePresetId,
} from './useRbtvPreferences';
import { RbtvLiveFeedBoard } from './RbtvLiveFeedBoard';

interface RbtvLiveTabProps {
  lang: AppLanguage;
  externalQuery?: string;
  coreHosts: RbtvHostEntry[];
  activeVideoRawUrl?: string;
  isChannelFavorited?: (favId: string) => boolean;
  onToggleChannelFavorite?: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlayTdtChannel: (channel: SpanishTdtChannel, signalIndex?: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  onSendToDecoder: (input: string) => void;
}

function normalizeMatchSearch(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const RbtvLiveTab: React.FC<RbtvLiveTabProps> = ({
  lang,
  externalQuery = '',
  coreHosts,
  activeVideoRawUrl,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlaySportsMatch,
  onPlayTdtChannel,
  onPlaySecondaryChannel,
  onSendToDecoder,
}) => {
  const [filterText, setFilterText] = useState(externalQuery);
  const [loading, setLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(false);
  const [overview, setOverview] = useState<RbtvLiveOverviewResponse | null>(null);
  const [showPersonalizePanel, setShowPersonalizePanel] = useState(false);
  const [showNetworkPanel, setShowNetworkPanel] = useState(false);
  const [customTeamInput, setCustomTeamInput] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [dohByDomain, setDohByDomain] = useState<Record<string, RbtvDohResolveResult>>({});
  const [resolvingDomain, setResolvingDomain] = useState<string | null>(null);

  const {
    prefs,
    toggleTeam,
    addCustomTeam,
    toggleLeague,
    setActivePreset,
    resetPreferences,
  } = useRbtvPreferences();

  useEffect(() => {
    if (externalQuery && externalQuery !== filterText) {
      setFilterText(externalQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalQuery]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setOverviewError(false);
    try {
      const res = await fetch('/api/rbtv/live-overview');
      const json = (await res.json().catch(() => null)) as RbtvLiveOverviewResponse | null;
      if (res.ok && json?.success) {
        setOverview(json);
      } else {
        setOverviewError(true);
      }
    } catch {
      setOverviewError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const probeMap = useMemo(() => {
    const map = new Map<string, RbtvProbeResult>();
    for (const st of overview?.coreStatuses || []) {
      map.set(String(st?.host || '').toLowerCase(), st);
    }
    return map;
  }, [overview]);

  const runDohLookup = async (domain: string) => {
    triggerHaptic('light');
    setResolvingDomain(domain);
    try {
      const res = await fetch(
        `/api/rbtv/doh-resolve?domain=${encodeURIComponent(domain)}&provider=auto`
      );
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        resolution?: RbtvDohResolveResult;
      } | null;
      const resolution = json?.resolution;
      if (json?.success && resolution) {
        setDohByDomain((prev) => ({ ...prev, [domain]: resolution }));
      }
    } finally {
      setResolvingDomain(null);
    }
  };

  const isMatchForUser = useCallback(
    (match: SportsMatch) => {
      const hay = normalizeMatchSearch(`${match.title || ''} ${match.competition || ''}`);
      const teamHit = prefs.favoriteTeams.some((team) => {
        const cleanTeam = normalizeMatchSearch(team);
        return cleanTeam.length >= 2 && hay.includes(cleanTeam);
      });
      if (teamHit) return { matched: true, reason: 'team' as const };

      const leagueHit = prefs.favoriteLeagues.some((lgId) => {
        const cfg = RBTV_LEAGUE_INTERESTS.find((l) => l.id === lgId);
        if (!cfg) return false;
        return cfg.keywords.some((kw) => hay.includes(normalizeMatchSearch(kw)));
      });
      if (leagueHit) return { matched: true, reason: 'league' as const };

      return { matched: false, reason: null };
    },
    [prefs.favoriteTeams, prefs.favoriteLeagues]
  );

  const q = normalizeMatchSearch(filterText);

  const rankedMatches = useMemo(() => {
    const base = overview?.liveMatches || [];
    const scored = base.map((match, idx) => {
      const pref = isMatchForUser(match);
      const teamBonus = pref.reason === 'team' ? 100 : pref.reason === 'league' ? 40 : 0;
      const liveBonus = match.isLive ? 60 : 0;
      const rbtvBonus = match.channels.some((c) => /rbtv/i.test(c.label) || /-rbtv-/.test(c.id))
        ? 15
        : 0;
      return {
        match,
        prefMatched: pref.matched,
        prefReason: pref.reason,
        score: teamBonus + liveBonus + rbtvBonus - idx * 0.01,
      };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }, [overview, isMatchForUser]);

  const filteredMatches = useMemo(() => {
    return rankedMatches.filter(({ match, prefMatched }) => {
      if (prefs.activePreset === 'channels') return false;
      if (prefs.activePreset === 'for_you' && !prefMatched) return false;
      if (prefs.activePreset === 'live' && !match.isLive) return false;
      const hay = normalizeMatchSearch(
        `${match.title || ''} ${match.competition || ''} ${(match.channels || []).map((c) => c.label).join(' ')}`
      );
      if (prefs.activePreset === 'laliga' && !/(laliga|esp\.1|esp\.2|hypermotion)/i.test(hay)) {
        return false;
      }
      if (prefs.activePreset === 'champions' && !/(champions|europa|conference)/i.test(hay)) {
        return false;
      }
      if (prefs.activePreset === 'premier' && !/(premier|eng\.1|fa cup)/i.test(hay)) {
        return false;
      }
      if (prefs.activePreset === 'seriea' && !/(serie a|ita\.1|coppa)/i.test(hay)) {
        return false;
      }
      if (
        prefs.activePreset === 'americas' &&
        !/(libertadores|mls|argentina|brasil|chile|ecuador|peru|conmebol|liga mx)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'basketball' &&
        !/(basket|nba|acb|euroliga|euroleague|baloncesto|fiba)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'tennis' &&
        !/(tenis|tennis|atp|wta|roland|wimbledon|us open|australian open)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'motorsport' &&
        !/(f1|formula|motogp|motor|rally|nascar|indycar)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'nfl' &&
        !/(nfl|american football|futbol americano|super bowl|touchdown)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'rugby' &&
        !/(rugby|six nations|seis naciones|championship|top 14)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'fighting' &&
        !/(ufc|mma|boxeo|boxing|fight|lucha|bellator)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'cycling' &&
        !/(ciclismo|cycling|tour de france|giro|vuelta)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'handball' &&
        !/(balonmano|handball|ehf|asobal)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'baseball' &&
        !/(beisbol|baseball|mlb)/i.test(hay)
      ) {
        return false;
      }
      if (
        prefs.activePreset === 'others' &&
        !/(hockey|cricket|badminton|volleyball|voleibol|aussie)/i.test(hay)
      ) {
        return false;
      }
      if (!q) return true;
      return hay.includes(q);
    });
  }, [rankedMatches, prefs.activePreset, q]);

  const filtered247 = useMemo(() => {
    const list = overview?.sports247Channels || [];
    if (!q) return list;
    return list.filter((m) =>
      normalizeMatchSearch(
        `${m.title || ''} ${(m.channels || []).map((c) => c.label).join(' ')}`
      ).includes(q)
    );
  }, [overview, q]);

  const sortedCuratedChannels = useMemo(() => {
    const list = overview?.curatedChannels || [];
    const filtered = q
      ? list.filter((c) =>
          normalizeMatchSearch(`${c.name} ${c.network} ${c.description || ''}`).includes(q)
        )
      : list;
    if (!isChannelFavorited) return filtered;
    return [...filtered].sort((a, b) => {
      const fa = isChannelFavorited(buildChannelFavId(a.channels[0]?.sourceUrl || a.id, a.name))
        ? 0
        : 1;
      const fb = isChannelFavorited(buildChannelFavId(b.channels[0]?.sourceUrl || b.id, b.name))
        ? 0
        : 1;
      return fa - fb;
    });
  }, [overview, q, isChannelFavorited]);

  const heroEntry = rankedMatches[0] ?? null;

  const presetTabs: Array<{ id: RbtvLeaguePresetId; label: string }> = [
    { id: 'all', label: pickLang(lang, { es: 'Todo', ca: 'Tot', en: 'All' }) },
    {
      id: 'for_you',
      label: pickLang(lang, { es: 'Para ti', ca: 'Per a tu', en: 'For you' }),
    },
    { id: 'live', label: pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' }) },
    { id: 'laliga', label: 'LaLiga' },
    { id: 'champions', label: 'Champions' },
    { id: 'premier', label: 'Premier' },
    { id: 'seriea', label: 'Serie A' },
    { id: 'basketball', label: pickLang(lang, { es: 'Baloncesto', ca: 'Bàsquet', en: 'Basketball' }) },
    { id: 'tennis', label: pickLang(lang, { es: 'Tenis', ca: 'Tennis', en: 'Tennis' }) },
    { id: 'motorsport', label: pickLang(lang, { es: 'Motor F1/MotoGP', ca: 'Motor F1/MotoGP', en: 'Motorsport' }) },
    { id: 'nfl', label: pickLang(lang, { es: 'NFL / Fútbol Amer.', ca: 'NFL / Futbol Amer.', en: 'NFL' }) },
    { id: 'rugby', label: 'Rugby' },
    { id: 'fighting', label: pickLang(lang, { es: 'Lucha / UFC', ca: 'Lluita / UFC', en: 'UFC / Fighting' }) },
    { id: 'cycling', label: pickLang(lang, { es: 'Ciclismo', ca: 'Ciclisme', en: 'Cycling' }) },
    { id: 'handball', label: pickLang(lang, { es: 'Balonmano', ca: 'Handbol', en: 'Handball' }) },
    { id: 'baseball', label: pickLang(lang, { es: 'Béisbol', ca: 'Beisbol', en: 'Baseball' }) },
    { id: 'others', label: pickLang(lang, { es: 'Otros Deportes', ca: 'Altres Esports', en: 'Other Sports' }) },
    { id: 'channels', label: pickLang(lang, { es: 'Canales 24/7', ca: 'Canals 24/7', en: '24/7 Channels' }) },
  ];

  const handleAddTeamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (customTeamInput.trim().length < 2) return;
    triggerHaptic('light');
    addCustomTeam(customTeamInput);
    setCustomTeamInput('');
  };

  const launchSecondaryMatch = (match: SportsMatch, idx = 0) => {
    if (!onPlaySecondaryChannel) return;
    const chosen = match.channels[idx] || match.channels[0];
    if (!chosen?.sourceUrl) return;
    const fallbackUrls = match.channels
      .map((c) => c.sourceUrl)
      .filter((u): u is string => Boolean(u && u !== chosen.sourceUrl));
    triggerHaptic('light');
    onPlaySecondaryChannel({
      sourceUrl: chosen.sourceUrl,
      fallbackUrls,
      title: match.title,
      subtitle: match.competition,
      matchId: match.id,
    });
  };

  const totalLiveCount = (overview?.liveMatches || []).filter((m) => m.isLive).length;
  const forYouCount = rankedMatches.filter((r) => r.prefMatched).length;

  return (
    <div className="space-y-6">
      {/* 0. LIVE RBTV+ / FCTV33 MULTI-SPORT MATCHBOARD (REAL PROTOBUF FEED) */}
      <RbtvLiveFeedBoard
        lang={lang}
        externalQuery={externalQuery}
        onPlaySportsMatch={onPlaySportsMatch}
        onPlaySecondaryChannel={onPlaySecondaryChannel}
      />

      {/* 1. PERSONALIZED RBTV+ HERO SPOTLIGHT */}
      {heroEntry && (
        <section
          aria-label={pickLang(lang, {
            es: 'Partido destacado RBTV+',
            ca: 'Partit destacat RBTV+',
            en: 'Featured RBTV+ match',
          })}
          className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101018] min-h-[240px] sm:min-h-[270px] flex flex-col justify-end p-5 sm:p-7"
        >
          {!heroImgFailed ? (
            <img
              src={stadiumBackdrop}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-45 pointer-events-none select-none"
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-br from-[#23190B] via-[#12121A] to-[#08080D] pointer-events-none"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#09090F] via-[#09090F]/80 to-[#09090F]/45 pointer-events-none"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
            <div className="space-y-2.5 min-w-0 max-w-2xl">
              <div className="flex items-center flex-wrap gap-2 text-xs font-semibold text-[#D6DAE6]">
                <span className={heroEntry.match.isLive ? 'text-rose-400' : 'text-[#F59E0B]'}>
                  {heroEntry.match.isLive
                    ? pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live now' })
                    : heroEntry.match.time ||
                      pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today' })}
                </span>
                <span aria-hidden="true" className="text-zinc-500">
                  ·
                </span>
                <span className="truncate">{heroEntry.match.competition}</span>
                {heroEntry.prefMatched && (
                  <>
                    <span aria-hidden="true" className="text-zinc-500">
                      ·
                    </span>
                    <span className="text-[#FBBF24]">
                      {pickLang(lang, {
                        es: 'Según tus favoritos',
                        ca: 'Segons els teus favorits',
                        en: 'Picked for you',
                      })}
                    </span>
                  </>
                )}
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight text-balance">
                {heroEntry.match.title}
              </h3>

              <p className="text-xs sm:text-sm text-[#C2C6D4] tabular-nums">
                {heroEntry.match.channels.length}{' '}
                {heroEntry.match.channels.length === 1
                  ? pickLang(lang, { es: 'señal disponible', ca: 'senyal disponible', en: 'feed ready' })
                  : pickLang(lang, { es: 'señales disponibles', ca: 'senyals disponibles', en: 'feeds ready' })}
                {' · '}
                {pickLang(lang, {
                  es: `${totalLiveCount} partidos en vivo ahora`,
                  ca: `${totalLiveCount} partits en directe ara`,
                  en: `${totalLiveCount} live matches right now`,
                })}
              </p>

              {/* Quick direct stream buttons inside hero */}
              {heroEntry.match.channels.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {heroEntry.match.channels.slice(0, 4).map((ch, idx) => (
                    <button
                      key={ch.id || idx}
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        onPlaySportsMatch(heroEntry.match, idx);
                      }}
                      className="min-h-10 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3 h-3 fill-current text-[#F59E0B] shrink-0" />
                      <span className="max-w-[180px] truncate">{ch.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  onPlaySportsMatch(heroEntry.match, 0);
                }}
                disabled={heroEntry.match.channels.length === 0}
                className="min-h-11 px-5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-black text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors active:scale-95 disabled:opacity-40 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>
                  {pickLang(lang, { es: 'Ver en directo', ca: 'Veure en directe', en: 'Watch live' })}
                </span>
              </button>

              {onPlaySecondaryChannel && heroEntry.match.channels.length > 0 && (
                <button
                  type="button"
                  onClick={() => launchSecondaryMatch(heroEntry.match, 0)}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Columns2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
                  <span>{pickLang(lang, { es: 'Multivista', ca: 'Multivista', en: 'Multiview' })}</span>
                </button>
              )}

              <button
                type="button"
                aria-expanded={showPersonalizePanel}
                onClick={() => {
                  triggerHaptic('light');
                  setShowPersonalizePanel((v) => !v);
                }}
                className={`min-h-11 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                  showPersonalizePanel
                    ? 'bg-white text-black'
                    : 'bg-white/[0.09] hover:bg-white/[0.16] text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: 'Personalizar',
                    ca: 'Personalitzar',
                    en: 'Personalize',
                  })}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 2. PERSONALIZATION PANEL (FAVORITE TEAMS & LEAGUES) */}
      {showPersonalizePanel && (
        <section
          aria-label={pickLang(lang, {
            es: 'Personalizar tus equipos y ligas en RBTV+',
            ca: 'Personalitzar els teus equips i lligues a RBTV+',
            en: 'Customize your teams and leagues on RBTV+',
          })}
          className="rounded-2xl bg-[#101018] border border-[#F59E0B]/25 p-4 sm:p-5 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display font-bold text-base text-white flex items-center gap-2">
                <Heart className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>
                  {pickLang(lang, {
                    es: 'Tus equipos y ligas prioritarias',
                    ca: 'Els teus equips i lligues prioritàries',
                    en: 'Your priority teams and leagues',
                  })}
                </span>
              </h3>
              <p className="text-xs text-[#A8ACB9]">
                {pickLang(lang, {
                  es: 'Los partidos que sigas aparecerán arriba del todo en RBTV+.',
                  ca: 'Els partits que segueixis apareixeran a dalt de tot a RBTV+.',
                  en: 'Followed teams and leagues rank at the top of RBTV+.',
                })}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  resetPreferences();
                }}
                className="min-h-10 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-300 cursor-pointer whitespace-nowrap"
              >
                {pickLang(lang, { es: 'Restablecer', ca: 'Restablir', en: 'Reset' })}
              </button>
              <button
                type="button"
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                onClick={() => setShowPersonalizePanel(false)}
                className="min-w-10 min-h-10 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Favorite leagues */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#C2C6D4]">
              {pickLang(lang, { es: 'Ligas favoritas', ca: 'Lligues favorites', en: 'Favorite leagues' })}
            </p>
            <div className="flex flex-wrap gap-2">
              {RBTV_LEAGUE_INTERESTS.map((lg) => {
                const active = prefs.favoriteLeagues.includes(lg.id);
                return (
                  <button
                    key={lg.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic('light');
                      toggleLeague(lg.id);
                    }}
                    className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F59E0B] text-black'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                  >
                    {lg.id}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Favorite teams */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#C2C6D4]">
              {pickLang(lang, { es: 'Equipos seguidos', ca: 'Equips seguits', en: 'Followed teams' })}
            </p>
            <form onSubmit={handleAddTeamSubmit} className="flex gap-2">
              <input
                type="text"
                value={customTeamInput}
                onChange={(e) => setCustomTeamInput(e.target.value)}
                placeholder={pickLang(lang, {
                  es: 'Añade tu equipo (ej. Betis, Sevilla, Juventus...)',
                  ca: 'Afegeix el teu equip (ex. Betis, Girona, Juventus...)',
                  en: 'Add your club (e.g. Betis, Juventus, Dortmund...)',
                })}
                className="flex-1 min-w-0 min-h-11 px-3.5 rounded-xl bg-[#08080D] border border-white/[0.08] focus:border-[#F59E0B]/60 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={customTeamInput.trim().length < 2}
                className="min-h-11 px-4 rounded-xl bg-white text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{pickLang(lang, { es: 'Añadir', ca: 'Afegir', en: 'Add' })}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...prefs.favoriteTeams, ...RBTV_SUGGESTED_TEAMS])).map((team) => {
                const active = prefs.favoriteTeams.some(
                  (t) => t.toLowerCase() === team.toLowerCase()
                );
                return (
                  <button
                    key={team}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic('light');
                      toggleTeam(team);
                    }}
                    className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F59E0B] text-black'
                        : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.11] hover:text-white'
                    }`}
                  >
                    {team}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 3. INTERACTIVE PRESETS + SEARCH + REFRESH */}
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
          {presetTabs.map((tab) => {
            const active = prefs.activePreset === tab.id;
            const suffix =
              tab.id === 'for_you' && forYouCount > 0
                ? ` (${forYouCount})`
                : tab.id === 'live' && totalLiveCount > 0
                ? ` (${totalLiveCount})`
                : '';
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic('light');
                  setActivePreset(tab.id);
                }}
                className={`min-h-11 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-[#101018] text-[#B8BCCB] hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
                {suffix}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={pickLang(lang, {
                es: 'Buscar partido, equipo, liga o canal RBTV+...',
                ca: 'Cercar partit, equip, lliga o canal RBTV+...',
                en: 'Search match, club, league or RBTV+ channel...',
              })}
              className="w-full min-h-11 pl-10 pr-4 rounded-xl bg-[#101018] border border-white/[0.08] focus:border-[#F59E0B]/60 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
          </div>

          {!heroEntry && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowPersonalizePanel((v) => !v);
              }}
              className="min-h-11 px-4 rounded-xl bg-[#101018] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#F59E0B]" />
              <span>{pickLang(lang, { es: 'Personalizar', ca: 'Personalitzar', en: 'Personalize' })}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              void fetchOverview();
            }}
            disabled={loading}
            className="min-h-11 px-4 rounded-xl bg-[#101018] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#F59E0B]" />
            ) : (
              <RefreshCw className="w-4 h-4 text-[#F59E0B]" />
            )}
            <span>{pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh' })}</span>
          </button>
        </div>
      </div>

      {overviewError && (
        <p role="alert" className="rounded-xl border border-amber-500/30 p-3 text-sm text-amber-300">
          {pickLang(lang, {
            es: 'No se pudo actualizar. Mostrando la última agenda disponible.',
            ca: 'No s’ha pogut actualitzar. Mostrant l’última agenda disponible.',
            en: 'Could not refresh. Showing previous schedule.',
          })}
        </p>
      )}

      {/* 4. PERSONALIZED RBTV+ MATCHES GRID */}
      {prefs.activePreset !== 'channels' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base sm:text-lg text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>
                {prefs.activePreset === 'for_you'
                  ? pickLang(lang, {
                      es: 'Tu selección de partidos',
                      ca: 'La teva selecció de partits',
                      en: 'Your match selection',
                    })
                  : pickLang(lang, {
                      es: 'Partidos en vivo y agenda RBTV+',
                      ca: 'Partits en directe i agenda RBTV+',
                      en: 'Live matches & RBTV+ schedule',
                    })}
              </span>
            </h2>
            <span className="text-xs text-[#A8ACB9] tabular-nums">
              {filteredMatches.length}{' '}
              {pickLang(lang, { es: 'partidos', ca: 'partits', en: 'matches' })}
            </span>
          </div>

          {loading && !overview ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-[#101018] border border-white/[0.06] skeleton-shimmer"
                />
              ))}
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="rounded-2xl bg-[#101018] border border-white/[0.08] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-sm text-[#B8BCCB]">
                {prefs.activePreset === 'for_you'
                  ? pickLang(lang, {
                      es: 'No hay partidos ahora mismo para tus equipos o ligas guardadas.',
                      ca: 'No hi ha partits ara mateix per als teus equips o lligues.',
                      en: 'No current matches for your saved teams or leagues.',
                    })
                  : pickLang(lang, {
                      es: 'Sin coincidencias con este filtro.',
                      ca: 'Sense coincidències amb aquest filtre.',
                      en: 'No matches found for this filter.',
                    })}
              </p>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setFilterText('');
                  setActivePreset('all');
                }}
                className="min-h-11 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer whitespace-nowrap self-start"
              >
                {pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'Show all' })}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredMatches.map(({ match, prefMatched }) => {
                const isPlaying = Boolean(
                  activeVideoRawUrl &&
                    match.channels.some((c) => c.sourceUrl === activeVideoRawUrl)
                );
                return (
                  <div
                    key={match.id}
                    className={`rounded-2xl p-4 space-y-3 border transition-colors ${
                      isPlaying
                        ? 'bg-[#F59E0B]/10 border-[#F59E0B]/55'
                        : 'bg-[#101018] border-white/[0.07] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center flex-wrap gap-1.5 text-xs font-medium text-[#A8ACB9]">
                          <span className={match.isLive ? 'text-rose-400 font-semibold' : 'tabular-nums'}>
                            {match.isLive
                              ? pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })
                              : match.time}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{match.competition}</span>
                          {prefMatched && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#FBBF24] font-semibold">
                                {pickLang(lang, { es: 'Para ti', ca: 'Per a tu', en: 'For you' })}
                              </span>
                            </>
                          )}
                        </div>

                        <p className="font-display font-bold text-base text-white leading-snug break-words">
                          {match.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {onPlaySecondaryChannel && match.channels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => launchSecondaryMatch(match, 0)}
                            aria-label={pickLang(lang, {
                              es: `Abrir ${match.title} en multivista`,
                              ca: `Obrir ${match.title} en multivista`,
                              en: `Open ${match.title} in multiview`,
                            })}
                            className="min-w-11 min-h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Columns2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('medium');
                            onPlaySportsMatch(match, 0);
                          }}
                          disabled={match.channels.length === 0}
                          className="min-h-11 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40 active:scale-95 transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>{pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })}</span>
                        </button>
                      </div>
                    </div>

                    {/* Direct server buttons per match */}
                    {match.channels.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/[0.06]">
                        {match.channels.slice(0, 4).map((ch, idx) => (
                          <button
                            key={ch.id || idx}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              onPlaySportsMatch(match, idx);
                            }}
                            className="min-h-10 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.13] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <span className="truncate max-w-[165px]">{ch.label}</span>
                          </button>
                        ))}
                        {match.channels.length > 4 && (
                          <span className="self-center px-1.5 text-[11px] text-[#A8ACB9] tabular-nums">
                            +{match.channels.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 5. CURATED RBTV+ CHANNELS (FAVORITES FIRST) */}
      {sortedCuratedChannels.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base sm:text-lg text-white flex items-center gap-2">
              <Tv className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {pickLang(lang, {
                  es: 'Canales Deportivos RBTV+',
                  ca: 'Canals Esportius RBTV+',
                  en: 'RBTV+ Sports Channels',
                })}
              </span>
            </h2>
            <span className="text-xs text-[#A8ACB9] tabular-nums">
              {sortedCuratedChannels.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sortedCuratedChannels.map((ch) => {
              const favId = buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name);
              const faved = isChannelFavorited ? isChannelFavorited(favId) : false;
              const isPlaying = Boolean(
                activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
              );
              return (
                <div
                  key={ch.id}
                  className={`rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 border transition-colors ${
                    isPlaying
                      ? 'bg-[#F59E0B]/10 border-[#F59E0B]/55'
                      : 'bg-[#101018] border-white/[0.07] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('medium');
                        onPlayTdtChannel(ch, 0);
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <ChannelLogoBadge channel={ch} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate group-hover:text-[#FBBF24] transition-colors">
                          {ch.name}
                        </p>
                        <p className="text-xs text-[#A8ACB9] truncate tabular-nums">
                          {ch.network} · {ch.channels.length}{' '}
                          {ch.channels.length === 1 ? 'señal' : 'señales'}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleChannelFavorite && (
                        <button
                          type="button"
                          aria-pressed={faved}
                          aria-label={pickLang(lang, {
                            es: `Guardar ${ch.name} en favoritos`,
                            ca: `Desar ${ch.name} a favorits`,
                            en: `Save ${ch.name} to favorites`,
                          })}
                          onClick={() => {
                            triggerHaptic('light');
                            onToggleChannelFavorite({
                              favId,
                              title: ch.name,
                              channelLabel: ch.shortMark || ch.name,
                              channelUrl: ch.channels[0]?.sourceUrl || '',
                              competition: ch.network,
                              sport: 'soccer',
                            });
                          }}
                          className={`min-w-11 min-h-11 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                            faved
                              ? 'text-[#F59E0B] bg-[#F59E0B]/15'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${faved ? 'fill-current' : ''}`} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('medium');
                          onPlayTdtChannel(ch, 0);
                        }}
                        className="min-h-11 px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>{pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })}</span>
                      </button>
                    </div>
                  </div>

                  {ch.channels.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/[0.06]">
                      {ch.channels.slice(0, 3).map((sig, idx) => {
                        const sigActive = Boolean(
                          activeVideoRawUrl && sig.sourceUrl === activeVideoRawUrl
                        );
                        return (
                          <button
                            key={sig.id || idx}
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              onPlayTdtChannel(ch, idx);
                            }}
                            className={`min-h-9 px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              sigActive
                                ? 'bg-[#F59E0B] text-black font-semibold'
                                : 'bg-white/[0.05] hover:bg-white/[0.13] text-zinc-200'
                            }`}
                          >
                            <span className="truncate max-w-[140px]">{sig.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. 24/7 SPORTS FEEDS */}
      {filtered247.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base sm:text-lg text-white flex items-center gap-2">
              <Tv className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>
                {pickLang(lang, {
                  es: 'Señales 24/7 Permanentes',
                  ca: 'Senyals 24/7 Permanents',
                  en: '24/7 Permanent Feeds',
                })}
              </span>
            </h2>
            <span className="text-xs text-[#A8ACB9] tabular-nums">{filtered247.length}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered247.slice(0, 12).map((ch) => (
              <div
                key={ch.id}
                className="rounded-2xl bg-[#101018] border border-white/[0.07] hover:border-white/[0.16] p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onPlaySportsMatch(ch, 0);
                    }}
                    className="min-w-0 flex-1 space-y-0.5 text-left cursor-pointer group"
                  >
                    <p className="text-sm font-bold text-white truncate group-hover:text-[#FBBF24] transition-colors">
                      {ch.title}
                    </p>
                    <p className="text-xs text-[#A8ACB9] truncate tabular-nums">
                      24/7 · {ch.channels.length} {ch.channels.length === 1 ? 'señal' : 'señales'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onPlaySportsMatch(ch, 0);
                    }}
                    className="min-h-11 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white text-white hover:text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>{pickLang(lang, { es: 'Abrir', ca: 'Obrir', en: 'Open' })}</span>
                  </button>
                </div>

                {ch.channels.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/[0.06]">
                    {ch.channels.slice(0, 3).map((sig, idx) => (
                      <button
                        key={sig.id || idx}
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onPlaySportsMatch(ch, idx);
                        }}
                        className="min-h-9 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.13] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span className="truncate max-w-[140px]">{sig.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. COLLAPSIBLE NETWORK DIAGNOSTICS (KEEPS SPORTS UI CLEAN) */}
      {coreHosts.length > 0 && (
        <section className="pt-2 border-t border-white/[0.06] space-y-3">
          <button
            type="button"
            aria-expanded={showNetworkPanel}
            onClick={() => {
              triggerHaptic('light');
              setShowNetworkPanel((v) => !v);
            }}
            className="min-h-11 px-4 rounded-xl bg-[#101018] hover:bg-white/[0.07] border border-white/[0.07] text-xs font-semibold text-[#B8BCCB] hover:text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Activity className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              {pickLang(lang, {
                es: `Estado de red y nodos (${coreHosts.length})`,
                ca: `Estat de xarxa i nodes (${coreHosts.length})`,
                en: `Network & node status (${coreHosts.length})`,
              })}
            </span>
            {showNetworkPanel ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {showNetworkPanel && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {coreHosts.map((node) => {
                const probe = probeMap.get(String(node?.host || '').toLowerCase());
                const doh = dohByDomain[node.host];
                const firstUrl = node.urls[0] || `https://${node.host}`;
                return (
                  <div
                    key={node.host}
                    className="rounded-xl bg-[#101018] border border-white/[0.08] p-4 space-y-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-mono font-bold text-white truncate">
                          {node.host}
                        </span>
                        {probe && (
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              probe.ok ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {probe.status > 0 ? `HTTP ${probe.status}` : 'Sin respuesta'} ·{' '}
                            {probe.latencyMs}ms
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#C2C6D4] mt-1">{node.role}</p>
                    </div>

                    {doh && (
                      <div className="rounded-lg bg-black/50 border border-white/[0.06] px-3 py-2 text-[11px] font-mono text-emerald-300 space-y-0.5">
                        <div>
                          DoH ({doh.provider}) · {doh.latencyMs}ms
                        </div>
                        {doh.answers.length > 0 ? (
                          <div>
                            {doh.answers.map((a, idx) => (
                              <span key={idx} className="mr-3">
                                {a.data} (TTL {a.ttl}s)
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="text-amber-300">
                            {doh.error || 'Sin registros activos'}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void runDohLookup(node.host)}
                        disabled={resolvingDomain === node.host}
                        className="min-h-10 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {resolvingDomain === node.host ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#06B6D4]" />
                        ) : (
                          <Globe className="w-3.5 h-3.5 text-[#06B6D4]" />
                        )}
                        <span>DoH DNS</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onSendToDecoder(firstUrl);
                        }}
                        className="min-h-10 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>Descifrar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
