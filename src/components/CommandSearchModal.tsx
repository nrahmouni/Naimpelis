import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Clock, CornerDownLeft, Film, Gamepad2, Loader2, Mic, MicOff, Search, Sparkles, Trophy, Tv, Wand2, X } from 'lucide-react';
import type { AppLanguage, CatalogMovie, SpanishTdtChannel } from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { useGlobalEscape } from '../utils/useGlobalEscape';
import { useBackInterceptor } from '../lib/backInterceptor';
import { useAppStore } from '../store/useAppStore';
import { mergeAndRankCatalogResults, compactSearchText, normalizeSearchText } from '../utils/catalogSearchRank';
import { useUniversalSearch } from '../hooks/useUniversalSearch';
import { useRiffanDiscovery, useRiffanRecommendations } from '../hooks/useRiffanDiscovery';
import { useVoiceSearch } from '../hooks/useVoiceSearch';
import { useSearchHistoryStore } from '../store/searchHistory';
import { HALLMARK_GAMES, type HallmarkGameItem } from './home/homeSearchTypes';
import { BottomSheet, StandardInput } from './ui/DesignSystem';
import { DiscoveryIntentPills, DiscoveryPromptChips, DISCOVERY_PROMPT_CHIPS } from './home/DiscoveryIntentPills';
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
  /** MEJORA 62: lanzar un juego del catálogo (id de HALLMARK_GAMES). */
  onSelectGame?: (gameId: string) => void;
  /** MEJORA 66: abrir el modo "Sorpréndeme" (modal de sorpresa). */
  onSurpriseMe?: () => void;
  onSearchWithAi?: (query: string, mediaType?: 'all' | 'movie' | 'tv') => void;
}

/** MEJORA 62: igual que el matcher de UniversalHomeSearch para juegos. */
function gameMatchesQuery(game: HallmarkGameItem, rawNormQuery: string): boolean {
  const norm = normalizeSearchText(rawNormQuery);
  if (!norm) return false;
  const isGeneralGame = /\b(juego|juegos|game|games|partida|sala)\b/i.test(norm);
  if (isGeneralGame) return true;
  const hay = [game.title, ...game.matchKeywords].map(normalizeSearchText);
  return hay.some((field) => field.includes(norm) || compactSearchText(field).includes(compactSearchText(norm)));
}

const RECENT_SEARCHES_KEY = 'naimcine_recent_searches_v1';

