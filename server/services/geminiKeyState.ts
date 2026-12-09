import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { logger } from '../utils/logger.ts';
import { isFeatureFlagEnabledSync } from './featureFlags.ts';

const CIRCUIT_TTL_MS = 15 * 60_000;

let circuitBrokenUntil = 0;
let circuitKeyHash = '';
let circuitLoggedForHash = '';

export function getSanitizedGeminiApiKey(): string {
  let raw = String(process.env.GEMINI_API_KEY || '').trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1).trim();
  }
  return raw;
}

function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

export function isGeminiKeyCircuitOpen(): boolean {
  const key = getSanitizedGeminiApiKey();
  if (!key) return true;
  const h = hashKey(key);
  if (h !== circuitKeyHash) {
    circuitBrokenUntil = 0;
    circuitKeyHash = '';
    circuitLoggedForHash = '';
    return false;
  }
  if (Date.now() >= circuitBrokenUntil) {
    circuitBrokenUntil = 0;
    circuitLoggedForHash = '';
    return false;
  }
  return true;
}

export function isGeminiAuthOrKeyError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null
        ? JSON.stringify(err)
        : String(err || '');
  const statusFromErr =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 0;

  if (statusFromErr === 401 || statusFromErr === 403) return true;
  return /API_KEY_INVALID|API key not valid|API_KEY_EXPIRED|PERMISSION_DENIED|spending\s*cap|ai\.studio\/spend|\b401\b|\b403\b/i.test(
    msg
  );
}

export function markGeminiKeyUnavailableIfAuthError(err: unknown, context: string): boolean {
  if (!isGeminiAuthOrKeyError(err)) return false;
  const key = getSanitizedGeminiApiKey();
  const h = key ? hashKey(key) : 'empty';
  circuitKeyHash = h;
  circuitBrokenUntil = Date.now() + CIRCUIT_TTL_MS;
  if (circuitLoggedForHash !== h) {
    circuitLoggedForHash = h;
    logger.info({ context }, 'gemini_key_unavailable_local_fallback_active');
  }
  return true;
}

export function createGeminiClientSafe(options?: { apiVersion?: string }): GoogleGenAI | null {
  if (!isFeatureFlagEnabledSync('gemini_ai_enabled')) return null;
  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey || isGeminiKeyCircuitOpen()) return null;
  return new GoogleGenAI({
    apiKey,
    ...(options?.apiVersion ? { apiVersion: options.apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'riffantv-server',
      },
    },
  });
}

export function resetGeminiKeyCircuitForTests(): void {
  circuitBrokenUntil = 0;
  circuitKeyHash = '';
  circuitLoggedForHash = '';
}
