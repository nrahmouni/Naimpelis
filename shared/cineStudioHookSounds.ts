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
  nameEn?: string;
  category: string;
  categoryEn?: string;
  description: string;
  descriptionEn?: string;
  durationSec: number;
  recommended?: boolean;
}

export const DEFAULT_HOOK_SOUND_ID: ActiveCineStudioHookSoundId = 'velvet_sub_shimmer';

export const CINE_STUDIO_HOOK_SOUNDS: readonly CineStudioHookSoundPreset[] = [
  {
    id: 'velvet_sub_shimmer',
    name: 'Impacto Terciopelo',
    nameEn: 'Velvet Sub Shimmer',
    category: 'Universal · Elegante',
    categoryEn: 'Universal · Refined',
    description: 'Subgrave cinematográfico preciso con respiración satinada y destello armónico en Re menor.',
    descriptionEn: 'Tight cinematic sub-bass with a silky breath and harmonic shimmer in D minor.',
    durationSec: 0.95,
    recommended: true,
  },
  {
    id: 'cinema_glass_ping',
    name: 'Pulso Cristal',
    nameEn: 'Cinema Glass Ping',
    category: 'Minimalista · Premium',
    categoryEn: 'Minimal · Premium',
    description: 'Ataque limpio de cristal esmerilado con tríada armónica clara y cola aireada.',
    descriptionEn: 'Clean frosted-glass attack with a clear harmonic triad and airy tail.',
    durationSec: 0.85,
  },
  {
    id: 'noir_riser_hit',
    name: 'Tensión Noir',
    nameEn: 'Noir Riser Hit',
    category: 'Thriller · Suspense',
    categoryEn: 'Thriller · Suspense',
    description: 'Crescendo breve de aire tenso que cae en un golpe grave sobrio y silencioso.',
    descriptionEn: 'Short tense airy swell that drops into a restrained, dark low-end hit.',
    durationSec: 1.05,
  },
  {
    id: 'silk_whoosh_drop',
    name: 'Seda Cinemática',
    nameEn: 'Silk Whoosh Drop',
    category: 'Narrativo · Fluido',
    categoryEn: 'Narrative · Smooth',
    description: 'Barrido estéreo sedoso que aterriza en un pulso cálido de madera y quinta armónica.',
    descriptionEn: 'Silky stereo sweep landing on a warm wooden pulse and harmonic fifth.',
    durationSec: 0.80,
  },
  {
    id: 'golden_chord_swell',
    name: 'Acorde Dorado',
    nameEn: 'Golden Chord Swell',
    category: 'Drama · Emocional',
    categoryEn: 'Drama · Emotional',
    description: 'Toque táctil inicial seguido de un acorde cálido en Do#m9 que despeja rápido para la voz.',
    descriptionEn: 'Tactile initial tap followed by a warm C#m9 swell that clears fast for the voice.',
    durationSec: 1.10,
  },
  {
    id: 'tactile_reel_snap',
    name: 'Corte de Película',
    nameEn: 'Tactile Reel Snap',
    category: 'Ritmo Rápido · Viral',
    categoryEn: 'Fast Pace · Viral',
    description: 'Doble transiente editorial tipo obturador con chasquido orgánico y ancla subgrave.',
    descriptionEn: 'Double shutter-like editorial transient with an organic snap and sub anchor.',
    durationSec: 0.65,
  },
  {
    id: 'obsidian_pulse',
    name: 'Pulso Obsidiana',
    nameEn: 'Obsidian Pulse',
    category: 'Acción · Giro Viral',
    categoryEn: 'Action · Viral Twist',
    description: 'Impacto subgrave con calidez analógica, brillo inverso metálico y resonancia en octava.',
    descriptionEn: 'Sub-bass impact with analog warmth, reverse metallic shimmer, and octave resonance.',
    durationSec: 0.95,
  },
  {
    id: 'prism_chime_reveal',
    name: 'Destello Prisma',
    nameEn: 'Prism Chime Reveal',
    category: 'Misterio · Curiosidad',
    categoryEn: 'Mystery · Curiosity',
    description: 'Tres notas ascendentes de celesta y cristal en cascada rápida sobre base grave suave.',
    descriptionEn: 'Three ascending celesta and glass notes cascading quickly over a soft low bed.',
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
