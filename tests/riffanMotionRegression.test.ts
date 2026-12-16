import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const source=(p:string)=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');

describe('Riffan Motion integration guards',()=>{
 it('uses the actual play state in all three transport controls',()=>{
  expect(source('components/player/PlayerStageOverlays.tsx')).toContain('MotionPlayIcon playing={localPlaying}');
  expect(source('components/player/PlayerTransportBar.tsx')).toContain('MotionPlayIcon playing={localPlaying}');
  expect(source('components/music/FullScreenNowPlayingModal.tsx')).toContain('MotionPlayIcon playing={isPlaying}');
 });
 it('keeps the poster, switch and transport motion stylesheet lightweight and accessible',()=>{
  const css=source('design-system/motion/riffanMotion.css');
  expect(css).toContain('prefers-reduced-motion');
  expect(css).toContain('data-lite');
  expect(css).toContain('data-reduced-motion');
  expect(source('design-system/primitives/MotionPlayIcon.tsx')).toContain('aria-hidden="true"');
 });
 it('renders actual football score values only within existing reveal guards',()=>{
  const row=source('components/sports/FootballMatchRow.tsx');
  expect(row.match(/showNumericScore \? \(\s*<MotionScore/g)).toHaveLength(3);
  expect(row).toContain('maskMatchScore');
  expect(row).toContain('isLiveScoreStale');
  expect(source('design-system/primitives/MotionScore.tsx')).toContain('previous.current!==next');
 });
 it('does not simulate FFT data without an active audio analyser',()=>{
  const engine=source('components/music/MusicAudioEngine.tsx');
  expect(engine).toContain("sharedBackendKind === 'webaudio'");
  expect(engine).toContain('Array.from({ length: barCount }, () => 0)');
  const modal=source('components/music/FullScreenNowPlayingModal.tsx');
  expect(modal).toContain('available && i < barsCount');
  expect(modal).toContain("removeEventListener('visibilitychange',syncVisibility)");
 });
});