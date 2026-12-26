/**
 * @module LiquidGlassDefs
 * @description Hidden SVG optical refraction filters (<feTurbulence> + <feGaussianBlur>
 * + <feDisplacementMap>) powering live DOM Liquid Glass refraction in Chromium while
 * degrading cleanly to multi-layer Fresnel specular glass on Safari/WebKit/Firefox and
 * reduced-transparency or Lite devices.
 */
import React, { useEffect, useState } from 'react';

export const LIQUID_GLASS_FILTER_ID = 'rtv-cine-liquid-refract';
export const LIQUID_GLASS_RIM_FILTER_ID = 'rtv-liquid-rim-refract';

function detectChromiumOpticalSupport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (document.documentElement.dataset.lite === 'true') return false;
  if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return false;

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
    const update = () => {
      const ok = detectChromiumOpticalSupport();
      setSupported(ok);
      document.documentElement.dataset.liquidEngine = ok ? 'svg-refract' : 'fresnel-glass';
    };
    update();

    const mqt = window.matchMedia('(prefers-reduced-transparency: reduce)');
    mqt.addEventListener?.('change', update);
    return () => {
      mqt.removeEventListener?.('change', update);
    };
  }, []);

  return supported;
}

export const LiquidGlassDefs: React.FC = () => {
  useLiquidGlassOptics();

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      focusable="false"
      className="pointer-events-none fixed w-0 h-0 overflow-hidden"
    >
      <defs>
        <filter
          id={LIQUID_GLASS_FILTER_ID}
          x="-8%"
          y="-8%"
          width="116%"
          height="116%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.009 0.014"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.6" result="softNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="softNoise"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter
          id={LIQUID_GLASS_RIM_FILTER_ID}
          x="-6%"
          y="-6%"
          width="112%"
          height="112%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.014 0.02"
            numOctaves="2"
            seed="13"
            result="rimNoise"
          />
          <feGaussianBlur in="rimNoise" stdDeviation="2.1" result="softRimNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="softRimNoise"
            scale="6"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
};
