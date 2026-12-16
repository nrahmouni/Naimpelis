/**
 * Riffan Marketing Studio — ShotCraft Trailer Choreography Engine
 *
 * Inspired by Video-ShotCraft's structured Shot Recipe Cards and Lemo-Opuscar's
 * deterministic code-driven film pipeline, reusing RiffanTV's native FFmpeg
 * render pipeline (avoiding external commercial Remotion licensing).
 */

import { sanitizeXfadeTransition, type RiffanMotionTransition } from './motionGraphicsEngine';

export type TrailerAspectRatio = '16:9' | '9:16' | '1:1';
export type TrailerCameraMotion = 'ken_burns_in' | 'ken_burns_pan' | 'slide_reveal' | 'steady_punch';
export type TrailerTemplateId =
  | 'riffan_apex_launch'
  | 'matchday_live_promo'
  | 'arcade_3d_sizzle'
  | 'cinestudio_creator_reel';

export interface MarketingShotRecipe {
  id: string;
  order: number;
  surfaceTag: 'home' | 'live_tv' | 'sports' | 'games' | 'cinestudio' | 'smart_tv';
  kicker: string;
  headline: string;
  subheadline: string;
  accentHex: string;
  durationSec: number;
  cameraMotion: TrailerCameraMotion;
  transitionOut: RiffanMotionTransition;
  /** Optional real RiffanTV UI screenshot data URL captured via modern-screenshot or uploaded */
  captureDataUrl?: string;
}

export interface MarketingTrailerPlan {
  templateId: TrailerTemplateId;
  title: string;
  aspectRatio: TrailerAspectRatio;
  fps: number;
  bpm: number;
  audioBedStyle: 'cinematic_pulse' | 'sports_percussion' | 'arcade_synth' | 'silent';
  shots: MarketingShotRecipe[];
  totalDurationSec: number;
}

export interface MarketingTemplateDescriptor {
  id: TrailerTemplateId;
  name: string;
  tagline: string;
  defaultAspect: TrailerAspectRatio;
  defaultBpm: number;
  audioBedStyle: MarketingTrailerPlan['audioBedStyle'];
  shots: Omit<MarketingShotRecipe, 'captureDataUrl'>[];
}

