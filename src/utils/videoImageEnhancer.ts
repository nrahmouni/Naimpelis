import type { AppLanguage } from '../types';
import { pickLang } from './i18n';
import { isTizenTvRuntime } from './tvSpatialNav';
import { isWebOsTvRuntime } from './webosRuntime';

export type EnhancerCategory = 'sports' | 'cinema' | 'live_tv' | 'anime';
export type EnhancerProfileId =
  | 'auto'
  | 'off'
  | 'stadium'
  | 'cinema_hdr'
  | 'sharp_hd'
  | 'anime_clean'
  | 'night_oled';
export type EnhancerIntensity = 'subtle' | 'balanced' | 'vivid' | 'low' | 'medium' | 'high';

export interface EnhancerCategoryConfig {
  enabled: boolean;
  profile: EnhancerProfileId;
  intensity: EnhancerIntensity;
  splitView?: boolean;
  splitPercent?: number;
}

export interface EnhancerTuningParams {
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
  svgConvolveKernel: string;
  cssFilter: string;
}

export const SVG_ENHANCER_FILTER_ID = 'riffan-video-enhancer-filter';

export function resolveEnhancerCategory(params: {
  isLive?: boolean;
  hasMatchContext?: boolean;
  activeWorld?: string;
  title?: string;
}): EnhancerCategory {
  if (params.hasMatchContext || params.activeWorld === 'sports') return 'sports';
  const titleLower = String(params.title || '').toLowerCase();
  if (/anime|manga|shonen|ghibli|sub español/i.test(titleLower)) return 'anime';
  if (params.isLive || params.activeWorld === 'live') return 'live_tv';
  return 'cinema';
}

export function shouldBypassWebGlEnhancer(isTvMode = false): boolean {
  return Boolean(isTvMode || isTizenTvRuntime() || isWebOsTvRuntime());
}

export function getEnhancerCategoryLabel(category: EnhancerCategory, lang: AppLanguage): string {
  switch (category) {
    case 'sports':
      return pickLang(lang, { es: 'Deportes', ca: 'Esports', en: 'Sports', zh: '体育', rif: 'Takurt' });
    case 'live_tv':
      return pickLang(lang, { es: 'TV Directo', ca: 'TV Directe', en: 'Live TV', zh: '直播电视', rif: 'Talfaza' });
    case 'anime':
      return pickLang(lang, { es: 'Anime', ca: 'Anime', en: 'Anime', zh: '动漫', rif: 'Anime' });
    default:
      return pickLang(lang, { es: 'Cine', ca: 'Cinema', en: 'Cinema', zh: '电影', rif: 'Ssinima' });
  }
}

export function getEnhancerProfileLabel(profile: EnhancerProfileId, lang: AppLanguage): string {
  switch (profile) {
    case 'off':
      return pickLang(lang, { es: 'Desactivado', ca: 'Desactivat', en: 'Off', zh: '关闭', rif: 'Yensa' });
    case 'stadium':
      return pickLang(lang, { es: 'Estadio HDR', ca: 'Estadi HDR', en: 'Stadium HDR', zh: '球场 HDR', rif: 'Stadyum HDR' });
    case 'cinema_hdr':
      return pickLang(lang, { es: 'Cine OLED', ca: 'Cinema OLED', en: 'Cinema OLED', zh: '影院 OLED', rif: 'Ssinima OLED' });
    case 'sharp_hd':
      return pickLang(lang, { es: 'Nitidez 4K', ca: 'Nitidesa 4K', en: '4K Crisp', zh: '4K 锐化', rif: '4K Safi' });
    case 'anime_clean':
      return pickLang(lang, { es: 'Anime Puro', ca: 'Anime Pur', en: 'Anime Clean', zh: '动漫净化', rif: 'Anime' });
    case 'night_oled':
      return pickLang(lang, { es: 'Noche OLED', ca: 'Nit OLED', en: 'Night OLED', zh: '夜间 OLED', rif: 'Iḍ OLED' });
    default:
      return pickLang(lang, { es: 'Inteligente', ca: 'Intel·ligent', en: 'Auto Pro', zh: '智能增强', rif: 'Otomatek' });
  }
}

