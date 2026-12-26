import crypto from 'node:crypto';
import type { CleanVodUpstreamHeaders } from './urlSafety.ts';
import { isValidHttpUrl } from './urlSafety.ts';

export type CleanVodResourceKind = 'm3u8' | 'seg' | 'mp4' | 'sub';

export interface CleanVodResourceEntry {
  url: string;
  kind: CleanVodResourceKind;
  headers: CleanVodUpstreamHeaders;
  sourceUrl?: string;
  registeredAt: number;
}

export interface CleanVodSession {
  id: string;
  createdAt: number;
  lastAccessAt: number;
  defaultHeaders: CleanVodUpstreamHeaders;
  resources: Map<string, CleanVodResourceEntry>;
  urlToToken: Map<string, string>;
  segmentSequences: Map<string, string[]>;
  tokenLocation: Map<string, { seqId: string; index: number }>;
}

export interface CleanVodSessionStoreOptions {
  maxSessions?: number;
  maxResourcesPerSession?: number;
  sessionTtlMs?: number;
}

const DEFAULT_MAX_SESSIONS = 160;
const DEFAULT_MAX_RESOURCES_PER_SESSION = 6_000;
const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

export class CleanVodSessionStore {
  private sessions = new Map<string, CleanVodSession>();
  private readonly maxSessions: number;
  private readonly maxResourcesPerSession: number;
  private readonly sessionTtlMs: number;

  constructor(opts?: CleanVodSessionStoreOptions) {
    this.maxSessions = opts?.maxSessions ?? DEFAULT_MAX_SESSIONS;
    this.maxResourcesPerSession = opts?.maxResourcesPerSession ?? DEFAULT_MAX_RESOURCES_PER_SESSION;
    this.sessionTtlMs = opts?.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  }

  createSession(defaultHeaders: CleanVodUpstreamHeaders = {}): CleanVodSession {
    const now = Date.now();
    this.pruneExpired(now);

    while (this.sessions.size >= this.maxSessions) {
      const oldestKey = this.sessions.keys().next().value;
      if (!oldestKey) break;
      this.sessions.delete(oldestKey);
    }

    const id = crypto.randomBytes(12).toString('base64url');
    const session: CleanVodSession = {
      id,
      createdAt: now,
      lastAccessAt: now,
      defaultHeaders: { ...defaultHeaders },
      resources: new Map(),
      urlToToken: new Map(),
      segmentSequences: new Map(),
      tokenLocation: new Map(),
    };
    this.sessions.set(id, session);
    return session;
  }

  getSession(sessionId: string): CleanVodSession | null {
    if (!sessionId || sessionId.length > 64) return null;
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const now = Date.now();
    if (now - session.lastAccessAt > this.sessionTtlMs) {
      this.sessions.delete(sessionId);
      return null;
    }
    session.lastAccessAt = now;
    this.sessions.delete(sessionId);
    this.sessions.set(sessionId, session);
    return session;
  }

  registerResource(
    sessionId: string,
    rawUrl: string,
    kind: CleanVodResourceKind,
    overrideHeaders?: CleanVodUpstreamHeaders,
    sourceUrl?: string
  ): string | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    if (!isValidHttpUrl(rawUrl)) return null;

    const mergedHeaders: CleanVodUpstreamHeaders = overrideHeaders
      ? { ...session.defaultHeaders, ...overrideHeaders }
      : session.defaultHeaders;

    const cacheKey = `${kind}|${rawUrl}`;
    const existingToken = session.urlToToken.get(cacheKey);
    if (existingToken && session.resources.has(existingToken)) {
      const existing = session.resources.get(existingToken);
      if (existing) {
        existing.headers = mergedHeaders;
        if (sourceUrl) existing.sourceUrl = sourceUrl;
        existing.registeredAt = Date.now();
      }
      return existingToken;
    }

    while (session.resources.size >= this.maxResourcesPerSession) {
      const oldestToken = session.resources.keys().next().value;
      if (!oldestToken) break;
      const oldEntry = session.resources.get(oldestToken);
      session.resources.delete(oldestToken);
      if (oldEntry) {
        session.urlToToken.delete(`${oldEntry.kind}|${oldEntry.url}`);
      }
    }

    const token = crypto
      .createHash('sha256')
      .update(`${sessionId}|${kind}|${rawUrl}`)
      .digest('base64url')
      .slice(0, 18);

    session.resources.set(token, {
      url: rawUrl,
      kind,
      headers: mergedHeaders,
      ...(sourceUrl ? { sourceUrl } : {}),
      registeredAt: Date.now(),
    });
    session.urlToToken.set(cacheKey, token);
    return token;
  }

  resolveResource(
    sessionId: string,
    token: string,
    expectedKind?: CleanVodResourceKind
  ): CleanVodResourceEntry | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    if (!token || token.length > 64) return null;
    const entry = session.resources.get(token);
    if (!entry) return null;
    if (expectedKind && entry.kind !== expectedKind) return null;
    return entry;
  }

  recordPlaylistSequence(sessionId: string, seqId: string, tokens: string[]): void {
    const session = this.getSession(sessionId);
    if (!session || tokens.length === 0) return;
    if (session.segmentSequences.size >= 8 && !session.segmentSequences.has(seqId)) {
      const oldestSeq = session.segmentSequences.keys().next().value;
      if (oldestSeq) session.segmentSequences.delete(oldestSeq);
    }
    session.segmentSequences.set(seqId, tokens);
    for (let i = 0; i < tokens.length; i++) {
      session.tokenLocation.set(tokens[i], { seqId, index: i });
    }
  }

  getNextTokens(sessionId: string, currentToken: string, count: number): string[] {
    const session = this.getSession(sessionId);
    if (!session || count <= 0) return [];
    const loc = session.tokenLocation.get(currentToken);
    if (!loc) return [];
    const seq = session.segmentSequences.get(loc.seqId);
    if (!seq) return [];
    const next: string[] = [];
    for (let offset = 1; offset <= count; offset++) {
      const tok = seq[loc.index + offset];
      if (!tok) break;
      next.push(tok);
    }
    return next;
  }

  getTrackUrlsByHosts(sessionId: string, hosts: string[]): string[] {
    const session = this.getSession(sessionId);
    if (!session || hosts.length === 0) return [];
    const normalized = new Set(hosts.map((h) => h.trim().toLowerCase()).filter(Boolean));
    const matched = new Set<string>();
    for (const entry of session.resources.values()) {
      if (entry.kind !== 'm3u8' && entry.kind !== 'mp4') continue;
      try {
        const host = new URL(entry.url).hostname.toLowerCase();
        if (normalized.has(host)) {
          matched.add(entry.url);
          if (entry.sourceUrl) {
            matched.add(entry.sourceUrl);
          }
        }
      } catch {
        // Ignore malformed entries
      }
    }
    return Array.from(matched);
  }

  deleteSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  getStats(): { activeSessions: number; totalResources: number } {
    let totalResources = 0;
    for (const s of this.sessions.values()) {
      totalResources += s.resources.size;
    }
    return { activeSessions: this.sessions.size, totalResources };
  }

  private pruneExpired(now: number): void {
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.lastAccessAt > this.sessionTtlMs) {
        this.sessions.delete(id);
      }
    }
  }
}

export const cleanVodSessionStore = new CleanVodSessionStore();
