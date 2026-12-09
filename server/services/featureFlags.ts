import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import { logger } from '../utils/logger.ts';

export type FeatureFlagKey =
  | 'v2_design_system'
  | 'v2_home'
  | 'v2_worldshell'
  | 'v2_mediacard'
  | 'v2_command_palette'
  | 'gemini_ai_enabled'
  | 'google_drive_enabled'
  | 'youtube_catalog_enabled';

export interface FeatureFlagDescriptor {
  key: FeatureFlagKey;
  label: string;
  description: string;
  phase: string;
  enabled: boolean;
  updatedAt: number;
  updatedBy?: string;
}

const DEFAULT_FLAGS: Record<FeatureFlagKey, Omit<FeatureFlagDescriptor, 'updatedAt'>> = {
  v2_design_system: {
    key: 'v2_design_system',
    label: 'Riffan OS v2 Design System',
    description: 'Activa tokens Obsidian Cinematic (@theme), 4 radios oficiales y primitivos v2.',
    phase: 'F1',
    enabled: true,
  },
  v2_home: {
    key: 'v2_home',
    label: 'Home v2 Rediseñada',
    description: 'Ancho max-w-screen-2xl, HeroCinema 21:9, búsqueda unificada y carriles personalizados.',
    phase: 'F3',
    enabled: true,
  },
  v2_worldshell: {
    key: 'v2_worldshell',
    label: 'WorldShell & Navegación Unificada',
    description: 'Sidebar colapsable Desktop, BottomBar Móvil, WorldSwitcher y gestión de foco TV.',
    phase: 'F4',
    enabled: true,
  },
  v2_mediacard: {
    key: 'v2_mediacard',
    label: 'MediaCard & Rail v2',
    description: 'Tarjetas GPU 60fps con progreso de visionado y badges unificados.',
    phase: 'F1',
    enabled: true,
  },
  v2_command_palette: {
    key: 'v2_command_palette',
    label: 'Command Palette (Cmd+K)',
    description: 'Búsqueda global instantánea por teclado sobre mundos, canales, películas y partidos.',
    phase: 'F3',
    enabled: true,
  },
  gemini_ai_enabled: {
    key: 'gemini_ai_enabled',
    label: 'Integración Opcional Gemini AI',
    description: 'Activa respuestas generativas con GEMINI_API_KEY; si está inactivo usa planificador y analítica locales.',
    phase: 'OPS',
    enabled: Boolean(String(process.env.GEMINI_API_KEY || '').trim()),
  },
  google_drive_enabled: {
    key: 'google_drive_enabled',
    label: 'Proxy Opcional Google Drive',
    description: 'Habilita el proxy de reproducción de Google Drive (requiere ENABLE_GOOGLE_DRIVE=true y OAuth externo).',
    phase: 'OPS',
    enabled: String(process.env.ENABLE_GOOGLE_DRIVE || '').trim().toLowerCase() === 'true',
  },
  youtube_catalog_enabled: {
    key: 'youtube_catalog_enabled',
    label: 'Búsqueda Pública de Catálogo YouTube',
    description: 'Permite buscar resultados públicos de YouTube sin API Key de Google Cloud.',
    phase: 'OPS',
    enabled: String(process.env.DISABLE_YOUTUBE_CATALOG || '').trim() !== '1',
  },
};

const REDIS_FLAGS_KEY = 'feature-flags:v2';

const memoryFlags = new Map<FeatureFlagKey, FeatureFlagDescriptor>();
let hydrated = false;

function ensureDefaults(): void {
  const now = Date.now();
  (Object.keys(DEFAULT_FLAGS) as FeatureFlagKey[]).forEach((key) => {
    if (!memoryFlags.has(key)) {
      memoryFlags.set(key, {
        ...DEFAULT_FLAGS[key],
        updatedAt: now,
      });
    }
  });
}

ensureDefaults();

export async function hydrateFeatureFlags(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  try {
    const persisted = await loadDistributedKey<Partial<Record<FeatureFlagKey, FeatureFlagDescriptor>>>(
      REDIS_FLAGS_KEY
    );
    if (persisted && typeof persisted === 'object') {
      (Object.keys(DEFAULT_FLAGS) as FeatureFlagKey[]).forEach((key) => {
        const entry = persisted[key];
        if (entry && typeof entry.enabled === 'boolean') {
          memoryFlags.set(key, {
            ...DEFAULT_FLAGS[key],
            enabled: entry.enabled,
            updatedAt: Number(entry.updatedAt) || Date.now(),
            updatedBy: entry.updatedBy,
          });
        }
      });
    }
  } catch (err) {
    logger.debug({ err }, 'feature_flags_hydrate_fallback');
  }
}

export async function getAllFeatureFlags(): Promise<FeatureFlagDescriptor[]> {
  await hydrateFeatureFlags();
  ensureDefaults();
  return (Object.keys(DEFAULT_FLAGS) as FeatureFlagKey[]).map((key) => memoryFlags.get(key)!);
}

export async function getFeatureFlagMap(): Promise<Record<FeatureFlagKey, boolean>> {
  const list = await getAllFeatureFlags();
  const out = {} as Record<FeatureFlagKey, boolean>;
  for (const item of list) {
    out[item.key] = item.enabled;
  }
  return out;
}

export function isFeatureFlagEnabledSync(key: FeatureFlagKey): boolean {
  ensureDefaults();
  return memoryFlags.get(key)?.enabled ?? DEFAULT_FLAGS[key].enabled;
}

export function isFeatureFlagKey(raw: string): raw is FeatureFlagKey {
  return Object.prototype.hasOwnProperty.call(DEFAULT_FLAGS, raw);
}

export async function setFeatureFlag(
  key: FeatureFlagKey,
  enabled: boolean,
  updatedBy = 'admin'
): Promise<FeatureFlagDescriptor> {
  await hydrateFeatureFlags();
  ensureDefaults();
  const prev = memoryFlags.get(key)!;
  const next: FeatureFlagDescriptor = {
    ...prev,
    enabled: Boolean(enabled),
    updatedAt: Date.now(),
    updatedBy,
  };
  memoryFlags.set(key, next);

  const serializable: Partial<Record<FeatureFlagKey, FeatureFlagDescriptor>> = {};
  for (const [k, v] of memoryFlags.entries()) {
    serializable[k] = v;
  }
  await saveDistributedKey(REDIS_FLAGS_KEY, serializable, 60 * 60 * 24 * 30);
  return next;
}