export const MARKETING_TRAILER_TEMPLATES: MarketingTemplateDescriptor[] = [
  {
    id: 'riffan_apex_launch',
    name: 'RiffanTV APEX · Tráiler Oficial',
    tagline: 'Recorrido cinematográfico por Live TV, Fútbol, Arcade 3D, CineStudio y Smart TV.',
    defaultAspect: '16:9',
    defaultBpm: 124,
    audioBedStyle: 'cinematic_pulse',
    shots: [
      {
        id: 'shot_hero',
        order: 1,
        surfaceTag: 'home',
        kicker: 'RIFFAN OS',
        headline: 'TODO TU ENTRETENIMIENTO EN UN SOLO LUGAR',
        subheadline: 'Negro OLED · Zapping instantáneo · 4K HDR',
        accentHex: '#9146FF',
        durationSec: 3.8,
        cameraMotion: 'ken_burns_in',
        transitionOut: 'smoothleft',
      },
      {
        id: 'shot_live',
        order: 2,
        surfaceTag: 'live_tv',
        kicker: 'DIRECTO & GUÍA EPG',
        headline: 'ZAPPING CERO PARPADEO · DIAL DIRECTO 54',
        subheadline: 'Auto-Failover invisible y guía en vivo en tiempo real',
        accentHex: '#38BDF8',
        durationSec: 3.8,
        cameraMotion: 'ken_burns_pan',
        transitionOut: 'wipeleft',
      },
      {
        id: 'shot_sports',
        order: 3,
        surfaceTag: 'sports',
        kicker: 'MATCHDAY BROADCAST',
        headline: 'FÚTBOL CON TELEMETRÍA EN DIRECTO',
        subheadline: 'Curva de momento, xG y alertas de gol sin spoilers',
        accentHex: '#10B981',
        durationSec: 3.8,
        cameraMotion: 'ken_burns_in',
        transitionOut: 'slideup',
      },
      {
        id: 'shot_games',
        order: 4,
        surfaceTag: 'games',
        kicker: 'RIFFAN ARCADE 3D',
        headline: 'FÍSICA 3D Y MANDO GIROSCÓPICO',
        subheadline: 'Juega en móvil, PC, Samsung Tizen y LG webOS',
        accentHex: '#F59E0B',
        durationSec: 3.8,
        cameraMotion: 'steady_punch',
        transitionOut: 'dissolve',
      },
      {
        id: 'shot_cta',
        order: 5,
        surfaceTag: 'smart_tv',
        kicker: 'MULTI-DISPOSITIVO',
        headline: 'MÓVIL · ANDROID · GOOGLE TV · TIZEN · WEBOS',
        subheadline: 'RiffanTV — Listo para vivirlo ahora',
        accentHex: '#EC4899',
        durationSec: 4.0,
        cameraMotion: 'slide_reveal',
        transitionOut: 'fadeblack',
      },
    ],
  },
  {
    id: 'matchday_live_promo',
    name: 'Noche de Fútbol · Reel 9:16',
    tagline: 'Promo vertical de alto impacto para partidos en directo, multivista y estadísticas.',
    defaultAspect: '9:16',
    defaultBpm: 132,
    audioBedStyle: 'sports_percussion',
    shots: [
      {
        id: 'md_open',
        order: 1,
        surfaceTag: 'sports',
        kicker: 'NOCHE DE PARTIDO',
        headline: 'CADA GOL AL INSTANTE',
        subheadline: 'Dial 54 · Señal redundante con respaldo automático',
        accentHex: '#10B981',
        durationSec: 3.6,
        cameraMotion: 'steady_punch',
        transitionOut: 'wipeleft',
      },
      {
        id: 'md_stats',
        order: 2,
        surfaceTag: 'sports',
        kicker: 'BROADCAST TELEMETRY',
        headline: 'POSESIÓN, XG Y MOMENTO EN VIVO',
        subheadline: 'Gráficos vectoriales fluidos a 60 fps',
        accentHex: '#38BDF8',
        durationSec: 3.6,
        cameraMotion: 'ken_burns_in',
        transitionOut: 'smoothleft',
      },
      {
        id: 'md_tv',
        order: 3,
        surfaceTag: 'smart_tv',
        kicker: 'EN TU SALÓN',
        headline: 'ENVÍA EL PARTIDO A TU SMART TV',
        subheadline: 'Compatible con Tizen, webOS y Google TV',
        accentHex: '#9146FF',
        durationSec: 3.8,
        cameraMotion: 'slide_reveal',
        transitionOut: 'fadeblack',
      },
    ],
  },
  {
    id: 'arcade_3d_sizzle',
    name: 'Riffan Arcade 3D · Sizzle',
    tagline: 'Tráiler veloz para Nitro GP 3D, físicas de impacto y partidas con el móvil como volante.',
    defaultAspect: '16:9',
    defaultBpm: 140,
    audioBedStyle: 'arcade_synth',
    shots: [
      {
        id: 'arc_intro',
        order: 1,
        surfaceTag: 'games',
        kicker: 'RIFFAN GAMES',
        headline: 'NITRO GP 3D · FÍSICA DE IMPACTO',
        subheadline: 'Chispas dinámicas, derrape y colisiones en tiempo real',
        accentHex: '#F59E0B',
        durationSec: 3.4,
        cameraMotion: 'steady_punch',
        transitionOut: 'circleopen',
      },
      {
        id: 'arc_gyro',
        order: 2,
        surfaceTag: 'smart_tv',
        kicker: 'DUAL GYRO',
        headline: 'USA TU MÓVIL COMO VOLANTE EN LA TV',
        subheadline: 'Pantalla dividida para 2 jugadores sin mandos extra',
        accentHex: '#EC4899',
        durationSec: 3.6,
        cameraMotion: 'ken_burns_pan',
        transitionOut: 'fadeblack',
      },
    ],
  },
  {
    id: 'cinestudio_creator_reel',
    name: 'CineStudio Pro · Beat-Sync Reel',
    tagline: 'Muestra edición sincronizada al ritmo, transiciones xfade y exportación HD.',
    defaultAspect: '9:16',
    defaultBpm: 120,
    audioBedStyle: 'cinematic_pulse',
    shots: [
      {
        id: 'cs_beat',
        order: 1,
        surfaceTag: 'cinestudio',
        kicker: 'CINESTUDIO PRO',
        headline: 'EDICIÓN SINCRONIZADA AL RITMO',
        subheadline: 'Detección real de BPM, transientes y cortes exactos',
        accentHex: '#A78BFA',
        durationSec: 3.6,
        cameraMotion: 'ken_burns_in',
        transitionOut: 'smoothleft',
      },
      {
        id: 'cs_export',
        order: 2,
        surfaceTag: 'cinestudio',
        kicker: 'EXPORTACIÓN MASTER',
        headline: 'LISTO PARA REELS, TIKTOK Y YOUTUBE',
        subheadline: 'H.264 + AAC verificados directamente desde servidor',
        accentHex: '#38BDF8',
        durationSec: 3.8,
        cameraMotion: 'slide_reveal',
        transitionOut: 'fadeblack',
      },
    ],
  },
];

