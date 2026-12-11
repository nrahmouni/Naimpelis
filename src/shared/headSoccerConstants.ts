export const HS_ARENA_W = 900;
export const HS_ARENA_H = 520;
export const HS_GROUND_Y = 448;
export const HS_GOAL_W = 68;
export const HS_GOAL_H = 156;
export const HS_CROSSBAR_Y = HS_GROUND_Y - HS_GOAL_H;
export const HS_HEAD_RADIUS = 28;
export const HS_BALL_RADIUS = 19;
export const HS_POST_RADIUS = 7;
export const HS_MATCH_DURATION_SEC = 60;

export type HeadSoccerSkinId =
  | 'striker'
  | 'furia'
  | 'maestro'
  | 'ninja'
  | 'astro'
  | 'titan'
  | 'gladiator';

export interface HeadSoccerSkin {
  id: HeadSoccerSkinId;
  name: string;
  primary: string;
  secondary: string;
  boot: string;
  skinTone: string;
  hair: string;
  superName: string;
}

export const HS_SKINS: HeadSoccerSkin[] = [
  {
    id: 'striker',
    name: 'Striker',
    primary: '#7C3AED',
    secondary: '#C4B5FD',
    boot: '#FACC15',
    skinTone: '#F1C27D',
    hair: '#1E1B4B',
    superName: 'Rayo Violeta',
  },
  {
    id: 'furia',
    name: 'Furia Roja',
    primary: '#DC2626',
    secondary: '#FCA5A5',
    boot: '#FACC15',
    skinTone: '#E0AC69',
    hair: '#18181B',
    superName: 'Misil Ibérico',
  },
  {
    id: 'maestro',
    name: 'Maestro 10',
    primary: '#0284C7',
    secondary: '#BAE6FD',
    boot: '#38BDF8',
    skinTone: '#F1C27D',
    hair: '#3F2712',
    superName: 'Zurda Celestial',
  },
  {
    id: 'ninja',
    name: 'Shadow Ninja',
    primary: '#18181B',
    secondary: '#52525B',
    boot: '#22C55E',
    skinTone: '#E0AC69',
    hair: '#09090B',
    superName: 'Shuriken Shot',
  },
  {
    id: 'astro',
    name: 'Astro Nova',
    primary: '#0F766E',
    secondary: '#99F6E4',
    boot: '#38BDF8',
    skinTone: '#FFDBAC',
    hair: '#0F172A',
    superName: 'Cometa Orbital',
  },
  {
    id: 'gladiator',
    name: 'Gladiador',
    primary: '#B45309',
    secondary: '#FDE68A',
    boot: '#F59E0B',
    skinTone: '#C68642',
    hair: '#292524',
    superName: 'Cañón Romano',
  },
];

export function getHeadSoccerSkin(skinId: HeadSoccerSkinId | string | undefined): HeadSoccerSkin {
  return HS_SKINS.find((s) => s.id === skinId) || HS_SKINS[0];
}
