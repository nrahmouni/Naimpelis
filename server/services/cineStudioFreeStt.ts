import fs from 'node:fs';
import { logger } from '../utils/logger.ts';
import type { CineStudioWordTimestamp } from '../../shared/cineStudioTypes.ts';

export type FreeSttProviderId = 'deepgram' | 'groq' | 'cloudflare';

export interface FreeSttResult {
  ok: boolean;
  text: string;
  words: CineStudioWordTimestamp[];
  srt: string;
  provider: FreeSttProviderId;
}

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

function toSrtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(milli).padStart(3, '0')}`;
}

export function wordsToSrt(words: CineStudioWordTimestamp[]): string {
  if (!words.length) return '';
  const cues: string[] = [];
  let bucket: CineStudioWordTimestamp[] = [];
  const flush = () => {
    if (!bucket.length) return;
    cues.push(
      `${cues.length + 1}\n${toSrtTime(bucket[0].startSec)} --> ${toSrtTime(bucket[bucket.length - 1].endSec)}\n${bucket.map((w) => w.text).join(' ')}`
    );
    bucket = [];
  };
  for (const word of words) {
    bucket.push(word);
    if (bucket.length >= 8) flush();
  }
  flush();
  return cues.join('\n\n');
}

function wordsFromDeepgram(payload: unknown): CineStudioWordTimestamp[] {
  const root = payload as {
    results?: {
      utterances?: Array<{ words?: Array<{ word?: string; start?: number; end?: number }> }>;
      channels?: Array<{ alternatives?: Array<{ words?: Array<{ word?: string; start?: number; end?: number }> }> }>;
    };
  };
  const raw = root.results?.utterances?.flatMap((u) => u.words || [])
    || root.results?.channels?.[0]?.alternatives?.[0]?.words
    || [];
  return raw.flatMap((word) => {
    const text = String(word.word || '').trim();
    const startSec = Number(word.start);
    const endSec = Number(word.end);
    if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return [];
    return [{ text, startSec, endSec }];
  });
}

async function transcribeDeepgram(wavPath: string, language: string, signal?: AbortSignal): Promise<FreeSttResult> {
  const key = env('DEEPGRAM_API_KEY');
  const qs = new URLSearchParams({
    model: 'nova-3',
    utterances: 'true',
    mip_opt_out: 'true',
    smart_format: 'true',
    language: language.startsWith('en') ? 'en' : 'es',
  });
  const response = await fetch('https://api.deepgram.com/v1/listen?' + qs.toString(), {
    method: 'POST',
    headers: { Authorization: 'Token ' + key, 'Content-Type': 'audio/wav' },
    body: fs.readFileSync(wavPath),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Deepgram STT falló'), { status: response.status });
  }
  const json = await response.json();
  const words = wordsFromDeepgram(json);
  const text = words.map((w) => w.text).join(' ');
  return { ok: words.length > 0, text, words, srt: wordsToSrt(words), provider: 'deepgram' };
}

async function transcribeGroq(wavPath: string, language: string, signal?: AbortSignal): Promise<FreeSttResult> {
  const key = env('GROQ_API_KEY');
  const form = new FormData();
  form.set('file', new Blob([fs.readFileSync(wavPath)], { type: 'audio/wav' }), 'speech.wav');
  form.set('model', 'whisper-large-v3-turbo');
  form.set('language', language.startsWith('en') ? 'en' : 'es');
  form.set('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + key },
    body: form,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Groq Whisper falló'), { status: response.status });
  }
  const json = await response.json() as {
    text?: string;
    words?: Array<{ word?: string; start?: number; end?: number }>;
    segments?: Array<{ text?: string; start?: number; end?: number }>;
  };
  const words = (json.words || []).flatMap((word) => {
    const text = String(word.word || '').trim();
    const startSec = Number(word.start);
    const endSec = Number(word.end);
    if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return [];
    return [{ text, startSec, endSec }];
  });
  const fallbackWords = words.length ? words : (json.segments || []).flatMap((segment) => {
    const text = String(segment.text || '').trim();
    const startSec = Number(segment.start);
    const endSec = Number(segment.end);
    if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return [];
    return [{ text, startSec, endSec }];
  });
  return {
    ok: fallbackWords.length > 0,
    text: String(json.text || fallbackWords.map((w) => w.text).join(' ')),
    words: fallbackWords,
    srt: wordsToSrt(fallbackWords),
    provider: 'groq',
  };
}

function parseCloudflareWhisperJson(json: {
  result?: {
    text?: string;
    words?: Array<{ word?: string; start?: number; end?: number }>;
    segments?: Array<{ text?: string; start?: number; end?: number }>;
  };
}): FreeSttResult {
  const words = (json.result?.words || []).flatMap((word) => {
    const text = String(word.word || '').trim();
    const startSec = Number(word.start);
    const endSec = Number(word.end);
    if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return [];
    return [{ text, startSec, endSec }];
  });
  const segWords = words.length
    ? words
    : (json.result?.segments || []).flatMap((seg) => {
        const text = String(seg.text || '').trim();
        const startSec = Number(seg.start);
        const endSec = Number(seg.end);
        if (!text || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) return [];
        return [{ text, startSec, endSec }];
      });
  const text = String(json.result?.text || segWords.map((w) => w.text).join(' ')).trim();
  const fallbackWords = segWords.length || !text
    ? segWords
    : [{ text, startSec: 0, endSec: Math.max(1, text.split(/\s+/).length * 0.35) }];
  return {
    ok: Boolean(text),
    text,
    words: fallbackWords,
    srt: wordsToSrt(fallbackWords),
    provider: 'cloudflare',
  };
}

async function transcribeCloudflare(wavPath: string, language: string, signal?: AbortSignal): Promise<FreeSttResult> {
  const account = env('CLOUDFLARE_ACCOUNT_ID');
  const token = env('CLOUDFLARE_API_TOKEN');
  const audioBuf = fs.readFileSync(wavPath);
  const lang = language.startsWith('en') ? 'en' : 'es';

  try {
    const turboRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/@cf/openai/whisper-large-v3-turbo`,
      {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: audioBuf.toString('base64'),
          task: 'transcribe',
          language: lang,
        }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
      }
    );
    if (turboRes.ok) {
      const turboJson = await turboRes.json() as Parameters<typeof parseCloudflareWhisperJson>[0];
      const parsed = parseCloudflareWhisperJson(turboJson);
      if (parsed.ok) return parsed;
    } else {
      await turboRes.body?.cancel().catch(() => {});
    }
  } catch {
    // Fall back to @cf/openai/whisper binary endpoint
  }

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/@cf/openai/whisper`,
    {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' },
      body: audioBuf,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
    }
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Cloudflare Whisper falló'), { status: response.status });
  }
  const json = await response.json() as Parameters<typeof parseCloudflareWhisperJson>[0];
  return parseCloudflareWhisperJson(json);
}

export function listConfiguredFreeSttProviders(): FreeSttProviderId[] {
  const providers: FreeSttProviderId[] = [];
  if (env('DEEPGRAM_API_KEY')) providers.push('deepgram');
  if (env('GROQ_API_KEY')) providers.push('groq');
  if (env('CLOUDFLARE_ACCOUNT_ID') && env('CLOUDFLARE_API_TOKEN')) providers.push('cloudflare');
  return providers;
}

export async function transcribeWithFreeCloudStt(opts: {
  wavPath: string;
  language?: string;
  signal?: AbortSignal;
}): Promise<FreeSttResult | null> {
  const language = opts.language || 'es';
  for (const provider of listConfiguredFreeSttProviders()) {
    opts.signal?.throwIfAborted();
    try {
      const result = provider === 'deepgram'
        ? await transcribeDeepgram(opts.wavPath, language, opts.signal)
        : provider === 'groq'
          ? await transcribeGroq(opts.wavPath, language, opts.signal)
          : await transcribeCloudflare(opts.wavPath, language, opts.signal);
      if (result.ok) return result;
    } catch (error) {
      const status = typeof (error as { status?: unknown })?.status === 'number'
        ? (error as { status: number }).status
        : 0;
      logger.info({
        provider,
        status,
        reason: error instanceof Error ? error.message.slice(0, 120) : 'stt_failed',
      }, 'cinestudio_free_stt_failover');
    }
  }
  return null;
}
