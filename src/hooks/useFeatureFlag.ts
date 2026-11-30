import { useEffect } from 'react';
import { create } from 'zustand';

export type ClientFeatureFlagKey =
  | 'v2_design_system'
  | 'v2_home'
  | 'v2_worldshell'
  | 'v2_mediacard'
  | 'v2_command_palette';

export interface FeatureFlagInfo {
  key: ClientFeatureFlagKey;
  label: string;
  description: string;
  phase: string;
  enabled: boolean;
  updatedAt: number;
  updatedBy?: string;
}

const DEFAULT_FLAG_MAP: Record<ClientFeatureFlagKey, boolean> = {
  v2_design_system: true,
  v2_home: true,
  v2_worldshell: true,
  v2_mediacard: true,
  v2_command_palette: true,
};

function readQueryOverrides(): Partial<Record<ClientFeatureFlagKey, boolean>> {
  if (typeof window === 'undefined') return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const out: Partial<Record<ClientFeatureFlagKey, boolean>> = {};
    (Object.keys(DEFAULT_FLAG_MAP) as ClientFeatureFlagKey[]).forEach((key) => {
      const val = params.get(`ff_${key}`);
      if (val === '1' || val === 'true') out[key] = true;
      else if (val === '0' || val === 'false') out[key] = false;
    });
    return out;
  } catch {
    return {};
  }
}

interface FeatureFlagStoreState {
  flags: Record<ClientFeatureFlagKey, boolean>;
  descriptors: FeatureFlagInfo[];
  loaded: boolean;
  fetchFlags: () => Promise<void>;
  applyFlagUpdate: (map: Partial<Record<ClientFeatureFlagKey, boolean>>, descriptors?: FeatureFlagInfo[]) => void;
}

let inFlightFetch: Promise<void> | null = null;
let lastFetchedAt = 0;

export const useFeatureFlagStore = create<FeatureFlagStoreState>((set) => ({
  flags: { ...DEFAULT_FLAG_MAP, ...readQueryOverrides() },
  descriptors: [],
  loaded: false,
  applyFlagUpdate: (map, descriptors) =>
    set((state) => ({
      flags: { ...state.flags, ...map, ...readQueryOverrides() },
      descriptors: descriptors ?? state.descriptors,
      loaded: true,
    })),
  fetchFlags: async () => {
    if (typeof fetch === 'undefined') return;
    if (inFlightFetch) return inFlightFetch;
    if (Date.now() - lastFetchedAt < 15_000) return;

    inFlightFetch = (async () => {
      try {
        const res = await fetch('/api/feature-flags', { headers: { Accept: 'application/json' } });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          flags?: Partial<Record<ClientFeatureFlagKey, boolean>>;
          descriptors?: FeatureFlagInfo[];
        };
        lastFetchedAt = Date.now();
        if (data?.flags) {
          set((state) => ({
            flags: { ...state.flags, ...data.flags, ...readQueryOverrides() },
            descriptors: Array.isArray(data.descriptors) ? data.descriptors : state.descriptors,
            loaded: true,
          }));
        }
      } catch {
        // Keep safe default flags on offline/network errors
      } finally {
        inFlightFetch = null;
      }
    })();

    return inFlightFetch;
  },
}));

export function useFeatureFlag(key: ClientFeatureFlagKey, fallback = true): boolean {
  const fetchFlags = useFeatureFlagStore((s) => s.fetchFlags);
  const loaded = useFeatureFlagStore((s) => s.loaded);
  const value = useFeatureFlagStore((s) => s.flags[key]);

  useEffect(() => {
    if (!loaded) {
      void fetchFlags();
    }
  }, [fetchFlags, loaded]);

  return typeof value === 'boolean' ? value : fallback;
}

export function useAllFeatureFlags() {
  const flags = useFeatureFlagStore((s) => s.flags);
  const descriptors = useFeatureFlagStore((s) => s.descriptors);
  const loaded = useFeatureFlagStore((s) => s.loaded);
  const fetchFlags = useFeatureFlagStore((s) => s.fetchFlags);

  useEffect(() => {
    if (!loaded) {
      void fetchFlags();
    }
  }, [fetchFlags, loaded]);

  return { flags, descriptors, loaded, refresh: fetchFlags };
}
