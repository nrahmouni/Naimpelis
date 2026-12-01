import React, { useId } from 'react';

export interface RiffanBrandLogoProps {
  size?: number;
  className?: string;
  /** Dramatic presentation flag used inside RiffanTV Intro */
  animated?: boolean;
  /** Render the subtle glassmorphism container behind the 3D Folded Ribbon R emblem */
  withFrame?: boolean;
  /** Frame style: 'glass' (Cinema Obsidian translucent glass), 'none' (pure transparent), 'obsidian' (intro monolith) */
  frameStyle?: 'glass' | 'none' | 'obsidian';
  /** Render the subtle broadcast live beacon on the emblem */
  live?: boolean;
  /** Display mode: 'mark' (emblem only), 'wordmark' (text lockup), 'full' (emblem + RiffanTV), 'monochrome' */
  variant?: 'mark' | 'wordmark' | 'full' | 'monochrome';
}

/**
 * Official RiffanTV (RTV) 3D Folded Ribbon R Brand Emblem (matches /public/icon.svg):
 * - Fold 1: Deep-to-Electric Violet slanted pillar
 * - Fold 2: Electric Violet -> Cyan dynamic diagonal leg
 * - Fold 3: Front Platinum Silk curved bow with soft drop shadow over lower folds
 * - Crisp gradient wordmark ('Riffan' platinum white + 'TV' Electric Violet -> Cyan accent)
 */
