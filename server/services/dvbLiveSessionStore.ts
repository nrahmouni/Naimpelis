import fs from 'fs';
import path from 'path';
import type { ChildProcess } from 'child_process';
import { LruTtlCache } from '../utils/lruCache.ts';
import {
  buildDvbSessionKey,
  extractHighestDvbSegmentSeq,
  getDvbHostKey,
  getXtreamSlotKey,
  isXtreamLiveStreamUrl,
  markDvbUpstreamDown,
  normalizeDvbUpstream,
} from '../routes/proxies/dvbUpstreamHelpers.ts';
import { videoTranscodeGuard } from './videoTranscodeGuard.ts';
import {
  markStreamCleanClose,
  reportStreamInterruption,
} from './streamStabilityTracker.ts';

export interface LiveDvbRelaySession {
  key: string;
  upstreamUrl: string;
  referer: string;
  dir: string;
  proc: ChildProcess;
  abortController?: AbortController;
  startedAt: number;
  lastAccessAt: number;
  lastPlaylistMtimeMs: number;
  readyPromise: Promise<boolean>;
  dead: boolean;
  startNumber: number;
  restartCount: number;
}

export interface DvbSessionUpstreamRecord {
  upstreamUrl: string;
  profile: 'hd' | 'fast' | 'iptv';
  referer: string;
  lastMaxSeq?: number;
  restartCount?: number;
}

export const DVB_LIVE_ROOT = '/tmp/naim-dvb-live';
export const MAX_LIVE_DVB_SESSIONS = 6;
/**
 * #15 (auditoría 100 puntos): 45s sin peticiones de segmentos ⇒ el reaper mata
 * el proceso FFmpeg con SIGKILL limpio y purga el directorio de sesión, evitando
 * procesos huérfanos y disco lleno en ejecuciones prolongadas.
 */
export const DVB_SESSION_IDLE_MS = 45_000;

export const liveDvbSessions = new Map<string, LiveDvbRelaySession>();
export const dvbSessionUpstreamMeta = new LruTtlCache<string, DvbSessionUpstreamRecord>(
  200,
  24 * 60 * 60 * 1000
);

let dvbLiveRootPrepared = false;
let dvbSessionReaper: ReturnType<typeof setInterval> | null = null;

/**
 * Limpieza perezosa: no se toca /tmp al importar el módulo. Se ejecuta una sola
 * vez, antes de crear la primera sesión DVB, para no borrar directorios de otro
 * proceso o durante la carga de tests/workers.
 */
export function ensureDvbLiveRootReady(): void {
  if (dvbLiveRootPrepared) return;
  dvbLiveRootPrepared = true;
  try {
    if (fs.existsSync(DVB_LIVE_ROOT)) {
      fs.rmSync(DVB_LIVE_ROOT, { recursive: true, force: true });
    }
  } catch {
    // El directorio se recreará por sesión; un residuo previo no debe tumbar el arranque.
  }
}

export function captureSessionLastMaxSeq(key: string, dir: string): void {
  const remembered = dvbSessionUpstreamMeta.get(key);
  if (!remembered) return;
  const plFile = path.join(dir, 'index.m3u8');
  void fs.promises
    .readFile(plFile, 'utf8')
    .then((raw) => {
      const seq = extractHighestDvbSegmentSeq(raw);
      if (seq >= 0) remembered.lastMaxSeq = Math.max(remembered.lastMaxSeq ?? -1, seq);
    })
    .catch(() => {});
}

export function hasActiveDvbSessionForAccount(rawUpstreamUrl: string): boolean {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  if (!isXtreamLiveStreamUrl(cleanUpstream)) return false;
  const targetSlotKey = getXtreamSlotKey(cleanUpstream);
  for (const sess of liveDvbSessions.values()) {
    if (!sess.dead && getXtreamSlotKey(sess.upstreamUrl) === targetSlotKey) return true;
  }
  return false;
}

