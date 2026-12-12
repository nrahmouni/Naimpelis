import type { AppLanguage } from '../types';
import { pickLang } from './i18n';

export function getDeviceTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string') return tz;
  } catch {
    // Fallback to UTC when Intl timeZone is unavailable
  }
  return 'Europe/Madrid';
}

export function resolveSafeTimeZone(timeZone?: string): string {
  const candidate = (timeZone || '').trim() || getDeviceTimeZone();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

function toLocale(lang: AppLanguage | string): string {
  if (lang === 'ca') return 'ca-ES';
  if (lang === 'en') return 'en-GB';
  if (lang === 'zh') return 'zh-CN';
  return 'es-ES';
}

function parseDateInput(input: string | number | Date): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number') {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatLocalIsoDate(dateInput: Date | string | number, timeZone?: string): string {
  const d = parseDateInput(dateInput) ?? new Date();
  const tz = resolveSafeTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${day}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function formatLocalDateKey(dateInput: Date | string | number, timeZone?: string): string {
  return formatLocalIsoDate(dateInput, timeZone).replace(/-/g, '');
}

export function formatLocalKickoffTime(
  kickoffSource?: string | number | Date | null,
  fallbackText?: string,
  timeZone?: string
): string {
  const cleanFallback = (fallbackText || '').trim();
  if (kickoffSource === null || kickoffSource === undefined || kickoffSource === '') {
    return cleanFallback || '--:--';
  }
  const d = parseDateInput(kickoffSource);
  if (!d) return cleanFallback || '--:--';
  const tz = resolveSafeTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat('es-ES', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return cleanFallback || '--:--';
  }
}

export function formatLocalKickoffDateLabel(
  kickoffSource?: string | number | Date | null,
  fallbackLabel?: string,
  nowMs: number = Date.now(),
  timeZone?: string,
  lang: AppLanguage = 'es'
): string {
  const cleanFallback = (fallbackLabel || '').trim();
  if (kickoffSource === null || kickoffSource === undefined || kickoffSource === '') {
    return cleanFallback;
  }
  const d = parseDateInput(kickoffSource);
  if (!d) return cleanFallback;
  const tz = resolveSafeTimeZone(timeZone);
  const nowDate = new Date(nowMs);
  const targetKey = formatLocalIsoDate(d, tz);
  const todayKey = formatLocalIsoDate(nowDate, tz);
  const tomorrowKey = formatLocalIsoDate(new Date(nowMs + 86_400_000), tz);

  if (targetKey === todayKey) {
    return 'Hoy';
  }
  if (targetKey === tomorrowKey) {
    return pickLang(lang, { es: 'Mañana', ca: 'Demà', en: 'Tomorrow', zh: '明天', rif: 'Tiwecca' });
  }
  try {
    return new Intl.DateTimeFormat(toLocale(lang), {
      timeZone: tz,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d);
  } catch {
    return cleanFallback || targetKey;
  }
}

export function formatMinutesUntilKickoff(
  kickoffSource?: number | string | Date | null,
  nowMs: number = Date.now(),
  lang: AppLanguage = 'es'
): string {
  if (kickoffSource === null || kickoffSource === undefined || kickoffSource === '') {
    return '';
  }
  let diffMin: number;
  if (typeof kickoffSource === 'number' && Math.abs(kickoffSource) < 10_000_000) {
    diffMin = Math.round(kickoffSource);
  } else {
    const d = parseDateInput(kickoffSource);
    if (!d) return '';
    diffMin = Math.round((d.getTime() - nowMs) / 60_000);
  }

  if (diffMin <= 0 || diffMin > 24 * 60) {
    return '';
  }
  if (diffMin < 60) {
    return pickLang(lang, {
      es: `En ${diffMin} min`,
      ca: `En ${diffMin} min`,
      en: `In ${diffMin}m`,
      zh: `${diffMin}分钟后`,
      rif: `Di ${diffMin} dqiqa`,
    });
  }
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return pickLang(lang, {
    es: mins > 0 ? `En ${hours}h ${mins}m` : `En ${hours}h`,
    ca: mins > 0 ? `En ${hours}h ${mins}m` : `En ${hours}h`,
    en: mins > 0 ? `In ${hours}h ${mins}m` : `In ${hours}h`,
    zh: mins > 0 ? `${hours}小时${mins}分后` : `${hours}小时后`,
    rif: mins > 0 ? `Di ${hours}s ${mins}m` : `Di ${hours}s`,
  });
}
