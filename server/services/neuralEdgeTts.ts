/**
 * @module server/services/neuralEdgeTts
 * @description Direct Microsoft Edge Neural TTS WebSocket synthesizer using
 * api.msedgeservices.com with Sec-MS-GEC token signing, automatic clock-skew
 * recovery, 96kbps studio MP3 output, and exact WordBoundary timestamps.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import WebSocket from 'ws';
import { ENV } from '../config/env.ts';
import type {
  CineStudioEmotion,
  CineStudioWordTimestamp,
} from '../../shared/cineStudioTypes.ts';

const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const CHROMIUM_FULL_VERSION = '143.0.3650.75';
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_SEC = 11644473600;
const EDGE_WS_BASE =
  'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1';
const EDGE_ORIGIN = 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold';
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

let clockSkewSec = 0;

export function generateSecMsGec(nowMs = Date.now(), skewSec = clockSkewSec): string {
  const unixSec = nowMs / 1000 + skewSec;
  const roundedWinSec = Math.floor((unixSec + WIN_EPOCH_SEC) / 300) * 300;
  const ticks = roundedWinSec * 1e7;
  return crypto
    .createHash('sha256')
    .update(`${ticks.toFixed(0)}${TRUSTED_CLIENT_TOKEN}`)
    .digest('hex')
    .toUpperCase();
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inferXmlLang(voiceId: string): string {
  const match = /^([a-z]{2}-[A-Z]{2})-/i.exec(voiceId.trim());
  return match ? match[1] : 'es-ES';
}

export interface EdgeNeuralSynthesisResult {
  audioBuffer: Buffer;
  wordTimestamps: CineStudioWordTimestamp[];
}

interface RawMetadataItem {
  Type?: string;
  Data?: {
    Offset?: number;
    Duration?: number;
    text?: {
      Text?: string;
    };
  };
}

function parseWordBoundariesFromMetadataPayload(payload: string): CineStudioWordTimestamp[] {
  const out: CineStudioWordTimestamp[] = [];
  try {
    const parsed = JSON.parse(payload) as { Metadata?: RawMetadataItem[] };
    if (!Array.isArray(parsed.Metadata)) return out;
    for (const item of parsed.Metadata) {
      if (item?.Type !== 'WordBoundary') continue;
      const offset = item.Data?.Offset;
      const duration = item.Data?.Duration;
      const word = item.Data?.text?.Text?.trim();
      if (typeof offset !== 'number' || typeof duration !== 'number' || !word) continue;
      const startSec = Math.max(0, offset / 10_000_000);
      const durSec = Math.max(0.06, duration / 10_000_000);
      out.push({
        text: word,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number((startSec + durSec).toFixed(3)),
      });
    }
  } catch {
    // Ignore non-JSON or partial metadata frame.
  }
  return out;
}

async function runSingleEdgeSynthesis(opts: {
  text: string;
  voiceId: string;
  rateStr: string;
  pitchStr: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ result?: EdgeNeuralSynthesisResult; retryWithClockDate?: string }> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }

    const gec = generateSecMsGec();
    const connId = crypto.randomUUID().replace(/-/g, '');
    const wsUrl =
      `${EDGE_WS_BASE}?Ocp-Apim-Subscription-Key=${TRUSTED_CLIENT_TOKEN}` +
      `&Sec-MS-GEC=${gec}` +
      `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}` +
      `&ConnectionId=${connId}`;

    const ws = new WebSocket(wsUrl, {
      headers: {
        Origin: EDGE_ORIGIN,
        'User-Agent': EDGE_UA,
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      handshakeTimeout: Math.min(6_000, opts.timeoutMs),
    });

    const audioChunks: Buffer[] = [];
    const wordTimestamps: CineStudioWordTimestamp[] = [];
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // ignore close errors
      }
    };

    const finishOk = (payload: {
      result?: EdgeNeuralSynthesisResult;
      retryWithClockDate?: string;
    }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => finishErr(new Error('ABORTED'));
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      finishErr(new Error('EDGE_TTS_TIMEOUT'));
    }, opts.timeoutMs);

    ws.on('unexpected-response', (_req, res) => {
      const serverDate = typeof res.headers.date === 'string' ? res.headers.date : undefined;
      if (res.statusCode === 403 && serverDate) {
        finishOk({ retryWithClockDate: serverDate });
        return;
      }
      finishErr(new Error(`EDGE_TTS_HTTP_${res.statusCode || 0}`));
    });

    ws.on('open', () => {
      const ts = new Date().toUTCString();
      const configMsg =
        `X-Timestamp:${ts}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: 'false',
                  wordBoundaryEnabled: 'true',
                },
                outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
              },
            },
          },
        });
      ws.send(configMsg);

      const reqId = crypto.randomUUID().replace(/-/g, '');
      const xmlLang = inferXmlLang(opts.voiceId);
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${xmlLang}'>` +
        `<voice name='${escapeXml(opts.voiceId)}'>` +
        `<prosody pitch='${escapeXml(opts.pitchStr)}' rate='${escapeXml(opts.rateStr)}' volume='+0%'>` +
        `${escapeXml(opts.text)}` +
        `</prosody></voice></speak>`;

      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${ts}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMsg);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data)
          ? data
          : Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.from(data);
        if (buf.length <= 2) return;
        const headerLen = buf.readUInt16BE(0);
        const bodyOffset = 2 + headerLen;
        if (bodyOffset < buf.length) {
          const headerText = buf.subarray(2, bodyOffset).toString('utf8');
          if (headerText.includes('Path:audio')) {
            audioChunks.push(buf.subarray(bodyOffset));
          }
        }
        return;
      }

      const textFrame = data.toString();
      if (textFrame.includes('Path:audio.metadata')) {
        const splitIdx = textFrame.indexOf('\r\n\r\n');
        if (splitIdx >= 0) {
          const body = textFrame.slice(splitIdx + 4);
          const boundaries = parseWordBoundariesFromMetadataPayload(body);
          if (boundaries.length > 0) {
            wordTimestamps.push(...boundaries);
          }
        }
      } else if (textFrame.includes('Path:turn.end')) {
        if (audioChunks.length === 0) {
          finishErr(new Error('EDGE_TTS_EMPTY_AUDIO'));
          return;
        }
        finishOk({
          result: {
            audioBuffer: Buffer.concat(audioChunks),
            wordTimestamps,
          },
        });
      }
    });

    ws.on('error', (err) => {
      finishErr(err instanceof Error ? err : new Error(String(err)));
    });

    ws.on('close', () => {
      if (!settled) {
        if (audioChunks.length > 0) {
          finishOk({
            result: {
              audioBuffer: Buffer.concat(audioChunks),
              wordTimestamps,
            },
          });
        } else {
          finishErr(new Error('EDGE_TTS_CLOSED_EARLY'));
        }
      }
    });
  });
}

export function emotionToProsody(
  emotion?: CineStudioEmotion,
  baseRate = 1.0
): { rateStr: string; pitchStr: string } {
  const clampedBase = Number.isFinite(baseRate) ? Math.max(0.75, Math.min(1.45, baseRate)) : 1.0;
  const basePct = Math.round((clampedBase - 1) * 100);

  let emotionRateDelta = 6;
  let pitchHz = 0;

  switch (emotion) {
    case 'intrigue':
      emotionRateDelta = 2;
      pitchHz = -3;
      break;
    case 'tension':
      emotionRateDelta = 10;
      pitchHz = -4;
      break;
    case 'urgency':
      emotionRateDelta = 15;
      pitchHz = 3;
      break;
    case 'surprise':
      emotionRateDelta = 12;
      pitchHz = 5;
      break;
    case 'sadness':
      emotionRateDelta = -6;
      pitchHz = -5;
      break;
    case 'emotional':
      emotionRateDelta = -2;
      pitchHz = -2;
      break;
    case 'dramatic':
      emotionRateDelta = 4;
      pitchHz = -4;
      break;
    case 'neutral':
    default:
      emotionRateDelta = 6;
      pitchHz = 0;
      break;
  }

  const finalPct = Math.max(-25, Math.min(35, basePct + emotionRateDelta));
  const rateStr = `${finalPct >= 0 ? '+' : ''}${finalPct}%`;
  const pitchStr = `${pitchHz >= 0 ? '+' : ''}${pitchHz}Hz`;
  return { rateStr, pitchStr };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const ttsMemCache = new Map<string, EdgeNeuralSynthesisResult>();
const TTS_MEM_CACHE_MAX = 120;

function getTtsCacheDir(): string {
  const custom = String(process.env.TTS_CACHE_DIR || '').trim();
  return custom ? path.resolve(custom) : path.join(ENV.dataDir, 'tts-cache');
}

function buildTtsCacheKey(text: string, voiceId: string, rateStr: string, pitchStr: string): string {
  return crypto
    .createHash('sha256')
    .update(`${voiceId}|${rateStr}|${pitchStr}|${text}`)
    .digest('hex');
}

async function readTtsCache(key: string): Promise<EdgeNeuralSynthesisResult | null> {
  const mem = ttsMemCache.get(key);
  if (mem) return mem;
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return null;
  try {
    const dir = getTtsCacheDir();
    const mp3Path = path.join(dir, `${key}.mp3`);
    const metaPath = path.join(dir, `${key}.json`);
    if (!fs.existsSync(mp3Path) || !fs.existsSync(metaPath)) return null;
    const [audioBuffer, metaRaw] = await Promise.all([
      fs.promises.readFile(mp3Path),
      fs.promises.readFile(metaPath, 'utf8'),
    ]);
    const parsed = JSON.parse(metaRaw) as { wordTimestamps?: CineStudioWordTimestamp[] };
    if (audioBuffer.length < 256 || !Array.isArray(parsed.wordTimestamps)) return null;
    const entry: EdgeNeuralSynthesisResult = {
      audioBuffer,
      wordTimestamps: parsed.wordTimestamps,
    };
    ttsMemCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

async function writeTtsCache(key: string, entry: EdgeNeuralSynthesisResult): Promise<void> {
  ttsMemCache.set(key, entry);
  if (ttsMemCache.size > TTS_MEM_CACHE_MAX) {
    const firstKey = ttsMemCache.keys().next().value;
    if (firstKey) ttsMemCache.delete(firstKey);
  }
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
  try {
    const dir = getTtsCacheDir();
    await fs.promises.mkdir(dir, { recursive: true });
    await Promise.all([
      fs.promises.writeFile(path.join(dir, `${key}.mp3`), entry.audioBuffer),
      fs.promises.writeFile(
        path.join(dir, `${key}.json`),
        JSON.stringify({ wordTimestamps: entry.wordTimestamps }),
        'utf8'
      ),
    ]);
  } catch {
    // non-fatal cache write failure
  }
}

/**
 * Synthesizes natural neural speech via Microsoft Edge Read Aloud WebSocket.
 * Automatically retries on 403 clock-skew and up to 2 transient WS failures
 * with short exponential backoff, plus SHA-256 disk/memory caching for instant re-renders.
 */