export function hasActiveDvbSessionForProviderHost(baseUrl: string): boolean {
  const targetHost = getDvbHostKey(baseUrl);
  if (!targetHost) return false;
  const now = Date.now();
  for (const sess of liveDvbSessions.values()) {
    if (
      !sess.dead &&
      now - sess.lastAccessAt < DVB_SESSION_IDLE_MS + 10_000 &&
      getDvbHostKey(sess.upstreamUrl) === targetHost
    ) {
      return true;
    }
  }
  return false;
}

export function getActiveDvbSessionPath(
  rawUpstreamUrl: string,
  profile: 'hd' | 'fast' | 'iptv' = 'hd',
  touchSession = false
): string | null {
  const sessionKey = buildDvbSessionKey(rawUpstreamUrl, profile);
  const existing = liveDvbSessions.get(sessionKey);
  if (!existing || existing.dead) return null;
  if (existing.lastPlaylistMtimeMs > 0 && Date.now() - existing.lastPlaylistMtimeMs < 28_000) {
    if (touchSession) existing.lastAccessAt = Date.now();
    return `/api/dvb-live/${sessionKey}/index.m3u8`;
  }
  return null;
}

export function hasLiveDvbSessionReady(sessionKey: string): boolean {
  const cleanKey = String(sessionKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const existing = liveDvbSessions.get(cleanKey);
  return Boolean(
    existing &&
      !existing.dead &&
      existing.lastPlaylistMtimeMs > 0 &&
      Date.now() - existing.lastPlaylistMtimeMs < 32_000
  );
}

export function destroyLiveDvbSession(key: string): void {
  const sess = liveDvbSessions.get(key);
  videoTranscodeGuard.releaseSlot(`dvb:${key}`);
  markStreamCleanClose(`dvb:${key}`);
  if (!sess) return;
  captureSessionLastMaxSeq(key, sess.dir);
  sess.dead = true;
  liveDvbSessions.delete(key);
  try {
    sess.abortController?.abort();
  } catch {
    // ignore abort race
  }
  try {
    sess.proc.kill('SIGKILL');
  } catch {
    // ignore kill race
  }
  void fs.promises.rm(sess.dir, { recursive: true, force: true }).catch(() => {});
}

export function destroyAllLiveDvbSessions(): number {
  const keys = Array.from(liveDvbSessions.keys());
  for (const key of keys) destroyLiveDvbSession(key);
  return keys.length;
}

export const getActiveDvbSessionCount = (): number => liveDvbSessions.size;

export function startDvbSessionReaper(): void {
  if (dvbSessionReaper) return;
  dvbSessionReaper = setInterval(() => {
    const now = Date.now();
    videoTranscodeGuard.sweepStale(now);
    for (const [key, sess] of liveDvbSessions.entries()) {
      if (sess.dead || now - sess.lastAccessAt > DVB_SESSION_IDLE_MS) {
        destroyLiveDvbSession(key);
        continue;
      }
      if (now - sess.startedAt > 15_000) {
        const plFile = path.join(sess.dir, 'index.m3u8');
        void fs.promises
          .stat(plFile)
          .then((st) => {
            sess.lastPlaylistMtimeMs = st.mtimeMs;
            if (!sess.dead && Date.now() - st.mtimeMs > 45_000) {
              reportStreamInterruption(`dvb:${key}`, {
                cutReason: 'dvb_playlist_stalled',
                component: 'ffmpeg',
                level: 'error',
                url: sess.upstreamUrl,
                channelName: key,
              });
              if (Date.now() - sess.startedAt < 20_000) {
                markDvbUpstreamDown(sess.upstreamUrl, 'Live HLS playlist stalled', 15_000);
              }
              destroyLiveDvbSession(key);
            }
          })
          .catch(() => {
            // ignore if playlist not yet initialized
          });
      }
    }
  }, 5_000);
  dvbSessionReaper.unref?.();
}

export function stopDvbSessionReaper(): void {
  if (!dvbSessionReaper) return;
  clearInterval(dvbSessionReaper);
  dvbSessionReaper = null;
}

export function shutdownDvbLiveSessions(): number {
  stopDvbSessionReaper();
  return destroyAllLiveDvbSessions();
}