export const RiffanBrandLogo: React.FC<RiffanBrandLogoProps> = ({
  size = 40,
  className = '',
  animated = false,
  withFrame = true,
  frameStyle,
  live = false,
  variant = 'mark',
}) => {
  const uid = useId().replace(/:/g, '');
  const isMonochrome = variant === 'monochrome';
  const resolvedFrame: 'glass' | 'none' | 'obsidian' =
    frameStyle ?? (withFrame && !isMonochrome ? 'glass' : 'none');

  const bgGradId = `rtv-bg-${uid}`;
  const glowVioletId = `rtv-gv-${uid}`;
  const glowCyanId = `rtv-gc-${uid}`;
  const stemGradId = `rtv-stem-${uid}`;
  const legGradId = `rtv-leg-${uid}`;
  const archGradId = `rtv-arch-${uid}`;
  const shadowLegId = `rtv-sleg-${uid}`;
  const shadowStemId = `rtv-sstem-${uid}`;
  const dropFilterId = `rtv-drop-${uid}`;
  const wordGradId = `rtv-word-${uid}`;

  const showSquircleFrame = !isMonochrome && resolvedFrame !== 'none';
  const svgViewBox = showSquircleFrame ? '0 0 512 512' : '96 80 320 352';

  const frameClasses = showSquircleFrame
    ? resolvedFrame === 'glass'
      ? 'rounded-[24%] shadow-[0_6px_22px_rgba(0,0,0,0.52),0_0_24px_rgba(145,70,255,0.28)] group-hover:shadow-[0_8px_28px_rgba(145,70,255,0.42)] transition-all'
      : 'rounded-[24%] shadow-[0_12px_36px_rgba(0,0,0,0.75),0_0_28px_rgba(145,70,255,0.24)]'
    : 'bg-transparent';

  const markImg = (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${frameClasses} ${
        animated ? 'transition-transform duration-500 will-change-transform hover:scale-105' : ''
      } ${variant === 'mark' || variant === 'monochrome' ? className : ''}`}
      style={{ width: size, height: size }}
      aria-label="RiffanTV Logo"
    >
      <svg
        viewBox={svgViewBox}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="RiffanTV"
        className={`relative z-10 w-full h-full pointer-events-none select-none overflow-visible ${
          resolvedFrame === 'none'
            ? 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]'
            : ''
        }`}
      >
        {!isMonochrome && (
          <defs>
            {showSquircleFrame && (
              <>
                <linearGradient id={bgGradId} x1="60" y1="30" x2="452" y2="482" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#171A2B" />
                  <stop offset="55%" stopColor="#07080C" />
                  <stop offset="100%" stopColor="#020306" />
                </linearGradient>
                <radialGradient id={glowVioletId} cx="46%" cy="30%" r="58%">
                  <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.45" />
                  <stop offset="52%" stopColor="#6366F1" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#07080C" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={glowCyanId} cx="72%" cy="76%" r="46%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#07080C" stopOpacity="0" />
                </radialGradient>
              </>
            )}
            <linearGradient
              id={stemGradId}
              x1="165"
              y1="96"
              x2="145"
              y2="416"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#A855F7" />
              <stop offset="48%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#4C1D95" />
            </linearGradient>
            <linearGradient
              id={legGradId}
              x1="215"
              y1="248"
              x2="386"
              y2="416"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#7C3AED" />
              <stop offset="45%" stopColor="#9146FF" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
            <linearGradient
              id={archGradId}
              x1="150"
              y1="96"
              x2="368"
              y2="278"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="58%" stopColor="#F1EDFF" />
              <stop offset="100%" stopColor="#C4B5FD" />
            </linearGradient>
            <linearGradient
              id={shadowLegId}
              x1="230"
              y1="246"
              x2="278"
              y2="318"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#04050A" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#04050A" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id={shadowStemId}
              x1="172"
              y1="96"
              x2="165"
              y2="322"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#04050A" stopOpacity="0.58" />
              <stop offset="28%" stopColor="#04050A" stopOpacity="0" />
              <stop offset="72%" stopColor="#04050A" stopOpacity="0" />
              <stop offset="100%" stopColor="#04050A" stopOpacity="0.52" />
            </linearGradient>
            <filter id={dropFilterId} x="-10%" y="-10%" width="125%" height="125%">
              <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#03040A" floodOpacity="0.65" />
            </filter>
          </defs>
        )}

        {showSquircleFrame && (
          <>
            <rect
              x="12"
              y="12"
              width="488"
              height="488"
              rx="116"
              fill={`url(#${bgGradId})`}
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="10"
            />
            <rect x="12" y="12" width="488" height="488" rx="116" fill={`url(#${glowVioletId})`} />
            <rect x="12" y="12" width="488" height="488" rx="116" fill={`url(#${glowCyanId})`} />
            <path d="M 148 18 H 364" stroke="rgba(255,255,255,0.24)" strokeWidth="5" strokeLinecap="round" />
          </>
        )}

        <g id={`rtv-ribbon-r-${uid}`}>
          {/* Fold 1: Left Slanted Pillar (Back Layer) */}
          <path
            d="M 156 96 H 214 L 184 416 H 126 C 117 416 112 409 113 399 L 143 111 C 144 102 149 96 156 96 Z"
            fill={isMonochrome ? 'currentColor' : `url(#${stemGradId})`}
          />
          {!isMonochrome && (
            <path
              d="M 140 144 L 210 144 L 204 205 L 134 205 Z"
              fill={`url(#${shadowStemId})`}
              opacity="0.42"
            />
          )}

          {/* Fold 2: Dynamic Diagonal Kick Leg (Middle Layer) */}
          <path
            d="M 204 260 L 278 248 L 386 401 C 392 409 387 416 376 416 H 320 C 314 416 310 413 306 407 L 204 260 Z"
            fill={isMonochrome ? 'currentColor' : `url(#${legGradId})`}
            opacity={isMonochrome ? 0.85 : 1}
          />
          {!isMonochrome && (
            <path
              d="M 204 260 L 278 248 L 315 300 L 236 306 Z"
              fill={`url(#${shadowLegId})`}
            />
          )}

          {/* Fold 3: Upper Bow Ribbon (Front Sculpted Platinum Layer) */}
          <path
            filter={isMonochrome ? undefined : `url(#${dropFilterId})`}
            d="M 156 96 H 290 C 358 96 396 132 390 189 C 384 246 344 278 272 278 H 197 L 203 220 H 268 C 306 220 326 206 328 186 C 330 165 312 152 276 152 H 138.8 L 143 111 C 144 102 149 96 156 96 Z"
            fill={isMonochrome ? 'currentColor' : `url(#${archGradId})`}
          />
        </g>
      </svg>

      {live && (
        <span
          className="absolute -top-0.5 -right-0.5 flex h-3 w-3 items-center justify-center pointer-events-none z-20"
          title="En directo"
        >
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#9146FF] opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#38BDF8] ring-2 ring-[#07080C]" />
        </span>
      )}
    </div>
  );

  if (variant === 'mark' || variant === 'monochrome') {
    return markImg;
  }

  const fontSizeRem = `${Math.max(1.06, (size * 0.62) / 16).toFixed(3)}rem`;

  const wordmark = (
    <span
      className="font-display font-extrabold tracking-tight leading-none inline-flex items-baseline select-none whitespace-nowrap"
      style={{ fontSize: fontSizeRem }}
    >
      <span className="text-white">Riffan</span>
      <span
        id={wordGradId}
        className="ml-[0.06em] bg-gradient-to-r from-[#A78BFA] via-[#9146FF] to-[#38BDF8] bg-clip-text text-transparent drop-shadow-[0_0_12px_rgba(145,70,255,0.38)]"
      >
        TV
      </span>
    </span>
  );

  if (variant === 'wordmark') {
    return (
      <span className={`inline-flex items-center shrink-0 ${className}`}>
        {wordmark}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {markImg}
      {wordmark}
    </span>
  );
};

export const NaimBrandLogo = RiffanBrandLogo;
