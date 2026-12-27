import { recallProbe } from './sourceSelection.ts';
import { transfer, type SourceProgress } from './sourceTransfer.ts';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { open, rename, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage.ts';
import { extractSafeTmdbId, isStrictTitleYearMatch } from '../../../shared/cineStudioSourceResolver.ts';
import { FFPROBE_BIN } from '../../routes/proxies/proxyUtils.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { validateSafeOutboundUrl } from '../../utils/ssrfGuard.ts';
import type { ResolvedRecapStreamCandidate as Candidate } from '../movieRecapService.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { Input, SourceManifest } from './types.ts';

const run = promisify(execFile);
import { priority, providers } from './sourcePriority.ts';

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

/** Remote ffprobe budget: fail dead mirrors in seconds instead of the old 30s wait. */
export const SOURCE_PROBE_TIMEOUT_MS = 12_000;
export const SOURCE_PROBE_RW_TIMEOUT_US = '8000000';
export const SOURCE_PROBE_CONCURRENCY = 3;
const SOURCE_PROBE_CACHE_TTL_MS = 3 * 60_000;
const sourceProbeCache = new LruTtlCache<string, Probe>(120, SOURCE_PROBE_CACHE_TTL_MS);

export function clearSourceProbeCache() {
  sourceProbeCache.clear();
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

function probeCacheKey(url: string, headersArgs: string[]) {
  return createHash('sha256').update(JSON.stringify([url, headersArgs])).digest('hex');
}

function candidateInputArgs(url: string, headersArgs: string[]) {
  return [
    '-protocol_whitelist',
    'http,https,tcp,tls,crypto',
    '-rw_timeout',
    SOURCE_PROBE_RW_TIMEOUT_US,
    ...headersArgs,
    '-i',
    url,
  ];
}

function pickVideoStream(streams: Stream[]) {
  return streams
    .filter((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width && s.height)
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
}

async function probeRemoteCandidate(
  candidate: Candidate,
  localOrigin: string,
  signal: AbortSignal,
): Promise<{ probe: Probe; video: Stream; args: string[] } | null> {
  signal.throwIfAborted();
  let url: URL;
  try {
    url = new URL(candidate.streamUrl);
  } catch {
    return null;
  }
  const local = url.origin === localOrigin && url.pathname.startsWith('/api/');
  if (!local && !(await validateSafeOutboundUrl(url.href)).safe) return null;
  const args = candidateInputArgs(url.href, candidate.headersArgs);
  const cacheKey = probeCacheKey(url.href, candidate.headersArgs);
  const cached = sourceProbeCache.get(cacheKey);
  if (cached) {
    const video = pickVideoStream(cached.streams);
    return video ? { probe: cached, video, args } : null;
  }
  try {
    const { stdout } = await run(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        '-analyzeduration',
        '5000000',
        '-probesize',
        '3000000',
        ...args,
        '-show_streams',
        '-show_format',
        '-of',
        'json',
      ],
      { signal, timeout: SOURCE_PROBE_TIMEOUT_MS, maxBuffer: 2 ** 21, killSignal: 'SIGKILL' },
    );
    const probe = JSON.parse(stdout) as Probe;
    const video = pickVideoStream(probe.streams);
    if (video && Number.isFinite(Number(probe.format?.duration))) {
      sourceProbeCache.set(cacheKey, probe);
    }
    return video ? { probe, video, args } : null;
  } catch {
    signal.throwIfAborted();
    return null;
  }
}

function acceptProbedCandidate(probe: Probe, video: Stream, input: Input) {
  const audio = chooseAudio(probe.streams, input.preferLang);
  const seconds = Number(probe.format.duration);
  if (!audio || !video || !Number.isFinite(seconds) || seconds < 30 || seconds > 8 * 3600) return null;
  if (
    input.mediaType === 'movie' &&
    probe.format.tags?.title &&
    probe.format.tags.date &&
    !isStrictTitleYearMatch({
      expectedTitle: input.title,
      expectedOrigTitle: input.origTitle,
      expectedYear: input.year,
      candidateTitle: probe.format.tags.title,
      candidateReleaseDate: probe.format.tags.date,
    })
  )
    return null;
  return { audio, seconds };
}

async function verifyCandidatesInPriorityOrder(
  candidates: Candidate[],
  input: Input,
  localOrigin: string,
  signal: AbortSignal,
  failures: string[],
) {
  const verified: Array<{
    candidate: Candidate;
    probe: Probe;
    video: Stream;
    audio: Stream;
    seconds: number;
    args: string[];
  } | null> = Array.from({ length: candidates.length }, () => null);
  const settled = Array.from({ length: candidates.length }, () => false);
  let nextIndex = 0;
  const inFlight = new Map<number, Promise<void>>();
  const batch = new AbortController();
  const probeSignal = AbortSignal.any([signal, batch.signal]);
  const language = input.preferLang.toUpperCase();

  const launch = () => {
    while (inFlight.size < SOURCE_PROBE_CONCURRENCY && nextIndex < candidates.length && !probeSignal.aborted) {
      const index = nextIndex++;
      const candidate = candidates[index];
      const provider = providers[priority(candidate)];
      const task = probeRemoteCandidate(candidate, localOrigin, probeSignal)
        .then((result) => {
          if (probeSignal.aborted) return;
          if (!result) {
            failures.push(provider + ' conexión fallida');
            return;
          }
          const accepted = acceptProbedCandidate(result.probe, result.video, input);
          if (!accepted) {
            const audio = chooseAudio(result.probe.streams, input.preferLang);
            failures.push(provider + (!audio ? ' sin audio ' + language : ' sin vídeo o duración válida'));
            return;
          }
          verified[index] = {
            candidate,
            probe: result.probe,
            video: result.video,
            audio: accepted.audio,
            seconds: accepted.seconds,
            args: result.args,
          };
        })
        .catch(() => {
          signal.throwIfAborted();
        })
        .finally(() => {
          settled[index] = true;
          inFlight.delete(index);
        });
      inFlight.set(index, task);
    }
  };

  try {
    for (let cursor = 0; cursor < candidates.length; cursor++) {
      signal.throwIfAborted();
      launch();
      while (!settled[cursor] && inFlight.size > 0) {
        await Promise.race(inFlight.values());
        signal.throwIfAborted();
        launch();
      }
      if (verified[cursor]) return verified[cursor];
    }
    return null;
  } finally {
    batch.abort();
    await Promise.allSettled(inFlight.values());
  }
}

export async function prepareSource(
  input: Input,
  dir: string,
  signal: AbortSignal,
  report: SourceProgress = () => {},
  owner?: string,
): Promise<SourceManifest> {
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
  const saved = await recallProbe(owner, input).catch(() => ({
    tracks: [] as Candidate[],
    manual: undefined,
  }));
  const cached = eligibleCandidates(saved.tracks, input);
  const path = join(dir, 'source.mkv');
  const temp = join(dir, 'source.partial.mkv');
  let lowDisk = false;
  const attempted = new Set<string>();
  const language = input.preferLang.toUpperCase();
  const failures: string[] = [];
  const localOrigin = new URL(getLocalOrigin()).origin;

  const takeUnique = (list: Candidate[]) => {
    const unique: Candidate[] = [];
    for (const c of list) {
      signal.throwIfAborted();
      const key = JSON.stringify([c.streamUrl, c.headersArgs]);
      if (attempted.has(key)) continue;
      attempted.add(key);
      unique.push(c);
    }
    return unique;
  };

  const prepareBatch = async (list: Candidate[]): Promise<SourceManifest | null> => {
    let remaining = takeUnique(list);
    while (remaining.length > 0) {
      signal.throwIfAborted();
      // Probe one provider tier at a time so a healthy Movidy mirror is not skipped,
      // while dead mirrors of the same provider still overlap.
      const tier = priority(remaining[0]);
      const group = remaining.filter((c) => priority(c) === tier);
      const verified = await verifyCandidatesInPriorityOrder(group, input, localOrigin, signal, failures);
      if (!verified) {
        remaining = remaining.filter((c) => priority(c) !== tier);
        continue;
      }
      const c = verified.candidate;
      const provider = providers[priority(c)];
      remaining = remaining.slice(remaining.indexOf(c) + 1);
      report(provider + ' · Comprobando vídeo y audio ' + language + ' · intento ' + attempted.size, 3);
      let step = 'conexión';
      try {
        const { bavail, bsize } = await statfs(dir);
        // Keep at least 256 MiB or 20% free, whichever is greater.
        const allowance = Math.floor(bavail * bsize - Math.max(bavail * bsize * 0.2, 256 * 1024 ** 2));
        if (allowance < (verified.seconds * (Number(verified.probe.format.bit_rate) || 2_000_000)) / 8) {
          lowDisk = true;
          continue;
        }
        step = 'descarga';
        report(provider + ' · Preparando vídeo ' + language, 4);
        await transfer(
          [
            ...verified.args,
            '-map',
            '0:' + verified.video.index,
            '-map',
            '0:' + verified.audio.index,
            '-c',
            'copy',
            '-fs',
            String(allowance),
            temp,
          ],
          verified.seconds,
          provider,
          signal,
          report,
        );
        step = 'verificación';
        report(provider + ' · Verificando la copia local', 9);
        const { durationMs, video: v, audio: a } = await inspect(temp, signal);
        if (!v || !a || !Number.isFinite(durationMs) || Math.abs(durationMs - verified.seconds * 1000) > 2500) {
          failures.push(provider + ' copia incompleta');
          continue;
        }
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
      } catch (e) {
        signal.throwIfAborted();
        failures.push(
          provider +
            ' ' +
            (e instanceof Error && e.message === 'transfer_timeout' ? 'descarga detenida' : step + ' fallida'),
        );
      } finally {
        await rm(temp, { force: true });
      }
    }
    return null;
  };

  if (saved.manual && cached.includes(saved.manual)) {
    const manual = await prepareBatch([saved.manual]);
    if (manual) return manual;
  }
  report('Buscando fuentes · ' + language, 3);
  const quick = cached.length ? cached : eligibleCandidates((await resolve(false)).candidates, input);
  // Only the highest ranked provider can safely skip a full discovery pass.
  const firstPass = await prepareBatch(quick.filter((c) => priority(c) === 0));
  if (firstPass) return firstPass;
  signal.throwIfAborted();
  report('Comparando BingeTrix, Movidy, GnulaHD y SeriesMetro · ' + language, 3);
  const refreshed = await resolve(true);
  signal.throwIfAborted();
  const fallback = await prepareBatch(eligibleCandidates([...quick, ...refreshed.candidates], input));
  if (fallback) return fallback;
  throw new Error(
    lowDisk
      ? 'Espacio insuficiente para preparar la fuente con margen seguro.'
      : 'Sin fuente verificada (' + language + '). ' + [...new Set(failures)].slice(0, 4).join(' · '),
  );
}
