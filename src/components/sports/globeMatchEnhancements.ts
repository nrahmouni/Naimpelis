/**
 * @module globeMatchEnhancements
 * @description Pure helpers for the 3D Football Globe:
 *  1. Partidazo Index (match tension / heat score for derbies, finals, Champions, goals & red cards).
 *  2. Low-poly illuminated 3D stadium mesh builder (Three.js, oriented along +Z for globe.gl objectFacesSurface).
 */
import * as THREE from 'three';

export type PartidazoTier = 'normal' | 'hot' | 'derby' | 'fire';
export type PartidazoReason = 'derby' | 'final' | 'champions' | 'goals' | 'red_card';

export interface PartidazoInput {
  homeTeam: string;
  awayTeam: string;
  leagueName: string;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel?: string;
  matchdayLabel?: string;
  homeScore?: string;
  awayScore?: string;
  homeRedCards?: number;
  awayRedCards?: number;
}

export interface PartidazoHeat {
  score: number;
  tier: PartidazoTier;
  pillarColor: string;
  ringColor: string;
  pillarAltitudeBoost: number;
  pillarRadiusBoost: number;
  ringMaxRadius: number;
  ringSpeed: number;
  ringRepeatMs: number;
  reasons: PartidazoReason[];
}

const DERBY_PAIRS: ReadonlyArray<readonly [readonly string[], readonly string[]]> = [
  [['real madrid', 'r madrid'], ['barcelona', 'fc barcelona', 'barca']],
  [['real madrid', 'r madrid'], ['atletico madrid', 'atletico de madrid', 'atl madrid']],
  [['sevilla', 'sevilla fc'], ['real betis', 'betis']],
  [['athletic club', 'athletic bilbao'], ['real sociedad', 'r sociedad']],
  [['barcelona', 'fc barcelona'], ['espanyol', 'rcd espanyol']],
  [['valencia', 'valencia cf'], ['levante', 'levante ud']],
  [['celta', 'celta vigo'], ['deportivo', 'deportivo la coruna']],
  [['arsenal'], ['tottenham', 'spurs', 'tottenham hotspur']],
  [['liverpool'], ['manchester united', 'man united', 'man utd']],
  [['liverpool'], ['everton']],
  [['manchester city', 'man city'], ['manchester united', 'man united', 'man utd']],
  [['arsenal'], ['chelsea']],
  [['celtic'], ['rangers']],
  [['inter', 'inter milan', 'internazionale'], ['ac milan', 'milan']],
  [['inter', 'inter milan', 'internazionale'], ['juventus']],
  [['roma', 'as roma'], ['lazio', 'ss lazio']],
  [['juventus'], ['torino']],
  [['bayern', 'bayern munich', 'fc bayern'], ['borussia dortmund', 'dortmund', 'bvb']],
  [['psg', 'paris saint germain', 'paris saint-germain'], ['marseille', 'olympique marseille']],
  [['benfica', 'sl benfica'], ['porto', 'fc porto']],
  [['benfica', 'sl benfica'], ['sporting cp', 'sporting lisbon', 'sporting lisboa']],
  [['ajax', 'afc ajax'], ['feyenoord']],
  [['galatasaray'], ['fenerbahce']],
  [['galatasaray'], ['besiktas']],
  [['olympiacos', 'olympiakos'], ['panathinaikos']],
  [['boca juniors', 'boca'], ['river plate', 'river']],
  [['racing club', 'racing avellaneda'], ['independiente']],
  [['flamengo'], ['fluminense']],
  [['palmeiras'], ['corinthians']],
  [['corinthians'], ['sao paulo']],
  [['club america', 'cf america'], ['chivas', 'guadalajara']],
  [['tigres', 'tigres uanl'], ['monterrey', 'rayados']],
  [['al nassr', 'al-nassr'], ['al hilal', 'al-hilal']],
  [['penarol'], ['nacional', 'club nacional', 'nacional montevideo']],
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamMatchesAny(teamNorm: string, aliases: readonly string[]): boolean {
  if (!teamNorm) return false;
  return aliases.some((alias) => {
    const clean = normalizeText(alias);
    if (!clean) return false;
    if (teamNorm === clean) return true;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(teamNorm);
  });
}

function isIconicDerby(homeTeam: string, awayTeam: string): boolean {
  const h = normalizeText(homeTeam);
  const a = normalizeText(awayTeam);
  if (!h || !a) return false;
  for (const [sideA, sideB] of DERBY_PAIRS) {
    const ab = teamMatchesAny(h, sideA) && teamMatchesAny(a, sideB);
    const ba = teamMatchesAny(h, sideB) && teamMatchesAny(a, sideA);
    if (ab || ba) return true;
  }
  return false;
}

function parseGoals(score: string | undefined): number {
  if (!score) return 0;
  const n = Number.parseInt(score.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function computePartidazoIndex(input: PartidazoInput): PartidazoHeat {
  let score = 0;
  const reasons: PartidazoReason[] = [];

  if (isIconicDerby(input.homeTeam, input.awayTeam)) {
    score += 44;
    reasons.push('derby');
  }

  const metaText = normalizeText(
    `${input.leagueName} ${input.matchdayLabel || ''} ${input.statusLabel || ''}`
  );

  if (
    /\b(final|semifinal|semi-final|semi final|quarter|cuartos|octavos|round of 16|knockout|eliminatoria|playoff|play-off|supercopa|super cup)\b/.test(
      metaText
    )
  ) {
    score += 36;
    reasons.push('final');
  }

  if (/\b(champions league|uefa champions|libertadores)\b/.test(metaText)) {
    score += 24;
    reasons.push('champions');
  } else if (/\b(europa league|conference league|sudamericana|copa del rey|fa cup)\b/.test(metaText)) {
    score += 12;
  }

  const totalGoals = parseGoals(input.homeScore) + parseGoals(input.awayScore);
  if (totalGoals >= 5) {
    score += 28;
    reasons.push('goals');
  } else if (totalGoals >= 3) {
    score += 16;
    reasons.push('goals');
  } else if (totalGoals >= 2 && input.statusState === 'live') {
    score += 8;
  }

  const totalReds =
    Math.max(0, input.homeRedCards ?? 0) + Math.max(0, input.awayRedCards ?? 0);
  if (totalReds >= 2) {
    score += 24;
    reasons.push('red_card');
  } else if (totalReds === 1) {
    score += 14;
    reasons.push('red_card');
  }

  if (input.statusState === 'live') {
    score += 10;
  }

  const clamped = Math.max(0, Math.min(100, score));
  const isLive = input.statusState === 'live';

  if (clamped >= 70) {
    return {
      score: clamped,
      tier: 'fire',
      pillarColor: '#ff4d6d',
      ringColor: '#ff4d6d',
      pillarAltitudeBoost: 0.14,
      pillarRadiusBoost: 0.24,
      ringMaxRadius: 8.2,
      ringSpeed: 3.1,
      ringRepeatMs: 680,
      reasons,
    };
  }

  if (clamped >= 44) {
    return {
      score: clamped,
      tier: 'derby',
      pillarColor: '#fbbf24',
      ringColor: '#f59e0b',
      pillarAltitudeBoost: 0.085,
      pillarRadiusBoost: 0.15,
      ringMaxRadius: 6.2,
      ringSpeed: 2.35,
      ringRepeatMs: 920,
      reasons,
    };
  }

  if (clamped >= 22) {
    return {
      score: clamped,
      tier: 'hot',
      pillarColor: isLive ? '#10b981' : '#c084fc',
      ringColor: isLive ? '#10b981' : '#a78bfa',
      pillarAltitudeBoost: 0.035,
      pillarRadiusBoost: 0.07,
      ringMaxRadius: 4.8,
      ringSpeed: 1.9,
      ringRepeatMs: 1220,
      reasons,
    };
  }

  return {
    score: clamped,
    tier: 'normal',
    pillarColor: isLive ? '#10b981' : '#a78bfa',
    ringColor: isLive ? '#10b981' : '#8b5cf6',
    pillarAltitudeBoost: 0,
    pillarRadiusBoost: 0,
    ringMaxRadius: 4.0,
    ringSpeed: 1.6,
    ringRepeatMs: 1450,
    reasons,
  };
}

export interface LowPolyStadiumOptions {
  accentColor: string;
  isLive: boolean;
  isSelected: boolean;
  heatTier: PartidazoTier;
}

/**
 * Builds an illuminated low-poly 3D stadium oriented with its flat base on the
 * local XY plane and upward height along +Z so it sits flush when used with
 * `globe.gl` `objectFacesSurface(true)`.
 */
export function createLowPolyStadiumMesh(opts: LowPolyStadiumOptions): THREE.Group {
  const group = new THREE.Group();
  const accent = new THREE.Color(opts.isSelected ? '#fbbf24' : opts.accentColor);
  const scaleFactor = opts.isSelected ? 1.24 : opts.heatTier === 'fire' ? 1.15 : 1.0;

  // Outer plinth
  const baseGeo = new THREE.CylinderGeometry(1.78, 1.95, 0.24, 16);
  baseGeo.rotateX(Math.PI / 2);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x161622,
    roughness: 0.65,
    metalness: 0.35,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.z = 0.12;
  group.add(baseMesh);

  // Pitch (emerald turf)
  const pitchGeo = new THREE.PlaneGeometry(1.68, 1.12);
  const pitchMat = new THREE.MeshBasicMaterial({
    color: opts.isLive ? 0x10b981 : 0x059669,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.z = 0.26;
  group.add(pitchMesh);

  // Crisp center line + center circle
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const centerLineGeo = new THREE.PlaneGeometry(0.045, 1.06);
  const centerLine = new THREE.Mesh(centerLineGeo, lineMat);
  centerLine.position.z = 0.275;
  group.add(centerLine);

  const centerRingGeo = new THREE.RingGeometry(0.15, 0.185, 18);
  const centerRing = new THREE.Mesh(centerRingGeo, lineMat);
  centerRing.position.z = 0.276;
  group.add(centerRing);

  // Bowl seating ring (elliptical torus sculpted into a stadium bowl)
  const bowlGeo = new THREE.TorusGeometry(1.18, 0.34, 8, 22);
  bowlGeo.scale(1.18, 0.88, 0.92);
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d3f,
    roughness: 0.55,
    metalness: 0.3,
    emissive: accent,
    emissiveIntensity: opts.isSelected ? 0.35 : opts.isLive ? 0.22 : 0.12,
  });
  const bowlMesh = new THREE.Mesh(bowlGeo, bowlMat);
  bowlMesh.position.z = 0.44;
  group.add(bowlMesh);

  // Illuminated LED canopy crown ring
  const roofGeo = new THREE.TorusGeometry(1.22, 0.085, 6, 24);
  roofGeo.scale(1.2, 0.9, 1);
  const roofMat = new THREE.MeshBasicMaterial({
    color: accent,
  });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.z = 0.78;
  group.add(roofMesh);

  // Inner roof deck overhang
  const overhangGeo = new THREE.TorusGeometry(1.06, 0.14, 4, 24);
  overhangGeo.scale(1.18, 0.86, 0.38);
  const overhangMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.25,
    emissive: 0xffffff,
    emissiveIntensity: opts.isLive || opts.isSelected ? 0.16 : 0.05,
  });
  const overhangMesh = new THREE.Mesh(overhangGeo, overhangMat);
  overhangMesh.position.z = 0.74;
  group.add(overhangMesh);

  // Four corner floodlight towers with warm emissive light banks
  const pylonGeo = new THREE.BoxGeometry(0.08, 0.08, 0.96);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.4,
    metalness: 0.65,
  });
  const lampGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const lampMat = new THREE.MeshBasicMaterial({
    color: opts.isLive || opts.isSelected ? 0xfef3c7 : 0xbfdbfe,
  });

  const corners: ReadonlyArray<readonly [number, number]> = [
    [1.36, 0.94],
    [-1.36, 0.94],
    [1.36, -0.94],
    [-1.36, -0.94],
  ];

  for (const [cx, cy] of corners) {
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(cx, cy, 0.62);
    group.add(pylon);

    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(cx * 0.95, cy * 0.95, 1.12);
    group.add(lamp);
  }

  // Ground halo ring for live / selected / high-tension matches
  if (opts.isLive || opts.isSelected || opts.heatTier === 'fire' || opts.heatTier === 'derby') {
    const haloGeo = new THREE.RingGeometry(2.05, 2.34, 28);
    const haloMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: opts.isSelected ? 0.92 : 0.68,
      side: THREE.DoubleSide,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.z = 0.04;
    group.add(haloMesh);
  }

  group.scale.setScalar(scaleFactor);
  return group;
}

/** Recursively disposes geometries and materials created for a Three.js object subtree. */
export function disposeObject3D(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();

  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry && !seenGeos.has(child.geometry)) {
        seenGeos.add(child.geometry);
        child.geometry.dispose();
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (mat && !seenMats.has(mat)) {
          seenMats.add(mat);
          mat.dispose();
        }
      }
    }
  });
}
