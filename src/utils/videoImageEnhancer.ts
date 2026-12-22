import type { AppLanguage } from '../types';
import { pickLang } from './i18n';
import { isGoogleTvEnvironment } from './tvSpatialNav';

export type EnhancerCategory = 'cine' | 'tv' | 'futbol';
export type EnhancerProfileId = 'auto' | 'cinema_hdr' | 'sports_hdr' | 'sd_rescue' | 'dehaze' | 'cartoon';
export type ResolvedEnhancerProfileId = Exclude<EnhancerProfileId, 'auto'>;
export type EnhancerIntensity = 'soft' | 'pro' | 'max';
export type EnhancerEngineMode = 'webgl2' | 'svg_css' | 'off';
export type LegacyVideoFilterPreset = 'none' | 'oled' | 'technicolor' | 'cyberpunk' | 'vivid';

export interface CategoryImageEnhancerConfig {
  enabled: boolean;
  profile: EnhancerProfileId;
  intensity: EnhancerIntensity;
  /** Fine adjustment delta applied on top of profile sharpen (-0.35 to +0.35). */
  sharpnessOffset: number;
  /** Fine adjustment delta applied on top of profile HDR contrast (-0.35 to +0.35). */
  hdrOffset: number;
}

export type ImageEnhancerByCategory = Record<EnhancerCategory, CategoryImageEnhancerConfig>;

export interface EnhancerTuningParams {
  enabled: boolean;
  category: EnhancerCategory;
  requestedProfile: EnhancerProfileId;
  effectiveProfile: ResolvedEnhancerProfileId;
  intensity: EnhancerIntensity;
  /** CAS sharpening strength (0..1.35). */
  sharpen: number;
  /** Inverse tone-mapping S-curve + highlight compression (0..1). */
  hdrTone: number;
  /** Shadow detail lift preserving pure OLED #000000 floor (0..0.38). */
  shadowLift: number;
  /** Edge-preserving compression deblocking/debanding (0..0.75). */
  deblock: number;
  /** Selective chroma boost for muted tones (-0.2..0.7). */
  vibrance: number;
  /** Linear contrast multiplier; dehaze uses this only as a gentle fallback/adjustment. */
  contrast: number;
  /** Linear brightness multiplier (0.88..1.20). */
  brightness: number;
  /** Linear saturation multiplier (0.85..1.42). */
  saturation: number;
  /** Skin-tone vibrance protection weight (0..1). */
  skinProtect: number;
  /** Grass/jersey midtone separation boost (0..1). */
  turfPop: number;
  /** Normalized 3x3 SVG <feConvolveMatrix> kernel string (sum === 1). */
  svgConvolveKernel: string;
  /** Full CSS filter string referencing the SVG sharpen filter + CSS tone curve. */
  svgFilterCss: string;
  /** Pure CSS filter string without SVG dependency (usable on backdrop-filter / iframes). */
  cssOnlyFilter: string;
}

export const SVG_ENHANCER_FILTER_ID = 'riffan-svg-hdr-enhancer';
export const IMAGE_ENHANCER_STORAGE_KEY = 'riffan_image_enhancer_v3';

const INTENSITY_MULTIPLIERS: Record<EnhancerIntensity, number> = {
  soft: 0.62,
  pro: 1.0,
  max: 1.32,
};

interface ProfileBaseCurve {
  sharpen: number;
  hdrTone: number;
  shadowLift: number;
  deblock: number;
  vibrance: number;
  contrast: number;
  brightness: number;
  saturation: number;
  skinProtect: number;
  turfPop: number;
}

const PROFILE_BASE_CURVES: Record<ResolvedEnhancerProfileId, ProfileBaseCurve> = {
  cinema_hdr: {
    sharpen: 0.42,
    hdrTone: 0.56,
    shadowLift: 0.16,
    deblock: 0.18,
    vibrance: 0.24,
    contrast: 1.12,
    brightness: 1.01,
    saturation: 1.10,
    skinProtect: 0.92,
    turfPop: 0.05,
  },
  sports_hdr: {
    sharpen: 0.66,
    hdrTone: 0.48,
    shadowLift: 0.14,
    deblock: 0.22,
    vibrance: 0.30,
    contrast: 1.11,
    brightness: 1.03,
    saturation: 1.15,
    skinProtect: 0.68,
    turfPop: 0.78,
  },
  dehaze: {
    sharpen: 0.52,
    hdrTone: 0.16,
    shadowLift: 0,
    deblock: 0.14,
    vibrance: 0.06,
    contrast: 1.26,
    brightness: 1.01,
    saturation: 1.05,
    skinProtect: 0.9,
    turfPop: 0.18,
  },
  cartoon: {
    sharpen: 0.72,
    hdrTone: 0.52,
    shadowLift: 0.06,
    deblock: 0.45,
    vibrance: 0.44,
    contrast: 1.14,
    brightness: 1.03,
    saturation: 1.26,
    skinProtect: 0.82,
    turfPop: 0.55,
  },
  sd_rescue: {
    sharpen: 0.86,
    hdrTone: 0.44,
    shadowLift: 0.20,
    deblock: 0.46,
    vibrance: 0.20,
    contrast: 1.13,
    brightness: 1.02,
    saturation: 1.08,
    skinProtect: 0.75,
    turfPop: 0.22,
  },
};

