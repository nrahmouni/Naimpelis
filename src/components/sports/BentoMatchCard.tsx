import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { MotionScore } from '../../design-system/primitives/MotionScore';

export type BentoMatchPhase = 'live' | 'upcoming' | 'finished';

export interface BentoMatchCardProps {
  /** Unique accessible label for the main card tap target. */
  ariaLabel: string;
  phase: BentoMatchPhase;
  /** Short competition or league label shown in the centered top pill. */
  competitionLabel?: string;
  /** Optional competition or country crest shown next to the sport icon in the top pill. */
  competitionLogoUrl?: string;
  /** Optional sport badge icon override inside the top pill. */
  sportIcon?: React.ReactNode;
  homeName: string;
  homeShort?: string;
  homeLogoUrl?: string;
  awayName: string;
  awayShort?: string;
  awayLogoUrl?: string;
  homeScore?: string | number | null;
  awayScore?: string | number | null;
  /** Local kickoff time (e.g. "21:00") for upcoming fixtures. */
  kickoffTimeLabel?: string;
  /** Secondary status text under the score/time (e.g. "Hoy", "Final", "67'", "22 dic"). */
  subStatusLabel: string;
  /** Show subtle loading state while fetching live score updates. */
  isScoreStale?: boolean;
  /** Hide score for anti-spoiler mode. */
  masked?: boolean;
  /** Text shown inside the masked score pill (e.g. "Mostrar"). */
  maskedLabel?: string;
  /** True when one of this match's signals is actively playing. */
  isPlaying?: boolean;
  /** Subtle ambient wash from home/away crests (matches RiffanTV obsidian aesthetic). */
  showAmbientCrests?: boolean;
  /** Optional quiet corner control (e.g. favorite star button). */
  cornerAction?: React.ReactNode;
  /** Optional compact footer slot (e.g. Watch button, Feeds count, Multi-view button). */
  footerSlot?: React.ReactNode;
  onCardClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onCardMouseEnter?: () => void;
  onCardMouseLeave?: () => void;
  onCardFocus?: () => void;
  onCardBlur?: () => void;
  onCardTouchStart?: () => void;
  className?: string;
}

