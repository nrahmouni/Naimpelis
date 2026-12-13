import React, { useId } from 'react';
import { RIFFAN_MARK_BODY, RIFFAN_MARK_LEG, RIFFAN_MARK_WHITE, RIFFAN_MARK_ACCENT } from '../../../design-system/brandGeometry';
import { BrandGradientDef, type RiffanIconProps, useRiffanIconDefs } from './iconPrimitives';

// ============================================================================
// 1. MARCA Y CARGA CON LA R
// ============================================================================

export const RiffanAnimatedLogo: React.FC<{width?: number | string;height?: number | string;animate?: 'always' | 'none';className?: string}> = ({width=210,height=60,animate='always',className=''}) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" width={width} height={height} role="img" aria-label="RiffanTV" data-anim={animate} className={`rtv-ico rtv-brand-lockup shrink-0 ${className}`}>
    <g transform="scale(.234375)" className="rtv-brand-reveal">
      <path d={RIFFAN_MARK_BODY} fillRule="evenodd" fill={RIFFAN_MARK_WHITE}/>
      <path d={RIFFAN_MARK_LEG} fill={RIFFAN_MARK_ACCENT}/>
    </g>
    <text x="126" y="78" fontFamily="Outfit, Arial, sans-serif" fontSize="54" fontWeight="800" letterSpacing="-2" fill={RIFFAN_MARK_WHITE}>Riffan<tspan fill={RIFFAN_MARK_ACCENT}>TV</tspan></text>
  </svg>
);

export const RiffanLoaderR: React.FC<RiffanIconProps> = ({size=56,animate='always',className='',tone='brand',...props}) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width={size} height={size} role="img" aria-label="Cargando RiffanTV" data-anim={animate} className={`rtv-ico rtv-brand-loader shrink-0 ${className}`} {...props}>
    <path d={RIFFAN_MARK_BODY} fillRule="evenodd" fill={tone==='current'?'currentColor':RIFFAN_MARK_WHITE}/>
    <path d={RIFFAN_MARK_LEG} fill={tone==='current'?'currentColor':RIFFAN_MARK_ACCENT}/>
  </svg>
);

export const RiffanSpinner: React.FC<RiffanIconProps> = ({
  size = 20,
  animate = 'always',
  tone = 'brand',
  className = '',
  ...props
}) => {
  const { gradId, paint } = useRiffanIconDefs(tone);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      data-anim={animate}
      className={`rtv-ico shrink-0 ${className}`}
      {...props}
    >
      {tone === 'brand' && <BrandGradientDef id={gradId} />}
      <circle cx="24" cy="24" r="16" fill="none" stroke={tone === 'current' ? 'currentColor' : '#2A3145'} strokeOpacity={tone === 'current' ? 0.25 : 1} strokeWidth="4" />
      <circle
        className="rtv-k-spinner"
        style={{ transformOrigin: '24px 24px' }}
        cx="24"
        cy="24"
        r="16"
        fill="none"
        stroke={paint}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="30 100"
      />
    </svg>
  );
};

export const RiffanDotsLoader: React.FC<RiffanIconProps> = ({
  size = 24,
  animate = 'always',
  tone = 'brand',
  className = '',
  ...props
}) => {
  const { gradId, paint } = useRiffanIconDefs(tone);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      data-anim={animate}
      className={`rtv-ico shrink-0 ${className}`}
      {...props}
    >
      {tone === 'brand' && <BrandGradientDef id={gradId} />}
      <circle className="rtv-k-dot" cx="12" cy="30" r="4.5" fill={paint} style={{ animationDelay: '0s' }} />
      <circle className="rtv-k-dot" cx="24" cy="30" r="4.5" fill={paint} style={{ animationDelay: '0.15s' }} />
      <circle className="rtv-k-dot" cx="36" cy="30" r="4.5" fill={paint} style={{ animationDelay: '0.3s' }} />
    </svg>
  );
};

export const RiffanProgressBar: React.FC<{
  width?: number | string;
  height?: number | string;
  animate?: 'always' | 'none';
  className?: string;
}> = ({ width = 160, height = 24, animate = 'always', className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `rtv-bar-g-${uid}`;
  const clipId = `rtv-bar-c-${uid}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 160 48"
      width={width}
      height={height}
      aria-hidden="true"
      data-anim={animate}
      className={`rtv-ico shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="8" y1="24" x2="152" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#4CC9F0" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x="8" y="20" width="144" height="8" rx="4" />
        </clipPath>
      </defs>
      <rect x="8" y="20" width="144" height="8" rx="4" fill="#2A3145" />
      <g clipPath={`url(#${clipId})`}>
        <rect className="rtv-k-bar" x="8" y="20" width="64" height="8" rx="4" fill={`url(#${gradId})`} />
      </g>
    </svg>
  );
};

export const RiffanVideoLoading: React.FC<RiffanIconProps> = ({
  size = 24,
  animate = 'always',
  tone = 'brand',
  className = '',
  ...props
}) => {
  const { gradId, paint } = useRiffanIconDefs(tone);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      data-anim={animate}
      className={`rtv-ico shrink-0 ${className}`}
      {...props}
    >
      {tone === 'brand' && <BrandGradientDef id={gradId} />}
      <circle cx="24" cy="24" r="19" fill="none" stroke={tone === 'current' ? 'currentColor' : '#2A3145'} strokeOpacity={tone === 'current' ? 0.25 : 1} strokeWidth="3.5" />
      <circle
        className="rtv-k-vid-rot"
        style={{ transformOrigin: '24px 24px' }}
        cx="24"
        cy="24"
        r="19"
        fill="none"
        stroke={paint}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray="26 100"
      />
      <path
        className="rtv-k-vid-pl"
        style={{ transformOrigin: '26px 24px' }}
        d="M20 16 L33 24 L20 32Z"
        fill={paint}
      />
    </svg>
  );
};

export const RiffanPosterSkeleton: React.FC<{
  width?: number | string;
  height?: number | string;
  animate?: 'always' | 'none';
  className?: string;
}> = ({ width = '100%', height = '100%', animate = 'always', className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const sh = `rtv-sk-sh-${uid}`;
  const clip = `rtv-sk-c-${uid}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 172"
      width={width}
      height={height}
      aria-hidden="true"
      data-anim={animate}
      className={`rtv-ico shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={sh}>
          <stop offset="0" stopColor="#8B5CF6" stopOpacity="0" />
          <stop offset=".5" stopColor="#8B5CF6" stopOpacity=".4" />
          <stop offset="1" stopColor="#8B5CF6" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clip}>
          <rect x="4" y="4" width="112" height="130" rx="14" />
          <rect x="4" y="144" width="90" height="10" rx="5" />
          <rect x="4" y="160" width="56" height="8" rx="4" />
        </clipPath>
      </defs>
      <rect x="4" y="4" width="112" height="130" rx="14" fill="#1B2132" />
      <rect x="4" y="144" width="90" height="10" rx="5" fill="#1B2132" />
      <rect x="4" y="160" width="56" height="8" rx="4" fill="#1B2132" />
      <g clipPath={`url(#${clip})`}>
        <rect className="rtv-k-skel" x="-70" y="0" width="70" height="180" fill={`url(#${sh})`} />
      </g>
    </svg>
  );
};
