/**
 * @module LiveSignalSwitcher
 * @description Scalable live-stream selector for PlayerBottomControlStrip.
 * Displays top quick-switch signals inline and opens a filterable, quality-sorted
 * drawer listing ALL N available live feeds by language and resolution without truncation.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Radio, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import type { AppLanguage, StreamTrack } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { FlagBadgeSvg, LANGUAGE_LABELS, type UnifiedLanguageCode } from '../ui/LanguageBadge';
import { parseTrackQualityScore, resolveTrackLang } from './trackLabelUtils';

interface LiveSignalSwitcherProps {
  lang: AppLanguage;
  tracks: StreamTrack[];
  activeTrackIndex: number;
  mediaTitle?: string;
  mediaSubtitle?: string;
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

export const LiveSignalSwitcher: React.FC<LiveSignalSwitcherProps> = ({
  lang,
  tracks,
  activeTrackIndex,
  mediaTitle,
  mediaSubtitle,
  onSelectTrack,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [langFilter, setLangFilter] = useState<string>('ALL');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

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
        return { tr, idx, langCode, qualityScore, resLabel, displayTitle };
      })
      .sort((a, b) => {
        if (a.idx === activeTrackIndex) return -1;
        if (b.idx === activeTrackIndex) return 1;
        const aEs = a.langCode === 'ES' ? 1 : 0;
        const bEs = b.langCode === 'ES' ? 1 : 0;
        if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
        return bEs - aEs || a.idx - b.idx;
      });
  }, [tracks, activeTrackIndex, mediaTitle, mediaSubtitle, lang]);

  const availableLangs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of enriched) {
      counts.set(item.langCode, (counts.get(item.langCode) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({ code, count }));
  }, [enriched]);

  const filteredSignals = useMemo(() => {
    if (langFilter === 'ALL') return enriched;
    return enriched.filter((item) => item.langCode === langFilter);
  }, [enriched, langFilter]);

  const quickSlots = useMemo(() => {
    const activeEntry = enriched.find((e) => e.idx === activeTrackIndex) || enriched[0];
    const altEntry = enriched.find((e) => e.idx !== activeEntry?.idx);
    return altEntry ? [activeEntry, altEntry] : activeEntry ? [activeEntry] : [];
  }, [enriched, activeTrackIndex]);

  if (tracks.length === 0) return null;

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5 min-w-0 max-w-full">
      <div className="flex items-center gap-1 bg-white/[0.05] p-0.5 rounded-full border border-white/[0.08] max-w-full">
        {quickSlots.map(({ tr, idx, resLabel, langCode }, slotIdx) => {
          const isActive = idx === activeTrackIndex;
          const langInfo =
            LANGUAGE_LABELS[langCode as UnifiedLanguageCode] || LANGUAGE_LABELS.OTHER;
          return (
            <button
              key={`${tr.id || 'live'}-${idx}`}
              type="button"
              title={formatSignalDisplayTitle(tr, idx, lang)}
              onClick={() => {
                triggerHaptic('light');
                onSelectTrack(idx, 0);
              }}
              className={`min-h-8 px-2 sm:px-3 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer active:scale-95 transition-all ${
                slotIdx > 0 && tracks.length > 2 ? 'hidden sm:inline-flex' : 'inline-flex'
              } items-center gap-1.5 ${
                isActive
                  ? 'bg-white/[0.15] text-white'
                  : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <FlagBadgeSvg code={langInfo.flag} className="w-3.5 h-2.5 shrink-0" />
              <span>
                {pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed' })} {idx + 1}
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  resLabel === '4K'
                    ? 'text-amber-300'
                    : isActive
                    ? 'text-zinc-200'
                    : 'text-zinc-400'
                }`}
              >
                {resLabel}
              </span>
            </button>
          );
        })}

        {tracks.length > 2 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setDrawerOpen((prev) => !prev);
            }}
            aria-expanded={drawerOpen}
            aria-haspopup="dialog"
            className={`min-h-8 px-2.5 sm:px-3 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap cursor-pointer active:scale-95 transition-all inline-flex items-center gap-1 ${
              drawerOpen
                ? 'bg-white/[0.16] text-white'
                : 'text-zinc-300 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span className="tabular-nums sm:hidden">{tracks.length}</span>
            <span className="tabular-nums hidden sm:inline">
              {pickLang(lang, {
                es: `Alternativas (${tracks.length})`,
                ca: `Alternatives (${tracks.length})`,
                en: `Feeds (${tracks.length})`,
              })}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${drawerOpen ? 'rotate-180' : ''}`}
            />
          </button>
        )}
      </div>

      <span className="font-mono text-[11px] font-semibold text-zinc-400 tabular-nums px-1 whitespace-nowrap shrink-0">
        <span className="hidden sm:inline">
          {pickLang(lang, { es: 'Fuente', ca: 'Font', en: 'Source' })}{' '}
        </span>
        {Math.min(tracks.length, Math.max(1, activeTrackIndex + 1))}/{tracks.length}
      </span>

      {drawerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              aria-hidden="true"
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-[10049] bg-black/65"
            />
            <div
              ref={drawerRef}
              role="dialog"
              aria-label={pickLang(lang, {
                es: 'Todas las señales disponibles',
                ca: 'Tots els senyals disponibles',
                en: 'All available live feeds',
              })}
              className="fixed inset-x-3 bottom-4 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 mx-auto max-w-md sm:w-[440px] max-h-[78dvh] flex flex-col rounded-xl bg-[var(--bg-surface)]/95 border border-white/[0.12] shadow-[0_28px_72px_rgba(0,0,0,0.92)] overflow-hidden z-[10050] animate-fade-in"
            >
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-rose-500 shrink-0" />
              <span className="text-xs font-bold tracking-wide text-white truncate">
                {pickLang(lang, {
                  es: `Señales en directo (${tracks.length})`,
                  ca: `Senyals en directe (${tracks.length})`,
                  en: `Live signals (${tracks.length})`,
                })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
              className="min-w-8 min-h-8 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {availableLangs.length > 1 && (
            <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <button
                type="button"
                onClick={() => setLangFilter('ALL')}
                className={`min-h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  langFilter === 'ALL'
                    ? 'rtv-cta-primary'
                    : 'bg-white/[0.06] text-zinc-300 hover:bg-white/10'
                }`}
              >
                {pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' })} · {tracks.length}
              </button>
              {availableLangs.map(({ code, count }) => {
                const info = LANGUAGE_LABELS[code as keyof typeof LANGUAGE_LABELS] || LANGUAGE_LABELS.ES;
                const active = langFilter === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLangFilter(code)}
                    className={`min-h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'rtv-cta-primary'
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

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredSignals.map(({ tr, idx, langCode, resLabel, displayTitle }) => {
              const active = idx === activeTrackIndex;
              const info = LANGUAGE_LABELS[langCode] || LANGUAGE_LABELS.ES;
              return (
                <button
                  key={`${tr.id || 'sig'}-${idx}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    onSelectTrack(idx, 0);
                    setDrawerOpen(false);
                  }}
                  className={`w-full min-h-12 px-3.5 py-2.5 rounded-lg text-left flex items-center justify-between gap-2.5 cursor-pointer transition-all border ${
                    active
                      ? 'bg-white/[0.11] border-white/30 text-white'
                      : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.06] text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FlagBadgeSvg code={info.flag} className="w-4 h-3 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-snug text-white break-words">
                        {displayTitle}
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono tabular-nums flex items-center gap-1.5">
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
                      </div>
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 text-white shrink-0" />}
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
