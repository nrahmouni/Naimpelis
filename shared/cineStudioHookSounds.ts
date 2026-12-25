export type CineStudioHookSoundId =
  | 'none'
  | 'velvet_sub_shimmer'
  | 'cinema_glass_ping'
  | 'noir_riser_hit'
  | 'silk_whoosh_drop'
  | 'golden_chord_swell'
  | 'tactile_reel_snap'
  | 'obsidian_pulse'
  | 'prism_chime_reveal';

export type ActiveCineStudioHookSoundId = Exclude<CineStudioHookSoundId, 'none'>;

export interface CineStudioHookSoundPreset {
  id: ActiveCineStudioHookSoundId;
  name: string;
  category: string;
  description: string;
  durationSec: number;
  recommended?: boolean;
}

export const DEFAULT_HOOK_SOUND_ID: ActiveCineStudioHookSoundId = 'velvet_sub_shimmer';

export const CINE_STUDIO_HOOK_SOUNDS: readonly CineStudioHookSoundPreset[] = [
  {
    id: 'velvet_sub_shimmer',
    name: 'Impacto Terciopelo',
    category: 'Universal · Elegante',
    description: 'Subgrave cinematográfico preciso con respiración satinada y destello armónico en Re menor.',
    durationSec: 0.95,
    recommended: true,
  },
  {
    id: 'cinema_glass_ping',
    name: 'Pulso Cristal',
    category: 'Minimalista · Premium',
    description: 'Ataque limpio de cristal esmerilado con tríada armónica clara y cola aireada.',
    durationSec: 0.85,
  },
  {
    id: 'noir_riser_hit',
    name: 'Tensión Noir',
    category: 'Thriller · Suspense',
    description: 'Crescendo breve de aire tenso que cae en un golpe grave sobrio y silencioso.',
    durationSec: 1.05,
  },
  {
    id: 'silk_whoosh_drop',
    name: 'Seda Cinemática',
    category: 'Narrativo · Fluido',
    description: 'Barrido estéreo sedoso que aterriza en un pulso cálido de madera y quinta armónica.',
    durationSec: 0.80,
  },
  {
    id: 'golden_chord_swell',
    name: 'Acorde Dorado',
    category: 'Drama · Emocional',
    description: 'Toque táctil inicial seguido de un acorde cálido en Do#m9 que despeja rápido para la voz.',
    durationSec: 1.10,
  },
  {
    id: 'tactile_reel_snap',
    name: 'Corte de Película',
    category: 'Ritmo Rápido · Viral',
    description: 'Doble transiente editorial tipo obturador con chasquido orgánico y ancla subgrave.',
    durationSec: 0.65,
  },
  {
    id: 'obsidian_pulse',
    name: 'Pulso Obsidiana',
    category: 'Acción · Giro Viral',
    description: 'Impacto subgrave con calidez analógica, brillo inverso metálico y resonancia en octava.',
    durationSec: 0.95,
  },
  {
    id: 'prism_chime_reveal',
    name: 'Destello Prisma',
    category: 'Misterio · Curiosidad',
    description: 'Tres notas ascendentes de celesta y cristal en cascada rápida sobre base grave suave.',
    durationSec: 0.90,
  },
] as const;

const ACTIVE_HOOK_SOUND_SET = new Set<string>(CINE_STUDIO_HOOK_SOUNDS.map((preset) => preset.id));

export function isActiveHookSoundId(value: unknown): value is ActiveCineStudioHookSoundId {
  return typeof value === 'string' && ACTIVE_HOOK_SOUND_SET.has(value);
}

export function isValidHookSoundId(value: unknown): value is CineStudioHookSoundId {
  return value === 'none' || isActiveHookSoundId(value);
}

export function normalizeHookSoundId(
  value: unknown,
  fallback: CineStudioHookSoundId = DEFAULT_HOOK_SOUND_ID,
): CineStudioHookSoundId {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed === 'none') return 'none';
  if (ACTIVE_HOOK_SOUND_SET.has(trimmed)) {
    return trimmed as ActiveCineStudioHookSoundId;
  }
  return fallback;
}

export function getHookSoundPreset(id: CineStudioHookSoundId): CineStudioHookSoundPreset | null {
  if (id === 'none') return null;
  return CINE_STUDIO_HOOK_SOUNDS.find((preset) => preset.id === id) ?? null;
}

export function getHookSoundAudioUrl(id: ActiveCineStudioHookSoundId, download = false): string {
  const base = `/api/cinestudio/hook-sounds/${encodeURIComponent(id)}.wav`;
  return download ? `${base}?download=1` : base;
}
