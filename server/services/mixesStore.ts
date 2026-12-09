import crypto from 'crypto';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import { readJsonFileSync, writeJsonFileAtomic } from './localDataStore.ts';

export interface RiffanMixItem {
  id: string;
  type: 'movie' | 'series' | 'match' | 'channel' | 'music';
  title: string;
  poster?: string;
  tmdbId?: number;
  url?: string;
  year?: number;
}

export interface RiffanMix {
  id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  items: RiffanMixItem[];
  views: number;
  likes: number;
  createdAt: number;
}

const MIXES_FILE = 'mixes.json';
const memoryMixes = new Map<string, RiffanMix>();
let mixesHydrated = false;

function hydrateMixesFromDisk(): void {
  if (mixesHydrated) return;
  mixesHydrated = true;
  const persisted = readJsonFileSync<RiffanMix[]>(MIXES_FILE, []);
  if (Array.isArray(persisted)) {
    for (const mix of persisted) {
      if (mix && typeof mix.id === 'string' && typeof mix.slug === 'string') {
        memoryMixes.set(mix.id, mix);
        memoryMixes.set(mix.slug, mix);
      }
    }
  }
}

async function persistMixesToDisk(): Promise<void> {
  const unique = Array.from(new Set(memoryMixes.values())).slice(-200);
  await writeJsonFileAtomic(MIXES_FILE, unique);
}

hydrateMixesFromDisk();

export async function createRiffanMix(params: {
  title: string;
  description?: string;
  author?: string;
  items: RiffanMixItem[];
}): Promise<RiffanMix> {
  hydrateMixesFromDisk();
  const id = `mix-${crypto.randomBytes(4).toString('hex')}`;
  const slug = params.title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || id;

  const mix: RiffanMix = {
    id,
    slug: `${slug}-${id.slice(-4)}`,
    title: String(params.title || 'Mi Riffan Mix').slice(0, 80),
    description: String(params.description || '').slice(0, 240),
    author: String(params.author || 'Usuario RiffanTV').slice(0, 40),
    items: Array.isArray(params.items) ? params.items.slice(0, 50) : [],
    views: 1,
    likes: 0,
    createdAt: Date.now(),
  };

  memoryMixes.set(id, mix);
  memoryMixes.set(mix.slug, mix);

  await Promise.all([
    saveDistributedKey(`mix:${id}`, mix, 86400 * 30),
    saveDistributedKey(`mix:${mix.slug}`, mix, 86400 * 30),
    persistMixesToDisk(),
  ]);

  return mix;
}

export async function getRiffanMix(idOrSlug: string): Promise<RiffanMix | null> {
  hydrateMixesFromDisk();
  const norm = String(idOrSlug || '').trim().toLowerCase();
  const cached = memoryMixes.get(norm);
  if (cached) {
    cached.views += 1;
    return cached;
  }

  const loaded = await loadDistributedKey<RiffanMix>(`mix:${norm}`);
  if (loaded) {
    loaded.views = (loaded.views || 0) + 1;
    memoryMixes.set(norm, loaded);
    return loaded;
  }

  return null;
}

export function listFeaturedRiffanMixes(): RiffanMix[] {
  hydrateMixesFromDisk();
  if (memoryMixes.size === 0) {
    const defaultMix: RiffanMix = {
      id: 'mix-cinefilo',
      slug: 'obras-maestras-cine',
      title: 'Obras Maestras del Cine Moderno 4K',
      description: 'Selección curada de clásicos del siglo XXI en máxima calidad',
      author: 'Comunidad RiffanTV',
      items: [
        { id: '157336', type: 'movie', title: 'Interstellar', tmdbId: 157336, year: 2014 },
        { id: '27205', type: 'movie', title: 'Origen (Inception)', tmdbId: 27205, year: 2010 },
        { id: '155', type: 'movie', title: 'El caballero oscuro', tmdbId: 155, year: 2008 },
      ],
      views: 3420,
      likes: 812,
      createdAt: Date.now() - 86400000 * 5,
    };
    memoryMixes.set(defaultMix.id, defaultMix);
    memoryMixes.set(defaultMix.slug, defaultMix);
  }
  return Array.from(new Set(memoryMixes.values())).slice(0, 10);
}