export async function synthesizeEdgeNeuralMp3(opts: {
  text: string;
  voiceId: string;
  rateStr?: string;
  pitchStr?: string;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}): Promise<EdgeNeuralSynthesisResult> {
  const cleanText = opts.text.replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    throw new Error('EMPTY_TEXT');
  }

  const runParams = {
    text: cleanText,
    voiceId: opts.voiceId,
    rateStr: opts.rateStr || '+4%',
    pitchStr: opts.pitchStr || '+0Hz',
    timeoutMs: opts.timeoutMs ?? 11_000,
    signal: opts.signal,
  };

  const cacheKey = buildTtsCacheKey(
    runParams.text,
    runParams.voiceId,
    runParams.rateStr,
    runParams.pitchStr
  );
  const cached = await readTtsCache(cacheKey);
  if (cached) {
    return cached;
  }

  const maxAttempts = Math.max(1, Math.min(4, (opts.maxRetries ?? 2) + 1));
  const backoffMs = [350, 900, 1600];
  let lastError: Error = new Error('EDGE_TTS_FAILED');

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (opts.signal?.aborted) {
      throw new Error('ABORTED');
    }
    try {
      const res = await runSingleEdgeSynthesis(runParams);
      if (res.result) {
        void writeTtsCache(cacheKey, res.result);
        return res.result;
      }

      if (res.retryWithClockDate) {
        const serverMs = Date.parse(res.retryWithClockDate);
        if (Number.isFinite(serverMs)) {
          clockSkewSec = (serverMs - Date.now()) / 1000;
          const synced = await runSingleEdgeSynthesis(runParams);
          if (synced.result) {
            void writeTtsCache(cacheKey, synced.result);
            return synced.result;
          }
        }
      }
      lastError = new Error('EDGE_TTS_EMPTY_RESPONSE');
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (lastError.message === 'ABORTED') throw lastError;
    }

    if (attempt < maxAttempts - 1) {
      await sleepWithAbort(backoffMs[attempt] ?? 900, opts.signal);
    }
  }

  throw lastError;
}
