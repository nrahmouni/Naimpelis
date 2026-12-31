/**
 * @module LiveTvWorldView
 * @description World 3 (TV en Directo) — OLED channel cards, pinned favorites section,
 * untruncated channel/EPG names, real-time EPG indicator bars, and region/EPG filter bottom sheet.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Hash, Play, SlidersHorizontal, Star } from 'lucide-react';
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
import { ChannelRowSkeleton } from '../ui/Skeleton';
import { ErrorState } from '../ui/ErrorState';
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

interface LiveTvWorldViewProps {
  lang: AppLanguage;
  shareRoomId?: string;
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
  const [slowCatalog,setSlowCatalog]=useState(false);
  // Load the player bundle while browsing TV, without opening a stream.
  useEffect(() => {
    void import('../NativeCinemaPlayer').catch(() => undefined);
  }, []);

  useEffect(()=>{setSlowCatalog(false);if(!loadingTdt||tdtChannels.length>0)return;const t=window.setTimeout(()=>setSlowCatalog(true),5000);return()=>window.clearTimeout(t);},[loadingTdt,tdtChannels.length]);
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
    (tdtCategory !== 'all' ? 1 : tvRegion !== 'all' ? 1 : 0) +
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
    for (const ch of searchScopedChannels) {
      byId.set(ch.id, ch);
    }
    return recentIds
      .map((id) => byId.get(id))
      .filter((ch): ch is SpanishTdtChannel => Boolean(ch));
  }, [recentIds, searchScopedChannels, tvFavOnly, externalSearchQuery]);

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

  const liveSpotlightChannels = useMemo(() => {
    if (viewMode !== 'channels' || tvFavOnly || Boolean(externalSearchQuery)) return [];
    const withProgram: Array<{ ch: SpanishTdtChannel; epg: ChannelLiveEpg }> = [];
    for (const ch of searchScopedChannels) {
      if (withProgram.length >= 6) break;
      const epg = getChannelLiveEpg(ch.id);
      if (epg?.now?.title) {
        withProgram.push({ ch, epg });
      }
    }
    return withProgram;
  }, [viewMode, tvFavOnly, externalSearchQuery, searchScopedChannels, getChannelLiveEpg]);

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
    <div className="rtv-live-world space-y-2.5 sm:space-y-4">

      {/* Row 1: View mode switch + compact Dial & Filter controls (always 1 single horizontal line) */}
      <div className="flex items-center justify-between gap-2">
        <div className="rtv-live-view-switch min-w-0">
          <SegmentedControl
            compact
            layoutId="rtv-live-view-mode"
            value={viewMode}
            onChange={(value) => setViewMode(value === 'guide' ? 'guide' : 'channels')}
            options={[
              { id: 'channels', label: pickLang(lang, { es: 'Canales', ca: 'Canals', en: 'Channels', zh: '频道', rif: 'Lkanalat' }) },
              { id: 'guide', label: pickLang(lang, { es: 'Guía TV', ca: 'Guia TV', en: 'Guide', zh: '节目表', rif: 'Lbarnamaj' }) },
            ]}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <details className="rtv-tv-dial relative">
            <summary className="min-h-11 px-3 sm:px-3.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer list-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]">
              <Hash size={14} aria-hidden="true" />
              <span className="sm:hidden">{pickLang(lang, { es: 'Dial', ca: 'Dial', en: 'Dial', zh: '频道号', rif: 'Uṭṭun' })}</span>
              <span className="hidden sm:inline">{pickLang(lang, { es: 'Ir al canal', ca: 'Anar al canal', en: 'Go to channel', zh: '跳转频道', rif: 'Raḥ ɣer lkanal' })}</span>
            </summary>
            <form
              onSubmit={handleDirectDialSubmit}
              className="mt-2 absolute right-0 top-full z-20 flex w-52 items-center gap-1.5 rounded-xl bg-[var(--bg-obsidian)] ring-1 ring-[var(--border-subtle)] focus-within:ring-[var(--brand-glow)] px-2.5 min-h-11 shadow-2xl transition-all"
            >
              <Hash aria-hidden="true" className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <label htmlFor="rtv-direct-dial-input" className="sr-only">
                {pickLang(lang, { es: 'Número de canal', ca: 'Número de canal', en: 'Channel number' })}
              </label>
              <input
                id="rtv-direct-dial-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                value={dialInput}
                onChange={(e) => setDialInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
                placeholder={pickLang(lang, { es: 'Ej. 54', ca: 'Ex. 54', en: 'e.g. 54' })}
                className="flex-1 min-w-0 bg-transparent text-[13px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none tabular-nums"
              />
              <button
                type="submit"
                disabled={!dialInput}
                className="min-w-11 min-h-11 px-3.5 rounded-lg bg-white text-zinc-950 disabled:bg-white/[0.06] disabled:text-zinc-500 text-[13px] font-bold cursor-pointer disabled:cursor-default transition-colors"
              >
                {pickLang(lang, { es: 'Ir', ca: 'Anar', en: 'Go' })}
              </button>
            </form>
          </details>

          <button
            type="button"
            aria-label={pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}
            onClick={() => {
              triggerHaptic('light');
              onTvFiltersOpenChange(true);
            }}
            className={`min-h-11 px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-colors ${
              tvFilterCount > 0
                ? 'bg-[var(--cta-primary-bg)] text-[var(--cta-primary-fg)]'
                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 text-current" />
            <span className="guide-filter-label">{pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}</span>
            {tvFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-md bg-black/15 text-black text-xs font-bold leading-none tabular-nums">
                {tvFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Scope tabs + active filter readout on the same compact line */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="rtv-tv-scope-tabs min-w-0">
          <SegmentedControl
            compact
            layoutId="tv-main-tabs"
            value={mainScopeTab}
            onChange={(next) => {
              triggerHaptic('light');
              if (next === 'favs') {
                onTvFavOnlyChange(true);
              } else if (next === 'es') {
                onTvFavOnlyChange(false);
                onEpgFilterChange('all');
                onTvRegionChange('es');
                onTdtCategoryChange('all');
                onAdrarCountryFilterChange?.('all');
              } else {
                onTvFavOnlyChange(false);
                onEpgFilterChange('all');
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

        {(viewMode === 'guide' || tvRegion !== 'all' || tdtCategory !== 'all' || epgFilter !== 'all' || tvFavOnly || Boolean(externalSearchQuery)) && (
          <div className="flex items-center gap-2 text-xs text-zinc-400 shrink-0 min-w-0">
            <span className="tabular-nums truncate max-w-[130px] sm:max-w-[220px] text-zinc-300 font-medium">
              {activeCatLabel}{viewMode === 'guide' && epgMadridClock ? ` · ${epgMadridClock}` : ''}
            </span>
            {(tvRegion !== 'all' || tdtCategory !== 'all' || epgFilter !== 'all' || tvFavOnly || Boolean(externalSearchQuery)) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-semibold text-[var(--brand-primary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
              >
                {pickLang(lang, { es: 'Limpiar', ca: 'Netejar', en: 'Clear' })}
              </button>
            )}
          </div>
        )}
      </div>

      {dialFeedback && (
        <p role="status" className="px-1 text-xs font-semibold text-amber-300">
          {dialFeedback}
        </p>
      )}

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
                className={`min-h-11 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                  active
                    ? 'bg-[var(--cta-primary-bg)] text-[var(--cta-primary-fg)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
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
      {viewMode === 'channels' && !tvFavOnly && !externalSearchQuery && recentChannels.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 px-1">
            <Clock className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              {pickLang(lang, { es: 'Vistos recientemente', ca: 'Vistos recentment', en: 'Recently watched' })}
            </h3>
          </div>
          <div className="rtv-editorial-rail rtv-scroll-fade-x flex items-center gap-3 overflow-x-auto snap-x no-scrollbar py-1">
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
                  className={`min-h-[76px] min-w-[164px] px-4 py-3 rounded-2xl shrink-0 snap-start flex items-center gap-3 cursor-pointer active:scale-95 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)] ${
                    isPlaying
                      ? 'bg-[var(--bg-elevated)] ring-1 ring-[var(--brand-primary)]/60 text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <ChannelLogoBadge channel={ch} size="sm" />
                  <div className="text-left">
                    <div className="text-xs font-bold text-[var(--text-primary)] leading-tight whitespace-nowrap">
                      {ch.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                      Dial {ch.dial}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ON AIR NOW AUDIOVISUAL BROADCAST SHOWCASE */}
      {liveSpotlightChannels.length > 0 && (
        <section className="space-y-2.5" aria-label={pickLang(lang, { es: 'En antena ahora', ca: 'En antena ara', en: 'On air now' })}>
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[var(--semantic-live)] shrink-0" aria-hidden="true" />
              <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] tracking-tight">
                {pickLang(lang, { es: 'En antena ahora', ca: 'En antena ara', en: 'On air now' })}
              </h3>
            </div>
            {epgMadridClock && (
              <span className="text-[13px] font-medium text-[var(--text-secondary)] tabular-nums">
                {pickLang(lang, {
                  es: `Ahora, ${epgMadridClock}`,
                  ca: `Ara, ${epgMadridClock}`,
                  en: `Now, ${epgMadridClock}`,
                })}
              </span>
            )}
          </div>
          <div className="rtv-scroll-fade-x flex items-stretch gap-3 overflow-x-auto snap-x no-scrollbar pb-1">
            {liveSpotlightChannels.map(({ ch, epg }) => {
              const toneGlow = ch.brandTone
                ? `${ch.brandTone}2A`
                : 'color-mix(in srgb, var(--brand-primary) 16%, transparent)';
              const pct = Number.isFinite(epg.progressPct)
                ? Math.max(4, Math.min(100, Math.round(epg.progressPct)))
                : 35;
              return (
                <button
                  key={`spot-${ch.id}`}
                  type="button"
                  onClick={() => handlePlayAndRecord(ch, epg.now?.title)}
                  className="group relative min-w-[230px] sm:min-w-[260px] max-w-[280px] shrink-0 snap-start rounded-2xl overflow-hidden ring-1 ring-white/[0.05] hover:ring-white/[0.14] bg-[var(--bg-surface)] p-3.5 text-left flex flex-col justify-between gap-3 cursor-pointer active:scale-[0.99] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]"
                  style={{
                    backgroundImage: `radial-gradient(120% 90% at 100% 0%, ${toneGlow} 0%, var(--bg-surface) 62%, var(--bg-surface) 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChannelLogoBadge channel={ch} size="sm" />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-[var(--text-primary)] truncate">{ch.name}</div>
                        <div className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                          {epg.now?.startLabel}–{epg.now?.stopLabel}
                        </div>
                      </div>
                    </div>
                    <span className="w-8 h-8 rounded-full bg-[var(--cta-primary-bg)] text-[var(--cta-primary-fg)] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ring-1 ring-black/10 shadow-sm">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                      {epg.now?.title}
                    </p>
                    <div
                      role="progressbar"
                      aria-label={epg.now?.title || ch.name}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                      className="h-[3px] w-full rounded-full bg-white/[0.12] overflow-hidden"
                    >
                      <div className="h-full bg-white/85 rounded-full transition-[width] duration-300" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {(loadingTdt && (searchScopedChannels.length === 0 || tdtChannels.length === 0)) ? (
        <div aria-busy="true" className="space-y-3"><div role="status" className="rounded-xl bg-white/[0.05] border border-white/10 px-4 py-3"><p className="font-semibold text-sm text-white">{slowCatalog?pickLang(lang,{es:'La guía está tardando más de lo habitual',ca:'La guia triga més del que és habitual',en:'The guide is taking longer than usual'}):pickLang(lang,{es:'Cargando canales y programación…',ca:'Carregant canals i programació…',en:'Loading channels and programmes…'})}</p>{slowCatalog&&<p className="mt-1 text-sm text-zinc-300">{pickLang(lang,{es:'Puedes seguir explorando otras secciones o volver a intentar cuando finalice la carga.',ca:'Pots explorar altres seccions o tornar-ho a provar quan acabi la càrrega.',en:'You can explore other sections or retry when loading finishes.'})}</p>}</div><ChannelRowSkeleton rows={slowCatalog?3:6}/></div>
      ) : searchScopedChannels.length === 0 ? (
        tdtChannels.length === 0 && !tvFavOnly ? (
          <ErrorState
            lang={lang}
            title={pickLang(lang, {
              es: 'No se pudo cargar la guía de canales',
              ca: 'No s’ha pogut carregar la guia de canals',
              en: 'Could not load the channel guide',
            })}
            cause={pickLang(lang, {
              es: 'Revisa tu conexión o vuelve a intentarlo en unos segundos.',
              ca: 'Revisa la connexió o torna-ho a provar en uns segons.',
              en: 'Check your connection or try again in a few seconds.',
            })}
            onRetry={() => {
              triggerHaptic('light');
              onRetryTdtCatalog?.();
            }}
          />
        ) : (
          <div className="py-10 px-4 rounded-2xl bg-[var(--bg-surface)] text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--text-secondary)]">
              {tvFavOnly
                ? pickLang(lang, {
                    es: 'Todavía no tienes canales favoritos guardados.',
                    ca: 'Encara no tens canals favorits desats.',
                    en: 'You have no favorite channels saved yet.',
                  })
                : pickLang(lang, {
                    es: 'No hay canales con este filtro o búsqueda.',
                    ca: 'No hi ha canals amb aquest filtre o cerca.',
                    en: 'No channels match this filter or search.',
                  })}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-11 px-4 rounded-xl bg-[var(--cta-primary-bg)] hover:bg-white/90 text-sm font-semibold text-[var(--cta-primary-fg)] cursor-pointer active:scale-95 transition-all"
              >
                {pickLang(lang, {
                  es: 'Ver todos los canales',
                  ca: 'Veure tots els canals',
                  en: 'Show all channels',
                })}
              </button>
              {(() => {
                const dial54 = tdtChannels.find((c) => c.id === 'mplus-laliga' || c.dial === 54);
                if (!dial54) return null;
                return (
                  <button
                    type="button"
                    onClick={() => handlePlayAndRecord(dial54, getChannelLiveEpg(dial54.id)?.now?.title)}
                    className="min-h-11 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-sm font-semibold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Movistar LaLiga TV · DIAL 54</span>
                  </button>
                );
              })()}
            </div>
          </div>
        )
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
                <Star className="w-4 h-4 text-[var(--text-secondary)] fill-current" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  {pickLang(lang, { es: 'Favoritos', ca: 'Favorits', en: 'Favorites' })}
                </h3>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                {pinnedFavorites.map(renderChannelRow)}
              </div>
            </section>
          )}

          {displayedRemaining.length > 0 && (
            <section className="space-y-3">
              {pinnedFavorites.length > 0 && (
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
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
                    className="min-h-12 px-6 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs sm:text-sm font-bold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]"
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

