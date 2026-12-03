import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import {
  requireCreatorStudioOwner,
  requireStudioMediaAccess,
  verifyCreatorStudioFirebaseToken,
} from '../services/creatorStudioAuth.ts';
import {
  analyzeStudioClipSource,
  captureLiveMomentToStudio,
  deleteStudioAsset,
  getStudioAssetFile,
  getStudioAssetPosterFile,
  isValidStudioAssetId,
  listActiveStudioRecordings,
  listStudioAssets,
  publishStudioAssetToSharedLink,
  renderStudioTimelineProject,
  saveUploadedStudioAsset,
  startLiveStudioRecording,
  stopLiveStudioRecording,
  type StudioAspectRatio,
  type StudioClipSourceKind,
} from '../services/creatorStudioService.ts';
import {
  generateStudioDirectorPlan,
  type StudioAiDirectorCategory,
  type StudioAiDirectorTone,
} from '../services/creatorStudioAiDirector.ts';
import {
  listMovieRecapJobs,
  normalizeDurationMin,
  normalizePartLayout,
  sanitizeUserFacingMovieRecapError,
  startMovieRecapJob,
  synthesizeSpanishVoiceoverWav,
  type MovieRecapAspectRatio,
} from '../services/movieRecapService.ts';
import {
  compileMatchRecapFromClipsOrWorker,
  listMatchRecaps,
  listServerAutoGoals,
} from '../services/teamAutoGoalDvrService.ts';
import { getLiveVoiceChannels } from './iptv.ts';
import { getFootballBoardMatches, getPermanent247SportsMatches } from './sports.ts';
import { sanitizeClipText } from '../services/clipFfmpegRenderer.ts';

const studioRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 60_000,
  keyPrefix: 'creator-studio',
});

interface AsyncMatchRecapJob {
  id: string;
  status: 'running' | 'completed' | 'failed';
  createdAt: number;
  recap?: Record<string, unknown>;
  error?: string;
}

const asyncMatchRecapJobs = new Map<string, AsyncMatchRecapJob>();

function pruneAsyncMatchJobs(): void {
  const cutoff = Date.now() - 30 * 60_000;
  for (const [id, job] of asyncMatchRecapJobs.entries()) {
    if (job.createdAt < cutoff) asyncMatchRecapJobs.delete(id);
  }
}

