import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, Play, Radio, Shield } from 'lucide-react';
import type { AppLanguage, SportsMatch } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  getBarcaMadridBannerDisplayMeta,
  getPreferredBarcaMadridChannelIndex,
} from './barcaMadridHomeHelper';

interface BarcaMadridDirectBannerProps {
  lang: AppLanguage;
  matches: SportsMatch[];
  nowMs: number;
  loadingItemId?: string | null;
  onPlayMatch: (match: SportsMatch, channelIndex?: number) => void;
}

const CrestBadge: React.FC<{ src?: string; shortCode: string; alt: string }> = ({
  src,
  shortCode,
  alt,
}) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/[0.08] border border-white/[0.14] flex items-center justify-center text-[11px] sm:text-xs font-bold text-white shrink-0"
      >
        {shortCode.slice(0, 3) || <Shield className="w-4 h-4 text-zinc-400" />}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="eager"
      onError={() => setFailed(true)}
      className="w-8 h-8 sm:w-10 sm:h-10 object-contain shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
    />
  );
};

export const BarcaMadridDirectBanner: React.FC<BarcaMadridDirectBannerProps> = ({
  lang,
  matches,
  nowMs,
  loadingItemId,
  onPlayMatch,
}) => {
  if (!matches || matches.length === 0) return null;

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Partido destacado listo para ver',
        ca: 'Partit destacat llest per veure',
        en: 'Featured match ready to watch',
      })}
      className="space-y-2.5"
    >
      {matches.map((match) => {
        const meta = match.matchMeta;
        if (!meta) return null;
        const display = getBarcaMadridBannerDisplayMeta(match, nowMs, lang);
        const preferredIdx = getPreferredBarcaMadridChannelIndex(match, lang);
        const isStarting = Boolean(loadingItemId && loadingItemId.startsWith(`${match.id}-`));
        const ctaText = isStarting
          ? pickLang(lang, {
              es: 'Abriendo...',
              ca: 'Obrint...',
              en: 'Opening...',
              rif: 'Yettarezem...',
            })
          : pickLang(lang, {
              es: 'Ver ahora',
              ca: 'Veure ara',
              en: 'Watch now',
              zh: '立即观看',
              rif: 'Xzar lexxu',
            });
        const tapHintText = pickLang(lang, {
          es: 'Toca para reproducir directo en Riffan',
          ca: 'Toca per reproduir en directe a Riffan',
          en: 'Tap to play live on Riffan',
          rif: 'Ttek i ad txzared direkt di Riffan',
        });

        return (
          <motion.button
            key={match.id}
            type="button"
            data-tv-focusable="true"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            whileTap={{ scale: 0.985 }}
            disabled={isStarting}
            onClick={() => {
              triggerHaptic('medium');
              onPlayMatch(match, preferredIdx);
            }}
            className="w-full text-left rounded-lg bg-gradient-to-r from-white/[0.06] via-white/[0.035] to-white/[0.025] hover:from-white/[0.09] hover:to-white/[0.045] border border-white/[0.1] hover:border-white/[0.22] p-3.5 sm:p-4 shadow-[0_14px_36px_rgba(0,0,0,0.45)] cursor-pointer transition-all group tv-focus-ring"
          >
            {/* Top status + broadcaster bar */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    display.isLiveNow
                      ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
                      : 'bg-emerald-400 shadow-[0_0_8px_#34D399]'
                  }`}
                />
                <span
                  className={`text-[11px] font-bold tracking-wide truncate ${
                    display.isLiveNow ? 'text-rose-400' : 'text-emerald-300'
                  }`}
                >
                  {display.statusHeadline}
                </span>
              </div>

              <span className="text-[11px] font-semibold text-zinc-300 truncate shrink-0 max-w-[48%] flex items-center gap-1.5">
                <Radio className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="truncate">{display.channelLabel}</span>
              </span>
            </div>

            {/* Teams + Score (full width on mobile so names never collapse) + Direct Play CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4 min-w-0 w-full sm:flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <CrestBadge
                    src={meta.homeLogo}
                    shortCode={meta.homeShort || meta.homeTeam}
                    alt={meta.homeTeam}
                  />
                  <span className="font-display font-bold text-sm sm:text-base text-white leading-tight line-clamp-2">
                    {meta.homeTeam}
                  </span>
                </div>

                <div className="shrink-0 px-2.5 py-1 rounded-xl bg-black/50 border border-white/[0.08] text-center min-w-[54px]">
                  {display.isLiveNow && display.hasScore ? (
                    <span className="font-display font-extrabold text-sm sm:text-base text-white tabular-nums">
                      {display.homeScore} - {display.awayScore}
                    </span>
                  ) : (
                    <span className="font-display font-bold text-xs text-zinc-300 tabular-nums">
                      {display.kickoffTimeLabel || 'VS'}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 min-w-0">
                  <span className="font-display font-bold text-sm sm:text-base text-white leading-tight line-clamp-2 text-right">
                    {meta.awayTeam}
                  </span>
                  <CrestBadge
                    src={meta.awayLogo}
                    shortCode={meta.awayShort || meta.awayTeam}
                    alt={meta.awayTeam}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2.5 pt-2.5 border-t border-white/[0.06] sm:pt-0 sm:border-t-0 sm:shrink-0">
                <span className="text-[11px] text-zinc-400 truncate sm:hidden">
                  {display.competitionLabel}
                </span>

                <span className="shrink-0 min-h-9 sm:min-h-10 px-4 rounded-full rtv-cta-primary font-display font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-all whitespace-nowrap">
                  {isStarting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span>{ctaText}</span>
                </span>
              </div>
            </div>

            <p className="hidden sm:block mt-2 text-[11px] text-zinc-400 truncate">
              {display.competitionLabel} · {tapHintText}
            </p>
          </motion.button>
        );
      })}
    </section>
  );
};
