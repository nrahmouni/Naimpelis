import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage';
import { SheetGrip } from '../../design-system/SheetGrip';
/**
 * @module VodSignalSwitcher
 * @description Channel-style scalable dropdown & modal switcher for Movies & Series VOD servers.
 * Analyzes stream Language (ES/LAT/VOSE/EN/CAT/OTHER), Resolution (4K/1080p/720p),
 * and Container/Format (HLS/MP4/MKV Remux/Embed), while surfacing app subtitle sources (.SRT/.VTT).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Film,
  Server,
  Sparkles,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { SourceHealthLabel } from './SourceHealthLabel';
import { getFeedHealth, pickVodTrackSwitchResumeSec, summarizeFeedHealth } from './playbackRecoveryPolicy';
import type { AppLanguage, StreamTrack, SubtitleTrackItem } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { FlagBadgeSvg, LANGUAGE_LABELS, type UnifiedLanguageCode } from '../ui/LanguageBadge';
import {
  compactTrackPillLabel,
  disambiguateTrackLabels,
  extractDistinguishingTrackName,
  parseTrackQualityScore,
  resolveTrackLang,
} from './trackLabelUtils';

import { VodRefreshButton } from './VodRefreshButton';
import { vodKey } from './vodRefresh';

interface VodSignalSwitcherProps {
  video?: import('../../types').VideoState;
  lang: AppLanguage;
  tracks: StreamTrack[];
  activeTrackIndex: number;
  mediaTitle?: string;
  mediaSubtitle?: string;
  currentTime: number;
  duration?: number;
  activeTrackPlaying?: boolean;
  externalWinState?: 'idle' | 'open' | 'blocked' | 'closed';
  subtitleTracks?: SubtitleTrackItem[];
  activeSubId?: string;
  onSelectSubtitleTrack?: (id: string) => void;
  subtitleFileInputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onSelectExternalServer?: (trackIndex: number) => void;
  onOpenProMenu?: () => void;
}

function vodLanguageInfo(code: string, lang: AppLanguage) {
  const known = LANGUAGE_LABELS[code as UnifiedLanguageCode];
  if (known) return known;
  let title = code;
  try {
    if (typeof Intl.DisplayNames === 'function') {
      title = new Intl.DisplayNames([lang === 'rif' ? 'es' : lang], { type: 'language' }).of(code.toLowerCase()) || code;
    }
  } catch { /* Older TV engines can show the exact language code. */ }
  return { ...LANGUAGE_LABELS.OTHER, short: code, title };
}

interface VodFormatInfo {
  tag: 'HLS' | 'MP4' | 'MKV' | 'AVI' | 'WEB' | 'UNKNOWN';
  label: string;
  isRemuxContainer: boolean;
}

