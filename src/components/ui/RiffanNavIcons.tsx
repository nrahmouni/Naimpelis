import React from 'react';
import { RiffanMarkSvg } from '../NaimBrandLogo';

export interface RiffanNavIconProps extends React.SVGProps<SVGSVGElement> {
  filled?: boolean;
}

const baseProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Architectural roof with subtle angled broadcast keystone */
export const RiffanHomeIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <path
      d="M3.5 10.5L12 3.75L20.5 10.5V19.25C20.5 20.08 19.83 20.75 19 20.75H5C4.17 20.75 3.5 20.08 3.5 19.25V10.5Z"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.16 : 0}
    />
    <path d="M9.5 20.75V14.5C9.5 13.95 9.95 13.5 10.5 13.5H13.5C14.05 13.5 14.5 13.95 14.5 14.5V20.75" />
  </svg>
);

/** Widescreen cinema frame with angled sprocket ribbons */
export const RiffanCinemaIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <rect
      x="2.75"
      y="4.5"
      width="18.5"
      height="15"
      rx="3"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.16 : 0}
    />
    <path d="M7.25 4.5V19.5M16.75 4.5V19.5" />
    <path d="M2.75 9.5H7.25M16.75 9.5H21.25M2.75 14.5H7.25M16.75 14.5H21.25" />
    <path d="M10.75 10.25L14 12L10.75 13.75V10.25Z" fill="currentColor" stroke="none" />
  </svg>
);

/** Precision broadcast screen with twin telemetry arc */
export const RiffanTvIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <rect
      x="2.75"
      y="6.25"
      width="18.5"
      height="12.5"
      rx="2.75"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.16 : 0}
    />
    <path d="M8.5 3.25L12 6.25L15.5 3.25" />
    <path d="M8.5 21H15.5" />
    <path d="M10.25 10.25L14.5 12.5L10.25 14.75V10.25Z" fill="currentColor" stroke="none" />
  </svg>
);

/** Championship shield-cup silhouette for live sports */
export const RiffanSportsIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <path
      d="M7 4.25H17V10.5C17 13.4 14.76 15.75 12 15.75C9.24 15.75 7 13.4 7 10.5V4.25Z"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.18 : 0}
    />
    <path d="M7 6.5H4.25V8.75C4.25 10.55 5.45 12 7 12.25" />
    <path d="M17 6.5H19.75V8.75C19.75 10.55 18.55 12 17 12.25" />
    <path d="M12 15.75V19.75M8.5 19.75H15.5" />
  </svg>
);

/** Ribbon acoustic equalizer wave for Riffan Music */
export const RiffanMusicIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <path d="M9 17.5V6.25L19.5 4.25V15.5" />
    <path d="M9 10.25L19.5 8.25" />
    <circle
      cx="6.5"
      cy="17.5"
      r="2.5"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.24 : 0}
    />
    <circle
      cx="17"
      cy="15.5"
      r="2.5"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.24 : 0}
    />
  </svg>
);

/** Sculpted ergonomic controller for Riffan Games */
export const RiffanGamesIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <path
      d="M6.25 7.25H17.75C19.68 7.25 21.25 8.82 21.25 10.75L20.5 15.75C20.22 17.4 18.78 18.5 17.1 18.25C16.22 18.12 15.42 17.64 14.88 16.92L13.75 15.4H10.25L9.12 16.92C8.58 17.64 7.78 18.12 6.9 18.25C5.22 18.5 3.78 17.4 3.5 15.75L2.75 10.75C2.75 8.82 4.32 7.25 6.25 7.25Z"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.16 : 0}
    />
    <path d="M8 10.5V13.5M6.5 12H9.5" />
    <circle cx="15.25" cy="11.25" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="17.25" cy="12.75" r="0.85" fill="currentColor" stroke="none" />
  </svg>
);

/** Clean architectural ribbon bookmark for Mi lista */
export const RiffanWatchlistIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <path
      d="M6 4.25C6 3.56 6.56 3 7.25 3H16.75C17.44 3 18 3.56 18 4.25V20.5L12 16.75L6 20.5V4.25Z"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.2 : 0}
    />
  </svg>
);