function streamAssetWithByteRanges(
  filePath: string,
  fileName: string,
  mimeType: string,
  req: express.Request,
  res: express.Response
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ ok: false, error: 'Archivo multimedia no disponible.' });
    return;
  }

  const totalSize = stat.size;
  const safeName = fileName.replace(/["\r\n]/g, '_').trim() || 'riffan_studio.mp4';
  const forceDownload =
    req.query.download === '1' ||
    req.query.dl === '1' ||
    String(req.query.download || '').toLowerCase() === 'true';

  res.setHeader('Content-Type', mimeType || 'video/mp4');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader(
    'Content-Disposition',
    `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
  );
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(totalSize));
    res.status(200).end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  stream.pipe(res);
}

interface StudioTrackInput {
  id?: string;
  label?: string;
  lang?: string;
  sourceUrl: string;
  resolverType?: string;
}

function isReadyPlayableStreamUrl(url: string): boolean {
  const s = String(url || '').trim();
  if (!s) return false;
  if (
    /^\/api\/(?:hls-proxy|dvb-live|iptv\/live|providers\/live|providers\/vod|providers\/series-stream|belix\/stream|vod-manifest|ts-proxy|studio\/media)\b/i.test(
      s
    )
  ) {
    return true;
  }
  if (/^https?:\/\/[^?#]+\.(?:m3u8|mp4|m4v|mkv|webm|mov|ts)(?:[?#].*)?$/i.test(s)) {
    return true;
  }
  return false;
}

async function resolveStudioLiveSignal(opts: {
  streamUrl?: string;
  resolverType?: string;
  title?: string;
  channelName?: string;
  preferLang?: string;
  tracks?: StudioTrackInput[];
}): Promise<{ streamUrl: string; backupStreamUrl?: string | null; mode: 'hls' | 'direct' }> {
  const port = Number(ENV.port) || 3000;
  const origin = `http://127.0.0.1:${port}`;
  const preferLang = String(opts.preferLang || 'ES').toUpperCase();
  const titleHint = String(opts.channelName || opts.title || 'Directo').trim();

  const rawDirect = String(opts.streamUrl || '').trim();
  const rawTracks: StudioTrackInput[] = Array.isArray(opts.tracks)
    ? opts.tracks.filter((t) => t && typeof t.sourceUrl === 'string' && t.sourceUrl.trim())
    : [];

  if (rawDirect && rawTracks.length === 0 && isReadyPlayableStreamUrl(rawDirect)) {
    return {
      streamUrl: rawDirect,
      mode: /\.(mp4|m4v|mkv|webm|mov)(\?|$)/i.test(rawDirect) ? 'direct' : 'hls',
    };
  }

  const candidateTracks: StudioTrackInput[] =
    rawTracks.length > 0
      ? rawTracks.slice(0, 6)
      : rawDirect
        ? [
            {
              id: 'primary',
              label: titleHint,
              lang: preferLang,
              sourceUrl: rawDirect,
              resolverType: opts.resolverType || 'sports_channel',
            },
          ]
        : [];

  let backupStreamUrl: string | null = null;
  let pickedTrack: StudioTrackInput | undefined = candidateTracks[0];

  if (candidateTracks.length > 0) {
    try {
      const preplayRes = await fetch(`${origin}/api/verify/preplay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelName: titleHint,
          preferLang,
          expectedProgram: '',
          preferSelectedSignal: false,
          device: 'web',
          tracks: candidateTracks.map((t) => ({
            id: t.id,
            label: t.label || titleHint,
            lang: t.lang || preferLang,
            sourceUrl: t.sourceUrl,
            resolverType: t.resolverType || opts.resolverType || 'sports_channel',
          })),
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const preJson = (await preplayRes.json().catch(() => null)) as {
        success?: boolean;
        selectedTrackIndex?: number;
        resolvedStreamUrl?: string;
        backupStreamUrl?: string | null;
      } | null;
      if (preplayRes.ok && preJson?.success) {
        if (typeof preJson.backupStreamUrl === 'string' && preJson.backupStreamUrl) {
          backupStreamUrl = preJson.backupStreamUrl;
        }
        if (
          typeof preJson.resolvedStreamUrl === 'string' &&
          preJson.resolvedStreamUrl &&
          isReadyPlayableStreamUrl(preJson.resolvedStreamUrl)
        ) {
          return {
            streamUrl: preJson.resolvedStreamUrl,
            backupStreamUrl,
            mode: /\.(mp4|m4v|mkv|webm|mov)(\?|$)/i.test(preJson.resolvedStreamUrl)
              ? 'direct'
              : 'hls',
          };
        }
        if (
          typeof preJson.selectedTrackIndex === 'number' &&
          candidateTracks[preJson.selectedTrackIndex]
        ) {
          pickedTrack = candidateTracks[preJson.selectedTrackIndex];
        }
      }
    } catch {
      // fall through to direct extractor
    }
  }

  const orderedToTry = pickedTrack
    ? [pickedTrack, ...candidateTracks.filter((t) => t.sourceUrl !== pickedTrack?.sourceUrl)]
    : candidateTracks;

  for (const track of orderedToTry.slice(0, 4)) {
    if (isReadyPlayableStreamUrl(track.sourceUrl)) {
      return {
        streamUrl: track.sourceUrl,
        backupStreamUrl,
        mode: /\.(mp4|m4v|mkv|webm|mov)(\?|$)/i.test(track.sourceUrl) ? 'direct' : 'hls',
      };
    }
    const qs = new URLSearchParams({
      url: track.sourceUrl,
      resolverType: track.resolverType || opts.resolverType || 'sports_channel',
      title: String(opts.title || track.label || titleHint),
      preferLang,
      directOnly: '1',
    });
    const exRes = await fetch(`${origin}/api/extract/stream?${qs.toString()}`, {
      signal: AbortSignal.timeout(16_000),
    }).catch(() => null);
    if (!exRes || !exRes.ok) continue;
    const exData = (await exRes.json().catch(() => null)) as {
      success?: boolean;
      streamUrl?: string;
      mode?: string;
    } | null;
    if (
      exData?.success &&
      exData.streamUrl &&
      exData.mode !== 'embed' &&
      exData.mode !== 'cloud'
    ) {
      return {
        streamUrl: exData.streamUrl,
        backupStreamUrl,
        mode: exData.mode === 'direct' ? 'direct' : 'hls',
      };
    }
  }

  if (rawDirect && isReadyPlayableStreamUrl(rawDirect)) {
    return { streamUrl: rawDirect, backupStreamUrl, mode: 'hls' };
  }

  throw new Error('No hay ninguna señal activa disponible ahora mismo para este canal.');
}

async function resolveStreamUrlInput(raw: {
  streamUrl?: string;
  resolverType?: string;
  title?: string;
  channelName?: string;
  extractQuery?: string;
  preferLang?: string;
  tracks?: StudioTrackInput[];
}): Promise<string> {
  const direct = String(raw.streamUrl || '').trim();
  const tracks = Array.isArray(raw.tracks) ? raw.tracks : [];
  if (direct && isReadyPlayableStreamUrl(direct)) {
    return direct;
  }
  if (direct || tracks.length > 0) {
    const resolved = await resolveStudioLiveSignal({
      streamUrl: direct || undefined,
      resolverType: raw.resolverType,
      title: raw.title,
      channelName: raw.channelName,
      preferLang: raw.preferLang || 'ES',
      tracks,
    });
    return resolved.streamUrl;
  }
  const queryTitle = String(raw.extractQuery || '').trim();
  if (queryTitle) {
    const port = Number(ENV.port) || 3000;
    const qs = new URLSearchParams({
      mediaType: 'live',
      title: queryTitle,
      preferLang: raw.preferLang || 'ES',
      directOnly: '1',
    });
    const res = await fetch(`http://127.0.0.1:${port}/api/extract/stream?${qs.toString()}`, {
      signal: AbortSignal.timeout(18_000),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => null)) as {
        streamUrl?: string;
        mode?: string;
      } | null;
      if (data?.streamUrl && data.mode !== 'embed') return data.streamUrl;
    }
  }
  throw new Error('Selecciona una señal o URL de transmisión válida.');
}

export function registerCreatorStudioRoutes(app: express.Application): void {
  // Exchange Firebase Google ID token for strict owner Studio Pro session + scoped media token
  app.post('/api/studio/auth/session', studioRateLimit, express.json({ limit: '16kb' }), async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const authRes = await verifyCreatorStudioFirebaseToken(idToken);
    if (!authRes.ok) {
      res.status(authRes.status).json({ ok: false, error: authRes.error });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      token: authRes.token,
      mediaToken: authRes.mediaToken,
      claims: authRes.claims,
    });
  });

  // Resolve any live TV/football track or multi-mirror channel into a playable stream for Monitor
  app.post('/api/studio/resolve-live', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(35_000);
    res.setTimeout(35_000);
    try {
      const resolved = await resolveStudioLiveSignal({
        streamUrl: typeof req.body?.streamUrl === 'string' ? req.body.streamUrl : undefined,
        resolverType: typeof req.body?.resolverType === 'string' ? req.body.resolverType : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
        preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang : 'ES',
        tracks: Array.isArray(req.body?.tracks) ? req.body.tracks : undefined,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...resolved });
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo conectar con la señal en directo.',
      });
    }
  });

  // Bootstrap unified Studio workspace: library assets, active recordings, live matches, live TV, recaps, goals
  app.get('/api/studio/bootstrap', studioRateLimit, requireCreatorStudioOwner, async (_req, res) => {
    try {
      const [assets, movieRecaps, matchRecaps, autoGoals, boardMatches] = await Promise.all([
        listStudioAssets(),
        listMovieRecapJobs(),
        listMatchRecaps(),
        listServerAutoGoals(),
        getFootballBoardMatches({ lang: 'ES' }).catch(() => []),
      ]);
      const recordings = listActiveStudioRecordings();
      const liveChannels = getLiveVoiceChannels()
        .slice(0, 60)
        .map((ch) => ({
          id: ch.id,
          name: ch.name,
          category: ch.category,
          logoUrl: ch.logoUrl,
          channels: (ch.channels || []).slice(0, 4).map((tr) => ({
            id: tr.id,
            label: tr.label,
            lang: tr.lang,
            sourceUrl: tr.sourceUrl,
            resolverType: tr.resolverType || 'tdt_hls',
          })),
        }));

      type StudioMatchCandidate = {
        id: string;
        title?: string;
        homeTeam?: string;
        awayTeam?: string;
        homeScore?: number;
        awayScore?: number;
        isLive?: boolean;
        statusLabel?: string;
        time?: string;
        competition?: string;
        leagueName?: string;
        groupTitle?: string;
        channels?: Array<{
          id?: string;
          label?: string;
          lang?: string;
          sourceUrl?: string;
          resolvedStreamUrl?: string;
          resolverType?: string;
        }>;
      };
      const permSports = getPermanent247SportsMatches() as unknown as StudioMatchCandidate[];
      const boardList = (Array.isArray(boardMatches) ? boardMatches : []) as unknown as StudioMatchCandidate[];
      const combinedMatches = [...boardList, ...permSports]
        .slice(0, 48)
        .map((m) => ({
          id: m.id,
          title: m.title || `${m.homeTeam || ''} vs ${m.awayTeam || ''}`.trim(),
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          isLive: Boolean(m.isLive),
          statusLabel: m.statusLabel || m.time,
          competition: m.competition || m.leagueName || m.groupTitle,
          channels: (m.channels || []).slice(0, 5).map((c) => ({
            id: c.id,
            label: c.label,
            lang: c.lang,
            sourceUrl: c.resolvedStreamUrl || c.sourceUrl,
            resolverType: c.resolvedStreamUrl ? 'tdt_hls' : c.resolverType || 'sports_channel',
          })),
        }));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        assets,
        recordings,
        movieRecaps,
        matchRecaps: matchRecaps.map((r) => ({
          ...r,
          videoUrl: `/api/clips/match-recaps/${encodeURIComponent(r.id)}/video.mp4`,
          posterUrl: r.hasPoster
            ? `/api/clips/match-recaps/${encodeURIComponent(r.id)}/poster.jpg`
            : undefined,
        })),
        autoGoals: autoGoals.map((g) => ({
          ...g,
          videoUrl: `/api/clips/auto-goals/${encodeURIComponent(g.id)}/video.mp4`,
          posterUrl: g.hasPoster
            ? `/api/clips/auto-goals/${encodeURIComponent(g.id)}/poster.jpg`
            : undefined,
        })),
        liveChannels,
        liveMatches: combinedMatches,
      });
    } catch (err) {
      logger.error({ err }, 'studio_bootstrap_failed');
      res.status(500).json({ ok: false, error: 'Error cargando el espacio de trabajo Studio Pro.' });
    }
  });

  app.get('/api/studio/recordings', requireCreatorStudioOwner, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, recordings: listActiveStudioRecordings() });
  });

  app.post('/api/studio/record/start', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    try {
      const streamUrl = await resolveStreamUrlInput({
        streamUrl: typeof req.body?.streamUrl === 'string' ? req.body.streamUrl : undefined,
        resolverType: typeof req.body?.resolverType === 'string' ? req.body.resolverType : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
        extractQuery: typeof req.body?.extractQuery === 'string' ? req.body.extractQuery : undefined,
        preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang : 'ES',
        tracks: Array.isArray(req.body?.tracks) ? req.body.tracks : undefined,
      });

      const recording = await startLiveStudioRecording({
        streamUrl,
        title: String(req.body?.title || 'Grabación en Directo'),
        channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
        category: typeof req.body?.category === 'string' ? req.body.category : 'directo',
        maxDurationSec: Number(req.body?.maxDurationSec || 5400),
        aspectRatio:
          req.body?.aspectRatio === '9:16' || req.body?.aspectRatio === '1:1'
            ? req.body.aspectRatio
            : '16:9',
      });
      res.status(201).json({ ok: true, recording });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo iniciar la grabación.' });
    }
  });

  app.post('/api/studio/record/:recId/stop', requireCreatorStudioOwner, async (req, res) => {
    const recId = String(req.params.recId || '').trim();
    if (!isValidStudioAssetId(recId)) {
      res.status(400).json({ ok: false, error: 'ID de grabación no válido.' });
      return;
    }
    const result = await stopLiveStudioRecording(recId);
    if (!result) {
      res.status(404).json({ ok: false, error: 'Grabación no encontrada o ya finalizada.' });
      return;
    }
    res.json({ ok: true, recording: result.recording, asset: result.asset });
  });

  app.post('/api/studio/capture-moment', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    try {
      const streamUrl = await resolveStreamUrlInput({
        streamUrl: typeof req.body?.streamUrl === 'string' ? req.body.streamUrl : undefined,
        resolverType: typeof req.body?.resolverType === 'string' ? req.body.resolverType : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
        extractQuery: typeof req.body?.extractQuery === 'string' ? req.body.extractQuery : undefined,
        preferLang: 'ES',
        tracks: Array.isArray(req.body?.tracks) ? req.body.tracks : undefined,
      });
      const asset = await captureLiveMomentToStudio({
        streamUrl,
        durationSec: Number(req.body?.durationSec || 28),
        aspectRatio: req.body?.aspectRatio === '9:16' ? '9:16' : '16:9',
        cropMode: req.body?.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox',
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        scoreLabel: typeof req.body?.scoreLabel === 'string' ? req.body.scoreLabel : undefined,
        channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
        autoCenterAudio: req.body?.autoCenterAudio !== false,
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo capturar el momento en directo.',
      });
    }
  });

  app.post(
    '/api/studio/upload',
    studioRateLimit,
    requireCreatorStudioOwner,
    express.raw({
      type: ['video/*', 'audio/*', 'application/octet-stream'],
      limit: '95mb',
    }),
    async (req, res) => {
      req.setTimeout(180_000);
      res.setTimeout(180_000);
      const buf = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buf || buf.length < 512) {
        res.status(400).json({ ok: false, error: 'Archivo multimedia vacío o no válido.' });
        return;
      }
      try {
        const asset = await saveUploadedStudioAsset({
          buffer: buf,
          title: sanitizeClipText(String(req.query.title || 'Clip Subido'), 56),
          mimeType: String(req.headers['content-type'] || 'video/mp4'),
          originalExt: typeof req.query.ext === 'string' ? req.query.ext : undefined,
        });
        res.status(201).json({ ok: true, asset });
      } catch (err) {
        res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error al procesar archivo.' });
      }
    }
  );

  app.post('/api/studio/analyze', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    const sourceKind = String(req.body?.sourceKind || 'studio') as StudioClipSourceKind;
    const sourceId = String(req.body?.sourceId || '').trim();
    const partKey = typeof req.body?.partKey === 'string' ? req.body.partKey.trim() : undefined;
    try {
      const analysis = await analyzeStudioClipSource({ sourceKind, sourceId, partKey });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...analysis });
    } catch (err) {
      res.status(404).json({ ok: false, error: (err as Error)?.message || 'No se pudo analizar el clip.' });
    }
  });

  app.post('/api/studio/render-project', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '256kb' }), async (req, res) => {
    req.setTimeout(240_000);
    res.setTimeout(240_000);
    try {
      const aspectRatio: StudioAspectRatio =
        req.body?.aspectRatio === '9:16' || req.body?.aspectRatio === '1:1'
          ? req.body.aspectRatio
          : '16:9';
      const asset = await renderStudioTimelineProject({
        title: String(req.body?.title || 'Proyecto Studio · RiffanTV'),
        aspectRatio,
        resolution:
          req.body?.resolution === '1080p' || req.body?.resolution === '576p'
            ? req.body.resolution
            : '720p',
        cropMode:
          req.body?.cropMode === 'fill' || req.body?.cropMode === 'smart_pan'
            ? req.body.cropMode
            : 'letterbox',
        transition: req.body?.transition === 'fade' ? 'fade' : 'cut',
        watermark: req.body?.watermark !== false,
        loudnorm: req.body?.loudnorm !== false,
        introTitleCard: typeof req.body?.introTitleCard === 'string' ? req.body.introTitleCard : undefined,
        audioTrackAssetId:
          typeof req.body?.audioTrackAssetId === 'string' ? req.body.audioTrackAssetId : undefined,
        audioMixVolume: Number(req.body?.audioMixVolume ?? 0.25),
        clips: Array.isArray(req.body?.clips) ? req.body.clips : [],
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'studio_render_project_failed');
      res.status(422).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo renderizar el proyecto en MP4.',
      });
    }
  });

  app.post('/api/studio/ai-director', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    try {
      const allowedCats: StudioAiDirectorCategory[] = [
        'movie_recap',
        'series_recap',
        'football_highlights',
        'viral_reel',
        'custom_video',
      ];
      const allowedTones: StudioAiDirectorTone[] = [
        'epic',
        'analytical',
        'entertaining',
        'documentary',
        'fast_reel',
      ];
      const category = allowedCats.includes(req.body?.category)
        ? (req.body.category as StudioAiDirectorCategory)
        : 'custom_video';
      const tone = allowedTones.includes(req.body?.tone)
        ? (req.body.tone as StudioAiDirectorTone)
        : 'epic';
      const aspectRatio: StudioAspectRatio =
        req.body?.aspectRatio === '9:16' || req.body?.aspectRatio === '1:1'
          ? req.body.aspectRatio
          : '16:9';

      const plan = await generateStudioDirectorPlan({
        prompt: String(req.body?.prompt || ''),
        category,
        tone,
        targetDurationSec: Number(req.body?.targetDurationSec || 60),
        aspectRatio,
        referenceTitle:
          typeof req.body?.referenceTitle === 'string' ? req.body.referenceTitle : undefined,
      });
      res.json({ ok: true, plan });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo generar el guion de dirección IA.',
      });
    }
  });

  app.post('/api/studio/ai-director/voiceover', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    const text = String(req.body?.text || '').trim().slice(0, 1200);
    if (text.length < 4) {
      res.status(400).json({ ok: false, error: 'Escribe o genera un guion de locución para sintetizar la voz IA.' });
      return;
    }
    const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Charon';
    const title = sanitizeClipText(String(req.body?.title || 'Locución Director IA'), 52);
    try {
      const wavBuf = await synthesizeSpanishVoiceoverWav({
        text,
        voiceName,
        style: 'Clear expressive studio narrator in neutral Spanish',
      });
      if (!wavBuf || wavBuf.length < 256) {
        res.status(502).json({ ok: false, error: 'El motor de voz Gemini TTS no pudo sintetizar el audio ahora mismo.' });
        return;
      }
      const asset = await saveUploadedStudioAsset({
        buffer: wavBuf,
        title,
        mimeType: 'audio/wav',
        originalExt: 'wav',
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo generar la locución IA.',
      });
    }
  });

  app.post('/api/studio/movie-recap', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '128kb' }), async (req, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ ok: false, error: 'Título de película o serie requerido.' });
      return;
    }
    const targetDurationMin = normalizeDurationMin(req.body?.targetDurationMin);
    const layout = normalizePartLayout(req.body?.layout, targetDurationMin);
    const speedMode = req.body?.speedMode === 'hd' ? 'hd' : 'turbo';
    const aspectRatio: MovieRecapAspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
    try {
      const job = await startMovieRecapJob({
        tmdbId: Number(req.body?.tmdbId) > 0 ? Number(req.body.tmdbId) : undefined,
        title,
        origTitle: typeof req.body?.origTitle === 'string' ? req.body.origTitle : undefined,
        year: typeof req.body?.year === 'string' ? req.body.year : undefined,
        poster: typeof req.body?.poster === 'string' ? req.body.poster : undefined,
        runtimeMin: Number(req.body?.runtimeMin) > 5 ? Number(req.body.runtimeMin) : undefined,
        preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang : 'ES',
        layout,
        speedMode,
        targetDurationMin,
        aspectRatio,
        spoilerFree: Boolean(req.body?.spoilerFree),
        narrationEnabled: Boolean(req.body?.narrationEnabled),
        force: Boolean(req.body?.force),
        movidyUrl: typeof req.body?.movidyUrl === 'string' ? req.body.movidyUrl : undefined,
        gnulaUrl: typeof req.body?.gnulaUrl === 'string' ? req.body.gnulaUrl : undefined,
        vestUrl: typeof req.body?.vestUrl === 'string' ? req.body.vestUrl : undefined,
        directUrl: typeof req.body?.directUrl === 'string' ? req.body.directUrl : undefined,
      });
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: sanitizeUserFacingMovieRecapError(err) || 'No se pudo iniciar el resumen IA.',
      });
    }
  });

  app.get('/api/studio/match-recap/:jobId', requireCreatorStudioOwner, (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    const job = asyncMatchRecapJobs.get(jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Trabajo de resumen de partido no encontrado.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, job });
  });

  app.post('/api/studio/match-recap', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '64kb' }), async (req, res) => {
    req.setTimeout(240_000);
    res.setTimeout(240_000);
    const homeTeam = sanitizeClipText(String(req.body?.homeTeam || ''), 36);
    const awayTeam = sanitizeClipText(String(req.body?.awayTeam || ''), 36);
    if (!homeTeam || !awayTeam) {
      res.status(400).json({ ok: false, error: 'Equipos local y visitante requeridos.' });
      return;
    }

    const compileOpts = {
      matchKey: typeof req.body?.matchKey === 'string' ? req.body.matchKey : undefined,
      homeTeam,
      awayTeam,
      scoreLabel: typeof req.body?.scoreLabel === 'string' ? req.body.scoreLabel : undefined,
      aspectRatio: (req.body?.aspectRatio === '9:16' ? '9:16' : '16:9') as '16:9' | '9:16',
      resolution: (
        req.body?.resolution === '1080p' || req.body?.resolution === '576p'
          ? req.body.resolution
          : '720p'
      ) as '1080p' | '720p' | '576p',
      streamUrl: typeof req.body?.streamUrl === 'string' ? req.body.streamUrl : undefined,
      recapKind: (req.body?.recapKind === 'full_match' ? 'full_match' : 'goals_reel') as
        | 'full_match'
        | 'goals_reel',
      targetDurationSec: Number(req.body?.targetDurationSec || 240),
      autoGenerated: false,
    };

    const runAsync = req.query.async === '1' || req.body?.async === true;
    if (runAsync) {
      pruneAsyncMatchJobs();
      const jobId = `mjob_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const jobRec: AsyncMatchRecapJob = { id: jobId, status: 'running', createdAt: Date.now() };
      asyncMatchRecapJobs.set(jobId, jobRec);

      void compileMatchRecapFromClipsOrWorker(compileOpts)
        .then((recap) => {
          jobRec.status = 'completed';
          jobRec.recap = {
            ...recap,
            videoUrl: `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/video.mp4`,
            posterUrl: recap.hasPoster
              ? `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/poster.jpg`
              : undefined,
          };
        })
        .catch((err) => {
          jobRec.status = 'failed';
          jobRec.error =
            sanitizeUserFacingMovieRecapError(err) || 'No se pudo compilar el resumen del partido.';
        });

      res.status(202).json({ ok: true, jobId, status: 'running' });
      return;
    }

    try {
      const recap = await compileMatchRecapFromClipsOrWorker(compileOpts);
      res.json({
        ok: true,
        recap: {
          ...recap,
          videoUrl: `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/video.mp4`,
          posterUrl: recap.hasPoster
            ? `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/poster.jpg`
            : undefined,
        },
      });
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: sanitizeUserFacingMovieRecapError(err) || 'No se pudo compilar el resumen del partido.',
      });
    }
  });

  app.post('/api/studio/media/:assetId/publish', requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isValidStudioAssetId(assetId)) {
      res.status(400).json({ ok: false, error: 'ID no válido.' });
      return;
    }
    try {
      const result = await publishStudioAssetToSharedLink(
        assetId,
        typeof req.body?.title === 'string' ? req.body.title : undefined
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(404).json({ ok: false, error: (err as Error)?.message || 'No se pudo publicar.' });
    }
  });

  app.get('/api/studio/media/:assetId/video.mp4', requireStudioMediaAccess, async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isValidStudioAssetId(assetId)) {
      res.status(400).json({ ok: false, error: 'ID no válido.' });
      return;
    }
    const found = await getStudioAssetFile(assetId);
    if (!found) {
      res.status(404).json({ ok: false, error: 'Vídeo no encontrado.' });
      return;
    }
    streamAssetWithByteRanges(found.filePath, found.record.fileName, found.record.mimeType, req, res);
  });

  app.get('/api/studio/media/:assetId/poster.jpg', requireStudioMediaAccess, async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isValidStudioAssetId(assetId)) {
      res.status(400).json({ ok: false, error: 'ID no válido.' });
      return;
    }
    const posterPath = await getStudioAssetPosterFile(assetId);
    if (!posterPath) {
      res.status(404).json({ ok: false, error: 'Miniatura no encontrada.' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(posterPath);
  });

  app.delete('/api/studio/media/:assetId', requireCreatorStudioOwner, async (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    if (!isValidStudioAssetId(assetId)) {
      res.status(400).json({ ok: false, error: 'ID no válido.' });
      return;
    }
    const deleted = await deleteStudioAsset(assetId);
    res.json({ ok: deleted });
  });
}
