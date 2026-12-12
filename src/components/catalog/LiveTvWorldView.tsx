/**
 * @module LiveTvWorldView
 * @description World 3 (TV en Directo) — OLED channel cards, pinned favorites section,
 * untruncated channel/EPG names, real-time EPG indicator bars, and region/EPG filter bottom sheet.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Film, Globe, Hash, Loader2, Radio, SlidersHorizontal, Star, Trophy } from 'lucide-react';
import type {
  AppLanguage,
  ChannelLiveEpg,
  FavoriteChannelItem,
  SpanishTdtChannel,
  TdtCategory,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import { ChannelLogoBadge, type TvRegionId } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { SegmentedControl } from '../ui/DesignSystem';
import {
  ADRAR_COUNTRY_FILTERS,
  ALL_LIVE_CATEGORIES,
  TDT_NATIONAL_CATEGORIES,
  TV_FILTER_GROUPS,
} from './catalogConstants';
import { LiveTvFilterSheet } from './LiveTvFilterSheet';
import { LiveTvChannelRow } from './LiveTvChannelRow';
import { BroadcastTimeline } from './BroadcastTimeline';
import { useBackInterceptor } from '../../lib/backInterceptor';

const RECENT_TV_STORAGE_KEY = 'riffan_recent_tv_v1';
const CHANNELS_BATCH_SIZE = 60;

interface PullRefreshHandlers {
  containerRef: React.RefObject<HTMLDivElement | null>;
  pullDistance: number;
  isRefreshing: boolean;
  pullHandlers: Record<string, unknown>;
}

interface LiveTvWorldViewProps {
  lang: AppLanguage;
  shareRoomId?: string;
  pull: PullRefreshHandlers;
  tdtChannels: SpanishTdtChannel[];
  filteredChannels: SpanishTdtChannel[];
  loadingTdt: boolean;
  activeVideoRawUrl: string;
  tdtCategory: 'all' | 'tdt_all' | TdtCategory;
  tvRegion: TvRegionId;
  tvFavOnly: boolean;
  epgFilter: 'all' | 'sports_now' | 'cinema_now';
  epgMadridClock: string;
  tvFiltersOpen: boolean;
  adrarCountryFilter?: string;
  externalSearchQuery?: string;
  onClearExternalSearch?: () => void;
  tvCategoryCounts: {
    perCategory: Record<string, number>;
    perRegion: Record<string, number>;
  };
  getChannelLiveEpg: (channelId: string) => ChannelLiveEpg | null;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlayTdtChannel: (ch: SpanishTdtChannel, signalIdx: number, liveHint?: string) => void;
  onOpenEpgModal: (ch: SpanishTdtChannel) => void;
  onTvFiltersOpenChange: (open: boolean) => void;
  onTvFavOnlyChange: (value: boolean) => void;
  onTvRegionChange: (region: TvRegionId) => void;
  onTdtCategoryChange: (cat: 'all' | 'tdt_all' | TdtCategory) => void;
  onEpgFilterChange: (filter: 'all' | 'sports_now' | 'cinema_now') => void;
  onAdrarCountryFilterChange?: (country: string) => void;
  onRetryTdtCatalog?: () => void;
}

export const LiveTvWorldView: React.FC<LiveTvWorldViewProps> = ({
  lang,
  pull,
  tdtChannels,
  filteredChannels,
  loadingTdt,
  activeVideoRawUrl,
  tdtCategory,
  tvRegion,
  tvFavOnly,
  epgFilter,
  epgMadridClock,
  tvFiltersOpen,
  adrarCountryFilter = 'all',
  externalSearchQuery = '',
  onClearExternalSearch,
  tvCategoryCounts,
  getChannelLiveEpg,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlayTdtChannel,
  onOpenEpgModal,
  onTvFiltersOpenChange,
  onTvFavOnlyChange,
  onTvRegionChange,
  onTdtCategoryChange,
  onEpgFilterChange,
  onAdrarCountryFilterChange,
  onRetryTdtCatalog,
}) => {
  const [visibleLimit, setVisibleLimit] = useState(CHANNELS_BATCH_SIZE);
  const [viewMode, setViewMode] = useState<'channels' | 'guide'>('channels');
  const [dialInput, setDialInput] = useState('');
  const [dialFeedback, setDialFeedback] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_TV_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setVisibleLimit(CHANNELS_BATCH_SIZE);
  }, [tvRegion, tdtCategory, tvFavOnly, epgFilter, adrarCountryFilter, externalSearchQuery]);

  useEffect(() => {
    if (!dialFeedback) return;
    const timer = window.setTimeout(() => setDialFeedback(null), 2600);
    return () => window.clearTimeout(timer);
  }, [dialFeedback]);

  const handlePlayAndRecord = useCallback(
    (ch: SpanishTdtChannel, liveTitle?: string) => {
      triggerHaptic('success');
      setRecentIds((prev) => {
        const next = [ch.id, ...prev.filter((id) => id !== ch.id)].slice(0, 8);
        try {
          localStorage.setItem(RECENT_TV_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
      onPlayTdtChannel(ch, 0, liveTitle);
    },
    [onPlayTdtChannel]
  );

  const handleDirectDialSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const parsedDial = Number.parseInt(dialInput.trim(), 10);
      if (!Number.isFinite(parsedDial) || parsedDial <= 0) return;
      const target =
        tdtChannels.find((c) => c.dial === parsedDial && c.channels.length > 0) ||
        tdtChannels.find((c) => c.dial === parsedDial);
      if (target) {
        setDialInput('');
        setDialFeedback(null);
        handlePlayAndRecord(target, getChannelLiveEpg(target.id)?.now?.title);
      } else {
        triggerHaptic('light');
        setDialFeedback(
          pickLang(lang, {
            es: `Dial ${parsedDial} no disponible`,
            ca: `Dial ${parsedDial} no disponible`,
            en: `Dial ${parsedDial} unavailable`,
          })
        );
      }
    },
    [dialInput, tdtChannels, handlePlayAndRecord, getChannelLiveEpg, lang]
  );

  const matchedAllCat = ALL_LIVE_CATEGORIES.find((c) => c.id === tdtCategory);
  const matchedNatCat = TDT_NATIONAL_CATEGORIES.find((c) => c.id === tdtCategory);
  const matchedRegion = TV_FILTER_GROUPS.find((g) => g.region === tvRegion);
  const activeCatLabel = matchedAllCat && tdtCategory !== 'all'
    ? pickLang(lang, matchedAllCat)
    : matchedNatCat
    ? pickLang(lang, matchedNatCat)
    : matchedRegion
    ? pickLang(lang, matchedRegion.name)
    : pickLang(lang, { es: 'Todos los canales', ca: 'Tots els canals', en: 'All channels' });

  const tvFilterCount =
    (tvRegion !== 'all' ? 1 : 0) +
    (tdtCategory !== 'all' ? 1 : 0) +
    (epgFilter !== 'all' ? 1 : 0) +
    (tvFavOnly ? 1 : 0);

  const mainScopeTab: 'all' | 'es' | 'favs' = tvFavOnly
    ? 'favs'
    : tvRegion === 'es' && tdtCategory === 'all'
    ? 'es'
    : 'all';

  const searchScopedChannels = filteredChannels;

  const recentChannels = useMemo(() => {
    if (recentIds.length === 0 || tvFavOnly || Boolean(externalSearchQuery)) return [];
    const byId = new Map<string, SpanishTdtChannel>();
    for (const ch of tdtChannels) {
      byId.set(ch.id, ch);
    }
    return recentIds
      .map((id) => byId.get(id))
      .filter((ch): ch is SpanishTdtChannel => Boolean(ch));
  }, [recentIds, tdtChannels, tvFavOnly, externalSearchQuery]);

  const { pinnedFavorites, remainingChannels } = useMemo(() => {
    if (tvFavOnly) {
      return { pinnedFavorites: [], remainingChannels: searchScopedChannels };
    }
    const favs: SpanishTdtChannel[] = [];
    const rest: SpanishTdtChannel[] = [];
    for (const ch of searchScopedChannels) {
      const favId = buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name);
      if (isChannelFavorited(favId)) {
        favs.push(ch);
      } else {
        rest.push(ch);
      }
    }
    return { pinnedFavorites: favs, remainingChannels: rest };
  }, [searchScopedChannels, isChannelFavorited, tvFavOnly]);

  const displayedRemaining = remainingChannels.slice(0, visibleLimit);
  const remainingHiddenCount = Math.max(0, remainingChannels.length - displayedRemaining.length);

  const resetAllFilters = () => {
    triggerHaptic('light');
    onClearExternalSearch?.();
    onTvFavOnlyChange(false);
    onTvRegionChange('all');
    onTdtCategoryChange('all');
    onEpgFilterChange('all');
    onAdrarCountryFilterChange?.('all');
    if (tdtChannels.length === 0) {
      onRetryTdtCatalog?.();
    }
  };

  const hasIntraTvFilters =
    tvFavOnly ||
    tvRegion !== 'all' ||
    tdtCategory !== 'all' ||
    epgFilter !== 'all' ||
    adrarCountryFilter !== 'all';

  useBackInterceptor(
    hasIntraTvFilters,
    'livetv-intra-filters',
    () => {
      resetAllFilters();
      return true;
    },
    { priority: 5 }
  );

  const renderChannelRow = (ch: SpanishTdtChannel) => (
    <LiveTvChannelRow
      key={ch.id}
      channel={ch}
      lang={lang}
      chEpg={getChannelLiveEpg(ch.id)}
      activeVideoRawUrl={activeVideoRawUrl}
      isChannelFavorited={isChannelFavorited}
      onToggleChannelFavorite={onToggleChannelFavorite}
      onPlayChannel={handlePlayAndRecord}
      onOpenEpgModal={onOpenEpgModal}
    />
  );

  return (
    <div ref={pull.containerRef} {...pull.pullHandlers} className="rtv-live-world space-y-6 sm:space-y-8">
      {pull.pullDistance > 10 && (
        <div className="text-center text-xs text-[#A78BFA] font-semibold py-1">
          {pull.isRefreshing
            ? pickLang(lang, {
                es: 'Actualizando guía...',
                ca: 'Actualitzant guia...',
                en: 'Refreshing guide...',
              })
            : pickLang(lang, {
                es: 'Suelta para actualizar',
                ca: 'Deixa anar per actualitzar',
                en: 'Release to refresh',
              })}
        </div>
      )}

      {/* Single scope toolbar, direct dial tuner, and advanced filters. */}
      <div className="rtv-discovery-toolbar flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        <div className="flex-1 min-w-[200px]">
          <SegmentedControl
            layoutId="tv-main-tabs"
            compact
            value={mainScopeTab}
            onChange={(next) => {
              triggerHaptic('light');
              if (next === 'favs') {
                onTvFavOnlyChange(true);
              } else if (next === 'es') {
                onTvFavOnlyChange(false);
                onTvRegionChange('es');
                onTdtCategoryChange('all');
                onAdrarCountryFilterChange?.('all');
              } else {
                onTvFavOnlyChange(false);
                onTvRegionChange('all');
                onTdtCategoryChange('all');
                onAdrarCountryFilterChange?.('all');
              }
            }}
            options={[
              { id: 'all', label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }) },
              { id: 'es', label: 'España' },
              { id: 'favs', label: pickLang(lang, { es: 'Favoritos', ca: 'Favorits', en: 'Favorites' }) },
            ]}
          />
        </div>

        <form
          onSubmit={handleDirectDialSubmit}
          className="flex items-center gap-1 rounded-xl bg-[#09090D] border border-white/[0.09] focus-within:border-white/35 px-2.5 min-h-10 shrink-0 transition-colors"
        >
          <Hash aria-hidden="true" className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <label htmlFor="rtv-direct-dial-input" className="sr-only">
            {pickLang(lang, { es: 'Ir al dial', ca: 'Anar al dial', en: 'Direct dial number' })}
          </label>
          <input
            id="rtv-direct-dial-input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={dialInput}
            onChange={(e) => setDialInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
            placeholder={pickLang(lang, { es: 'Dial 54', ca: 'Dial 54', en: 'Dial 54' })}
            className="w-16 bg-transparent text-xs font-mono font-semibold text-white placeholder:text-zinc-500 focus:outline-none tabular-nums"
          />
          <button
            type="submit"
            disabled={!dialInput}
            className="px-2 py-1 rounded-lg bg-white text-zinc-950 disabled:bg-white/[0.06] disabled:text-zinc-500 text-[11px] font-bold cursor-pointer disabled:cursor-default transition-colors"
          >
            {pickLang(lang, { es: 'Ir', ca: 'Anar', en: 'Go' })}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onTvFiltersOpenChange(true);
          }}
          className={`min-h-11 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-colors ${
            tvFilterCount > 0 && mainScopeTab === 'all'
              ? 'bg-white/[0.11] border-white/25 text-white hover:bg-white/[0.16]'
              : 'bg-[#09090D] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300 hover:text-white'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-current" />
          <span>{pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}</span>
          {tvFilterCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-white text-zinc-950 font-mono text-[10px] font-bold leading-none tabular-nums">
              {tvFilterCount}
            </span>
          )}
        </button>
      </div>

      <div className="rtv-live-view-switch">
        <SegmentedControl layoutId="rtv-live-view-mode" value={viewMode} onChange={(value) => setViewMode(value === 'guide' ? 'guide' : 'channels')} options={[
          { id: 'channels', label: pickLang(lang, { es: 'Canales', ca: 'Canals', en: 'Channels' }) },
          { id: 'guide', label: pickLang(lang, { es: 'Programación', ca: 'Programació', en: 'Programme guide' }) },
        ]}/>
      </div>
      {dialFeedback && (
        <p role="status" className="px-1 text-xs font-semibold text-amber-300">
          {dialFeedback}
        </p>
      )}

      {/* QUICK HORIZONTAL ACCENT STRIP: Antena 3, laSexta, Deporte, Cine, China Sport, VPN */}
      {(() => {
        const a3Ch = tdtChannels.find((c) => c.id === 'tdt-antena3');
        const sextaCh = tdtChannels.find((c) => c.id === 'tdt-lasexta');
        return (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {a3Ch && (
              <button
                type="button"
                onClick={() => handlePlayAndRecord(a3Ch, getChannelLiveEpg(a3Ch.id)?.now?.title)}
                className="min-h-11 px-3 rounded-xl bg-[#0D0D12] hover:bg-white/[0.08] border border-white/[0.08] hover:border-[#FF8A4C]/50 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Radio className="w-3.5 h-3.5 text-[#FF8A4C] shrink-0" />
                <span>Antena 3 Directo HD</span>
              </button>
            )}
            {sextaCh && (
              <button
                type="button"
                onClick={() => handlePlayAndRecord(sextaCh, getChannelLiveEpg(sextaCh.id)?.now?.title)}
                className="min-h-11 px-3 rounded-xl bg-[#0D0D12] hover:bg-white/[0.08] border border-white/[0.08] hover:border-emerald-400/50 text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>laSexta Directo HD</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onEpgFilterChange(epgFilter === 'sports_now' ? 'all' : 'sports_now');
              }}
              className={`min-h-11 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                epgFilter === 'sports_now'
                  ? 'bg-[#9146FF] border-[#9146FF] text-white shadow-[0_2px_10px_rgba(145,70,255,0.3)]'
                  : 'bg-[#0D0D12] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>{pickLang(lang, { es: 'Deporte', ca: 'Esport', en: 'Sports' })}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onEpgFilterChange(epgFilter === 'cinema_now' ? 'all' : 'cinema_now');
              }}
              className={`min-h-11 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                epgFilter === 'cinema_now'
                  ? 'bg-[#9146FF] border-[#9146FF] text-white shadow-[0_2px_10px_rgba(145,70,255,0.3)]'
                  : 'bg-[#0D0D12] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>{pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Movies' })}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onTvFavOnlyChange(false);
                onTvRegionChange(tvRegion === 'hk_tw' ? 'all' : 'hk_tw');
                onTdtCategoryChange('all');
                onAdrarCountryFilterChange?.('all');
              }}
              className={`min-h-11 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                tvRegion === 'hk_tw' || tvRegion === 'cn'
                  ? 'bg-[#9146FF] border-[#9146FF] text-white'
                  : 'bg-[#0D0D12] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span>CHINA SPORT</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                window.dispatchEvent(new CustomEvent('riffan:open-vpn-gateway'));
              }}
              className="min-h-11 px-3 rounded-xl bg-[#0D0D12] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-emerald-400 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>VPN España</span>
            </button>
          </div>
        );
      })()}

      {/* QUIET METADATA SUMMARY LINE */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-zinc-400">
        <span className="tabular-nums leading-snug">
          {activeCatLabel} · {searchScopedChannels.length}{' '}
          {pickLang(lang, { es: 'canales', ca: 'canals', en: 'channels' })}
          {epgMadridClock ? ` · ${epgMadridClock} Madrid` : ''}
        </span>
        {(tvRegion !== 'all' || tdtCategory !== 'all' || epgFilter !== 'all' || tvFavOnly || Boolean(externalSearchQuery)) && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="text-xs font-semibold text-[#A78BFA] hover:text-white shrink-0 cursor-pointer"
          >
            {pickLang(lang, { es: 'Ver todos', ca: 'Veure tots', en: 'Show all' })}
          </button>
        )}
      </div>

      {tvRegion === 'adrar_europa' && !tvFavOnly && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {ADRAR_COUNTRY_FILTERS.map((ctry) => {
            const active = adrarCountryFilter === ctry.id;
            return (
              <button
                key={ctry.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onAdrarCountryFilterChange?.(ctry.id);
                }}
                className={`min-h-11 px-3.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                  active
                    ? 'bg-[#9146FF] border-[#9146FF] text-white'
                    : 'bg-[#0D0D12] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <FlagBadgeSvg code={ctry.flagCode} className="w-3.5 h-2.5 shrink-0" />
                <span>{pickLang(lang, ctry)}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* RECENT CHANNELS QUICK STRIP */}
      {recentChannels.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 px-1">
            <Clock className="w-3.5 h-3.5 text-[#A78BFA]" />
            <h3 className="font-display text-lg sm:text-xl font-bold text-white">
              {pickLang(lang, { es: 'Vistos recientemente', ca: 'Vistos recentment', en: 'Recently watched' })}
            </h3>
          </div>
          <div className="rtv-editorial-rail flex items-center gap-3 overflow-x-auto snap-x no-scrollbar py-1">
            {recentChannels.map((ch) => {
              const chEpg = getChannelLiveEpg(ch.id);
              const isPlaying = Boolean(
                activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
              );
              return (
                <button
                  key={`recent-${ch.id}`}
                  type="button"
                  onClick={() => handlePlayAndRecord(ch, chEpg?.now?.title)}
                  className={`min-h-[76px] min-w-[164px] px-4 py-3 rounded-2xl border shrink-0 snap-start flex items-center gap-3 cursor-pointer active:scale-95 transition-all ${
                    isPlaying
                      ? 'bg-[#9146FF]/20 border-[#9146FF] text-white'
                      : 'bg-[#0D0D12] border-white/[0.08] hover:border-white/20 text-zinc-200'
                  }`}
                >
                  <ChannelLogoBadge channel={ch} size="sm" />
                  <div className="text-left">
                    <div className="text-xs font-bold text-white leading-tight whitespace-nowrap">
                      {ch.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-mono tabular-nums">
                      Dial {ch.dial}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {(loadingTdt && (searchScopedChannels.length === 0 || tdtChannels.length === 0)) ? (
        <div className="py-12 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#9146FF]" />
          <p className="text-xs text-zinc-400">
            {pickLang(lang, {
              es: 'Cargando canales en directo...',
              ca: 'Carregant canals en directe...',
              en: 'Loading live channels...',
            })}
          </p>
        </div>
      ) : searchScopedChannels.length === 0 ? (
        <div className="py-10 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center space-y-3">
          <p className="text-sm font-semibold text-zinc-200">
            {tvFavOnly
              ? pickLang(lang, {
                  es: 'Todavía no tienes canales favoritos guardados.',
                  ca: 'Encara no tens canals favorits desats.',
                  en: 'You have no favorite channels saved yet.',
                })
              : tdtChannels.length === 0
              ? pickLang(lang, {
                  es: 'No se pudo cargar la guía de canales en este momento.',
                  ca: 'No s’ha pogut carregar la guia de canals en aquest moment.',
                  en: 'Could not load the live channel guide right now.',
                })
              : pickLang(lang, {
                  es: 'No hay canales con este filtro o búsqueda.',
                  ca: 'No hi ha canals amb aquest filtre o cerca.',
                  en: 'No channels match this filter or search.',
                })}
          </p>
          <button
            type="button"
            onClick={tdtChannels.length === 0 && !tvFavOnly ? () => {
              triggerHaptic('light');
              onRetryTdtCatalog?.();
            } : resetAllFilters}
            className="min-h-11 px-4 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all"
          >
            {tdtChannels.length === 0 && !tvFavOnly
              ? pickLang(lang, {
                  es: 'Reintentar cargar canales',
                  ca: 'Reintentar carregar canals',
                  en: 'Retry loading channels',
                })
              : pickLang(lang, {
                  es: 'Ver todos los canales',
                  ca: 'Veure tots els canals',
                  en: 'Show all channels',
                })}
          </button>
        </div>
      ) : viewMode === 'guide' ? (
        <div className="space-y-4">
          <BroadcastTimeline lang={lang} channels={[...pinnedFavorites, ...displayedRemaining]} getChannelLiveEpg={getChannelLiveEpg} onPlayChannel={handlePlayAndRecord} onOpenDetails={onOpenEpgModal}/>
          {remainingHiddenCount > 0 && <button type="button" className="rtv-timeline-control mx-auto" onClick={() => setVisibleLimit(v => v + CHANNELS_BATCH_SIZE)}>{pickLang(lang, { es: 'Mostrar más canales', ca: 'Mostrar més canals', en: 'Show more channels' })} (+{Math.min(CHANNELS_BATCH_SIZE, remainingHiddenCount)})</button>}
        </div>
      ) : (
        <div className="space-y-5">
          {pinnedFavorites.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Star className="w-4 h-4 text-[#A78BFA] fill-current" />
                <h3 className="text-sm font-bold text-white">
                  {pickLang(lang, { es: 'Favoritos', ca: 'Favorits', en: 'Favorites' })}
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {pinnedFavorites.map(renderChannelRow)}
              </div>
            </section>
          )}

          {displayedRemaining.length > 0 && (
            <section className="space-y-3">
              {pinnedFavorites.length > 0 && (
                <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                  {pickLang(lang, {
                    es: 'Todos los canales',
                    ca: 'Tots els canals',
                    en: 'All channels',
                  })}
                </h3>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {displayedRemaining.map(renderChannelRow)}
              </div>

              {remainingHiddenCount > 0 && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setVisibleLimit((prev) => prev + CHANNELS_BATCH_SIZE);
                    }}
                    className="min-h-12 px-6 rounded-2xl bg-[#0D0D12] hover:bg-[#171722] border border-white/[0.12] hover:border-[#9146FF]/60 text-xs sm:text-sm font-bold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                  >
                    <span>
                      {pickLang(lang, {
                        es: `Mostrar más canales (+${Math.min(CHANNELS_BATCH_SIZE, remainingHiddenCount)} de ${remainingHiddenCount} restantes)`,
                        ca: `Mostrar més canals (+${Math.min(CHANNELS_BATCH_SIZE, remainingHiddenCount)} de ${remainingHiddenCount} restants)`,
                        en: `Show more channels (+${Math.min(CHANNELS_BATCH_SIZE, remainingHiddenCount)} of ${remainingHiddenCount} left)`,
                      })}
                    </span>
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <LiveTvFilterSheet
        lang={lang}
        isOpen={tvFiltersOpen}
        totalChannelsCount={tdtChannels.length}
        tvFavOnly={tvFavOnly}
        tvRegion={tvRegion}
        tdtCategory={tdtCategory}
        epgFilter={epgFilter}
        tvCategoryCounts={tvCategoryCounts}
        onClose={() => onTvFiltersOpenChange(false)}
        onTvFavOnlyChange={onTvFavOnlyChange}
        onTvRegionChange={onTvRegionChange}
        onTdtCategoryChange={onTdtCategoryChange}
        onEpgFilterChange={onEpgFilterChange}
        onResetAdrarCountry={() => onAdrarCountryFilterChange?.('all')}
      />
    </div>
  );
};