export function createDefaultImageEnhancerByCategory(): ImageEnhancerByCategory {
  return {
    futbol: {
      enabled: false,
      profile: 'sports_hdr',
      intensity: 'pro',
      sharpnessOffset: 0,
      hdrOffset: 0,
    },
    tv: {
      enabled: false,
      profile: 'auto',
      intensity: 'pro',
      sharpnessOffset: 0,
      hdrOffset: 0,
    },
    cine: {
      enabled: false,
      profile: 'auto',
      intensity: 'pro',
      sharpnessOffset: 0,
      hdrOffset: 0,
    },
  };
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function sanitizeCategoryConfig(
  raw: Partial<CategoryImageEnhancerConfig> | undefined,
  fallback: CategoryImageEnhancerConfig
): CategoryImageEnhancerConfig {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const validProfiles: EnhancerProfileId[] = ['auto', 'cinema_hdr', 'sports_hdr', 'sd_rescue', 'dehaze', 'cartoon'];
  const validIntensities: EnhancerIntensity[] = ['soft', 'pro', 'max'];
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : fallback.enabled,
    profile: validProfiles.includes(raw.profile as EnhancerProfileId)
      ? (raw.profile as EnhancerProfileId)
      : fallback.profile,
    intensity: validIntensities.includes(raw.intensity as EnhancerIntensity)
      ? (raw.intensity as EnhancerIntensity)
      : fallback.intensity,
    sharpnessOffset: clamp(
      typeof raw.sharpnessOffset === 'number' ? raw.sharpnessOffset : fallback.sharpnessOffset,
      -0.35,
      0.35
    ),
    hdrOffset: clamp(
      typeof raw.hdrOffset === 'number' ? raw.hdrOffset : fallback.hdrOffset,
      -0.35,
      0.35
    ),
  };
}

export function loadImageEnhancerByCategory(): ImageEnhancerByCategory {
  const defaults = createDefaultImageEnhancerByCategory();
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(IMAGE_ENHANCER_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ImageEnhancerByCategory>;
    const futbolCfg = sanitizeCategoryConfig(parsed.futbol, defaults.futbol);
    // Upgrade legacy saved 'auto' on sports category to explicit Fútbol HDR
    if (futbolCfg.profile === 'auto') {
      futbolCfg.profile = 'sports_hdr';
    }
    return {
      futbol: futbolCfg,
      tv: sanitizeCategoryConfig(parsed.tv, defaults.tv),
      cine: sanitizeCategoryConfig(parsed.cine, defaults.cine),
    };
  } catch {
    return defaults;
  }
}

