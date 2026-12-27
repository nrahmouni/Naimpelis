import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { open, rename, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage.ts';
import { extractSafeTmdbId, isStrictTitleYearMatch } from '../../../shared/cineStudioSourceResolver.ts';
import { FFPROBE_BIN, FFMPEG_BIN } from '../../routes/proxies/proxyUtils.ts';
import { validateSafeOutboundUrl } from '../../utils/ssrfGuard.ts';
import type { ResolvedRecapStreamCandidate as Candidate } from '../movieRecapService.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { Input, SourceManifest } from './types.ts';

const run = promisify(execFile);
const providers = ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Cinema'];
function priority(c: Candidate): number {
  const hint = [c.providerId, c.providerName, c.trackId, c.label, c.resolverType, c.pageUrl]
    .join(' ')
    .toLowerCase()
    .replace(/[-_ ]/g, '');
  if (/bingetrix|bigntrx/.test(hint)) return 0;
  if (hint.includes('movidy')) return 1;
  if (hint.includes('gnula')) return 2;
  if (hint.includes('seriesmetro')) return 3;
  return 4;
}

export function eligibleCandidates(candidates: Candidate[], input: Input) {
  const res = (c: Candidate) => Number(c.quality?.match(/\d{3,4}/)?.[0] ?? 0);
  return candidates
    .filter((c) => {
      if (detectVodAudioLanguage(c.resolvedLang, c.label) !== input.preferLang.toUpperCase()) return false;
      const episode = c.label?.match(/\bS?(\d{1,2})[xE](\d{1,3})\b/i);
      if (
        episode &&
        (input.mediaType !== 'tv' || +episode[1] !== input.season || +episode[2] !== input.episode)
      )
        return false;
      const imdb = c.pageUrl?.match(/\btt\d{6,10}\b/i)?.[0];
      return !(imdb && input.imdbId && imdb !== input.imdbId);
    })
    .sort((a, b) => priority(a) - priority(b) || res(b) - res(a));
}

interface Stream {
  index: number;
  codec_type: string;
  disposition?: { attached_pic?: number };
  width?: number;
  height?: number;
  tags?: { language?: string; title?: string };
}
interface Probe {
  streams: Stream[];
  format: { duration?: string; bit_rate?: string; tags?: { title?: string; date?: string } };
}

export function chooseAudio(streams: Stream[], requested: Input['preferLang']) {
  const audio = streams.filter((s) => s.codec_type === 'audio');
  const generic = (s: Stream) =>
    /^(spa|es)$/i.test(s.tags?.language || '') && !detectVodAudioLanguage('', s.tags?.title);
  const detected = (s: Stream) => detectVodAudioLanguage(s.tags?.language, s.tags?.title);
  const exact = audio.find((s) => !generic(s) && detected(s) === requested.toUpperCase());
  if (exact) return exact;
  if (requested === 'vose')
    return (
      audio.find((s) => detected(s) === 'EN') ??
      (audio.length === 1 && !detected(audio[0]) ? audio[0] : undefined)
    );
  // A generic ISO Spanish tag alone cannot distinguish multiple dubs.
  const possible = audio.filter((s) => generic(s) && ['lat', 'es'].includes(requested));
  if (possible.length === 1) return possible[0];
  const lang = audio[0]?.tags?.language ?? '';
  if (audio.length === 1 && (!lang || lang === 'und') && !detected(audio[0])) return audio[0];
  return undefined;
}

async function sampleFingerprint(path: string, input: Input, durationMs: number, signal: AbortSignal) {
  const file = await open(path, 'r');
  try {
    const size = (await file.stat()).size;
    const hash = createHash('sha256').update(
      JSON.stringify([
        input.tmdbId,
        input.catalogId,
        input.mediaType,
        input.season,
        input.episode,
        input.preferLang,
        input.title,
        durationMs,
        size,
      ]),
    );
    const buffer = Buffer.alloc(65536);
    // Ignore Matroska's random per-remux segment UID in the header.
    for (const fraction of [0.1, 0.5, 0.9]) {
      signal.throwIfAborted();
      const { bytesRead } = await file.read(buffer, 0, buffer.length, Math.floor(fraction * size));
      hash.update(buffer.subarray(0, bytesRead));
      await ffmpeg(
        [
          '-v',
          'error',
          '-xerror',
          '-ss',
          String((durationMs * fraction) / 1000),
          '-i',
          path,
          '-t',
          '0.5',
          '-map',
          '0:v:0',
          '-map',
          '0:a:0',
          '-f',
          'null',
          '-',
        ],
        signal,
      );
    }
    return hash.digest('hex');
  } finally {
    await file.close();
  }
}

export async function prepareSource(input: Input, dir: string, signal: AbortSignal): Promise<SourceManifest> {
  const { getLocalOrigin, resolveMovieStreamCandidatesDetailed } = await import('../movieRecapService.ts');
  if (input.mediaType === 'tv' && (!input.season || !input.episode))
    throw new Error('Faltan temporada y episodio.');
  const resolve = (forced: boolean) =>
    resolveMovieStreamCandidatesDetailed(
      {
        title: input.title,
        origTitle: input.origTitle,
        year: input.year?.toString(),
        tmdbId: extractSafeTmdbId(input.tmdbId, input.catalogId),
        catalogId: input.catalogId,
        mediaType: input.mediaType,
        season: input.season,
        episode: input.episode,
        preferLang: input.preferLang,
        forceAllMirrors: forced,
        singleLanguageOnly: true,
        requireReportedLanguage: true,
      },
      signal,
    );
  const result = await resolve(false);
  signal.throwIfAborted();
  const candidates = eligibleCandidates(result.candidates, input);
  const path = join(dir, 'source.mkv');
  const temp = join(dir, 'source.partial.mkv');
  let lowDisk = false;
  const attempted = new Set<string>();
  async function* sourceCandidates(): AsyncGenerator<Candidate> {
    for (const c of candidates) {
      signal.throwIfAborted();
      attempted.add(JSON.stringify([c.streamUrl, c.headersArgs]));
      yield c;
    }
    // Refresh all mirrors only when the cache-friendly pass produced no usable source.
    signal.throwIfAborted();
    const refreshed = await resolve(true);
    signal.throwIfAborted();
    for (const c of eligibleCandidates(refreshed.candidates, input)) {
      signal.throwIfAborted();
      const key = JSON.stringify([c.streamUrl, c.headersArgs]);
      if (attempted.has(key)) continue;
      attempted.add(key);
      yield c;
    }
  }
  for await (const c of sourceCandidates()) {
    signal.throwIfAborted();
    try {
      const url = new URL(c.streamUrl);
      const local = url.origin === new URL(getLocalOrigin()).origin && url.pathname.startsWith('/api/');
      if (!local && !(await validateSafeOutboundUrl(url.href)).safe) continue;
      const args = [
        '-protocol_whitelist',
        'http,https,tcp,tls,crypto',
        '-rw_timeout',
        '15000000',
        ...c.headersArgs,
        '-i',
        url.href,
      ];
      const { stdout } = await run(
        FFPROBE_BIN,
        ['-v', 'error', '-analyzeduration', '5000000', '-probesize', '3000000', ...args, '-show_streams', '-show_format', '-of', 'json'],
        { signal, timeout: 30_000, maxBuffer: 2 ** 21 },
      );
      const { streams, format } = JSON.parse(stdout) as Probe;
      const video = streams
        .filter((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width && s.height)
        .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
      const audio = chooseAudio(streams, input.preferLang);
      const seconds = Number(format.duration);
      if (!audio || !video || !Number.isFinite(seconds) || seconds < 30 || seconds > 8 * 3600) continue;
      if (
        input.mediaType === 'movie' &&
        format.tags?.title &&
        format.tags.date &&
        !isStrictTitleYearMatch({
          expectedTitle: input.title,
          expectedOrigTitle: input.origTitle,
          expectedYear: input.year,
          candidateTitle: format.tags.title,
          candidateReleaseDate: format.tags.date,
        })
      )
        continue;
      const { bavail, bsize } = await statfs(dir);
      const allowance = Math.floor(bavail * bsize * 0.8) - 256 * 1024 ** 2;
      if (allowance < (seconds * (Number(format.bit_rate) || 2_000_000)) / 8) {
        lowDisk = true;
        continue;
      }
      await run(
        FFMPEG_BIN,
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          ...args,
          '-map',
          '0:' + video.index,
          '-map',
          '0:' + audio.index,
          '-c',
          'copy',
          '-fs',
          String(allowance),
          temp,
        ],
        { signal, timeout: 3600_000, killSignal: 'SIGKILL' },
      );
      const { durationMs, video: v, audio: a } = await inspect(temp, signal);
      if (!v || !a || !Number.isFinite(durationMs) || Math.abs(durationMs - seconds * 1000) > 2500) continue;
      const fingerprint = await sampleFingerprint(temp, input, durationMs, signal);
      await rename(temp, path);
      return {
        path,
        fingerprint,
        durationMs,
        provider: providers[priority(c)],
        language: input.preferLang,
        audioIndex: 1,
      };
    } catch {
      signal.throwIfAborted();
    } finally {
      await rm(temp, { force: true });
    }
  }
  throw new Error(
    lowDisk
      ? 'Espacio insuficiente para preparar la fuente con margen seguro.'
      : 'No hay una fuente verificable para este título y audio (' + input.preferLang.toUpperCase() + ').',
  );
}
