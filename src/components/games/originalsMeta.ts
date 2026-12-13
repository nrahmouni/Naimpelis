export interface OriginalGameSpec {
  id: 'velocityrush' | 'orbitdefender' | 'crystalheist' | 'precisiongolf' | 'neonrally';
  title: string;
  desc: string;
  categoryLabel: string;
  firstChallenge: string;
  color: string;
  cls: string;
}

export const RIFFAN_ORIGINAL_GAMES: readonly OriginalGameSpec[] = [
  {
    id: 'velocityrush',
    title: 'Velocity Rush',
    desc: 'Esquiva tráfico nocturno y encadena turbo',
    categoryLabel: 'Conducción',
    firstChallenge: 'Primer reto · 500 pts',
    color: '#38bdf8',
    cls: 'racing',
  },
  {
    id: 'orbitdefender',
    title: 'Orbit Defender',
    desc: 'Protege la estación ante oleadas espaciales',
    categoryLabel: 'Espacio',
    firstChallenge: 'Primer reto · Oleada 3',
    color: '#c084fc',
    cls: 'space',
  },
  {
    id: 'crystalheist',
    title: 'Crystal Heist',
    desc: 'Recupera cristales esquivando centinelas',
    categoryLabel: 'Sigilo',
    firstChallenge: 'Primer reto · Nivel 1',
    color: '#2dd4bf',
    cls: 'puzzle',
  },
  {
    id: 'precisiongolf',
    title: 'Precision Golf',
    desc: 'Domina el viento en seis circuitos',
    categoryLabel: 'Deporte',
    firstChallenge: 'Primer reto · 6 hoyos',
    color: '#a3e635',
    cls: 'golf',
  },
  {
    id: 'neonrally',
    title: 'Neon Rally Court',
    desc: 'Duelo de reflejos y efecto contra la IA',
    categoryLabel: 'Arcade',
    firstChallenge: 'Primer reto · Gana 5-0',
    color: '#fb7185',
    cls: 'pingpong',
  },
] as const;

/**
 * Formats personal best or an inviting first-play challenge so new players never see a flat "0" trophy.
 */
export function formatOriginalScoreStatus(
  bestScore: number,
  firstChallenge: string
): { hasRecord: boolean; label: string } {
  const safeScore = Number.isFinite(bestScore) ? Math.max(0, Math.floor(bestScore)) : 0;
  if (safeScore > 0) {
    return {
      hasRecord: true,
      label: `Récord · ${safeScore.toLocaleString('es-ES')}`,
    };
  }
  return {
    hasRecord: false,
    label: firstChallenge,
  };
}
