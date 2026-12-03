/**
 * @module src/utils/localMatchTime
 * @description Pure helpers for resolving device-local timezone and formatting football dates & kickoff times.
 */

export function getDeviceTimeZone(fallback = 'Europe/Madrid'): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && isValidTimeZone(resolved)) {
      return resolved;
    }
  } catch {
    // ignore Intl environment fallback
  }
  return fallback;
}

export function isValidTimeZone(tz: string): boolean {
  const clean = String(tz || '').trim();
  if (!clean) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: clean }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function resolveSafeTimeZone(tz?: string, fallback = getDeviceTimeZone()): string {
  if (tz && isValidTimeZone(tz)) return tz.trim();
  return isValidTimeZone(fallback) ? fallback : 'Europe/Madrid';
}

function toValidDate(input?: Date | number | string | null): Date | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input <= 0) return null;
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof input === 'string' && input.trim()) {
    const d = new Date(input.trim());
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatLocalIsoDate(
  dateInput?: Date | number | string | null,
  timeZone?: string
): string {
  const tz = resolveSafeTimeZone(timeZone);
  const d = toValidDate(dateInput) || new Date();
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
}

export function formatLocalDateKey(
  dateInput?: Date | number | string | null,
  timeZone?: string
): string {
  return formatLocalIsoDate(dateInput, timeZone).replace(/-/g, '');
}

export function formatLocalKickoffTime(
  kickoffInput?: Date | number | string | null,
  fallbackTime = '',
  timeZone?: string
): string {
  const d = toValidDate(kickoffInput);
  if (!d) return String(fallbackTime || '').trim();
  const tz = resolveSafeTimeZone(timeZone);
  const formatted = new Intl.DateTimeFormat('es-ES', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return formatted === '24:00' ? '00:00' : formatted;
}

export function formatLocalKickoffDateLabel(
  kickoffInput?: Date | number | string | null,
  fallbackLabel = '',
  nowMs: number = Date.now(),
  timeZone?: string
): string {
  const d = toValidDate(kickoffInput);
  if (!d) return String(fallbackLabel || '').trim();
  const tz = resolveSafeTimeZone(timeZone);
  const matchIso = formatLocalIsoDate(d, tz);
  const todayIso = formatLocalIsoDate(nowMs, tz);
  if (matchIso === todayIso) return 'Hoy';
  const tomorrowIso = formatLocalIsoDate(nowMs + 86_400_000, tz);
  if (matchIso === tomorrowIso) return 'Mañana';
  const yesterdayIso = formatLocalIsoDate(nowMs - 86_400_000, tz);
  if (matchIso === yesterdayIso) return 'Ayer';
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: tz,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
    .format(d)
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatMinutesUntilKickoff(
  kickoffInput?: Date | number | string | null,
  nowMs = Date.now()
): string | null {
  const d = toValidDate(kickoffInput);
  if (!d) return null;
  const diffMs = d.getTime() - nowMs;
  if (diffMs <= 0 || diffMs > 24 * 60 * 60 * 1000) return null;
  const diffMins = Math.round(diffMs / 60000);
  if (diffMins < 60) {
    return `Empieza en ${diffMins} min`;
  }
  const hours = Math.floor(diffMins / 60);
  const remainingMins = diffMins % 60;
  return remainingMins === 0 ? `Empieza en ${hours}h` : `Empieza en ${hours}h ${remainingMins}m`;
}