export function detectVodFormat(track: StreamTrack): VodFormatInfo {
  const resolved = String(track.resolvedStreamUrl || '').toLowerCase();
  const hay = `${resolved} ${track.sourceUrl || ''} ${track.label || ''}`.toLowerCase();
  if (resolved) {
    if (/\.mkv(?:$|[?&#])|[?&]remux=1\b/i.test(resolved)) {
      return { tag: 'MKV', label: 'MKV · Remux', isRemuxContainer: true };
    }
    if (/\.avi(?:$|[?&#])/i.test(resolved)) {
      return { tag: 'AVI', label: 'AVI · Remux', isRemuxContainer: true };
    }
    if (/\.m3u8(?:$|[?&#])|\/api\/hls-proxy/i.test(resolved)) {
      return { tag: 'HLS', label: 'HLS', isRemuxContainer: false };
    }
    if (/\.mp4(?:$|[?&#])|\.(?:m4s|webm)(?:$|[?&#])/i.test(resolved)) {
      return { tag: 'MP4', label: 'MP4', isRemuxContainer: false };
    }
  }
  if (track.resolverType === 'web_embed' || track.resolverType === 'youtube') {
    return { tag: 'WEB', label: 'Embed Web', isRemuxContainer: false };
  }
  if (
    track.resolverType === 'movidy_embed' ||
    track.resolverType === 'bingetrix_en' ||
    track.resolverType === 'embed_sniff' ||
    track.resolverType === 'vidhide_hls' ||
    track.resolverType === 'vest_hls'
  ) {
    return { tag: 'HLS', label: 'HLS · Auto', isRemuxContainer: false };
  }
  if (/\.mkv(?:$|[?&#])|\bmkv\b/.test(hay)) {
    return { tag: 'MKV', label: 'MKV · Remux', isRemuxContainer: true };
  }
  if (/\.avi(?:$|[?&#])|\bavi\b/.test(hay)) {
    return { tag: 'AVI', label: 'AVI · Remux', isRemuxContainer: true };
  }
  if (/\.m3u8(?:$|[?&#])|\bhls\b|playlist|master\.m3u8/.test(hay)) {
    return { tag: 'HLS', label: 'HLS', isRemuxContainer: false };
  }
  if (/\.mp4(?:$|[?&#])|\bmp4\b/.test(hay)) {
    return { tag: 'MP4', label: 'MP4', isRemuxContainer: false };
  }
  return { tag: 'UNKNOWN', label: '—', isRemuxContainer: false };
}

function getVodResolutionBadge(track: StreamTrack): string {
  const score = parseTrackQualityScore(track.quality, track.label);
  if (score >= 400) return '4K';
  if (score >= 300) return '1080p';
  if (score >= 200) return '720p';
  if (score <= 100) return 'SD';
  return /\bHD\b/i.test([track.quality, track.label].join(' ')) ? 'HD' : '—';
}

function cleanVodTrackTitle(track: StreamTrack, idx: number, lang: AppLanguage): string {
  const baseName = extractDistinguishingTrackName(track, idx, lang);
  return baseName;
}

export const VodSignalSwitcher: React.FC<VodSignalSwitcherProps> = ({
  video,
  lang,
  tracks,
  activeTrackIndex,
  mediaTitle,
  currentTime,
  duration,
  activeTrackPlaying = false,
  externalWinState = 'idle',
  subtitleTracks = [],
  activeSubId = 'off',
  onSelectSubtitleTrack,
  subtitleFileInputRef,
  onSelectTrack,
  onSelectExternalServer,
  onOpenProMenu,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sourceGroupFilter, setSourceGroupFilter] = useState<'ALL' | 'DIRECT' | 'OTHER_FORMATS'>('ALL');
  const [langFilter, setLangFilter] = useState<string>('ALL');
  const lastValidVodTimeRef = useRef<number>(0);
  useEffect(() => {
    setDrawerOpen(false);
    setSourceGroupFilter('ALL');
    setLangFilter('ALL');
    lastValidVodTimeRef.current = 0;
  }, [mediaTitle]);
  useEffect(() => {
    const activeTr = tracks[activeTrackIndex];
    const activeFmt = activeTr ? detectVodFormat(activeTr) : null;
    const isSuspiciousRemux =
      Boolean(activeFmt?.isRemuxContainer) ||
      (typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && duration < 30);
    if (!isSuspiciousRemux && Number.isFinite(currentTime) && currentTime > 3) {
      lastValidVodTimeRef.current = currentTime;
    }
  }, [currentTime, duration, tracks, activeTrackIndex]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(drawerOpen, () => setDrawerOpen(false), drawerRef);

  useBackInterceptor(drawerOpen, 'player-vod-servers', () => setDrawerOpen(false), { priority: 28 });

  useEffect(() => {
    if (!drawerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!containerRef.current?.contains(target) && !drawerRef.current?.contains(target)) {
        setDrawerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const enriched = useMemo(() => {
    const langPriority = (code: string) => {
      if (code === 'ES') return 5;
      if (code === 'CAT') return 4;
      if (code === 'LAT') return 3;
      if (code === 'VOSE') return 2;
      if (code === 'EN') return 1;
      return 0;
    };

    const uniqueLabels = disambiguateTrackLabels(
      tracks.map((tr, idx) => cleanVodTrackTitle(tr, idx, lang))
    );

    return tracks
      .map((tr, idx) => {
        const explicit = String(tr.lang || '').toUpperCase();
        const audioLang = detectVodAudioLanguage(tr.lang, tr.label);
        const langCode = audioLang || (['CAT', 'CA', 'HK', 'TW', 'ZH', 'CN'].includes(explicit)
          ? resolveTrackLang(tr)
          : 'OTHER');
        const qualityScore = parseTrackQualityScore(tr.quality, tr.label);
        const resLabel = getVodResolutionBadge(tr);
        const format = detectVodFormat(tr);
        const displayTitle = uniqueLabels[idx] || cleanVodTrackTitle(tr, idx, lang);
        const shortName = compactTrackPillLabel(displayTitle) || displayTitle;
        return {
          tr,
          idx,
          langCode,
          qualityScore,
          resLabel,
          format,
          displayTitle,
          shortName,
        };
      })
      .sort((a, b) => {
        if (a.idx === activeTrackIndex) return -1;
        if (b.idx === activeTrackIndex) return 1;
        const rank = { available: 0, degraded: 1, unchecked: 2, unavailable: 3 };
        const healthDiff = rank[getFeedHealth(a.tr)] - rank[getFeedHealth(b.tr)];
        if (healthDiff) return healthDiff;
        const langDiff = langPriority(b.langCode) - langPriority(a.langCode);
        if (langDiff !== 0) return langDiff;
        const formatBonusA = a.format.isRemuxContainer ? 0 : 1;
        const formatBonusB = b.format.isRemuxContainer ? 0 : 1;
        if (formatBonusB !== formatBonusA) return formatBonusB - formatBonusA;
        if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
        return a.idx - b.idx;
      });
  }, [tracks, activeTrackIndex, lang]);


  const availableLangs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of enriched) {
      counts.set(item.langCode, (counts.get(item.langCode) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({ code, count }));
  }, [enriched]);

  const groupCounts = useMemo(() => {
    const direct = enriched.filter(item => item.format.tag === 'HLS' || item.format.tag === 'MP4').length;
    return { direct, other: enriched.length - direct };
  }, [enriched]);

  const filteredServers = useMemo(() => {
    return enriched.filter((item) => {
      const direct = item.format.tag === 'HLS' || item.format.tag === 'MP4';
      if (sourceGroupFilter === 'DIRECT' && !direct) return false;
      if (sourceGroupFilter === 'OTHER_FORMATS' && direct) return false;
      if (langFilter !== 'ALL' && item.langCode !== langFilter) return false;
      return true;
    });
  }, [enriched, sourceGroupFilter, langFilter]);

  const sourceHealth = useMemo(() => {
    const base = summarizeFeedHealth(filteredServers.map(({ tr }) => tr));
    if (!activeTrackPlaying) return base;
    const activeItem = filteredServers.find((item) => item.idx === activeTrackIndex);
    if (activeItem && getFeedHealth(activeItem.tr) === 'unchecked') {
      return {
        ...base,
        available: base.available + 1,
        unchecked: Math.max(0, base.unchecked - 1),
        checked: base.checked + 1,
      };
    }
    return base;
  }, [filteredServers, activeTrackPlaying, activeTrackIndex]);
  const activeEntry = useMemo(
    () => enriched.find((e) => e.idx === activeTrackIndex) || enriched[0],
    [enriched, activeTrackIndex]
  );

  const activeSubTrack = useMemo(
    () => (activeSubId !== 'off' ? subtitleTracks.find((s) => s.id === activeSubId) : undefined),
    [subtitleTracks, activeSubId]
  );

  if (tracks.length === 0 || !activeEntry) return null;

  const activeLangInfo =
    vodLanguageInfo(activeEntry.langCode, lang);

  const activateTrack = (idx: number) => {
    if (
      idx === activeTrackIndex &&
      externalWinState !== 'open' &&
      (getFeedHealth(tracks[idx]) === 'available' || activeTrackPlaying)
    ) {
      return;
    }
    triggerHaptic('medium');
    if (externalWinState === 'open' && onSelectExternalServer) {
      onSelectExternalServer(idx);
    } else {
      const resumeSec = pickVodTrackSwitchResumeSec({
        currentTime,
        duration,
        lastValidVodTimeSec: lastValidVodTimeRef.current,
        isRemuxOrIncomplete: activeEntry.format.isRemuxContainer,
      });
      onSelectTrack(idx, resumeSec);
    }
  };

  return (
    <div ref={containerRef} className="relative flex items-center min-w-0 max-w-full">
      <button
        type="button"
        data-tv-focusable="true"
        title={`${activeEntry.displayTitle} · ${activeLangInfo.title} · ${activeEntry.resLabel} · ${activeEntry.format.label}`}
        onClick={() => {
          triggerHaptic('light');
          setDrawerOpen((prev) => !prev);
        }}
        aria-expanded={drawerOpen}
        aria-haspopup="dialog"
        className={`min-h-11 h-11 px-3 sm:px-3.5 rounded-full border text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 min-w-0 max-w-full cursor-pointer active:scale-95 transition-all ${
          drawerOpen
            ? 'bg-[#9146FF] border-[#A78BFA]/70 text-white shadow-[0_4px_14px_rgba(145,70,255,0.4)]'
            : 'bg-[#0D0D12] hover:bg-[#14141C] border-white/[0.12] text-white'
        }`}
      >
        <FlagBadgeSvg code={activeLangInfo.flag} className="w-3.5 h-2.5 shrink-0" />
        <span className="truncate min-w-0">
          {activeLangInfo.short} · {activeEntry.displayTitle}
        </span>
        <span
          className={`font-mono text-xs tabular-nums shrink-0 ${
            activeEntry.resLabel === '4K'
              ? 'text-amber-300'
              : drawerOpen
              ? 'text-white/90'
              : 'text-[#C4B5FD]'
          }`}
        >
          {activeEntry.resLabel}
        </span>
        {subtitleTracks.length > 0 && (
          <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono text-[11px] shrink-0">
            SUB
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
            drawerOpen ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {drawerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-[10049] bg-black/65 backdrop-blur-[2px]"
            />
            <div
              ref={drawerRef}
              role="dialog"
              data-tv-modal="true"
              aria-modal="true"
              aria-label={pickLang(lang, {
                es: 'Servidores y fuentes de vídeo',
                ca: 'Servidors i fonts de vídeo',
                en: 'Servers and video sources',
              })}
              className="rtv-source-sheet fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[460px] max-h-[80dvh] flex flex-col rounded-2xl bg-[#0D0F17]/98 backdrop-blur-2xl border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden z-[10050] animate-fade-in"
            >
              {/* Header */}
              <SheetGrip dismiss={() => setDrawerOpen(false)} />
              <div className="rtv-source-heading px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Server className="w-4 h-4 text-[#A78BFA] shrink-0" />
                  <span className="text-sm font-bold tracking-tight text-white truncate">
                    {pickLang(lang, {
                      es: `Fuentes e idioma (${tracks.length})`,
                      ca: `Fonts i idioma (${tracks.length})`,
                      en: `Sources & language (${tracks.length})`,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  data-tv-close="true"
                  aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                  className="min-w-11 min-h-11 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* ClipBox Group Tabs: Todos | FastLoad | Estándar | Más idiomas */}
              <div className="rtv-source-filters px-3 pt-2 pb-1.5 border-b border-white/[0.06] flex flex-wrap items-center gap-1.5 shrink-0">
                {(
                  [
                    {
                      id: 'ALL' as const,
                      label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }),
                      count: enriched.length,
                    },
                    {
                      id: 'DIRECT' as const,
                      label: 'HLS / MP4',
                      count: groupCounts.direct,
                    },
                    {
                      id: 'OTHER_FORMATS' as const,
                      label: pickLang(lang, { es: 'Otros formatos', ca: 'Altres formats', en: 'Other formats' }),
                      count: groupCounts.other,
                    },
                  ] as const
                ).map((tab) => {
                  const active = sourceGroupFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setSourceGroupFilter(tab.id); setLangFilter('ALL'); }}
                      className={`min-h-11 px-2.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#9146FF] text-white'
                          : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="opacity-75 font-mono tabular-nums">{tab.count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Language filter bar */}
              {availableLangs.length > 1 && (
                <div className="px-3 py-1.5 border-b border-white/[0.06] flex items-center overflow-x-auto gap-1.5 shrink-0 custom-scrollbar">
                  <button
                    type="button"
                    aria-pressed={langFilter === 'ALL'}
                    onClick={() => { setLangFilter('ALL'); setSourceGroupFilter('ALL'); }}
                    className={`min-h-11 px-2.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      langFilter === 'ALL'
                        ? 'bg-[#9146FF] text-white shadow-[0_4px_12px_rgba(145,70,255,0.4)]'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })} · {tracks.length}
                  </button>
                  {availableLangs.map(({ code, count }) => {
                    const info =
                      vodLanguageInfo(code, lang);
                    const active = langFilter === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => { setLangFilter(code); setSourceGroupFilter('ALL'); }}
                        className={`min-h-11 px-2.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#9146FF] text-white shadow-[0_4px_12px_rgba(145,70,255,0.4)]'
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <FlagBadgeSvg code={info.flag} className="w-3.5 h-2.5 shrink-0" />
                        <span>{info.short}</span>
                        <span className="opacity-75 font-mono tabular-nums">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {video && <VodRefreshButton key={vodKey(video)} video={video} lang={lang}
                language={langFilter === 'ALL' ? resolveTrackLang(tracks[activeTrackIndex]) : langFilter}
                showAll={() => { setSourceGroupFilter('ALL'); setLangFilter('ALL'); }} />}
              <div className="px-3 py-1.5 text-[11px] text-zinc-400 border-b border-white/[0.06]" aria-live="polite">
                {filteredServers.length} / {enriched.length} {pickLang(lang,{es:'fuentes',ca:'fonts',en:'sources'})} · <span className="text-emerald-300">{sourceHealth.available} {pickLang(lang,{es:'con conexión comprobada',ca:'amb connexió comprovada',en:'connection checked'})}</span> · {sourceHealth.unchecked} {pickLang(lang,{es:'sin comprobar',ca:'sense comprovar',en:'unchecked'})}
              </div>
              {/* Server list */}
              <div className="rtv-source-list flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
                {filteredServers.length === 0 && <button type="button" className="w-full min-h-12 rounded-xl bg-white/10 text-sm" onClick={() => { setSourceGroupFilter('ALL'); setLangFilter('ALL'); }}>{pickLang(lang,{es:'Sin coincidencias · Mostrar todas las fuentes',ca:'Sense coincidències · Mostra totes les fonts',en:'No matches · Show all sources'})}</button>}
                {filteredServers.map(
                  ({ tr, idx, langCode, resLabel, format, displayTitle }) => {
                    const active = idx === activeTrackIndex;
                    const info =
                      vodLanguageInfo(langCode, lang);
                    return (
                      <button
                        key={`${tr.id || 'vod-sig'}-${idx}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          activateTrack(idx);
                          setDrawerOpen(false);
                        }}
                        className={`rtv-source-entry w-full min-h-13 px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-2.5 cursor-pointer transition-all border ${
                          active
                            ? 'bg-[#9146FF]/25 border-[#A78BFA] text-white'
                            : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.06] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FlagBadgeSvg code={info.flag} className="w-4 h-3 shrink-0" />
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-bold leading-snug text-white break-words">
                              {displayTitle}
                            </div>
                            <div className="text-[11px] text-zinc-400 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                              <span className="text-zinc-200 font-sans font-semibold">
                                {info.title}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className={resLabel === '4K' ? 'text-amber-300 font-bold' : ''}>
                                {resLabel === '4K' && <Sparkles className="w-3 h-3 inline mr-0.5" />}
                                {resLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] ${
                                  format.isRemuxContainer
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                <Film className="w-2.5 h-2.5 shrink-0" />
                                {format.label}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>#{idx + 1}</span>
                              <span aria-hidden="true">·</span>
                              <SourceHealthLabel track={tr} lang={lang} activePlayback={active && activeTrackPlaying} />
                            </div>
                          </div>
                        </div>
                        {active && <Check className="w-4 h-4 text-[#A78BFA] shrink-0" />}
                      </button>
                    );
                  }
                )}
              </div>

              {/* Integrated Subtitle Sources Bar (OpenSubtitles / ClipBox SRT / Local upload) */}
              <div className="px-3.5 py-2.5 border-t border-white/[0.08] bg-white/[0.02] space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-200 min-w-0">
                    <Subtitles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">
                      {activeSubTrack
                        ? `${pickLang(lang, { es: 'Subtítulos', ca: 'Subtítols', en: 'Subtitles' })}: ${activeSubTrack.label}`
                        : subtitleTracks.length > 0
                        ? pickLang(lang, {
                            es: `Subtítulos disponibles (${subtitleTracks.length}) · OpenSubtitles / SRT`,
                            ca: `Subtítols disponibles (${subtitleTracks.length}) · OpenSubtitles / SRT`,
                            en: `Available subtitles (${subtitleTracks.length}) · OpenSubtitles / SRT`,
                          })
                        : pickLang(lang, {
                            es: 'Subtítulos locales (.SRT / .VTT)',
                            ca: 'Subtítols locals (.SRT / .VTT)',
                            en: 'Local subtitles (.SRT / .VTT)',
                          })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {subtitleFileInputRef && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          subtitleFileInputRef.current?.click();
                        }}
                        className="min-h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>.SRT</span>
                      </button>
                    )}
                    {onOpenProMenu && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          onOpenProMenu();
                        }}
                        className="min-h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-semibold text-zinc-200 cursor-pointer"
                      >
                        {pickLang(lang, { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })}
                      </button>
                    )}
                  </div>
                </div>

                {onSelectSubtitleTrack && subtitleTracks.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectSubtitleTrack('off')}
                      className={`min-h-11 px-2.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        activeSubId === 'off'
                          ? 'bg-[#9146FF] text-white'
                          : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {pickLang(lang, { es: 'Desactivados', ca: 'Desactivats', en: 'Off' })}
                    </button>
                    {subtitleTracks.slice(0, 8).map((st) => {
                      const active = activeSubId === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onSelectSubtitleTrack(st.id)}
                          className={`min-h-11 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            active
                              ? 'bg-sky-600 text-white'
                              : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-mono text-[10px] opacity-85">
                            {String(st.lang || 'SUB').toUpperCase()}
                          </span>
                          <span className="max-w-[140px] truncate">{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
