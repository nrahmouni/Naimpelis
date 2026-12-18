/**
 * @module LiquidGlassDefs
 * @description Hidden SVG filter definitions (<feTurbulence> + <feDisplacementMap>)
 * powering real DOM-live Liquid Glass refraction in Chromium browsers while degrading
 * cleanly to multi-layer Fresnel glass on Safari/WebKit and reduced-transparency devices.
 */
import React, { useEffect, useState } from 'react';

export const LIQUID_GLASS_FILTER_ID = 'rtv-cine-liquid-refract';

function detectChromiumOpticalSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (document.documentElement.dataset.lite === 'true') return false;
  if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;

  const ua = navigator.userAgent;
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Brave/i.test(ua);
  const isFirefox = /Firefox/i.test(ua);
  if (isSafari || isFirefox) return false;

  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('backdrop-filter', `url(#${LIQUID_GLASS_FILTER_ID})`)
  );
}

export function useLiquidGlassOptics(): boolean {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    const update = () => setSupported(detectChromiumOpticalSupport());
    update();

    const mqt = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const mqm = window.matchMedia('(prefers-reduced-motion: reduce)');
    mqt.addEventListener?.('change', update);
    mqm.addEventListener?.('change', update);
    return () => {
      mqt.removeEventListener?.('change', update);
      mqm.removeEventListener?.('change', update);
    };
  }, []);

  return supported;
}

export const LiquidGlassDefs: React.FC = () => (
  <svg
    aria-hidden="true"
    width="0"
    height="0"
    focusable="false"
    className="pointer-events-none absolute w-0 h-0 overflow-hidden"
  >
    <defs>
      <filter
        id={LIQUID_GLASS_FILTER_ID}
        x="-10%"
        y="-10%"
        width="120%"
        height="120%"
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012 0.018"
          numOctaves="2"
          seed="7"
          result="noise"
        />
        <feGaussianBlur in="noise" stdDeviation="2.2" result="softNoise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="softNoise"
          scale="8"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
);
