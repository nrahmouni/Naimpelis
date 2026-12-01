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
import type { AppLanguage, StreamTrack, SubtitleTrackItem } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { FlagBadgeSvg, LANGUAGE_LABELS, type UnifiedLanguageCode } from '../ui/LanguageBadge';
import {
  extractDistinguishingTrackName,
  parseTrackQualityScore,
  resolveTrackLang,
} from './trackLabelUtils';

interface VodSignalSwitcherProps {
  lang: AppLanguage;
  tracks: StreamTrack[];
  activeTrackIndex: number;
  mediaTitle?: string;
  mediaSubtitle?: string;
  currentTime: number;
  externalWinState?: 'idle' | 'open' | 'blocked' | 'closed';
  subtitleTracks?: SubtitleTrackItem[];
  activeSubId?: string;
  onSelectSubtitleTrack?: (id: string) => void;
  subtitleFileInputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
  onSelectExternalServer?: (trackIndex: number) => void;
  onOpenProMenu?: () => void;
}

interface VodFormatInfo {
  tag: 'HLS' | 'MP4' | 'MKV' | 'AVI' | 'WEB';
  label: string;
  isRemuxContainer: boolean;
}

function detectVodFormat(track: StreamTrack): VodFormatInfo {
  const hay = `${track.sourceUrl || ''} ${track.resolvedStreamUrl || ''} ${track.label || ''}`.toLowerCase();
  if (
    track.resolverType === 'web_embed' ||
    track.resolverType === 'movidy_embed' ||
    track.resolverType === 'bingetrix_en' ||
    track.resolverType === 'embed_sniff' ||
    track.resolverType === 'youtube'
  ) {
    return { tag: 'WEB', label: 'Embed Web', isRemuxContainer: false };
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
  return { tag: 'MP4', label: 'MP4 Directo', isRemuxContainer: false };
}

function getVodResolutionBadge(track: StreamTrack): string {
  const score = parseTrackQualityScore(track.quality, track.label);
  if (score >= 400) return '4K';
  if (score >= 300) return '1080p';
  if (score >= 200) return '720p';
  if (score <= 100) return 'SD';
  return 'HD';
}

function cleanVodTrackTitle(track: StreamTrack, idx: number, lang: AppLanguage): string {
  const raw = String(track.label || '').trim();
  const baseName = extractDistinguishingTrackName(track, idx, lang);
  if (!raw) return baseName;
  const cleaned = raw
    .replace(/\s*\(\s*via[^)]*\)/gi, '')
    .replace(/\s*·\s*(?:MKV|AVI|HLS|MP4)\b/gi, '')
    .trim();
  return cleaned || baseName;
}

