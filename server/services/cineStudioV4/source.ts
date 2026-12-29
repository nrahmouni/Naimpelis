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
import { validateSafeOutboundUrl } from '../../utils/ssrfGuard.ts';
import type { ResolvedRecapStreamCandidate as Candidate } from '../movieRecapService.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { Input, SourceManifest } from './types.ts';
import {
  downloadSelectiveWindows,
  mirrorAllowsSelectiveFetch,
  probeSeekCapability,
  budgetWindowsFromSrt,
  sourceWindowBudgetMs,
} from './selectiveFetch.ts';

const run = promisify(execFile);
import { isAllowedCineStudioProvider, isInternalVodCandidate, priority, providerLabel } from './sourcePriority.ts';

export function eligibleCandidates(candidates: Candidate[], input: Input) {
  const res = (c: Candidate) => Number(c.quality?.match(/\d{3,4}/)?.[0] ?? 0);
  return candidates
    .filter((c) => {
      if (!isAllowedCineStudioProvider(c)) return false;
      const detected = detectVodAudioLanguage(c.resolvedLang, c.label);
      if (detected !== input.preferLang.toUpperCase()) {
        // Los proveedores VOD internos suelen etiquetar el audio como AR/sin idioma:
        // el idioma real se valida luego con ffprobe + chooseAudio. Un idioma
        // declarado y distinto (p. ej. "Latino" cuando se pide ES) sí se descarta.
        if (!(isInternalVodCandidate(c) && !detected)) return false;
      }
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

/** Los VOD internos se sirven sin remux y con `raw=1` para que ffprobe/ffmpeg vean duración real y seek. */
function withInternalVodRaw(candidate: Candidate): string {
  if (!isInternalVodCandidate(candidate)) return candidate.streamUrl;
  try {
    const url = new URL(candidate.streamUrl);
    if (
      /^\/api\/(?:providers\/(?:vod|series-stream)|belix\/vod)\//i.test(url.pathname) &&
      !/\.m3u8$/i.test(url.pathname)
    ) {
      url.searchParams.delete('remux');
      url.searchParams.set('raw', '1');
    }
    return url.href;
  } catch {
    return candidate.streamUrl;
  }
}

/** Traduce el stderr de ffprobe/ffmpeg en un motivo corto y útil para el usuario. */
export function describeProbeError(raw: string): string {
  const text = String(raw || '');
  const upstream = text.match(/Upstream HTTP (\d{3})/i);
  if (upstream) return 'HTTP ' + upstream[1] + ' del origen';
  const status = text.match(/Server returned (\d{3})/i);
  if (status) return 'HTTP ' + status[1];
  const http = text.match(/HTTP error (\d{3})/i);
  if (http) return 'HTTP ' + http[1];
  if (/timed? ?out|timeout/i.test(text)) return 'tiempo agotado';
  if (/No such file|404 Not Found|E=HTTP/i.test(text)) return 'origen no disponible';
  return 'conexión fallida';
}

/** Tope de descarga íntegra para fuentes sin seek: por encima no merece la pena en esta VPS. */
export const MAX_SEQUENTIAL_BYTES = 6 * 1024 ** 3;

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
  async function* unique(list: Candidate[]) {
    for (const c of list) {
      signal.throwIfAborted();
      const key = JSON.stringify([c.streamUrl, c.headersArgs]);
      if (attempted.has(key)) continue;
      attempted.add(key);
      yield c;
    }
  }
  /** Candidato con la URL normalizada (raw=1 en VOD internos) y su etiqueta legible. */
  const normalized = (c: Candidate): Candidate => {
    const streamUrl = withInternalVodRaw(c);
    return streamUrl === c.streamUrl ? c : { ...c, streamUrl };
  };
  async function* sourceCandidates(): AsyncGenerator<Candidate> {
    if (saved.manual && cached.includes(saved.manual)) yield* unique([normalized(saved.manual)]);
    report('Buscando fuentes · ' + language, 3);
    const quick = cached.length ? cached : eligibleCandidates((await resolve(false)).candidates, input);
    // Only the highest ranked provider can safely skip a full discovery pass.
    yield* unique(quick.filter((c) => priority(c) === 0).map(normalized));
    signal.throwIfAborted();
    report('Comparando BingeTrix, Movidy, GnulaHD, SeriesMetro y Belix · ' + language, 3);
    const refreshed = await resolve(true);
    signal.throwIfAborted();
    yield* unique(eligibleCandidates([...quick, ...refreshed.candidates], input).map(normalized));
  }
  type ProbedCandidate = {
    candidate: Candidate;
    provider: string;
    args: string[];
    videoIndex: number;
    audioIndex: number;
    seconds: number;
    allowance: number;
    seekable: boolean;
    rangeSupported: boolean;
    priority: number;
  };
  const sequentialFallback: ProbedCandidate[] = [];

  async function materialize(probed: ProbedCandidate): Promise<SourceManifest | null> {
    const { candidate: c, provider, args, videoIndex, audioIndex, seconds, allowance, seekable, rangeSupported } = probed;
    let step = 'descarga';
    try {
      const durationMsFull = Math.round(seconds * 1000);
      const srt = input.timedSubtitlesText?.trim() || '';
      const longSource = durationMsFull >= 60_000;
      if (longSource && !srt) {
        failures.push('falta SRT para descarga selectiva');
        return null;
      }
      const windows = srt
        ? budgetWindowsFromSrt(srt, durationMsFull, sourceWindowBudgetMs(input, durationMsFull))
        : [];
      const selective = Boolean(
        longSource &&
          seekable &&
          mirrorAllowsSelectiveFetch({ seekable, httpRange: rangeSupported, rangeSupported, url: c.streamUrl }) &&
          srt &&
          windows.length,
      );
      if (longSource && !selective) {
        // Sin descarga selectiva habría que bajarse la película completa: no es viable aquí.
        failures.push(provider + (seekable ? ' sin descarga selectiva' : ' sin seek/range'));
        return null;
      }
      if (selective) {
        step = 'descarga selectiva';
        report(provider + ' · SRT sincronizado · ' + windows.length + ' ventanas', 4);
        const extracted = await downloadSelectiveWindows({
          inputArgs: args,
          windows,
          videoIndex,
          audioIndex,
          workDir: join(dir, 'selective'),
          outputPath: temp,
          signal,
          report,
          provider,
          refreshInputArgs: async () => {
            const refreshed = eligibleCandidates((await resolve(true)).candidates, input);
            // Preferir una fuente viva: nunca reutilizar sin comprobar la URL original caducada.
            const next =
              refreshed.find((item) => item.label === c.label && item.resolvedLang === c.resolvedLang) ??
              refreshed.find((item) => priority(item) === priority(c)) ??
              refreshed[0];
            if (!next) return args;
            const nextUrl = new URL(withInternalVodRaw(next));
            const local =
              nextUrl.origin === new URL(getLocalOrigin()).origin && nextUrl.pathname.startsWith('/api/');
            if (!local && !(await validateSafeOutboundUrl(nextUrl.href)).safe) return args;
            return [
              '-protocol_whitelist',
              'http,https,tcp,tls,crypto',
              '-rw_timeout',
              '15000000',
              ...next.headersArgs,
              '-i',
              nextUrl.href,
            ];
          },
        });
        step = 'verificación';
        report(provider + ' · Verificando la copia selectiva', 9);
        const { durationMs, video: v, audio: a } = await inspect(temp, signal);
        if (!v || !a || !Number.isFinite(durationMs) || durationMs < 8_000) {
          failures.push(provider + ' copia selectiva incompleta');
          return null;
        }
        const fingerprint = await sampleFingerprint(temp, input, durationMs, signal);
        await rename(temp, path);
        return {
          path,
          fingerprint,
          durationMs,
          provider: providerLabel(c),
          language: input.preferLang,
          audioIndex: 1,
          selective: true,
          originalDurationMs: durationMsFull,
          timeMap: extracted.timeMap,
        };
      }
      step = 'descarga';
      report(provider + ' · Preparando vídeo ' + language, 4);
      await transfer(
        [
          ...args,
          '-map',
          '0:' + videoIndex,
          '-map',
          '0:' + audioIndex,
          '-c',
          'copy',
          '-fs',
          String(allowance),
          temp,
        ],
        seconds,
        provider,
        signal,
        report,
      );
      step = 'verificación';
      report(provider + ' · Verificando la copia local', 9);
      const { durationMs, video: v, audio: a } = await inspect(temp, signal);
      if (!v || !a || !Number.isFinite(durationMs) || Math.abs(durationMs - seconds * 1000) > 2500) {
        failures.push(provider + ' copia incompleta');
        return null;
      }
      const fingerprint = await sampleFingerprint(temp, input, durationMs, signal);
      await rename(temp, path);
      return {
        path,
        fingerprint,
        durationMs,
        provider: providerLabel(c),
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
      return null;
    } finally {
      await rm(temp, { force: true });
    }
  }

  for await (const c of sourceCandidates()) {
    signal.throwIfAborted();
    const provider = providerLabel(c);
    report(provider + ' · Comprobando vídeo y audio ' + language + ' · intento ' + attempted.size, 3);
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
        { signal, timeout: 30_000, maxBuffer: 2 ** 21 },
      );
      const { streams, format } = JSON.parse(stdout) as Probe;
      const video = streams
        .filter((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && s.width && s.height)
        .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
      const audio = chooseAudio(streams, input.preferLang);
      const seconds = Number(format.duration);
      if (!audio || !video || !Number.isFinite(seconds) || seconds < 30 || seconds > 8 * 3600) {
        failures.push(provider + (!audio ? ' sin audio ' + language : ' sin vídeo o duración válida'));
        continue;
      }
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
      const allowance = Math.floor(bavail * bsize - Math.max(bavail * bsize * 0.2, 256 * 1024 ** 2));
      const bitrate = Number(format.bit_rate) || 2_000_000;
      const longSource = seconds >= 60;
      // Con descarga selectiva solo se bajan las ventanas del SRT (más margen de disco extra),
      // nunca la película entera; para fuentes cortas/sin SRT se exige la descarga completa.
      const hasSrt = Boolean(input.timedSubtitlesText?.trim());
      const neededBytes = longSource && hasSrt
        ? Math.ceil((sourceWindowBudgetMs(input, Math.round(seconds * 1000)) / 1000) * bitrate / 8) +
          256 * 1024 ** 2
        : Math.ceil(seconds * bitrate / 8);
      if (allowance < neededBytes) {
        lowDisk = true;
        failures.push(provider + ' no cabe en disco');
        continue;
      }
      report(provider + ' · Comprobando seek/range', 3);
      const seek = await probeSeekCapability({
        url: url.href,
        inputArgs: args,
        durationSec: seconds,
        signal,
      });
      const rangeSupported = Boolean(seek.rangeSupported || seek.httpRange);
      const probed: ProbedCandidate = {
        candidate: c,
        provider,
        args,
        videoIndex: video.index,
        audioIndex: audio.index,
        seconds,
        allowance,
        seekable: seek.seekable,
        rangeSupported,
        priority: priority(c),
      };
      if (!seek.seekable) {
        report(provider + ' · sin seek/range, se pospone frente a espejos seekable', 3);
        sequentialFallback.push({ ...probed, seekable: false, rangeSupported: false });
        continue;
      }
      const ready = await materialize(probed);
      if (ready) return ready;
    } catch (e) {
      signal.throwIfAborted();
      failures.push(provider + ' ' + describeProbeError(e instanceof Error ? e.message : ''));
    }
  }
  // Plan B: los espejos pueden no ofrecer seek, pero sí permitir una descarga corta y completa.
  if (sequentialFallback.length) {
    for (const probed of sequentialFallback) {
      signal.throwIfAborted();
      // Solo tiene sentido para piezas cortas que quepan en el presupuesto real de disco.
      if (probed.seconds > 60 || probed.allowance <= 0) {
        failures.push(probed.provider + ' sin seek y demasiado grande');
        continue;
      }
      const bytes = Math.ceil(probed.seconds * (Number(2_000_000) / 8));
      if (bytes > MAX_SEQUENTIAL_BYTES) {
        failures.push(probed.provider + ' sin seek y demasiado grande');
        continue;
      }
      const ready = await materialize({ ...probed, seekable: false, rangeSupported: false });
      if (ready) return ready;
    }
    failures.push('ningún espejo permite seek/range; no se descarga la película entera');
  }
  throw new Error(
    lowDisk
      ? 'Espacio insuficiente para preparar la fuente con margen seguro.'
      : 'Sin fuente verificada (' + language + '). ' + [...new Set(failures)].slice(0, 4).join(' · '),
  );
}
