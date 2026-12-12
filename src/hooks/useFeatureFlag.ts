import { create } from 'zustand';

export interface FeatureFlagDescriptor {
  key: string;
  enabled: boolean;
  description?: string;
  updatedAt?: number;
}

interface FeatureFlagStoreState {
  flags: Record<string, boolean>;
  descriptors: Record<string, FeatureFlagDescriptor>;
  applyFlagUpdate: (
    nextFlags?: Record<string, boolean> | null,
    nextDescriptors?: FeatureFlagDescriptor[] | Record<string, FeatureFlagDescriptor> | null
  ) => void;
  setFlag: (key: string, value: boolean) => void;
}

export const useFeatureFlagStore = create<FeatureFlagStoreState>((set) => ({
  flags: {},
  descriptors: {},
  applyFlagUpdate: (nextFlags, nextDescriptors) =>
    set((state) => {
      const mergedFlags: Record<string, boolean> = { ...state.flags };
      if (nextFlags && typeof nextFlags === 'object') {
        for (const [k, v] of Object.entries(nextFlags)) {
          mergedFlags[k] = Boolean(v);
        }
      }

      const mergedDescriptors: Record<string, FeatureFlagDescriptor> = { ...state.descriptors };
      if (Array.isArray(nextDescriptors)) {
        for (const desc of nextDescriptors) {
          if (desc && typeof desc.key === 'string') {
            mergedDescriptors[desc.key] = desc;
            if (typeof desc.enabled === 'boolean' && !(desc.key in mergedFlags)) {
              mergedFlags[desc.key] = desc.enabled;
            }
          }
        }
      } else if (nextDescriptors && typeof nextDescriptors === 'object') {
        for (const [k, desc] of Object.entries(nextDescriptors)) {
          if (desc) {
            mergedDescriptors[k] = { ...desc, key: desc.key || k };
          }
        }
      }

      return {
        flags: mergedFlags,
        descriptors: mergedDescriptors,
      };
    }),
  setFlag: (key, value) =>
    set((state) => ({
      flags: { ...state.flags, [key]: Boolean(value) },
    })),
}));

export function useFeatureFlag(key: string, defaultValue = false): boolean {
  return useFeatureFlagStore((s) => (key in s.flags ? Boolean(s.flags[key]) : defaultValue));
}