export function resolveTrailerDimensions(aspectRatio: TrailerAspectRatio): {
  width: number;
  height: number;
} {
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}

export function buildMarketingTrailerPlan(
  templateId: TrailerTemplateId,
  overrides: {
    title?: string;
    aspectRatio?: TrailerAspectRatio;
    bpm?: number;
    audioBedStyle?: MarketingTrailerPlan['audioBedStyle'];
    shots?: MarketingShotRecipe[];
  } = {}
): MarketingTrailerPlan {
  const tpl =
    MARKETING_TRAILER_TEMPLATES.find((t) => t.id === templateId) ||
    MARKETING_TRAILER_TEMPLATES[0];

  const bpm = Math.max(70, Math.min(180, Math.round(Number.isFinite(overrides.bpm) ? overrides.bpm! : tpl.defaultBpm)));
  const beatDur = 60 / bpm;

  const validShots=Array.isArray(overrides.shots)?overrides.shots.filter(s=>s&&typeof s==='object'):[];
  const rawShots: MarketingShotRecipe[] = validShots.length?validShots:tpl.shots.map(s=>({...s}));
  const usedIds=new Set<string>();

  // Align each shot duration cleanly to an integer multiple of 2 beats for rhythmic cuts
  const shots = rawShots.slice(0, 8).map((shot, idx) => {
    const clampedDur = Math.max(2.0, Math.min(8.0, typeof shot.durationSec==='number'&&Number.isFinite(shot.durationSec)?shot.durationSec:3.6));
    const twoBeatUnit = beatDur * 2;
    const snapped = Math.max(
      2.0,
      Math.min(8.0, Math.round(clampedDur / twoBeatUnit) * twoBeatUnit)
    );
    const safeText=(v:unknown,fallback:string,max:number)=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max)||fallback:fallback;
    let id=typeof shot.id==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(shot.id)?shot.id:'shot_'+(idx+1);
    let suffix=0;
    while(usedIds.has(id))id='shot_'+(idx+1)+'_'+(++suffix);
    usedIds.add(id);
    return {
      id,order:idx+1,
      surfaceTag:['home','live_tv','sports','games','cinestudio','smart_tv'].includes(shot.surfaceTag)?shot.surfaceTag:'home',
      kicker:safeText(shot.kicker,'RIFFANTV',42),
      headline:safeText(shot.headline,'RiffanTV',62),
      subheadline:safeText(shot.subheadline,'',74),
      accentHex:typeof shot.accentHex==='string'&&/^#[a-fA-F0-9]{6}$/.test(shot.accentHex)?shot.accentHex:'#9146FF',
      durationSec:Math.round(snapped*30)/30,
      cameraMotion:['ken_burns_in','ken_burns_pan','slide_reveal','steady_punch'].includes(shot.cameraMotion)?shot.cameraMotion:'ken_burns_in',
      transitionOut:sanitizeXfadeTransition(shot.transitionOut),
      ...(typeof shot.captureDataUrl==='string'&&shot.captureDataUrl.length<3500000?{captureDataUrl:shot.captureDataUrl}:{}),
    } as MarketingShotRecipe;
  });

  const transitionOverlap = Math.max(0, shots.length - 1) * 0.4;
  const totalDurationSec = Math.max(
    2,
    Math.round((shots.reduce((acc, s) => acc + s.durationSec, 0) - transitionOverlap) * 100) / 100
  );

  return {
    templateId: tpl.id,
    title: (typeof overrides.title==='string'?overrides.title.trim().slice(0,80):'')||tpl.name,
    aspectRatio: overrides.aspectRatio && ['16:9','9:16','1:1'].includes(overrides.aspectRatio) ? overrides.aspectRatio : tpl.defaultAspect,
    fps: 30,
    bpm,
    audioBedStyle: overrides.audioBedStyle && ['cinematic_pulse','sports_percussion','arcade_synth','silent'].includes(overrides.audioBedStyle) ? overrides.audioBedStyle : tpl.audioBedStyle,
    shots,
    totalDurationSec,
  };
}