export const VodSignalSwitcher: React.FC<VodSignalSwitcherProps> = ({
  lang,
  tracks,
  activeTrackIndex,
  mediaTitle,
  mediaSubtitle,
  currentTime,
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
  const [sourceGroupFilter, setSourceGroupFilter] = useState<'ALL' | 'FASTLOAD' | 'STANDARD' | 'MORE_LANGS'>('ALL');
  const [langFilter, setLangFilter] = useState<string>('ALL');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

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

    return tracks
      .map((tr, idx) => {
        const langCode = resolveTrackLang(tr, { title: mediaTitle, subtitle: mediaSubtitle });
        const qualityScore = parseTrackQualityScore(tr.quality, tr.label);
        const resLabel = getVodResolutionBadge(tr);
        const format = detectVodFormat(tr);
        const displayTitle = cleanVodTrackTitle(tr, idx, lang);
        const shortName = extractDistinguishingTrackName(tr, idx, lang);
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
        const langDiff = langPriority(b.langCode) - langPriority(a.langCode);
        if (langDiff !== 0) return langDiff;
        const formatBonusA = a.format.isRemuxContainer ? 0 : 1;
        const formatBonusB = b.format.isRemuxContainer ? 0 : 1;
        if (formatBonusB !== formatBonusA) return formatBonusB - formatBonusA;
        if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
        return a.idx - b.idx;
      });
  }, [tracks, activeTrackIndex, mediaTitle, mediaSubtitle, lang]);

  const availableLangs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of enriched) {
      counts.set(item.langCode, (counts.get(item.langCode) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({ code, count }));
  }, [enriched]);

  const groupCounts = useMemo(() => {
    let fastload = 0;
    let standard = 0;
    let moreLangs = 0;
    for (const item of enriched) {
      if (item.format.tag === 'HLS' || item.format.tag === 'MP4') fastload += 1;
      if (item.langCode === 'ES' || item.langCode === 'LAT' || item.langCode === 'CAT') standard += 1;
      else moreLangs += 1;
    }
    return { fastload, standard, moreLangs };
  }, [enriched]);

  const filteredServers = useMemo(() => {
    return enriched.filter((item) => {
      if (sourceGroupFilter === 'FASTLOAD') {
        if (item.format.tag !== 'HLS' && item.format.tag !== 'MP4') return false;
      } else if (sourceGroupFilter === 'STANDARD') {
        if (item.langCode !== 'ES' && item.langCode !== 'LAT' && item.langCode !== 'CAT') return false;
      } else if (sourceGroupFilter === 'MORE_LANGS') {
        if (item.langCode === 'ES' || item.langCode === 'LAT' || item.langCode === 'CAT') return false;
      }
      if (langFilter !== 'ALL' && item.langCode !== langFilter) return false;
      return true;
    });
  }, [enriched, sourceGroupFilter, langFilter]);

  const quickSlots = useMemo(() => {
    const activeEntry = enriched.find((e) => e.idx === activeTrackIndex) || enriched[0];
    const altEntry = enriched.find((e) => e.idx !== activeEntry?.idx);
    return altEntry ? [activeEntry, altEntry] : activeEntry ? [activeEntry] : [];
  }, [enriched, activeTrackIndex]);

  const activeSubTrack = useMemo(
    () => (activeSubId !== 'off' ? subtitleTracks.find((s) => s.id === activeSubId) : undefined),
    [subtitleTracks, activeSubId]
  );

  if (tracks.length === 0) return null;

  const activateTrack = (idx: number) => {
    triggerHaptic('medium');
    if (externalWinState === 'open' && onSelectExternalServer) {
      onSelectExternalServer(idx);
    } else {
      onSelectTrack(idx, currentTime);
    }
  };

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center gap-1 bg-white/[0.04] p-1 rounded-2xl border border-white/[0.08] max-w-full">
        {quickSlots.map(({ tr, idx, langCode, resLabel, format }, slotIdx) => {
          const isActive = idx === activeTrackIndex;
          const langInfo =
            LANGUAGE_LABELS[langCode as UnifiedLanguageCode] || LANGUAGE_LABELS.OTHER;
          return (
            <button
              key={`${tr.id || 'vod'}-${idx}`}
              type="button"
              title={`${cleanVodTrackTitle(tr, idx, lang)} · ${langInfo.title} · ${resLabel} · ${format.label}`}
              onClick={() => activateTrack(idx)}
              className={`min-h-[36px] sm:min-h-[38px] px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer active:scale-95 transition-all ${
                slotIdx > 0 && tracks.length > 2 ? 'hidden sm:inline-flex' : 'inline-flex'
              } items-center gap-1.5 ${
                isActive
                  ? 'bg-[#9146FF] text-white shadow-[0_4px_14px_rgba(145,70,255,0.4)]'
                  : 'text-zinc-200 hover:bg-white/10'
              }`}
            >
              <FlagBadgeSvg code={langInfo.flag} className="w-3.5 h-2.5 shrink-0" />
              <span>{langInfo.short}</span>
              <span className="text-white/75 font-semibold">
                {pickLang(lang, { es: 'Srv', ca: 'Srv', en: 'Srv' })} {idx + 1}
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  resLabel === '4K'
                    ? 'text-amber-300'
                    : isActive
                    ? 'text-white/90'
                    : 'text-zinc-400'
                }`}
              >
                {resLabel}
              </span>
              {format.tag !== 'MP4' && (
                <span className="hidden xs:inline font-mono text-[9px] px-1 py-0.5 rounded bg-black/30 text-zinc-200">
                  {format.tag}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setDrawerOpen((prev) => !prev);
          }}
          aria-expanded={drawerOpen}
          aria-haspopup="dialog"
          className={`min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer active:scale-95 transition-all inline-flex items-center gap-1.5 ${
            drawerOpen
              ? 'bg-white/[0.14] text-white'
              : 'text-[#A78BFA] hover:bg-white/10 hover:text-white'
          }`}
        >
          <Server className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">
            {pickLang(lang, {
              es: `Servidores (${tracks.length})`,
              ca: `Servidors (${tracks.length})`,
              en: `Servers (${tracks.length})`,
            })}
          </span>
          {subtitleTracks.length > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-300 font-mono text-[10px]">
              CC·{subtitleTracks.length}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${drawerOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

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
              aria-label={pickLang(lang, {
                es: 'Servidores y fuentes de vídeo',
                ca: 'Servidors i fonts de vídeo',
                en: 'Servers and video sources',
              })}
              className="fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[460px] max-h-[80dvh] flex flex-col rounded-2xl bg-[#0D0F17]/98 backdrop-blur-2xl border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden z-[10050] animate-fade-in"
            >
              {/* Header */}
              <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Server className="w-4 h-4 text-[#A78BFA] shrink-0" />
                  <span className="text-xs font-extrabold tracking-wide text-white truncate">
                    {pickLang(lang, {
                      es: `Servidores e idioma (${tracks.length})`,
                      ca: `Servidors i idioma (${tracks.length})`,
                      en: `Servers & language (${tracks.length})`,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                  className="min-w-8 min-h-8 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* ClipBox Group Tabs: Todos | FastLoad | Estándar | Más idiomas */}
              <div className="px-3 pt-2 pb-1.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {(
                  [
                    {
                      id: 'ALL' as const,
                      label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }),
                      count: enriched.length,
                    },
                    {
                      id: 'FASTLOAD' as const,
                      label: 'FastLoad',
                      count: groupCounts.fastload,
                    },
                    {
                      id: 'STANDARD' as const,
                      label: pickLang(lang, { es: 'Estándar', ca: 'Estàndard', en: 'Standard' }),
                      count: groupCounts.standard,
                    },
                    {
                      id: 'MORE_LANGS' as const,
                      label: pickLang(lang, { es: 'Más idiomas', ca: 'Més idiomes', en: 'More languages' }),
                      count: groupCounts.moreLangs,
                    },
                  ] as const
                ).map((tab) => {
                  const active = sourceGroupFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSourceGroupFilter(tab.id)}
                      className={`min-h-8 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
                <div className="px-3 py-1.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                  <button
                    type="button"
                    onClick={() => setLangFilter('ALL')}
                    className={`min-h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      langFilter === 'ALL'
                        ? 'bg-[#9146FF] text-white shadow-[0_4px_12px_rgba(145,70,255,0.4)]'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })} · {tracks.length}
                  </button>
                  {availableLangs.map(({ code, count }) => {
                    const info =
                      LANGUAGE_LABELS[code as UnifiedLanguageCode] || LANGUAGE_LABELS.OTHER;
                    const active = langFilter === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLangFilter(code)}
                        className={`min-h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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

              {/* Server list */}
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {filteredServers.map(
                  ({ tr, idx, langCode, resLabel, format, displayTitle }) => {
                    const active = idx === activeTrackIndex;
                    const info =
                      LANGUAGE_LABELS[langCode as UnifiedLanguageCode] || LANGUAGE_LABELS.OTHER;
                    return (
                      <button
                        key={`${tr.id || 'vod-sig'}-${idx}`}
                        type="button"
                        onClick={() => {
                          activateTrack(idx);
                          setDrawerOpen(false);
                        }}
                        className={`w-full min-h-13 px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-2.5 cursor-pointer transition-all border ${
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
                        ? `Subtítulos: ${activeSubTrack.label}`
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
                      className={`min-h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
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
                          className={`min-h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1 cursor-pointer transition-colors ${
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