export function getEnhancerIntensityLabel(intensity: EnhancerIntensity, lang: AppLanguage): string {
  if (intensity === 'subtle' || intensity === 'low') {
    return pickLang(lang, { es: 'Suave', ca: 'Suau', en: 'Subtle', zh: '柔和', rif: 'Afessas' });
  }
  if (intensity === 'vivid' || intensity === 'high') {
    return pickLang(lang, { es: 'Intenso', ca: 'Intens', en: 'Vivid', zh: '鲜艳', rif: 'Yeqwa' });
  }
  return pickLang(lang, { es: 'Equilibrado', ca: 'Equilibrat', en: 'Balanced', zh: '均衡', rif: 'Amwan' });
}

function intensityScale(intensity?: EnhancerIntensity): number {
  if (intensity === 'subtle' || intensity === 'low') return 0.6;
  if (intensity === 'vivid' || intensity === 'high') return 1.28;
  return 1.0;
}

export function resolveEffectiveEnhancerParams(input: {
  config?: Partial<EnhancerCategoryConfig>;
  category: EnhancerCategory;
  streamHeightPx?: number;
  legacyFilterPreset?: string;
}): EnhancerTuningParams {
  const cfg = input.config;
  const enabled = Boolean(cfg?.enabled && cfg?.profile !== 'off');
  if (!enabled) {
    return {
      sharpen: 0,
      hdrTone: 0,
      shadowLift: 0,
      deblock: 0,
      vibrance: 0,
      contrast: 1,
      brightness: 1,
      saturation: 1,
      skinProtect: 0.7,
      turfPop: 0,
      svgConvolveKernel: '0 0 0 0 1 0 0 0 0',
      cssFilter: 'none',
    };
  }

  const scale = intensityScale(cfg?.intensity);
  const lowResBoost = (input.streamHeightPx || 1080) <= 720 ? 1.15 : 1.0;
  const profile = cfg?.profile || 'auto';
  const isSports = profile === 'stadium' || (profile === 'auto' && input.category === 'sports');
  const isAnime = profile === 'anime_clean' || (profile === 'auto' && input.category === 'anime');
  const isNight = profile === 'night_oled';

  const sharpen = Math.min(1.0, (isSports ? 0.34 : isAnime ? 0.28 : 0.24) * scale * lowResBoost);
  const hdrTone = Math.min(1.0, (isNight ? 0.16 : 0.24) * scale);
  const shadowLift = Math.min(0.4, (isNight ? 0.08 : 0.12) * scale);
  const deblock = Math.min(0.8, ((input.streamHeightPx || 1080) <= 720 ? 0.35 : 0.15) * scale);
  const vibrance = Math.min(0.6, (isSports ? 0.26 : isAnime ? 0.22 : 0.15) * scale);
  const contrast = 1 + (isNight ? 0.04 : 0.07) * scale;
  const brightness = isNight ? 0.96 : 1 + 0.02 * scale;
  const saturation = 1 + (isSports ? 0.12 : isAnime ? 0.14 : 0.06) * scale;
  const skinProtect = 0.78;
  const turfPop = isSports ? 0.22 * scale : 0;

  const s = Number((sharpen * 0.45).toFixed(3));
  const center = Number((1 + 4 * s).toFixed(3));
  const svgConvolveKernel = `0 ${-s} 0 ${-s} ${center} ${-s} 0 ${-s} 0`;
  const cssFilter = `contrast(${contrast.toFixed(2)}) saturate(${saturation.toFixed(2)}) brightness(${brightness.toFixed(2)})`;

  return {
    sharpen,
    hdrTone,
    shadowLift,
    deblock,
    vibrance,
    contrast,
    brightness,
    saturation,
    skinProtect,
    turfPop,
    svgConvolveKernel,
    cssFilter,
  };
}
