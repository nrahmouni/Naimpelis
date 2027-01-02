import { create } from 'zustand';

export const PREMIUM_GAME_IDS = [
  'aura-ar', 'snakeclassic', 'soccerfive', 'padishooter', 'pitchduel',
  'starfall', 'prismbreak', 'moonrunner', 'vaultshift',
  'iceclash', 'riffan-racing', 'orbit', 'orbit2',
  'dragon', 'serpentine', 'floodlight', 'glasswake',
] as const;

export type PremiumGameId = (typeof PREMIUM_GAME_IDS)[number];

export function getPremiumGameFromPath(pathname: string): PremiumGameId | null {
  const segments = pathname.split('/').filter(Boolean).map((s) => s.toLowerCase());
  if (segments[0] !== 'juegos' && ['es', 'ca', 'en', 'zh', 'rif'].includes(segments[0])) {
    segments.shift();
  }
  if (segments.length !== 2 || segments[0] !== 'juegos') return null;
  return PREMIUM_GAME_IDS.find((id) => id === segments[1]) ?? null;
}

interface PremiumGameLinkState {
  gameId: PremiumGameId | null;
  seq: number;
}

export const usePremiumGameLink = create<PremiumGameLinkState>(() => ({
  gameId: null,
  seq: 0,
}));

export function setPremiumGameLink(gameId: PremiumGameId | null): void {
  usePremiumGameLink.setState((s) => ({ gameId, seq: s.seq + 1 }));
}
