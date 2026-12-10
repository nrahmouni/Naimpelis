import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getAllProviders } from '../../config/defaultProviders.ts';

export function resolvePersistentArtworkSecret(): string {
  const fromEnv = String(process.env.PROVIDER_ARTWORK_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    return 'test-artwork-seal-secret-key';
  }
  const keyDir = path.resolve(process.cwd(), '.cache');
  const keyFile = path.join(keyDir, 'artwork-seal.key');
  try {
    if (fs.existsSync(keyFile)) {
      const existing = fs.readFileSync(keyFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs.existsSync(keyDir)) fs.mkdirSync(keyDir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(keyFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const ARTWORK_SEAL_KEY = crypto
  .createHash('sha256')
  .update(resolvePersistentArtworkSecret())
  .digest();

function isKnownProviderHostname(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  return getAllProviders({ includeDisabled: true }).some((p) => {
    try {
      return new URL(p.baseUrl).hostname.toLowerCase() === clean;
    } catch {
      return false;
    }
  });
}

export function createOpaqueToken(rawUrl: string): string {
  return crypto.createHash('sha1').update(rawUrl).digest('hex').slice(0, 20);
}

export function encryptOpaqueArtworkToken(rawUrl: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ARTWORK_SEAL_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(rawUrl, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptOpaqueArtworkToken(token: string): string | null {
  try {
    const raw = Buffer.from(String(token || '').trim(), 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', ARTWORK_SEAL_KEY, iv);
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = new URL(decoded);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function sanitizeProviderArtworkUrl(rawValue: unknown): string {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'https:' && !isKnownProviderHostname(hostname)) {
      return parsed.href;
    }
    return `/api/providers/artwork?k=${encodeURIComponent(encryptOpaqueArtworkToken(parsed.href))}`;
  } catch {
    return '';
  }
}
