import React from 'react';

/** State-driven transport glyph. Keeps one SVG mounted when playback changes. */
export function MotionPlayIcon({playing,size=24}:{playing:boolean;size?:number}){
 return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="rtv-motion-play-icon" data-playing={playing?'true':'false'}>
  <path className="rtv-motion-play-triangle" d="M8 4.8a1 1 0 0 0-1.5.86v12.68a1 1 0 0 0 1.5.86l10.65-6.34a1 1 0 0 0 0-1.72Z"/>
  <g className="rtv-motion-pause-bars"><rect x="6" y="5" width="4.5" height="14" rx="1.25"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.25"/></g>
 </svg>;
}