function hashTeamName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getTeamMonogram(name: string, shortCode?: string): string {
  const cleanShort = String(shortCode || '').trim();
  if (cleanShort.length >= 2 && cleanShort.length <= 3) {
    return cleanShort.toUpperCase();
  }
  const words = String(name || '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(fc|cf|cd|sc|ac|rcd|ud|sd|ca|cb|club|atk)$/i.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return String(words[0] || name || '?').slice(0, 2).toUpperCase();
}

const FALLBACK_SHIELD_CLASSES = [
  'bg-[linear-gradient(160deg,rgba(59,130,246,0.28),rgba(15,23,42,0.92))] border-sky-400/25 text-sky-100',
  'bg-[linear-gradient(160deg,rgba(244,63,94,0.28),rgba(24,16,24,0.92))] border-rose-400/25 text-rose-100',
  'bg-[linear-gradient(160deg,rgba(16,185,129,0.26),rgba(12,24,22,0.92))] border-emerald-400/25 text-emerald-100',
  'bg-[linear-gradient(160deg,rgba(245,158,11,0.26),rgba(24,20,12,0.92))] border-amber-400/25 text-amber-100',
  'bg-[linear-gradient(160deg,rgba(139,92,246,0.28),rgba(18,16,32,0.92))] border-violet-400/25 text-violet-100',
  'bg-[linear-gradient(160deg,rgba(6,182,212,0.26),rgba(12,22,28,0.92))] border-cyan-400/25 text-cyan-100',
];

interface ResilientImgState {
  stage: 'direct' | 'proxy' | 'failed';
  effectiveSrc: string;
}

function useResilientImageUrl(rawUrl?: string): {
  state: ResilientImgState;
  handleError: () => void;
} {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');

  useEffect(() => {
    setStage('direct');
  }, [rawUrl]);

  const clean = String(rawUrl || '').trim();
  const canProxy = /^https?:\/\//i.test(clean) && !clean.startsWith('/api/img-proxy');
  const effectiveSrc =
    !clean || stage === 'failed'
      ? ''
      : stage === 'proxy' && canProxy
      ? `/api/img-proxy?url=${encodeURIComponent(clean)}`
      : clean;

  const handleError = () => {
    if (stage === 'direct' && canProxy) {
      setStage('proxy');
    } else {
      setStage('failed');
    }
  };

  return { state: { stage, effectiveSrc }, handleError };
}

interface BentoCrestProps {
  logoUrl?: string;
  name: string;
  shortCode?: string;
}

const BentoCrest: React.FC<BentoCrestProps> = React.memo(({ logoUrl, name, shortCode }) => {
  const { state, handleError } = useResilientImageUrl(logoUrl);

  if (!state.effectiveSrc) {
    const paletteClass =
      FALLBACK_SHIELD_CLASSES[hashTeamName(name) % FALLBACK_SHIELD_CLASSES.length];
    return (
      <span
        aria-hidden="true"
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border text-[11px] font-display font-extrabold flex items-center justify-center shrink-0 tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_4px_12px_rgba(0,0,0,0.35)] ${paletteClass}`}
      >
        {getTeamMonogram(name, shortCode)}
      </span>
    );
  }

  return (
    <img
      src={state.effectiveSrc}
      alt={name}
      width={44}
      height={44}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0 || e.currentTarget.naturalHeight === 0) {
          handleError();
        }
      }}
      onError={handleError}
      className="w-10 h-10 sm:w-11 sm:h-11 object-contain shrink-0 drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]"
    />
  );
});
BentoCrest.displayName = 'BentoCrest';

function parseScoreNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '' || val === '-' || val === '–') {
    return null;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function getWinnerSide(
  home: number | null,
  away: number | null,
  phase: BentoMatchPhase
): 'home' | 'away' | 'draw' | null {
  if (phase !== 'finished' || home === null || away === null) return null;
  if (home > away) return 'home';
  if (away > home) return 'away';
  return 'draw';
}

function shortenCompetitionLabel(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 24) return clean;
  const parts = clean.split('·').map((p) => p.trim()).filter(Boolean);
  const candidate = parts.length > 1 ? parts[parts.length - 1] : clean;
  return candidate.length > 24 ? `${candidate.slice(0, 23).trim()}…` : candidate;
}

/**
 * Compact Sofascore-inspired bento match card tuned to RiffanTV's obsidian palette.
 * Shared across Sports (FootballMatchboard) and RBTV+ so both grids speak one visual language.
 */
export const BentoMatchCard: React.FC<BentoMatchCardProps> = ({
  ariaLabel,
  phase,
  competitionLabel,
  competitionLogoUrl,
  sportIcon,
  homeName,
  homeShort,
  homeLogoUrl,
  awayName,
  awayShort,
  awayLogoUrl,
  homeScore,
  awayScore,
  kickoffTimeLabel,
  subStatusLabel,
  isScoreStale = false,
  masked = false,
  maskedLabel,
  isPlaying = false,
  showAmbientCrests = true,
  cornerAction,
  footerSlot,
  onCardClick,
  onCardMouseEnter,
  onCardMouseLeave,
  onCardFocus,
  onCardBlur,
  onCardTouchStart,
  className = '',
}) => {
  const compLogo = useResilientImageUrl(competitionLogoUrl);
  const homeNum = parseScoreNum(homeScore);
  const awayNum = parseScoreNum(awayScore);
  const hasScore = phase !== 'upcoming' && homeNum !== null && awayNum !== null;
  const winner = getWinnerSide(homeNum, awayNum, phase);
  const shortComp = shortenCompetitionLabel(competitionLabel);

  const homeScoreClass = winner === 'away' ? 'text-zinc-500' : 'text-white';
  const awayScoreClass = winner === 'home' ? 'text-zinc-500' : 'text-white';

  return (
    <article
      data-playing={isPlaying ? 'true' : 'false'}
      data-phase={phase}
      onMouseEnter={onCardMouseEnter}
      onMouseLeave={onCardMouseLeave}
      onTouchStart={onCardTouchStart}
      className={`rtv-bento-match cv-row-auto group relative overflow-hidden rounded-[20px] border flex flex-col justify-between transition-[transform,border-color,background-color] duration-150 ${
        isPlaying
          ? 'bg-[#171822] border-white/28'
          : 'bg-[linear-gradient(180deg,#15161D_0%,#0E0F14_100%)] border-white/[0.065] hover:border-white/[0.18]'
      } ${className}`}
    >
      {/* Ultra-subtle crest ambient wash matching RiffanTV obsidian aesthetic */}
      {showAmbientCrests && (homeLogoUrl || awayLogoUrl) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.09]"
        >
          {homeLogoUrl && (
            <img
              src={homeLogoUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="absolute -left-5 top-1/2 -translate-y-1/2 w-24 h-24 object-contain blur-2xl saturate-150"
            />
          )}
          {awayLogoUrl && (
            <img
              src={awayLogoUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="absolute -right-5 top-1/2 -translate-y-1/2 w-24 h-24 object-contain blur-2xl saturate-150"
            />
          )}
        </div>
      )}

      {/* Subtle semantic top edge highlight only on live matches */}
      {phase === 'live' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#E50914]/65 to-transparent"
        />
      )}

      {/* Optional top-right quiet action (favorite star) */}
      {cornerAction && (
        <div className="absolute top-1.5 right-1.5 z-20">{cornerAction}</div>
      )}

      {/* Main interactive body: top league pill + crests + bold tabular score/time */}
      <button
        type="button"
        data-tv-focusable="true"
        aria-label={ariaLabel}
        onClick={onCardClick}
        onFocus={onCardFocus}
        onBlur={onCardBlur}
        className="relative z-10 w-full flex-1 px-2.5 pt-3 pb-2.5 sm:px-3.5 sm:pt-3.5 sm:pb-3 flex flex-col items-center gap-2.5 text-center cursor-pointer active:scale-[0.985] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white rounded-t-[20px]"
      >
        {/* Top centered league/sport pill */}
        <div
          className={`${
            cornerAction ? 'max-w-[calc(100%-2.75rem)]' : 'max-w-[calc(100%-0.25rem)]'
          } inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.055] border border-white/[0.06]`}
        >
          {compLogo.state.effectiveSrc ? (
            <img
              src={compLogo.state.effectiveSrc}
              alt=""
              width={14}
              height={14}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={compLogo.handleError}
              className="w-3.5 h-3.5 object-contain shrink-0 rounded-[2px]"
            />
          ) : (
            <span className="text-zinc-400 shrink-0 inline-flex items-center">
              {sportIcon ?? <Trophy className="w-3 h-3 text-zinc-400" aria-hidden="true" />}
            </span>
          )}
          {shortComp && (
            <span className="text-[10px] sm:text-[11px] font-semibold text-zinc-300 truncate leading-none">
              {shortComp}
            </span>
          )}
        </div>

        {/* 3-column horizontal matchup row: Home Crest | Score / Kickoff | Away Crest */}
        <div className="w-full grid grid-cols-[minmax(44px,1fr)_auto_minmax(44px,1fr)] items-start gap-1.5 sm:gap-2.5">
          <div className="flex flex-col items-center gap-1.5 min-w-0">
            <BentoCrest logoUrl={homeLogoUrl} name={homeName} shortCode={homeShort} />
            <span className="text-[11px] font-medium text-zinc-300 line-clamp-2 min-h-[2.36em] leading-[1.18] max-w-full break-words">
              {homeName}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center min-w-[50px] sm:min-w-[66px] pt-2.5 px-0.5">
            {masked ? (
              <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-[11px] font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                {maskedLabel || '– –'}
              </span>
            ) : isScoreStale && phase === 'live' ? (
              <span className="font-display text-lg sm:text-xl font-bold text-zinc-500 animate-pulse tabular-nums">
                · – ·
              </span>
            ) : hasScore ? (
              <div className="font-display text-[19px] sm:text-[22px] font-extrabold tabular-nums tracking-tight leading-none inline-flex items-center gap-1 whitespace-nowrap">
                <MotionScore value={String(homeNum)} className={homeScoreClass} />
                <span className="text-zinc-600 text-sm font-semibold">-</span>
                <MotionScore value={String(awayNum)} className={awayScoreClass} />
              </div>
            ) : (
              <span className="font-display text-lg sm:text-xl font-bold tabular-nums tracking-tight leading-none text-white whitespace-nowrap">
                {kickoffTimeLabel || 'VS'}
              </span>
            )}

            <span
              className={`mt-1.5 inline-flex items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium leading-none truncate max-w-[88px] ${
                phase === 'live' ? 'text-[#FF5A65] font-semibold' : 'text-zinc-400'
              }`}
            >
              {phase === 'live' && (
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[#E50914] shrink-0"
                />
              )}
              <span className="truncate tabular-nums">{subStatusLabel}</span>
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5 min-w-0">
            <BentoCrest logoUrl={awayLogoUrl} name={awayName} shortCode={awayShort} />
            <span className="text-[11px] font-medium text-zinc-300 line-clamp-2 min-h-[2.36em] leading-[1.18] max-w-full break-words">
              {awayName}
            </span>
          </div>
        </div>
      </button>

      {/* Optional compact footer strip (Watch / Multi-view / Signals count) */}
      {footerSlot && (
        <div className="relative z-10 px-2.5 pb-2.5 pt-2 sm:px-3 sm:pb-3 border-t border-white/[0.055] flex items-center justify-between gap-1.5">
          {footerSlot}
        </div>
      )}
    </article>
  );
};
