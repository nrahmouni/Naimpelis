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
  // La fila delega el render del marcador en BentoMatchCard (mejora Bento 8aa92256):
  // la protección anti-spoiler (masked/isScoreStale) se aplica antes de montar
  // los MotionScore, así que el guard vive en el card.
  const row=source('components/sports/FootballMatchRow.tsx');
  expect(row).toContain('maskMatchScore');
  expect(row).toContain('isLiveScoreStale');
  expect(row).toContain('masked={maskMatchScore}');
  const card=source('components/sports/BentoMatchCard.tsx');
  expect(card.match(/MotionScore value=\{String\(/g)?.length).toBeGreaterThanOrEqual(2);
  // Los MotionScore solo se renderizan tras los guards masked/stale.
  const maskedIdx=card.indexOf('{masked ? (');
  const motionIdx=card.indexOf('<MotionScore');
  expect(maskedIdx).toBeGreaterThan(-1);
  expect(motionIdx).toBeGreaterThan(maskedIdx);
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