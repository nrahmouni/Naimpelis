import { create } from 'zustand';
import type { AppTheme, OfficialAppTheme, TextDensity } from '../types';

const THEME_STORAGE_KEY = 'naimcine_theme_prefs_v1';

export function normalizeAppTheme(theme: AppTheme | string | undefined): {
  officialTheme: OfficialAppTheme;
  oledBlack: boolean;
} {
  switch (theme) {
    case 'daylight':
    case 'light':
      return { officialTheme: 'daylight', oledBlack: false };
    case 'high-contrast':
      return { officialTheme: 'high-contrast', oledBlack: true };
    case 'oled':
      return { officialTheme: 'obsidian', oledBlack: true };
    case 'obsidian':
    case 'soft-dark':
    case 'dark':
    default:
      return { officialTheme: 'obsidian', oledBlack: false };
  }
}

interface ThemeState {
  theme: AppTheme;
  officialTheme: OfficialAppTheme;
  oledBlack: boolean;
  density: TextDensity;
  liteMode: boolean;
  liteModeAuto: boolean;
  reducedMotion: boolean;
  posterAmbientColor: string;
  tvOverscanSafe: boolean;
  setTheme: (theme: AppTheme) => void;
  setOledBlack: (enabled: boolean) => void;
  setDensity: (density: TextDensity) => void;
  setLiteMode: (enabled: boolean, manual?: boolean) => void;
  setReducedMotion: (enabled: boolean) => void;
  setPosterAmbientColor: (cssColor: string) => void;
  setTvOverscanSafe: (enabled: boolean) => void;
  syncDomAttributes: () => void;
}

function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 8;
  return mem <= 4 || cores <= 4;
}

function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function loadSavedThemePrefs(): Partial<ThemeState> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<ThemeState>;
  } catch {
    return {};
  }
}

function persistThemePrefs(state: ThemeState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({
        theme: state.theme,
        officialTheme: state.officialTheme,
        oledBlack: state.oledBlack,
        density: state.density,
        liteMode: state.liteMode,
        liteModeAuto: state.liteModeAuto,
        reducedMotion: state.reducedMotion,
        tvOverscanSafe: state.tvOverscanSafe,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

function resolveThemeColorMeta(state: Pick<ThemeState, 'officialTheme' | 'oledBlack'>): string {
  if (state.officialTheme === 'daylight') return '#F7F6F2';
  if (state.oledBlack || state.officialTheme === 'high-contrast') return '#000000';
  return '#08080C';
}

function applyAttributesToRoot(
  state: Pick<
    ThemeState,
    'theme' | 'officialTheme' | 'oledBlack' | 'density' | 'liteMode' | 'reducedMotion' | 'posterAmbientColor'
  >
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', state.theme);
  root.setAttribute('data-official-theme', state.officialTheme);
  root.setAttribute('data-oled', state.oledBlack ? 'true' : 'false');
  root.setAttribute('data-density', state.density);
  root.setAttribute('data-lite', state.liteMode ? 'true' : 'false');
  root.setAttribute('data-reduced-motion', state.reducedMotion ? 'true' : 'false');
  root.style.setProperty('--ambient-poster-glow', state.posterAmbientColor || 'rgba(124, 58, 237, 0.24)');

  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.content = resolveThemeColorMeta(state);
  }
}

const saved = loadSavedThemePrefs();
const initialNormalized = normalizeAppTheme(saved.theme || 'oled');
const initialOled = saved.oledBlack ?? initialNormalized.oledBlack;
const initialTheme: AppTheme =
  saved.theme === 'light'
    ? 'daylight'
    : saved.theme === 'dark' || saved.theme === 'soft-dark'
    ? 'obsidian'
    : (saved.theme as AppTheme) || 'oled';

const initialLiteAuto = saved.liteModeAuto ?? true;
const initialLite = initialLiteAuto ? detectLowEndDevice() : Boolean(saved.liteMode);
const initialStateValues = {
  theme: initialTheme,
  officialTheme: initialNormalized.officialTheme,
  oledBlack: initialOled,
  density: (saved.density as TextDensity) || 'comfortable',
  liteMode: initialLite,
  liteModeAuto: initialLiteAuto,
  reducedMotion: saved.reducedMotion ?? detectReducedMotion(),
  posterAmbientColor: 'rgba(124, 58, 237, 0.24)',
  tvOverscanSafe: Boolean(saved.tvOverscanSafe),
};

export const useThemeStore = create<ThemeState>((set, get) => ({
  ...initialStateValues,

  setTheme: (theme) => {
    const norm = normalizeAppTheme(theme);
    const canonicalTheme: AppTheme =
      theme === 'light'
        ? 'daylight'
        : theme === 'dark' || theme === 'soft-dark'
        ? 'obsidian'
        : theme;
    set({
      theme: canonicalTheme,
      officialTheme: norm.officialTheme,
      oledBlack: norm.oledBlack,
    });
    const next = get();
    applyAttributesToRoot(next);
    persistThemePrefs(next);
  },

  setOledBlack: (oledBlack) => {
    const cur = get();
    const nextTheme: AppTheme =
      cur.officialTheme === 'obsidian' ? (oledBlack ? 'oled' : 'obsidian') : cur.theme;
    set({ oledBlack, theme: nextTheme });
    const next = get();
    applyAttributesToRoot(next);
    persistThemePrefs(next);
  },

  setDensity: (density) => {
    set({ density });
    const next = get();
    applyAttributesToRoot(next);
    persistThemePrefs(next);
  },

  setLiteMode: (enabled, manual = true) => {
    set({ liteMode: enabled, liteModeAuto: !manual });
    const next = get();
    applyAttributesToRoot(next);
    persistThemePrefs(next);
  },

  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
    const next = get();
    applyAttributesToRoot(next);
    persistThemePrefs(next);
  },

  setPosterAmbientColor: (cssColor) => {
    set({ posterAmbientColor: cssColor });
    applyAttributesToRoot(get());
  },

  setTvOverscanSafe: (tvOverscanSafe) => {
    set({ tvOverscanSafe });
    persistThemePrefs(get());
  },

  syncDomAttributes: () => {
    applyAttributesToRoot(get());
  },
}));