export function saveImageEnhancerByCategory(state: ImageEnhancerByCategory): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(IMAGE_ENHANCER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

const SPORTS_TITLE_PATTERN =
  /\b(vs\.?|liga|laliga|hypermotion|champions|uefa|premier|bundesliga|serie a|copa del rey|f[uú]tbol|futbol|dazn|movistar\s*(?:laliga|champions|deportes|vamos|hypermotion|golf|f1|nba|motogp)|m\+\s*(?:laliga|champions|deportes|vamos)|eurosport|teledeporte|\btdp\b|esport\s*3|real\s*madrid\s*tv|\brmtv\b|barca\s*tv|vamos|tnt\s*sports|sky\s*sports|dsports|espn|gol\b|gol\s*play|beinsports|bein|\bf1\b|formula\s*1|motogp|\bnba\b|\bufc\b|tenis|cricket|deportes|golf|match|partido)\b/i;

export function resolveEnhancerCategory(input: {
  isLive: boolean;
  hasMatchContext?: boolean;
  activeWorld?: string;
  title?: string;
  subtitle?: string;
}): EnhancerCategory {
  if (input.hasMatchContext) return 'futbol';

  const world = String(input.activeWorld || '').toLowerCase();
  if (world === 'futbol' || world === 'champions' || world === 'movistardazn') return 'futbol';

  const combinedText = `${input.title || ''} ${input.subtitle || ''}`;
  if (input.isLive && SPORTS_TITLE_PATTERN.test(combinedText)) {
    return 'futbol';
  }

  if (
    input.isLive ||
    world === 'tv' ||
    world === 'atresplayer' ||
    world === 'hktw' ||
    world === 'rbtv' ||
    world === 'belix'
  ) {
    return 'tv';
  }

  return 'cine';
}

export function shouldBypassWebGlEnhancer(isTvMode = false, userAgentOverride?: string): boolean {
  if (isTvMode) return true;
  if (userAgentOverride !== undefined) {
    return /NaimCineGoogleTV|GoogleTV|Android TV|BRAVIA|AFTB|AFTT|AFTM|AFTKA|SmartTV|SMART-TV|Tizen|SamsungBrowser.*TV|Web0S|webOS|NetCast|VIDAA|HbbTV|AppleTV/i.test(
      userAgentOverride
    );
  }
  return isGoogleTvEnvironment();
}

export function resolveEffectiveProfile(
  profile: EnhancerProfileId,
  category: EnhancerCategory,
  streamHeightPx?: number | null
): ResolvedEnhancerProfileId {
  if (profile !== 'auto') return profile;
  if (typeof streamHeightPx === 'number' && streamHeightPx > 0 && streamHeightPx <= 576) {
    return 'sd_rescue';
  }
  if (category === 'futbol') return 'sports_hdr';
  if (category === 'tv') return 'sports_hdr';
  return 'cinema_hdr';
}

/** Strength of the spatial veil recovery, independent of global contrast. */
export function getDehazeStrength(intensity: EnhancerIntensity): number {
  return intensity === 'soft' ? 0.42 : intensity === 'max' ? 0.94 : 0.72;
}

/** Strength of the studio cel-shading & ink-contour cartoon effect. */
export function getCartoonStrength(intensity: EnhancerIntensity): number {
  return intensity === 'soft' ? 0.52 : intensity === 'max' ? 1.0 : 0.82;
}

export function buildNormalizedConvolveKernel(sharpenAmount: number): string {
  // 4-neighbor Laplacian sharpen kernel: [0, -k, 0, -k, 1 + 4k, -k, 0, -k, 0]
  // Exact sum stays 1.0000 so average image brightness never drifts.
  const k = clamp(sharpenAmount * 0.24, 0, 0.34);
  if (k <= 0.005) {
    return '0 0 0 0 1 0 0 0 0';
  }
  const edge = -Number(k.toFixed(4));
  const center = Number((1 - 4 * edge).toFixed(4));
  return `0 ${edge} 0 ${edge} ${center} ${edge} 0 ${edge} 0`;
}

function buildLegacyFallbackParams(
  category: EnhancerCategory,
  legacyFilterPreset: LegacyVideoFilterPreset
): EnhancerTuningParams {
  let contrast = 1;
  let brightness = 1;
  let saturation = 1;
  let hdrTone = 0;
  let vibrance = 0;

  if (legacyFilterPreset === 'oled') {
    contrast = 1.12;
    brightness = 0.97;
    saturation = 1.1;
    hdrTone = 0.25;
  } else if (legacyFilterPreset === 'vivid') {
    contrast = 1.08;
    saturation = 1.24;
    vibrance = 0.22;
  } else if (legacyFilterPreset === 'technicolor') {
    contrast = 1.11;
    saturation = 1.3;
    hdrTone = 0.3;
  } else if (legacyFilterPreset === 'cyberpunk') {
    contrast = 1.14;
    saturation = 1.28;
    vibrance = 0.25;
  }

  const cssOnlyFilter =
    legacyFilterPreset === 'none'
      ? 'none'
      : `contrast(${contrast.toFixed(2)}) brightness(${brightness.toFixed(2)}) saturate(${saturation.toFixed(2)})`;

  return {
    enabled: legacyFilterPreset !== 'none',
    category,
    requestedProfile: 'auto',
    effectiveProfile: category === 'futbol' ? 'sports_hdr' : 'cinema_hdr',
    intensity: 'pro',
    sharpen: 0,
    hdrTone,
    shadowLift: 0,
    deblock: 0,
    vibrance,
    contrast,
    brightness,
    saturation,
    skinProtect: 0.75,
    turfPop: 0.2,
    svgConvolveKernel: '0 0 0 0 1 0 0 0 0',
    svgFilterCss: cssOnlyFilter,
    cssOnlyFilter,
  };
}

export function resolveEffectiveEnhancerParams(input: {
  config: CategoryImageEnhancerConfig;
  category: EnhancerCategory;
  streamHeightPx?: number | null;
  legacyFilterPreset?: LegacyVideoFilterPreset;
}): EnhancerTuningParams {
  const { config, category, streamHeightPx, legacyFilterPreset = 'none' } = input;

  if (!config.enabled) {
    return buildLegacyFallbackParams(category, legacyFilterPreset);
  }

  const effectiveProfile = resolveEffectiveProfile(config.profile, category, streamHeightPx);
  const base = PROFILE_BASE_CURVES[effectiveProfile];
  const mult = INTENSITY_MULTIPLIERS[config.intensity] ?? 1;

  // Slightly scale sharpening up if Auto detects SD resolution even inside non-sd_rescue
  const autoSdBoost =
    config.profile === 'auto' && typeof streamHeightPx === 'number' && streamHeightPx > 0 && streamHeightPx <= 576
      ? 0.14
      : 0;

  const sharpen = clamp(base.sharpen * mult + config.sharpnessOffset + autoSdBoost, 0, 1.35);
  const hdrTone = clamp(base.hdrTone * mult + config.hdrOffset, 0, 1.0);
  const shadowLift = effectiveProfile === 'dehaze' ? 0 : clamp(base.shadowLift * (0.7 + 0.3 * mult) + config.hdrOffset * 0.16, 0, 0.36);
  const deblock = clamp(base.deblock * mult, 0, 0.72);
  const vibrance = clamp(base.vibrance * mult, 0, 0.65);

  const contrastDelta = (base.contrast - 1) * mult + config.hdrOffset * 0.22;
  const contrast = clamp(1 + contrastDelta, 0.88, effectiveProfile === 'dehaze' ? 1.42 : 1.34);

  const brightnessDelta = (base.brightness - 1) * mult + config.hdrOffset * 0.04;
  const brightness = clamp(1 + brightnessDelta, effectiveProfile === 'dehaze' ? 0.98 : 0.92, 1.14);

  const saturationDelta = (base.saturation - 1) * (0.75 + 0.25 * mult);
  const saturation = clamp(1 + saturationDelta, 0.90, effectiveProfile === 'cartoon' ? 1.42 : 1.36);

  const svgConvolveKernel = buildNormalizedConvolveKernel(sharpen);
  const cssTone = `contrast(${contrast.toFixed(3)}) brightness(${brightness.toFixed(3)}) saturate(${saturation.toFixed(3)})`;
  const svgFilterCss =
    effectiveProfile === 'cartoon' || sharpen > 0.05
      ? `url(#${SVG_ENHANCER_FILTER_ID}) ${cssTone}`
      : cssTone;

  return {
    enabled: true,
    category,
    requestedProfile: config.profile,
    effectiveProfile,
    intensity: config.intensity,
    sharpen: Number(sharpen.toFixed(3)),
    hdrTone: Number(hdrTone.toFixed(3)),
    shadowLift: Number(shadowLift.toFixed(3)),
    deblock: Number(deblock.toFixed(3)),
    vibrance: Number(vibrance.toFixed(3)),
    contrast: Number(contrast.toFixed(3)),
    brightness: Number(brightness.toFixed(3)),
    saturation: Number(saturation.toFixed(3)),
    skinProtect: base.skinProtect,
    turfPop: base.turfPop,
    svgConvolveKernel,
    svgFilterCss,
    cssOnlyFilter: cssTone,
  };
}

export function getEnhancerCategoryLabel(category: EnhancerCategory, lang: AppLanguage): string {
  if (category === 'futbol') {
    return pickLang(lang, {
      es: 'Fútbol en directo',
      ca: 'Futbol en directe',
      en: 'Live Football',
    });
  }
  if (category === 'tv') {
    return pickLang(lang, {
      es: 'Canales de TV',
      ca: 'Canals de TV',
      en: 'TV Channels',
    });
  }
  return pickLang(lang, {
    es: 'Cine y Series',
    ca: 'Cinema i Sèries',
    en: 'Movies & Series',
  });
}

export function getEnhancerProfileLabel(profile: EnhancerProfileId, lang: AppLanguage): string {
  switch (profile) {
    case 'auto':
      return pickLang(lang, { es: 'Auto Pro', ca: 'Auto Pro', en: 'Auto Pro' });
    case 'cinema_hdr':
      return pickLang(lang, { es: 'HDR Cine', ca: 'HDR Cinema', en: 'Cinema HDR' });
    case 'sports_hdr':
      return pickLang(lang, { es: 'Fútbol HDR', ca: 'Futbol HDR', en: 'Sports HDR' });
    case 'dehaze':
      return pickLang(lang, { es: 'Antiniebla', ca: 'Antiboira', en: 'Dehaze' });
    case 'cartoon':
      return pickLang(lang, { es: 'Dibujos', ca: 'Dibuixos', en: 'Cartoon' });
    case 'sd_rescue':
      return pickLang(lang, { es: 'Rescate SD', ca: 'Rescat SD', en: 'SD Rescue' });
  }
}

export function getEnhancerIntensityLabel(intensity: EnhancerIntensity, lang: AppLanguage): string {
  switch (intensity) {
    case 'soft':
      return pickLang(lang, { es: 'Suave', ca: 'Suau', en: 'Soft' });
    case 'pro':
      return 'Pro';
    case 'max':
      return pickLang(lang, { es: 'Máximo', ca: 'Màxim', en: 'Max' });
  }
}
