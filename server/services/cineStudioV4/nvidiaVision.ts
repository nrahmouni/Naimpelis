import { readFile } from 'node:fs/promises';
import { logger } from '../../utils/logger.ts';

const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

export interface NvidiaVisionScore {
  index: number;
  score: number;
  reason: string;
}

let fetchImpl: typeof fetch = fetch;

export function setNvidiaVisionFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

export function nvidiaVisionConfigured(): boolean {
  return Boolean(process.env.NVIDIA_NIM_API_KEY?.trim());
}

export function nvidiaVisionModel(): string {
  return process.env.NVIDIA_NIM_MODEL?.trim() || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
}

export function buildNvidiaVisionPayload(options: {
  prompt: string;
  images: Array<{ mime: 'image/jpeg' | 'image/png'; base64: string }>;
  model?: string;
}) {
  return {
    model: options.model || nvidiaVisionModel(),
    temperature: 0.1,
    max_tokens: 500,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: options.prompt },
          ...options.images.map((image) => ({
            type: 'image_url',
            image_url: { url: `data:${image.mime};base64,${image.base64}` },
          })),
        ],
      },
    ],
  };
}

export async function scoreFramesWithNvidiaVision(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<NvidiaVisionScore[] | null> {
  const apiKey = process.env.NVIDIA_NIM_API_KEY?.trim();
  if (!apiKey || !options.files.length) return null;
  try {
    const images = await Promise.all(
      options.files.map(async (file) => ({
        mime: file.endsWith('.png') ? ('image/png' as const) : ('image/jpeg' as const),
        base64: (await readFile(file)).toString('base64'),
      })),
    );
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 18_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetchImpl(NVIDIA_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(
        buildNvidiaVisionPayload({
          prompt: options.prompt,
          images,
        }),
      ),
      signal,
    });
    if (response.status === 429) return null;
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    return parseVisionScores(text, options.files.length);
  } catch (error) {
    options.signal?.throwIfAborted();
    logger.info(
      { reason: error instanceof Error ? error.message : 'nvidia_vision_failed' },
      'cinestudio_nvidia_vision_fallback',
    );
    return null;
  }
}

export function parseVisionScores(text: string, count: number): NvidiaVisionScore[] | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    const parsed = JSON.parse(trimmed.match(/\{[\s\S]*\}|\[[\s\S]*\]/)?.[0] || trimmed) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { scores?: unknown }).scores)
        ? ((parsed as { scores: unknown[] }).scores)
        : parsed && typeof parsed === 'object' && typeof (parsed as { best?: unknown }).best === 'number'
          ? [{ index: (parsed as { best: number }).best, score: 10, reason: String((parsed as { reason?: string }).reason || '') }]
          : null;
    if (!rows) return null;
    const scores: NvidiaVisionScore[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const index = Number((row as { index?: unknown }).index);
      const score = Number((row as { score?: unknown }).score);
      if (!Number.isInteger(index) || index < 0 || index >= count || !Number.isFinite(score)) continue;
      scores.push({ index, score, reason: String((row as { reason?: unknown }).reason || '') });
    }
    return scores.length ? scores : null;
  } catch {
    return null;
  }
}

export async function nvidiaVisionChat(options: {
  prompt: string;
  files: string[];
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  const apiKey = process.env.NVIDIA_NIM_API_KEY?.trim();
  if (!apiKey || !options.files.length) return null;
  try {
    const images = await Promise.all(
      options.files.map(async (file) => ({
        mime: file.endsWith('.png') ? ('image/png' as const) : ('image/jpeg' as const),
        base64: (await readFile(file)).toString('base64'),
      })),
    );
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 18_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const response = await fetchImpl(NVIDIA_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify(buildNvidiaVisionPayload({ prompt: options.prompt, images })),
      signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch (error) {
    options.signal?.throwIfAborted();
    logger.info(
      { reason: error instanceof Error ? error.message : 'nvidia_vision_failed' },
      'cinestudio_nvidia_vision_fallback',
    );
    return null;
  }
}

export async function reviewClipWithNvidiaVision(options: {
  files: string[];
  title: string;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; reason: string } | null> {
  const scores = await scoreFramesWithNvidiaVision({
    files: options.files,
    signal: options.signal,
    prompt:
      'Evalúa estas muestras de un reel vertical. Comprueba nitidez, que no sean negras o fundidos, legibilidad de subtítulos y que caras/acción queden en zona segura. Responde JSON {"ok":true,"reason":"","scores":[{"index":0,"score":8,"reason":""}]}.',
  });
  if (!scores) return null;
  const average = scores.reduce((sum, row) => sum + row.score, 0) / scores.length;
  if (average < 4.2) return { ok: false, reason: scores[0]?.reason || 'muestras visuales débiles' };
  return { ok: true, reason: '' };
}
