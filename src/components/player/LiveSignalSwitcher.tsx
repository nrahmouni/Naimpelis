import { isRetiredMovistarLaLigaOctopusSignal } from '../../../shared/retiredLiveSignals';
/**
 * @module LiveSignalSwitcher
 * @description Compact, single-pill live-stream selector for PlayerBottomControlStrip.
 * Opens a filterable, quality-sorted drawer listing all available live feeds by language and resolution.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Radio, Sparkles, X } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { SourceHealthLabel } from './SourceHealthLabel';
import { getFeedHealth } from './playbackRecoveryPolicy';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { FlagBadgeSvg, LANGUAGE_LABELS, type UnifiedLanguageCode } from '../ui/LanguageBadge';
import { parseTrackQualityScore, resolveTrackLang } from './trackLabelUtils';

import type { VisualFeedStatus, VisualStatusEntry } from '../../hooks/playback/useLiveVisualWatchdog';
import { lookupVisualStatus } from '../../hooks/playback/useLiveVisualWatchdog';

interface LiveSignalSwitcherProps {
  lang: AppLanguage;
  tracks: StreamTrack[];
  activeTrackIndex: number;
  mediaTitle?: string;
  mediaSubtitle?: string;
  visualStatusByUrl?: Record<string, VisualStatusEntry>;
  onSelectTrack: (trackIndex: number, currentTimeSec: number) => void;
}

function getResolutionBadge(track: StreamTrack): string {
  const score = parseTrackQualityScore(track.quality, track.label);
  if (score >= 400) return '4K';
  if (score >= 300) return '1080p';
  if (score >= 200) return '720p';
  if (score <= 100) return 'SD';
  return 'HD';
}

function formatSignalDisplayTitle(track: StreamTrack, idx: number, lang: AppLanguage): string {
  const raw = String(track.label || '').trim();
  if (!raw) {
    return `${pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed' })} ${idx + 1}`;
  }
  return raw.replace(/\s*\(\s*via[^)]*\)/gi, '').trim();
}

function getSignalHealthBadge(
  track: StreamTrack,
  idx: number,
  resLabel: string,
  lang: AppLanguage,
  visualStatus?: VisualFeedStatus
): { label: string; badgeClass: string } {
  if (visualStatus === 'promo_trap') {
    return {
      label: pickLang(lang, { es: 'Señal trampa (1001)', ca: 'Senyal trampa (1001)', en: 'Promo trap (1001)' }),
      badgeClass: 'bg-rose-500/20 border-rose-500/50 text-rose-300',
    };
  }
  if (track.health?.status === 'down' || track.health?.failureReason === 'promo_trap_1001') {
    return {
      label: pickLang(lang, { es: 'No disponible', ca: 'No disponible', en: 'Unavailable' }),
      badgeClass: 'bg-zinc-800/80 border-zinc-700/80 text-zinc-400',
    };
  }
  const url = String(track.sourceUrl || '').toLowerCase();
  const rawLbl = String(track.label || '').toLowerCase();
  const is50fps = /50fps|60fps/i.test(rawLbl);
  const isVod4k = /\/vod-4k\//i.test(url) || /vod\s*4k/i.test(rawLbl);

  if (idx === 0) {
    return {
      label: is50fps
        ? pickLang(lang, { es: 'Principal · 50 fps', ca: 'Principal · 50 fps', en: 'Top · 50 fps' })
        : pickLang(lang, { es: 'Recomendada #1', ca: 'Recomanada #1', en: 'Recommended #1' }),
      badgeClass: 'bg-white/10 border-white/15 text-zinc-200',
    };
  }
  if (is50fps) {
    return {
      label: pickLang(lang, { es: '50 fps Fluido', ca: '50 fps Fluid', en: '50 fps Smooth' }),
      badgeClass: 'bg-[#9146FF]/20 border-[#A78BFA]/40 text-[#C4B5FD]',
    };
  }
  if (isVod4k) {
    return {
      label: pickLang(lang, { es: 'Respaldo HD', ca: 'Còpia HD', en: 'HD Backup' }),
      badgeClass: 'bg-blue-500/15 border-blue-500/40 text-blue-300',
    };
  }
  if (url.includes('/api/futbolvivo/live/') || rawLbl.startsWith('futbolvivo')) {
    return {
      label: pickLang(lang, { es: 'FutbolVivo · Directo', ca: 'FutbolVivo · Directe', en: 'FutbolVivo · Live' }),
      badgeClass: 'bg-teal-500/15 border-teal-500/40 text-teal-300',
    };
  }
  if (/pig\.footunder|streamxhd|footunder|tilinhd/i.test(url)) {
    return {
      label: pickLang(lang, { es: 'Sat / Web', ca: 'Sat / Web', en: 'Sat / Web' }),
      badgeClass: 'bg-zinc-800/60 border-zinc-700/60 text-zinc-300',
    };
  }
  return {
    label: `${pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed' })} #${idx + 1}`,
    badgeClass: 'bg-white/[0.06] border-white/10 text-zinc-300',
  };
}

export const LiveSignalSwitcher: React.FC<LiveSignalSwitcherProps> = ({
  lang,
  tracks,
  activeTrackIndex,
  mediaTitle,
  mediaSubtitle,
  visualStatusByUrl,
  onSelectTrack,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [langFilter, setLangFilter] = useState<string>('ALL');
  useEffect(() => { setLangFilter('ALL'); setDrawerOpen(false); }, [mediaTitle]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(drawerOpen, () => setDrawerOpen(false), drawerRef);

  useBackInterceptor(drawerOpen, 'player-live-signals', () => setDrawerOpen(false), { priority: 28 });

  useEffect(() => {
    if (!drawerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const inTrigger = containerRef.current?.contains(target);
      const inDrawer = drawerRef.current?.contains(target);
      if (!inTrigger && !inDrawer) {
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
    return tracks
      .map((tr, idx) => {
        const langCode = resolveTrackLang(tr, { title: mediaTitle, subtitle: mediaSubtitle });
        const qualityScore = parseTrackQualityScore(tr.quality, tr.label);
        const resLabel = getResolutionBadge(tr);
        const displayTitle = formatSignalDisplayTitle(tr, idx, lang);
        const visualEntry = lookupVisualStatus(tr.sourceUrl, visualStatusByUrl);
        const healthBadge = getSignalHealthBadge(tr, idx, resLabel, lang, visualEntry?.status);
        return { tr, idx, langCode, qualityScore, resLabel, displayTitle, visualEntry, healthBadge };
      })
      .filter(({tr}) => !isRetiredMovistarLaLigaOctopusSignal(tr))
      .sort((a, b) => {
        const aIsTrap = a.visualEntry?.status === 'promo_trap' ? 1 : 0;
        const bIsTrap = b.visualEntry?.status === 'promo_trap' ? 1 : 0;
        if (aIsTrap !== bIsTrap) return aIsTrap - bIsTrap;
        if (a.idx === activeTrackIndex) return -1;
        if (b.idx === activeTrackIndex) return 1;
        const visRank = (s?: string) =>
          s === 'live_match'
            ? 4
            : s === 'live_broadcast_other'
              ? 3
              : s === 'slate_waiting'
                ? 1
                : s === 'promo_trap'
                  ? 0
                  : 2;
        const vrDiff = visRank(b.visualEntry?.status) - visRank(a.visualEntry?.status);
        if (vrDiff !== 0) return vrDiff;
        const rank = { available: 0, degraded: 1, unchecked: 2, unavailable: 3 };
        const healthDiff = rank[getFeedHealth(a.tr)] - rank[getFeedHealth(b.tr)];
        if (healthDiff) return healthDiff;
        const aEs = a.langCode === 'ES' ? 1 : 0;
        const bEs = b.langCode === 'ES' ? 1 : 0;
        if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
        return bEs - aEs || a.idx - b.idx;
      });
  }, [tracks, activeTrackIndex, mediaTitle, mediaSubtitle, lang, visualStatusByUrl]);

  const availableLangs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of enriched) {
      counts.set(item.langCode, (counts.get(item.langCode) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({ code, count }));
  }, [enriched]);

  const filteredSignals = useMemo(() => {
    if (langFilter === 'ALL' || !enriched.some(item => item.langCode === langFilter)) return enriched;
    return enriched.filter((item) => item.langCode === langFilter);
  }, [enriched, langFilter]);

  const activeEntry = useMemo(
    () => enriched.find((e) => e.idx === activeTrackIndex) || enriched[0],
    [enriched, activeTrackIndex]
  );

  if (enriched.length === 0 || !activeEntry) return null;

  const activeLangInfo =
    LANGUAGE_LABELS[activeEntry.langCode as UnifiedLanguageCode] || LANGUAGE_LABELS.OTHER;

  return (
    <div ref={containerRef} className="relative flex items-center min-w-0 max-w-full">
      <button
        type="button"
        title={activeEntry.displayTitle}
        onClick={() => {
          triggerHaptic('light');
          setDrawerOpen((prev) => !prev);
        }}
        aria-expanded={drawerOpen}
        aria-haspopup="dialog"
        className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 min-w-0 max-w-full cursor-pointer active:scale-95 transition-all ${
          drawerOpen
            ? 'bg-[#9146FF] border-[#A78BFA]/70 text-white shadow-[0_4px_14px_rgba(145,70,255,0.4)]'
            : 'bg-[#0D0D12] hover:bg-[#14141C] border-white/[0.12] text-white'
        }`}
      >
        <FlagBadgeSvg code={activeLangInfo.flag} className="w-3.5 h-2.5 shrink-0" />
        <span className="truncate">
          {pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed' })} {activeEntry.idx + 1}
        </span>
        <span
          className={`font-mono text-[10px] tabular-nums shrink-0 ${
            activeEntry.resLabel === '4K'
              ? 'text-amber-300'
              : drawerOpen
              ? 'text-white/90'
              : 'text-[#A78BFA]'
          }`}
        >
          {activeEntry.resLabel}
        </span>
        {activeEntry.visualEntry?.status === 'live_match' && (
          <span className="hidden sm:inline text-[10px] font-bold text-emerald-400 shrink-0">
            · {pickLang(lang, { es: 'En partido', ca: 'En partit', en: 'In match' })}
          </span>
        )}
        {activeEntry.visualEntry?.status === 'slate_waiting' && (
          <span className="text-[10px] font-bold text-amber-300 shrink-0">
            · {pickLang(lang, { es: 'En espera', ca: 'En espera', en: 'Waiting' })}
          </span>
        )}
        {activeEntry.visualEntry?.status === 'promo_trap' && (
          <span className="text-[10px] font-bold text-rose-400 shrink-0">
            · {pickLang(lang, { es: 'Publi 1001', ca: 'Publi 1001', en: 'Promo 1001' })}
          </span>
        )}
        {enriched.length > 1 && (
          <span className="font-mono text-[10px] text-zinc-400 tabular-nums shrink-0">
            ({enriched.length})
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
              aria-label={pickLang(lang, {
                es: 'Señales encontradas',
                ca: 'Senyals trobats',
                en: 'Discovered live feeds',
              })}
              className="rtv-source-sheet rtv-live-source-sheet fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[440px] max-h-[78dvh] flex flex-col rounded-2xl bg-[#0D0F17]/98 backdrop-blur-2xl border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden z-[10050] animate-fade-in"
            >
              <div className="rtv-source-heading px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Radio className="w-4 h-4 text-[#EB0400] shrink-0" />
                  <span className="text-xs font-extrabold tracking-wide text-white truncate">
                    {pickLang(lang, {
                      es: `Señales en directo (${enriched.length})`,
                      ca: `Senyals en directe (${enriched.length})`,
                      en: `Live signals (${enriched.length})`,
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

              {availableLangs.length > 1 && (
                <div className="rtv-source-filters px-3 py-2 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto shrink-0">
                  <button
                    type="button"
                    aria-pressed={langFilter === 'ALL'}
                    onClick={() => setLangFilter('ALL')}
                    className={`min-h-11 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      langFilter === 'ALL'
                        ? 'bg-[#9146FF] text-white'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                    }`}
                  >
                    {pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })} · {enriched.length}
                  </button>
                  {availableLangs.map(({ code, count }) => {
                    const info =
                      LANGUAGE_LABELS[code as keyof typeof LANGUAGE_LABELS] || LANGUAGE_LABELS.ES;
                    const active = langFilter === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setLangFilter(code)}
                        className={`min-h-11 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#9146FF] text-white'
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

              <div className="px-3 py-2 text-xs text-zinc-300 border-b border-white/10" aria-live="polite">
                {pickLang(lang, { es: 'Mostrando', ca: 'Mostrant', en: 'Showing' })} {filteredSignals.length} / {enriched.length} · {pickLang(lang, { es: 'No todas comprobadas', ca: 'No totes comprovades', en: 'Not all verified' })}
              </div>
              <div className="rtv-source-list flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
                {filteredSignals.map(({ tr, idx, langCode, resLabel, displayTitle, visualEntry }) => {
                  const active = idx === activeTrackIndex;
                  const info = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.ES;
                  const healthBadge = getSignalHealthBadge(tr, idx, resLabel, lang, visualEntry?.status);
                  return (
                    <button
                      key={`${tr.id || 'sig'}-${idx}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        triggerHaptic('medium');
                        onSelectTrack(idx, 0);
                        setDrawerOpen(false);
                      }}
                      className={`w-full min-h-12 px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2.5 cursor-pointer transition-all border ${
                        active
                          ? 'bg-[#9146FF]/25 border-[#A78BFA] text-white'
                          : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.06] text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FlagBadgeSvg code={info.flag} className="w-4 h-3 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold leading-snug text-white break-words">
                              {displayTitle}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-semibold border ${healthBadge.badgeClass}`}
                            >
                              {healthBadge.label}
                            </span>
                            <SourceHealthLabel track={tr} lang={lang}/>
                          </div>
                          <div className="text-[11px] text-zinc-400 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                            <span>{info.short}</span>
                            <span aria-hidden="true">·</span>
                            <span className={resLabel === '4K' ? 'text-amber-300 font-bold' : ''}>
                              {resLabel === '4K' && <Sparkles className="w-3 h-3 inline mr-0.5" />}
                              {resLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed' })} #{idx + 1}
                            </span>
                            {visualEntry?.status === 'live_match' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-400 font-sans font-semibold">
                                  {pickLang(lang, { es: 'En partido', ca: 'En partit', en: 'Live match' })}
                                </span>
                              </>
                            )}
                            {visualEntry?.status === 'slate_waiting' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300 font-sans font-semibold">
                                  {pickLang(lang, { es: 'Cartel en espera', ca: 'En espera', en: 'Waiting slate' })}
                                </span>
                              </>
                            )}
                            {visualEntry?.status === 'promo_trap' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-rose-400 font-sans font-semibold">
                                  {pickLang(lang, {
                                    es: 'Señal promocional (1001)',
                                    ca: 'Senyal promocional (1001)',
                                    en: 'Promo trap (1001)',
                                  })}
                                </span>
                              </>
                            )}
                            {visualEntry?.status === 'live_broadcast_other' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-sky-300 font-sans font-semibold">
                                  {pickLang(lang, { es: 'Previa / estudio', ca: 'Prèvia', en: 'Pre-show' })}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 text-[#A78BFA] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