type FlatSearchAction =
  | { kind: 'movie' | 'series'; key: string; label: string; item: CatalogMovie }
  | { kind: 'channel'; key: string; label: string; channel: SpanishTdtChannel }
  | { kind: 'game'; key: string; label: string; game: HallmarkGameItem };

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  isOpen,
  onClose,
  lang = 'es',
  movies,
  series,
  tdtChannels,
  onSelectCatalogItem,
  onSelectChannel,
  onSelectGame,
  onSurpriseMe,
  onSearchWithAi,
}) => {
  const [query, setQuery] = useState('');
  // MEJORA 6: debounce de 250 ms sobre el estado local del input (no la query key).
  // Las peticiones solo se disparan con el texto estabilizado; el hook de búsqueda
  // aborta (AbortController + EventSource.close) la petición anterior en cada cleanup.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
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
  const actionRefs = useRef<(HTMLButtonElement | null)[]>([]);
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
    if (!isOpen) return;
    setActiveIndex(0);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(focusTimer);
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
    // MEJORA 63: además del legacy localStorage, alimenta el store Zustand compartido
    // (surfaz de búsqueda global con timestamps, máx 20, migración legacy incluida).
    useSearchHistoryStore.getState().addHistory(clean);
  };

  // MEJORA 69: búsqueda por voz (Web Speech API). El transcript final se vuelca
  // en el input; interim se muestra como hint bajo el campo. Sin soporte (Firefox,
  // TV, iOS parcial) `supported` oculta el botón y nada más.
  const voiceSearchLang = lang === 'en' ? 'en-US' : lang === 'ca' ? 'ca-ES' : 'es-ES';
  const voice = useVoiceSearch({
    lang: voiceSearchLang,
    onResult: (transcript) => {
      setQuery(transcript);
      inputRef.current?.focus();
    },
  });
  const voiceInterim = voice.state === 'listening' ? voice.interimTranscript : '';
  // Privacy fix (reviewer #1): `useOpened` hace sticky el mount de este modal,
  // así que el cleanup del hook jamás corre al cerrar. Sin esto, el
  // SpeechRecognition seguiría escuchando con el micrófono activo tras cerrar.
  const voiceStop = voice.stop;
  const voiceAbort = voice.abort;
  useEffect(() => {
    if (!isOpen) {
      voiceStop();
      voiceAbort();
    }
  }, [isOpen, voiceStop, voiceAbort]);
  const voiceErrorMessage = useMemo(() => {
    if (!voice.errorCode) return '';
    // MEJORA 69 (fix reviewer #4): traducción por clave, sin heurísticos sobre
    // el texto del error (el hook ya no emite strings en un solo idioma).
    switch (voice.errorCode) {
      case 'not-allowed':
        return pickLang(lang, {
          es: 'Permiso de micrófono denegado. Actívalo en la configuración del navegador.',
          ca: "Permís de micròfon denegat. Activa'l a la configuració del navegador.",
          en: 'Microphone permission denied. Enable it in your browser settings.',
        });
      case 'service-not-allowed':
        return pickLang(lang, {
          es: 'El servicio de voz no está disponible en este dispositivo.',
          ca: 'El servei de veu no està disponible en aquest dispositiu.',
          en: 'Voice service is not available on this device.',
        });
      case 'no-speech':
        return pickLang(lang, {
          es: 'No se detectó voz. Inténtalo de nuevo.',
          ca: "No s'ha detectat veu. Torna-ho a provar.",
          en: 'No speech detected. Try again.',
        });
      case 'audio-capture':
        return pickLang(lang, {
          es: 'No se encontró ningún micrófono.',
          ca: "No s'ha trobat cap micròfon.",
          en: 'No microphone found.',
        });
      case 'network':
        return pickLang(lang, {
          es: 'Error de red con el servicio de voz.',
          ca: 'Error de xarxa amb el servei de veu.',
          en: 'Network error with the voice service.',
        });
      default:
        return pickLang(lang, {
          es: 'No se pudo iniciar el reconocimiento de voz.',
          ca: 'No s’ha pogut iniciar el reconeixement de veu.',
          en: 'Could not start voice recognition.',
        });
    }
  }, [voice.errorCode, lang]);

  const universalSearch = useUniversalSearch({
    query: debouncedQuery,
    enabled: isOpen && debouncedQuery.trim().length >= 2 && !/^https?:\/\//i.test(debouncedQuery.trim()),
    type: 'all',
    lang,
    limit: 16,
    debounceMs: 250,
  });

  const remoteMovies = universalSearch.movies;
  const remoteSeries = universalSearch.series;
  const loadingRemote = universalSearch.loading;
  const discovery = useRiffanDiscovery(debouncedQuery, isOpen);
  const recommendations = useRiffanRecommendations(isOpen && debouncedQuery.trim().length < 2);

  const normText = normalizeSearchText;
  const normCompact = compactSearchText;

  const normQuery = normText(query);
  const compactQuery = normCompact(query);

  const matchedMovies = useMemo(() => {
    if (!normQuery) return movies.slice(0, 6);
    const ranked = mergeAndRankCatalogResults(remoteMovies, movies, query, {
      limit: 12,
      minLocalScore: 40,
      expectedMediaType: 'movie',
    });
    if (!discovery.active || discovery.movies.length === 0) return ranked;
    const seen = new Set(ranked.map((item) => item.id));
    return [...discovery.movies.filter((item) => !seen.has(item.id)), ...ranked].slice(0, 16);
  }, [movies, remoteMovies, normQuery, query, discovery.active, discovery.movies]);

  const matchedSeries = useMemo(() => {
    if (!normQuery) return series.slice(0, 6);
    const ranked = mergeAndRankCatalogResults(remoteSeries, series, query, {
      limit: 12,
      minLocalScore: 40,
      expectedMediaType: 'tv',
    });
    if (!discovery.active || discovery.series.length === 0) return ranked;
    const seen = new Set(ranked.map((item) => item.id));
    return [...discovery.series.filter((item) => !seen.has(item.id)), ...ranked].slice(0, 16);
  }, [series, remoteSeries, normQuery, query, discovery.active, discovery.series]);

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
    if (universalSearch.live.length === 0) return base;
    const seen = new Set(base.map((c) => normText(c.name)));
    const extras: SpanishTdtChannel[] = [];
    for (const item of universalSearch.live) {
      const k = normText(item.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      extras.push({
        id: item.id,
        dial: 0,
        name: item.name,
        category: 'entretenimiento',
        network: item.providerName || 'Directo',
        quality: item.quality || 'HD',
        description: item.category,
        shortMark: item.name.slice(0, 3).toUpperCase(),
        brandTone: '#8B5CF6',
        logoUrl: item.logo || undefined,
        channels: [
          {
            id: `${item.id}-hls`,
            label: `${item.providerName || 'TV'} · ${item.category}`,
            lang: 'ES',
            sourceUrl: item.streamUrl,
            resolverType: 'tdt_hls',
          },
        ],
      });
    }
    return [...base, ...extras].slice(0, 10);
  }, [tdtChannels, universalSearch.live, normQuery, compactQuery, normText, normCompact]);

  // MEJORA 62: juegos del catálogo filtrados por la query (mismo matcher que la home).
  const matchedGames = useMemo(() => {
    if (!onSelectGame) return [];
    if (normQuery.length < 2) return [];
    return HALLMARK_GAMES.filter((game) => gameMatchesQuery(game, normQuery)).slice(0, 6);
  }, [normQuery, onSelectGame]);

  // MEJORA 68: fallback trending cuando no hay resultados — usa las recomendaciones
  // ya cargadas ("Para ti") y, si no hay, el inicio del catálogo local como respaldo.
  const trendFallback = useMemo(() => {
    const base = recommendations.length > 0 ? recommendations : [...movies, ...series];
    const seen = new Set<string>();
    const out: CatalogMovie[] = [];
    for (const item of base) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
      if (out.length >= 10) break;
    }
    return out;
  }, [recommendations, movies, series]);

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
    // MEJORA 62: los juegos entran en la navegación por teclado (Enter activa).
    for (const game of matchedGames) {
      list.push({ kind: 'game', key: `g-${game.id}`, label: game.title, game });
    }
    return list;
  }, [matchedMovies, matchedSeries, matchedChannels, matchedGames, onSelectChannel]);

  useEffect(() => {
    setActiveIndex(0);
  }, [normQuery]);

  const executeAction = (action: FlatSearchAction) => {
    recordQuery(query || action.label);
    if (action.kind === 'channel') {
      onSelectChannel?.(action.channel);
    } else if (action.kind === 'game') {
      // MEJORA 62: lanzar el juego (el bridge hace setForcedOpenGame + enterWorld('juegos')).
      onSelectGame?.(action.game.id);
    } else {
      onSelectCatalogItem(action.kind === 'series' ? { ...action.item, mediaType: 'tv' } : action.item);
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
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(flatActions.length - 1);
    }
  };

  useEffect(() => {
    const el = actionRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeIndex, flatActions.length]);

  let runningIdx = 0;

  const searchResultsBody = (
    <>
      {!normQuery && (
        <div className="rtv-search-empty space-y-2.5 p-3">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {pickLang(lang, {
              es: 'Prueba una búsqueda de cine',
              ca: 'Prova una cerca de cinema',
              en: 'Try a cinema search',
            })}
          </span>
          <DiscoveryPromptChips lang={lang} onPick={setQuery} />
        </div>
      )}

      {normQuery ? <DiscoveryIntentPills query={query} lang={lang} /> : null}

      {!normQuery && recommendations.length > 0 && (
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {pickLang(lang, { es: 'Para ti', ca: 'Per a tu', en: 'For you' })}
          </span>
          <div className="flex gap-2 overflow-x-auto">
            {recommendations.slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectCatalogItem(item);
                  onClose();
                }}
                className="w-16 shrink-0 text-left cursor-pointer"
              >
                <PosterImage src={item.poster} alt="" className="w-16 h-24 object-cover rounded-lg" />
                <span className="mt-1 block text-[10px] text-zinc-300 line-clamp-2">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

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
                    className="min-h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] text-xs font-medium text-zinc-100 cursor-pointer transition-colors"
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
                  className="min-h-9 px-2.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white cursor-pointer transition-colors"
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
                    className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.06] text-xs font-medium text-zinc-200 cursor-pointer transition-colors"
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
            <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center gap-2 text-xs text-zinc-300">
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
                className="min-h-11 px-5 rounded-xl rtv-cta-primary text-xs font-bold inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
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
            {/* MEJORA 42: estado vacío accionable — chips de sugerencias para reintentar sin cerrar el modal. */}
            <div className="pt-1 space-y-2">
              <span className="block text-[11px] font-medium text-zinc-400">
                {pickLang(lang, {
                  es: 'Prueba con una de estas ideas:',
                  ca: 'Prova amb una d’aquestes idees:',
                  en: 'Try one of these ideas:',
                })}
              </span>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {DISCOVERY_PROMPT_CHIPS.map((chip) => (
                  <button
                    key={chip.query}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setQuery(chip[lang === 'ca' ? 'ca' : lang === 'en' ? 'en' : 'es']);
                      inputRef.current?.focus();
                    }}
                    className="min-h-9 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-zinc-100 cursor-pointer transition-colors active:scale-95"
                  >
                    {chip[lang === 'ca' ? 'ca' : lang === 'en' ? 'en' : 'es']}
                  </button>
                ))}
                {recentQueries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setQuery(recentQueries[0]);
                      inputRef.current?.focus();
                    }}
                    className="min-h-9 px-3 rounded-lg bg-[#9146FF]/15 hover:bg-[#9146FF]/28 border border-[#9146FF]/35 text-xs font-semibold text-[#D8B4FE] cursor-pointer transition-colors active:scale-95 inline-flex items-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{recentQueries[0]}</span>
                  </button>
                )}
                {/* MEJORA 66: acceso directo a Sorpréndeme desde el estado vacío */}
                {onSurpriseMe && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onClose();
                      onSurpriseMe();
                    }}
                    className="min-h-9 px-3 rounded-lg bg-[#9E5CFF]/15 hover:bg-[#9E5CFF]/28 border border-[#9E5CFF]/35 text-xs font-semibold text-[#E9D5FF] cursor-pointer transition-colors active:scale-95 inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{pickLang(lang, { es: 'Sorpréndeme', ca: 'Sorprèn-me', en: 'Surprise Me' })}</span>
                  </button>
                )}
              </div>
            </div>

            {/* MEJORA 68: trending como red de seguridad — en lugar de un callejón sin
                salida, sugerimos títulos populares cuando la búsqueda no dio nada. */}
            {trendFallback.length > 0 && (
              <div className="pt-2 space-y-2 text-left">
                <span className="block text-[11px] font-medium text-zinc-400">
                  {pickLang(lang, {
                    es: 'Mientras tanto, tendencias:',
                    ca: 'Mentrestant, tendències:',
                    en: 'Meanwhile, trending:',
                  })}
                </span>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {trendFallback.slice(0, 10).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectCatalogItem(item);
                        onClose();
                      }}
                      className="w-16 shrink-0 text-left cursor-pointer"
                    >
                      <PosterImage src={item.poster} alt="" className="w-16 h-24 object-cover rounded-lg" />
                      <span className="mt-1 block text-[10px] text-zinc-300 line-clamp-2">{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : flatActions.length > 0 ? (
          <div id="cmd-search-results" role="listbox" className="space-y-4">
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
                        ref={(el) => { actionRefs.current[idx] = el; }}
                        key={`m-${item.id}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        id={`cmd-opt-${idx}`}
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || item.title);
                          onSelectCatalogItem(item);
                          onClose();
                        }}
                        className={`p-2 rounded-xl flex items-center gap-3.5 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09] ring-2 ring-[#A78BFA]/70'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="w-14 shrink-0 rounded-lg overflow-hidden shadow-md">
                          <PosterImage
                            src={item.poster}
                            alt={item.title}
                            aspect="poster"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-semibold text-white leading-snug line-clamp-2">{item.title}</div>
                          <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            <span>
                              {item.year} {item.rating ? `· ★ ${item.rating}` : ''}
                            </span>
                            {item.availabilityStatus === 'playable' && (
                              <span className="text-[11px] font-medium text-emerald-400">
                                · {pickLang(lang, { es: 'Disponible', ca: 'Disponible', en: 'Ready' })}
                              </span>
                            )}
                            {item.availabilityStatus === 'catalog_only' && (
                              <span className="text-[11px] text-zinc-500">
                                · {pickLang(lang, { es: 'Catálogo', ca: 'Catàleg', en: 'Catalog' })}
                              </span>
                            )}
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
                        ref={(el) => { actionRefs.current[idx] = el; }}
                        key={`s-${item.id}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        id={`cmd-opt-${idx}`}
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || item.title);
                          onSelectCatalogItem({ ...item, mediaType: 'tv' });
                          onClose();
                        }}
                        className={`p-2 rounded-xl flex items-center gap-3.5 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09] ring-2 ring-[#A78BFA]/70'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="w-14 shrink-0 rounded-lg overflow-hidden shadow-md">
                          <PosterImage
                            src={item.poster}
                            alt={item.title}
                            aspect="poster"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-semibold text-white leading-snug line-clamp-2">{item.title}</div>
                          <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            <span>
                              {pickLang(lang, { es: 'Serie', ca: 'Sèrie', en: 'Series' })}{' '}
                              {item.year ? `· ${item.year}` : ''}
                            </span>
                            {item.availabilityStatus === 'playable' && (
                              <span className="text-[11px] font-medium text-emerald-400">
                                · {pickLang(lang, { es: 'Disponible', ca: 'Disponible', en: 'Ready' })}
                              </span>
                            )}
                            {item.availabilityStatus === 'catalog_only' && (
                              <span className="text-[11px] text-zinc-500">
                                · {pickLang(lang, { es: 'Catálogo', ca: 'Catàleg', en: 'Catalog' })}
                              </span>
                            )}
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
                        ref={(el) => { actionRefs.current[idx] = el; }}
                        key={`c-${ch.id}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        id={`cmd-opt-${idx}`}
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || ch.name);
                          onSelectChannel(ch);
                          onClose();
                        }}
                        className={`min-h-14 p-2.5 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09] ring-2 ring-[#A78BFA]/70'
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

            {/* MEJORA 62: resultados de juegos (tab tipo mundo-juegos) */}
            {matchedGames.length > 0 && onSelectGame && (
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Gamepad2 className="w-3.5 h-3.5 text-[#C084FC]" />
                  <span>
                    {pickLang(lang, {
                      es: `Juegos (${matchedGames.length})`,
                      ca: `Jocs (${matchedGames.length})`,
                      en: `Games (${matchedGames.length})`,
                    })}
                  </span>
                </h4>
                <div className="rtv-query-grid grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchedGames.map((game) => {
                    const idx = runningIdx++;
                    const isFocused = idx === activeIndex;
                    return (
                      <motion.button
                        ref={(el) => { actionRefs.current[idx] = el; }}
                        key={`g-${game.id}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isFocused}
                        id={`cmd-opt-${idx}`}
                        whileTap={{ scale: 0.985 }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          recordQuery(query || game.title);
                          onSelectGame(game.id);
                          onClose();
                        }}
                        className={`p-2.5 rounded-xl flex items-center gap-3 text-left cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-white/[0.09] ring-2 ring-[#A78BFA]/70'
                            : 'bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="w-10 h-10 rounded-lg bg-[#C084FC]/15 flex items-center justify-center text-xl shrink-0">
                          {game.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white leading-snug truncate">{game.title}</div>
                          <div className="text-xs text-[var(--text-secondary)] line-clamp-1">{game.desc}</div>
                        </div>
                        {isFocused && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-white shrink-0 mr-1" aria-hidden="true" />
                        )}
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
                  <div className="flex items-center gap-2">
                    {onSurpriseMe && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onClose();
                          onSurpriseMe();
                        }}
                        className="min-h-11 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
                      >
                        <Sparkles className="w-4 h-4 shrink-0 text-[#C084FC]" />
                        <span>{pickLang(lang, { es: 'Sorpréndeme', ca: 'Sorprèn-me', en: 'Surprise Me' })}</span>
                      </button>
                    )}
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
        className="rtv-command-search rtv-search-overlay fixed inset-0 z-[220] bg-[#07080B] flex flex-col pt-safe"
      >
        <div
          data-testid="mobile-search-takeover"
          role="search"
          className="sticky top-0 z-20 w-full h-14 px-2 bg-[#07080B]/92 backdrop-blur-xl border-b border-white/[0.08] flex items-center gap-1.5 shrink-0"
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

          <div className="rtv-search-field relative flex-1 min-w-0 h-10 rounded-xl bg-[#151822] border border-white/[0.12] focus-within:border-[#A78BFA]/80 focus-within:ring-2 focus-within:ring-[#A78BFA]/35 flex items-center transition-colors">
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
              role="combobox"
              aria-expanded="true"
              aria-activedescendant={flatActions.length > 0 ? `cmd-opt-${activeIndex}` : undefined}
              aria-controls="cmd-search-results"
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
            {/* MEJORA 69: micrófono (solo si el navegador soporta Web Speech API) */}
            {voice.supported && (
              <button
                type="button"
                data-testid="mobile-search-voice"
                onClick={() => {
                  triggerHaptic('light');
                  voice.toggle();
                }}
                aria-label={voice.state === 'listening'
                  ? pickLang(lang, { es: 'Detener búsqueda por voz', ca: 'Aturar la cerca per veu', en: 'Stop voice search' })
                  : pickLang(lang, { es: 'Buscar por voz', ca: 'Cercar per veu', en: 'Search by voice' })}
                className={`min-w-10 min-h-10 w-10 h-10 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  voice.state === 'listening'
                    ? 'bg-[#EF4444]/20 text-[#F87171] animate-pulse'
                    : voice.state === 'error'
                      ? 'text-[#FBBF24] hover:bg-white/10'
                      : 'text-zinc-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {voice.state === 'listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>

        {voiceInterim && (
          <div className="px-3 pt-2 text-xs text-[#A78BFA] font-medium truncate" aria-live="polite">
            «{voiceInterim}»
          </div>
        )}
        {voiceErrorMessage && (
          <div className="px-3 pt-2 text-xs text-[#FBBF24] font-medium" role="alert">
            {voiceErrorMessage}
          </div>
        )}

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
            <div className="flex items-center gap-0.5 pr-1">
              {voice.supported && (
                <button
                  type="button"
                  data-testid="desktop-search-voice"
                  onClick={() => {
                    triggerHaptic('light');
                    voice.toggle();
                  }}
                  aria-label={voice.state === 'listening'
                    ? pickLang(lang, { es: 'Detener búsqueda por voz', ca: 'Aturar la cerca per veu', en: 'Stop voice search' })
                    : pickLang(lang, { es: 'Buscar por voz', ca: 'Cercar per veu', en: 'Search by voice' })}
                  className={`min-h-11 min-w-11 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                    voice.state === 'listening'
                      ? 'bg-[#EF4444]/20 text-[#F87171] animate-pulse'
                      : voice.state === 'error'
                        ? 'text-[#FBBF24] hover:text-white'
                        : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {voice.state === 'listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}
              {query ? (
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
              ) : undefined}
            </div>
          }
          role="combobox"
          aria-expanded="true"
          aria-activedescendant={flatActions.length > 0 ? `cmd-opt-${activeIndex}` : undefined}
          aria-controls="cmd-search-results"
        />

        {voiceInterim && (
          <div className="px-1 text-xs text-[#A78BFA] font-medium truncate" aria-live="polite">
            «{voiceInterim}»
          </div>
        )}
        {voiceErrorMessage && (
          <div className="px-1 text-xs text-[#FBBF24] font-medium" role="alert">
            {voiceErrorMessage}
          </div>
        )}

        {searchResultsBody}
      </div>
    </BottomSheet>
  );
};