/** Director slate + diagonal broadcast blade for CineStudio */
export const RiffanStudioIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <rect
      x="3.25"
      y="8.75"
      width="17.5"
      height="11.5"
      rx="2.5"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.16 : 0}
    />
    <path d="M3.5 8.75L19.75 4.75L20.5 8.25L4.25 12.25" />
    <path d="M8.5 7.5L10.5 10.5M14 6.1L16 9.1" />
  </svg>
);

/** Dual-user watch party ring */
export const RiffanPartyIcon: React.FC<RiffanNavIconProps> = ({ filled = false, ...props }) => (
  <svg {...baseProps} {...props}>
    <circle
      cx="9"
      cy="8.5"
      r="3"
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled ? 0.18 : 0}
    />
    <path d="M3.75 19.25C3.75 16.35 6.1 14 9 14C11.9 14 14.25 16.35 14.25 19.25" />
    <circle cx="16.25" cy="9.5" r="2.25" />
    <path d="M15.75 14.5C18.1 14.75 20.25 16.7 20.25 19.25" />
  </svg>
);

export type RiffanSubBrandId =
  | 'cine'
  | 'tv'
  | 'deportes'
  | 'music'
  | 'games'
  | 'cinestudio'
  | 'rbtv'
  | 'youtube';

const SUB_BRAND_META: Record<
  RiffanSubBrandId,
  { name: string; accentClass: string; hairlineClass: string }
> = {
  cine: {
    name: 'CINE',
    accentClass: 'text-[#C4B5FD]',
    hairlineClass: 'bg-[#9146FF]',
  },
  tv: {
    name: 'DIRECTO',
    accentClass: 'text-[#7DD3FC]',
    hairlineClass: 'bg-[#38BDF8]',
  },
  deportes: {
    name: 'DEPORTES',
    accentClass: 'text-[#6EE7B7]',
    hairlineClass: 'bg-[#10B981]',
  },
  music: {
    name: 'MUSIC',
    accentClass: 'text-[#93C5FD]',
    hairlineClass: 'bg-[#3B82F6]',
  },
  games: {
    name: 'GAMES',
    accentClass: 'text-[#F9A8D4]',
    hairlineClass: 'bg-[#EC4899]',
  },
  cinestudio: {
    name: 'CINESTUDIO',
    accentClass: 'text-[#FCD34D]',
    hairlineClass: 'bg-[#F59E0B]',
  },
  rbtv: {
    name: 'RBTV+',
    accentClass: 'text-[#D8B4FE]',
    hairlineClass: 'bg-[#A855F7]',
  },
  youtube: {
    name: 'YOUTUBE',
    accentClass: 'text-[#FCA5A5]',
    hairlineClass: 'bg-[#EF4444]',
  },
};

interface RiffanSubBrandLockupProps {
  brand: RiffanSubBrandId;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Shared sub-brand lockup system: pairs the compact RibbonMark with the
 * Riffan family wordmark + distinct domain signature (no pill enclosures).
 */
export const RiffanSubBrandLockup: React.FC<RiffanSubBrandLockupProps> = ({
  brand,
  size = 'sm',
  className = '',
}) => {
  const meta = SUB_BRAND_META[brand];
  const markPx = size === 'md' ? 24 : 20;
  return (
    <span className={`inline-flex items-center gap-2 select-none whitespace-nowrap ${className}`}>
      <RiffanMarkSvg
        framed={false}
        compact
        width={markPx}
        height={markPx}
        className="shrink-0 drop-shadow-[0_2px_8px_rgba(145,70,255,0.28)]"
      />
      <span className="inline-flex items-baseline gap-1.5 font-display tracking-[0.06em]">
        <span className={`${size === 'md' ? 'text-xs' : 'text-[11px]'} font-extrabold text-white/95`}>
          RIFFAN
        </span>
        <span
          aria-hidden="true"
          className={`w-[2px] h-2.5 rounded-full self-center opacity-80 ${meta.hairlineClass}`}
        />
        <span className={`${size === 'md' ? 'text-xs' : 'text-[11px]'} font-extrabold ${meta.accentClass}`}>
          {meta.name}
        </span>
      </span>
    </span>
  );
};
