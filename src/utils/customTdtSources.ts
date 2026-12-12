import type { StreamTrack } from '../types';

export interface CustomTdtBackupEntry {
  id: string;
  channelKey: string;
  label: string;
  url: string;
  addedAt: number;
}

const CUSTOM_TDT_BACKUPS_KEY = 'riffan_custom_tdt_backups_v1';

export function extractTrackHostKey(url?: string | null): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw, 'https://riffantv.local');
    const nestedUrl = parsed.searchParams.get('url') || parsed.searchParams.get('target');
    if (nestedUrl) {
      const inner = new URL(nestedUrl);
      return inner.hostname.toLowerCase();
    }
    return parsed.hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function getCustomTdtBackups(channelKey?: string): CustomTdtBackupEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_TDT_BACKUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = (parsed as CustomTdtBackupEntry[]).filter(
      (item) => item && typeof item.url === 'string' && typeof item.channelKey === 'string'
    );
    if (!channelKey) return valid;
    const norm = channelKey.trim().toLowerCase();
    return valid.filter((item) => item.channelKey.trim().toLowerCase() === norm);
  } catch {
    return [];
  }
}

export function saveCustomTdtBackup(
  channelKey: string,
  url: string,
  label = 'Respaldo personalizado'
): CustomTdtBackupEntry[] {
  const cleanKey = channelKey.trim().toLowerCase();
  const cleanUrl = url.trim();
  if (!cleanKey || !cleanUrl) return getCustomTdtBackups();
  const existing = getCustomTdtBackups().filter(
    (entry) => !(entry.channelKey.trim().toLowerCase() === cleanKey && entry.url === cleanUrl)
  );
  const next: CustomTdtBackupEntry[] = [
    {
      id: `tdt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      channelKey: cleanKey,
      label: label.trim() || 'Respaldo personalizado',
      url: cleanUrl,
      addedAt: Date.now(),
    },
    ...existing,
  ].slice(0, 60);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_TDT_BACKUPS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function removeCustomTdtBackup(idOrUrl: string): CustomTdtBackupEntry[] {
  const next = getCustomTdtBackups().filter(
    (entry) => entry.id !== idOrUrl && entry.url !== idOrUrl
  );
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_TDT_BACKUPS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function mergeCustomTdtTracks(
  channelKeyOrName: string,
  baseTracks: StreamTrack[]
): StreamTrack[] {
  const customEntries = getCustomTdtBackups(channelKeyOrName);
  if (customEntries.length === 0) return baseTracks;
  const seen = new Set(baseTracks.map((t) => t.sourceUrl));
  const extra: StreamTrack[] = customEntries
    .filter((entry) => !seen.has(entry.url))
    .map((entry, idx) => ({
      id: `custom-tdt-${entry.id}-${idx}`,
      label: entry.label || 'Custom HD',
      lang: 'ES',
      quality: 'HD',
      sourceUrl: entry.url,
      mode: entry.url.includes('.m3u8') ? 'hls' : 'direct',
    }));
  return [...baseTracks, ...extra];
}
