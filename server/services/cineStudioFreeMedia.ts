import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../utils/logger.ts';

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export async function searchPixabayMedia(opts: {
  query: string;
  kind?: 'image' | 'video';
  signal?: AbortSignal;
}): Promise<Array<{ id: string; url: string; previewUrl?: string }>> {
  const key = env('PIXABAY_API_KEY');
  if (!key || !opts.query.trim()) return [];
  const endpoint = opts.kind === 'video' ? 'https://pixabay.com/api/videos/' : 'https://pixabay.com/api/';
  const qs = new URLSearchParams({
    key,
    q: opts.query.trim(),
    per_page: '6',
    safesearch: 'true',
  });
  const response = await fetch(endpoint + '?' + qs.toString(), {
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    logger.info({ status: response.status }, 'cinestudio_pixabay_search_failed');
    return [];
  }
  const json = await response.json() as {
    hits?: Array<{ id?: number; largeImageURL?: string; webformatURL?: string; videos?: { medium?: { url?: string } } }>;
  };
  return (json.hits || []).flatMap((hit) => {
    const url = opts.kind === 'video' ? hit.videos?.medium?.url : hit.largeImageURL || hit.webformatURL;
    if (!url) return [];
    return [{ id: String(hit.id || url), url, previewUrl: hit.webformatURL }];
  });
}

export async function downloadFreesoundEffect(opts: {
  query: string;
  outputPath: string;
  signal?: AbortSignal;
}): Promise<boolean> {
  const key = env('FREESOUND_API_KEY');
  if (!key) return false;
  const qs = new URLSearchParams({
    query: opts.query,
    token: key,
    fields: 'id,name,previews',
    page_size: '3',
    filter: 'duration:[0.2 TO 4]',
  });
  const response = await fetch('https://freesound.org/apiv2/search/text/?' + qs.toString(), {
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    logger.info({ status: response.status, query: opts.query }, 'cinestudio_freesound_search_failed');
    return false;
  }
  const json = await response.json() as { results?: Array<{ previews?: { 'preview-hq-mp3'?: string } }> };
  const preview = json.results?.find((row) => row.previews?.['preview-hq-mp3'])?.previews?.['preview-hq-mp3'];
  if (!preview) return false;
  const audio = await fetch(preview, {
    signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
  });
  if (!audio.ok) {
    await audio.body?.cancel().catch(() => {});
    return false;
  }
  const buf = Buffer.from(await audio.arrayBuffer());
  if (buf.length < 1024) return false;
  fs.mkdirSync(path.dirname(opts.outputPath), { recursive: true });
  fs.writeFileSync(opts.outputPath, buf);
  return true;
}
