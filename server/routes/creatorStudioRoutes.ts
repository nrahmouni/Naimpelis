import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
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
  batchExportClipsAsShorts,
  captureLiveMomentToStudio,
  deleteStudioAsset,
  detectZeroAiClipHighlights,
  exportStudioClipToGif,
  getStudioAssetFile,
  getStudioAssetPosterFile,
  getStudioGifFile,
  getStudioProjectRenderJob,
  importVodClipToStudio,
  isValidStudioAssetId,
  listActiveStudioRecordings,
  listStudioAssets,
  publishStudioAssetToSharedLink,
  renderStudioTimelineProject,
  saveStudioSnapshotThumbnail,
  saveUploadedStudioAsset,
  startLiveStudioRecording,
  startStudioProjectRenderJob,
  stopLiveStudioRecording,
  type StudioAspectRatio,
  type StudioAudioCleanPreset,
  type StudioClipSourceKind,
  type StudioCropMode,
  type StudioTransition,
} from '../services/creatorStudioService.ts';
import {
  getServerDriveStorageQuota,
  getServerDriveSyncStatus,
  listStudioProjectsCloud,
  loadStudioProjectCloud,
  saveStudioProjectCloud,
} from '../services/serverGoogleDriveSync.ts';
import {
  auditAndUnslopFrontendArtifact,
  auditDesignTokensAndWcagContrast,
  buildJsonCrackGraphSvg,
  buildLikeC4ArchitectureModel,
  compileD2ScriptToSvg,
  compileExcalidrawSketchToArchitecture,
  compileStitchSkillToReactComponent,
  computeChatterboxProsodyAndWatermark,
  extractScraplingMarkdown,
  generateAdCampaignBrief,
  generateGameAnythingSpec,
  generateNapkinDiagramSvg,
  generateOpenMontagePlan,
  generateSpecKitArtifacts,
  generateStudioDirectorPlan,
  generateUiToolsDesignTokens,
  inspectYtDlpMediaUrl,
  orchestrateSuperpowersSwarm,
  planMdmSegmentedDownload,
  runCreatorGeneralistCommand,
  type StudioAiDirectorCategory,
  type StudioAiDirectorTone,
} from '../services/creatorStudioAiDirector.ts';
import { scrubPiiForAi } from './aiStudio/shared.ts';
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
import {
  FFMPEG_BIN,
  runWithClipRenderQueue,
  sanitizeClipText,
} from '../services/clipFfmpegRenderer.ts';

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

function isVodOrMediaStreamUrl(url: string): boolean {
  const s = String(url || '').trim();
  if (!s) return false;
  if (
    /^\/api\/(?:providers\/vod|providers\/series-stream|vod-manifest|studio\/media|clips\/)\b/i.test(
      s
    )
  ) {
    return true;
  }
  return /^https?:\/\/[^?#]+\.(?:mp4|m4v|mkv|webm|mov)(?:[?#].*)?$/i.test(s);
}

async function isPlayableUrlResponding(url: string, origin: string): Promise<boolean> {
  const s = String(url || '').trim();
  if (!s) return false;
  try {
    const target = s.startsWith('/') ? `${origin}${s}` : s;
    const res = await fetch(target, {
      method: 'GET',
      headers: { Range: 'bytes=0-1024' },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return false;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (s.includes('.m3u8') || s.includes('/api/providers/live/') || s.includes('/api/hls-proxy')) {
      const txt = await res.text().catch(() => '');
      if (txt && txt.includes('#EXTM3U')) return true;
      return !txt.trimStart().startsWith('{') && !txt.trimStart().startsWith('<!');
    }
    return !ctype.includes('text/html') && !ctype.includes('application/json');
  } catch {
    return false;
  }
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

  if (rawDirect && rawTracks.length === 0 && isVodOrMediaStreamUrl(rawDirect)) {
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

  for (const track of orderedToTry.slice(0, 5)) {
    if (isReadyPlayableStreamUrl(track.sourceUrl)) {
      const ok = await isPlayableUrlResponding(track.sourceUrl, origin);
      if (ok) {
        return {
          streamUrl: track.sourceUrl,
          backupStreamUrl,
          mode: /\.(mp4|m4v|mkv|webm|mov)(\?|$)/i.test(track.sourceUrl) ? 'direct' : 'hls',
        };
      }
      continue;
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
  if (direct && isVodOrMediaStreamUrl(direct)) {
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

  app.post('/api/studio/import-vod', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(140_000);
    res.setTimeout(140_000);
    const streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim() : '';
    if (!streamUrl) {
      res.status(400).json({ ok: false, error: 'Enlace de película/serie requerido.' });
      return;
    }
    try {
      const asset = await importVodClipToStudio({
        streamUrl,
        title: String(req.body?.title || 'Escena Cine/Series · Studio'),
        startSec: Number(req.body?.startSec ?? 60),
        durationSec: Number(req.body?.durationSec ?? 35),
        aspectRatio: req.body?.aspectRatio === '9:16' ? '9:16' : '16:9',
        cropMode: req.body?.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox',
        category: typeof req.body?.category === 'string' ? req.body.category : 'cine',
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(422).json({
        ok: false,
        error: (err as Error)?.message || 'No se pudo importar el fragmento VOD.',
      });
    }
  });

  app.post('/api/studio/analyze', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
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

  app.get('/api/studio/render-project/:jobId', requireCreatorStudioOwner, (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    const job = getStudioProjectRenderJob(jobId);
    if (!job) {
      res.status(404).json({ ok: false, error: 'Trabajo de renderizado no encontrado.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, job });
  });

  app.post('/api/studio/render-project', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '256kb' }), async (req, res) => {
    req.setTimeout(240_000);
    res.setTimeout(240_000);
    const aspectRatio: StudioAspectRatio =
      req.body?.aspectRatio === '9:16' || req.body?.aspectRatio === '1:1'
        ? req.body.aspectRatio
        : '16:9';
    const renderInput = {
      title: String(req.body?.title || 'Proyecto Studio · RiffanTV'),
      aspectRatio,
      resolution: (
        req.body?.resolution === '1080p' || req.body?.resolution === '576p'
          ? req.body.resolution
          : '720p'
      ) as '1080p' | '720p' | '576p',
      cropMode: (
        req.body?.cropMode === 'fill' ||
        req.body?.cropMode === 'smart_pan' ||
        req.body?.cropMode === 'blur_fill'
          ? req.body.cropMode
          : 'letterbox'
      ) as StudioCropMode,
      transition: (
        [
          'cut',
          'fade',
          'fadeblack',
          'fadewhite',
          'wipeleft',
          'wiperight',
          'slideup',
          'smoothleft',
          'circleopen',
        ].includes(String(req.body?.transition || ''))
          ? req.body.transition
          : 'cut'
      ) as StudioTransition,
      watermark: req.body?.watermark !== false,
      loudnorm: req.body?.loudnorm !== false,
      introTitleCard: typeof req.body?.introTitleCard === 'string' ? req.body.introTitleCard : undefined,
      audioTrackAssetId:
        typeof req.body?.audioTrackAssetId === 'string' ? req.body.audioTrackAssetId : undefined,
      audioMixVolume: Number(req.body?.audioMixVolume ?? 0.25),
      smartCopy: Boolean(req.body?.smartCopy),
      audioDucking: Boolean(req.body?.audioDucking),
      audioPreset: (
        req.body?.audioPreset === 'voice_clarity' ||
        req.body?.audioPreset === 'stadium_epic' ||
        req.body?.audioPreset === 'denoise'
          ? req.body.audioPreset
          : 'none'
      ) as StudioAudioCleanPreset,
      scorebug:
        req.body?.scorebug && typeof req.body.scorebug === 'object' && req.body.scorebug.enabled
          ? {
              enabled: true,
              homeTeam: String(req.body.scorebug.homeTeam || '').slice(0, 16),
              awayTeam: String(req.body.scorebug.awayTeam || '').slice(0, 16),
              score: String(req.body.scorebug.score || '0-0').slice(0, 10),
              minute: String(req.body.scorebug.minute || '').slice(0, 8),
            }
          : undefined,
      splitPartSec:
        Number(req.body?.splitPartSec) >= 15 && Number(req.body?.splitPartSec) <= 180
          ? Math.round(Number(req.body.splitPartSec))
          : 0,
      clips: Array.isArray(req.body?.clips) ? req.body.clips : [],
    };

    if (renderInput.clips.length === 0) {
      res.status(422).json({ ok: false, error: 'Añade al menos 1 clip a la línea de tiempo para exportar.' });
      return;
    }

    const runAsync = req.query.async === '1' || req.body?.async === true;
    if (runAsync) {
      const job = startStudioProjectRenderJob(renderInput);
      res.status(202).json({ ok: true, job });
      return;
    }

    try {
      const asset = await renderStudioTimelineProject(renderInput);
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
    req.setTimeout(90_000);
    res.setTimeout(90_000);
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
        res.status(403).json({
          ok: false,
          code: 'LOW_COST_MODE',
          error: 'Locución IA de pago desactivada en modo ahorro. Usa audio original o sube tu propia pista.',
        });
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

    const rawCandidates = Array.isArray(req.body?.candidateStreamUrls)
      ? req.body.candidateStreamUrls.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    // Enrich candidate streams from live sports board when caller only sent 0 or 1 dead channel
    const matchKeyInput = typeof req.body?.matchKey === 'string' ? req.body.matchKey : undefined;
    if (rawCandidates.length < 3) {
      try {
        const [boardMatches, permSports] = await Promise.all([
          getFootballBoardMatches({ lang: 'ES' }).catch(() => []),
          Promise.resolve(getPermanent247SportsMatches()),
        ]);
        const allBoard = [...(Array.isArray(boardMatches) ? boardMatches : []), ...(Array.isArray(permSports) ? permSports : [])] as Array<{
          id?: string;
          homeTeam?: string;
          awayTeam?: string;
          channels?: Array<{ resolvedStreamUrl?: string; sourceUrl?: string }>;
        }>;
        const foundMatch = allBoard.find(
          (m) =>
            (matchKeyInput && m.id === matchKeyInput) ||
            (m.homeTeam &&
              m.awayTeam &&
              m.homeTeam.toLowerCase().includes(homeTeam.toLowerCase().slice(0, 5)) &&
              m.awayTeam.toLowerCase().includes(awayTeam.toLowerCase().slice(0, 5)))
        );
        if (foundMatch?.channels) {
          for (const ch of foundMatch.channels) {
            const u = ch.resolvedStreamUrl || ch.sourceUrl;
            if (u && !rawCandidates.includes(u)) rawCandidates.push(u);
          }
        }
      } catch {
        // ignore enrichment failure
      }
    }

    const compileOpts = {
      matchKey: matchKeyInput,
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
      candidateStreamUrls: rawCandidates.slice(0, 6),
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

  app.get('/api/studio/media/:assetId/clip.gif', requireStudioMediaAccess, (req, res) => {
    const assetId = String(req.params.assetId || '').trim();
    const found = getStudioGifFile(assetId);
    if (!found) {
      res.status(404).json({ ok: false, error: 'GIF no encontrado.' });
      return;
    }
    res.setHeader('Content-Type', 'image/gif');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${found.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(found.filePath);
  });

  // ── Google Drive Quota & Cloud JSON Projects (0% Paid AI) ───────────────
  app.get('/api/studio/drive-quota', studioRateLimit, requireCreatorStudioOwner, async (req, res) => {
    try {
      const force = req.query.force === '1';
      const [status, quota] = await Promise.all([
        getServerDriveSyncStatus(),
        getServerDriveStorageQuota(force),
      ]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, status, quota });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'No se pudo consultar cuota Drive.' });
    }
  });

  app.get('/api/studio/projects', studioRateLimit, requireCreatorStudioOwner, async (_req, res) => {
    try {
      const projects = await listStudioProjectsCloud();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, projects });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'No se pudieron listar proyectos.' });
    }
  });

  app.post('/api/studio/projects', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '512kb' }), async (req, res) => {
    const name = sanitizeClipText(String(req.body?.name || 'Proyecto Studio'), 72) || 'Proyecto Studio';
    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ ok: false, error: 'Datos del proyecto inválidos.' });
      return;
    }
    try {
      const saved = await saveStudioProjectCloud({
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        name,
        payload: payload as Record<string, unknown>,
      });
      res.status(201).json({ ok: true, project: saved });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'No se pudo guardar el proyecto.' });
    }
  });

  app.get('/api/studio/projects/:projectId', studioRateLimit, requireCreatorStudioOwner, async (req, res) => {
    const projectId = String(req.params.projectId || '').trim();
    if (!projectId || projectId.length > 80) {
      res.status(400).json({ ok: false, error: 'ID de proyecto no válido.' });
      return;
    }
    try {
      const driveFileId = typeof req.query.driveFileId === 'string' ? req.query.driveFileId : undefined;
      const project = await loadStudioProjectCloud(projectId, driveFileId);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, project });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'No se pudo cargar el proyecto.' });
    }
  });

  // ── Zero-AI FFmpeg Auto-Highlights, GIF, Batch Shorts & Snapshots ───────
  app.post('/api/studio/zero-ai/detect-highlights', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(60_000);
    res.setTimeout(60_000);
    const allowedKinds: StudioClipSourceKind[] = ['studio', 'shared_goal', 'auto_goal', 'match_recap', 'movie_recap'];
    const sourceKind = allowedKinds.includes(req.body?.sourceKind) ? (req.body.sourceKind as StudioClipSourceKind) : 'studio';
    const sourceId = String(req.body?.sourceId || '').trim();
    if (!sourceId || sourceId.length > 80) {
      res.status(400).json({ ok: false, error: 'Clip fuente requerido.' });
      return;
    }
    const mode =
      req.body?.mode === 'football' || req.body?.mode === 'movie' || req.body?.mode === 'viral'
        ? req.body.mode
        : 'football';
    try {
      const result = await detectZeroAiClipHighlights({
        sourceKind,
        sourceId,
        partKey: typeof req.body?.partKey === 'string' ? req.body.partKey : undefined,
        mode,
        maxHighlights: Number(req.body?.maxHighlights || 5),
        clipDurationSec: Number(req.body?.clipDurationSec || 16),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudieron detectar momentos clave.' });
    }
  });

  app.post('/api/studio/zero-ai/export-gif', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    const allowedKinds: StudioClipSourceKind[] = ['studio', 'shared_goal', 'auto_goal', 'match_recap', 'movie_recap'];
    const sourceKind = allowedKinds.includes(req.body?.sourceKind) ? (req.body.sourceKind as StudioClipSourceKind) : 'studio';
    const sourceId = String(req.body?.sourceId || '').trim();
    if (!sourceId || sourceId.length > 80) {
      res.status(400).json({ ok: false, error: 'Clip fuente requerido para GIF.' });
      return;
    }
    try {
      const result = await exportStudioClipToGif({
        sourceKind,
        sourceId,
        partKey: typeof req.body?.partKey === 'string' ? req.body.partKey : undefined,
        inSec: Number(req.body?.inSec || 0),
        outSec: Number(req.body?.outSec || 6),
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        width: Number(req.body?.width || 480),
        fps: Number(req.body?.fps || 12),
      });
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudo generar el GIF.' });
    }
  });

  app.post('/api/studio/zero-ai/batch-shorts', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '128kb' }), async (req, res) => {
    req.setTimeout(240_000);
    res.setTimeout(240_000);
    const clips = Array.isArray(req.body?.clips) ? req.body.clips : [];
    if (clips.length === 0) {
      res.status(422).json({ ok: false, error: 'Añade clips al timeline para exportar Pack de Shorts.' });
      return;
    }
    try {
      const assets = await batchExportClipsAsShorts({
        title: sanitizeClipText(String(req.body?.title || 'Pack Shorts'), 36),
        aspectRatio: req.body?.aspectRatio === '16:9' || req.body?.aspectRatio === '1:1' ? req.body.aspectRatio : '9:16',
        resolution: req.body?.resolution === '1080p' || req.body?.resolution === '576p' ? req.body.resolution : '720p',
        cropMode:
          req.body?.cropMode === 'fill' || req.body?.cropMode === 'smart_pan' || req.body?.cropMode === 'letterbox'
            ? req.body.cropMode
            : 'blur_fill',
        watermark: req.body?.watermark !== false,
        audioPreset:
          req.body?.audioPreset === 'voice_clarity' ||
          req.body?.audioPreset === 'stadium_epic' ||
          req.body?.audioPreset === 'denoise'
            ? req.body.audioPreset
            : 'none',
        scorebug: req.body?.scorebug?.enabled ? req.body.scorebug : undefined,
        clips,
      });
      res.status(201).json({ ok: true, assets });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudo exportar el lote de Shorts.' });
    }
  });

  app.post('/api/studio/media/snapshot', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '6mb' }), async (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    if (!dataUrl) {
      res.status(400).json({ ok: false, error: 'Captura de fotograma vacía.' });
      return;
    }
    try {
      const result = await saveStudioSnapshotThumbnail({
        dataUrl,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      });
      res.status(201).json({ ok: true, ...result });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudo guardar la miniatura en Drive.' });
    }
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

  // ==========================================================================
  // REAL FFMPEG BROADCAST TOOLS (Spawn argv-only, zero shell)
  // ==========================================================================
  const runSafeFfmpegArgs = (args: string[], timeoutMs = 45_000): Promise<void> =>
    new Promise((resolve, reject) => {
      const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderrTail = '';
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        reject(new Error('Tiempo máximo de proceso FFmpeg agotado.'));
      }, timeoutMs);
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-600);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg finalizó con código ${code}: ${stderrTail.slice(-180)}`));
      });
    });

  // Adobe Podcast -14 LUFS Broadcast Mastering
  app.post('/api/studio/podcast/enhance', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    const assetId = String(req.body?.assetId || '').trim();
    if (!isValidStudioAssetId(assetId)) {
      res.status(400).json({ ok: false, error: 'Selecciona un clip del Studio para masterizar a -14 LUFS.' });
      return;
    }
    const source = await getStudioAssetFile(assetId);
    if (!source) {
      res.status(404).json({ ok: false, error: 'Clip de origen no encontrado.' });
      return;
    }
    const tmpOut = path.join(os.tmpdir(), `riffan-lufs-${crypto.randomBytes(6).toString('hex')}.mp4`);
    try {
      await runWithClipRenderQueue(
        () =>
          runSafeFfmpegArgs([
            '-y',
            '-i',
            source.filePath,
            '-c:v',
            'copy',
            '-af',
            'highpass=f=85,afftdn=nf=-25,acompressor=threshold=-18dB:ratio=3:attack=5:release=60,loudnorm=I=-14:TP=-1.5:LRA=11',
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            tmpOut,
          ]),
        { priority: 'interactive' }
      );
      const buffer = await fs.promises.readFile(tmpOut);
      const asset = await saveUploadedStudioAsset({
        buffer,
        title: `${sanitizeClipText(source.record.title, 36)} (-14 LUFS)`,
        mimeType: 'video/mp4',
        originalExt: 'mp4',
      });
      res.status(201).json({ ok: true, asset, targetLufs: -14 });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudo aplicar masterizado -14 LUFS.' });
    } finally {
      await fs.promises.unlink(tmpOut).catch(() => {});
    }
  });

  // Concat Dynamic Caption Burn-In (FFmpeg drawtext)
  app.post('/api/studio/concat/captions', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), async (req, res) => {
    const assetId = String(req.body?.assetId || '').trim();
    const captionRaw = sanitizeClipText(String(req.body?.captionText || ''), 90);
    if (!isValidStudioAssetId(assetId) || !captionRaw) {
      res.status(400).json({ ok: false, error: 'Se requiere un clip válido y texto de subtítulo.' });
      return;
    }
    const source = await getStudioAssetFile(assetId);
    if (!source) {
      res.status(404).json({ ok: false, error: 'Clip de origen no encontrado.' });
      return;
    }
    const safeDrawText = captionRaw.replace(/[:'\\%;]/g, ' ').replace(/\s+/g, ' ').trim();
    const yExpr = req.body?.position === 'center' ? '(h-text_h)/2' : 'h-(text_h*2.6)';
    const tmpOut = path.join(os.tmpdir(), `riffan-cap-${crypto.randomBytes(6).toString('hex')}.mp4`);
    try {
      await runWithClipRenderQueue(
        () =>
          runSafeFfmpegArgs([
            '-y',
            '-i',
            source.filePath,
            '-vf',
            `drawtext=text='${safeDrawText}':fontcolor=white:fontsize=34:box=1:boxcolor=black@0.68:boxborderw=12:x=(w-text_w)/2:y=${yExpr}`,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-c:a',
            'copy',
            '-movflags',
            '+faststart',
            tmpOut,
          ]),
        { priority: 'interactive' }
      );
      const buffer = await fs.promises.readFile(tmpOut);
      const asset = await saveUploadedStudioAsset({
        buffer,
        title: `${sanitizeClipText(source.record.title, 34)} (Captions)`,
        mimeType: 'video/mp4',
        originalExt: 'mp4',
      });
      res.status(201).json({ ok: true, asset, caption: safeDrawText });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudieron quemar los subtítulos Concat.' });
    } finally {
      await fs.promises.unlink(tmpOut).catch(() => {});
    }
  });

  // BananaV HD SMPTE Calibration Bars + 1kHz Sine Test Tone
  app.post('/api/studio/bananav/smpte-bars', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    const durationSec = Math.max(2, Math.min(10, Math.round(Number(req.body?.durationSec || 4))));
    const tmpOut = path.join(os.tmpdir(), `riffan-smpte-${crypto.randomBytes(6).toString('hex')}.mp4`);
    try {
      await runWithClipRenderQueue(
        () =>
          runSafeFfmpegArgs([
            '-y',
            '-f',
            'lavfi',
            '-i',
            `smptehdbars=size=1280x720:rate=30:duration=${durationSec}`,
            '-f',
            'lavfi',
            '-i',
            `sine=frequency=1000:sample_rate=48000:duration=${durationSec}`,
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            tmpOut,
          ]),
        { priority: 'interactive' }
      );
      const buffer = await fs.promises.readFile(tmpOut);
      const asset = await saveUploadedStudioAsset({
        buffer,
        title: `SMPTE HD 1kHz (${durationSec}s)`,
        mimeType: 'video/mp4',
        originalExt: 'mp4',
      });
      res.status(201).json({ ok: true, asset });
    } catch (err) {
      res.status(422).json({ ok: false, error: (err as Error)?.message || 'No se pudo generar la carta SMPTE HD.' });
    } finally {
      await fs.promises.unlink(tmpOut).catch(() => {});
    }
  });

  // ==========================================================================
  // BLOCK B, C, F: CREATOR STUDIO PRO ENDPOINTS (Owner + Safe Local Preview)
  // ==========================================================================
  app.post('/api/studio/openmontage/plan', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), (req, res) => {
    const result = generateOpenMontagePlan({
      prompt: String(req.body?.prompt || ''),
      aspectRatio: req.body?.aspectRatio === '16:9' || req.body?.aspectRatio === '1:1' ? req.body.aspectRatio : '9:16',
      durationSec: Number(req.body?.durationSec || 45),
    });
    res.json({ ok: true, ...result });
  });

  app.post('/api/studio/chatterbox/prosody', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), (req, res) => {
    const result = computeChatterboxProsodyAndWatermark({
      text: String(req.body?.text || ''),
      exaggeration: Number(req.body?.exaggeration ?? 0.65),
      cfgWeight: Number(req.body?.cfgWeight ?? 0.5),
    });
    res.json({ ok: true, ...result });
  });

  app.post('/api/studio/superpowers/orchestrate', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), (req, res) => {
    res.json({ ok: true, ...orchestrateSuperpowersSwarm(String(req.body?.goal || '')) });
  });

  app.post('/api/studio/generalist/command', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), (req, res) => {
    res.json({
      ok: true,
      ...runCreatorGeneralistCommand(String(req.body?.command || '/hook'), String(req.body?.prompt || '')),
    });
  });

  app.post('/api/studio/ad-campaign/generate', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '32kb' }), (req, res) => {
    res.json({
      ok: true,
      ...generateAdCampaignBrief({
        brand: String(req.body?.brand || 'Riffan Studio'),
        product: String(req.body?.product || 'Broadcast Suite'),
        platform: req.body?.platform,
      }),
    });
  });

  app.post('/api/studio/ytdlp/inspect', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const data = await inspectYtDlpMediaUrl(String(req.body?.url || ''));
      res.json({ ok: true, ...data });
    } catch (err) {
      const status = (err as Error & { statusCode?: number }).statusCode || 400;
      res.status(status).json({ ok: false, error: (err as Error)?.message || 'URL bloqueada o inválida.' });
    }
  });

  app.post('/api/studio/mdm/plan', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const data = await planMdmSegmentedDownload(String(req.body?.url || ''), Number(req.body?.segments || 5));
      res.json({ ok: true, ...data });
    } catch (err) {
      const status = (err as Error & { statusCode?: number }).statusCode || 400;
      res.status(status).json({ ok: false, error: (err as Error)?.message || 'URL bloqueada o inválida.' });
    }
  });

  app.post('/api/studio/scrapling/extract', studioRateLimit, requireCreatorStudioOwner, express.json({ limit: '16kb' }), async (req, res) => {
    try {
      const data = await extractScraplingMarkdown(String(req.body?.url || ''));
      res.json({ ok: true, ...data });
    } catch (err) {
      const status = (err as Error & { statusCode?: number }).statusCode || 400;
      res.status(status).json({ ok: false, error: (err as Error)?.message || 'No se pudo extraer la página.' });
    }
  });

  // ==========================================================================
  // BLOCK A & E: REACT LAB, DESIGN SYSTEM, DUCK.AI & GAMEANYTHING (Rate-Limited)
  // ==========================================================================
  app.post('/api/studio/duck-ai/scrub', studioRateLimit, express.json({ limit: '32kb' }), (req, res) => {
    res.json({ ok: true, ...scrubPiiForAi(String(req.body?.text || '')) });
  });

  app.post('/api/studio/game-anything/generate', studioRateLimit, express.json({ limit: '16kb' }), (req, res) => {
    res.json({ ok: true, spec: generateGameAnythingSpec(String(req.body?.prompt || '')) });
  });

  app.post('/api/studio/unslop/audit', studioRateLimit, express.json({ limit: '64kb' }), (req, res) => {
    res.json({ ok: true, ...auditAndUnslopFrontendArtifact(String(req.body?.code || '')) });
  });

  app.post('/api/studio/wcag-guard/audit', studioRateLimit, express.json({ limit: '64kb' }), (req, res) => {
    res.json({
      ok: true,
      ...auditDesignTokensAndWcagContrast({
        fgHex: String(req.body?.fgHex || '#F4F4F5'),
        bgHex: String(req.body?.bgHex || '#09090D'),
        outerRadiusPx: Number(req.body?.outerRadiusPx ?? 16),
        paddingPx: Number(req.body?.paddingPx ?? 6),
        code: typeof req.body?.code === 'string' ? req.body.code : '',
      }),
    });
  });

  app.post('/api/studio/stitch-skills/compile', studioRateLimit, express.json({ limit: '32kb' }), (req, res) => {
    const layout = req.body?.layout === 'kpi-strip' || req.body?.layout === 'split-panel' ? req.body.layout : 'card';
    res.json({
      ok: true,
      ...compileStitchSkillToReactComponent({
        name: String(req.body?.name || 'ObsidianPanel'),
        layout,
        prompt: String(req.body?.prompt || ''),
      }),
    });
  });

  app.post('/api/studio/ui-tools/generate', studioRateLimit, express.json({ limit: '16kb' }), (req, res) => {
    res.json({
      ok: true,
      ...generateUiToolsDesignTokens({
        accentHex: String(req.body?.accentHex || '#3B82F6'),
        pattern: req.body?.pattern,
      }),
    });
  });

  app.post('/api/studio/excalidraw/compile', studioRateLimit, express.json({ limit: '64kb' }), (req, res) => {
    res.json({
      ok: true,
      ...compileExcalidrawSketchToArchitecture(
        Array.isArray(req.body?.nodes) ? req.body.nodes : [],
        Array.isArray(req.body?.edges) ? req.body.edges : []
      ),
    });
  });

  app.post('/api/studio/jsoncrack/graph', studioRateLimit, express.json({ limit: '64kb' }), (req, res) => {
    res.json({
      ok: true,
      ...buildJsonCrackGraphSvg(String(req.body?.raw || ''), String(req.body?.searchQuery || '')),
    });
  });

  app.post('/api/studio/d2/compile', studioRateLimit, express.json({ limit: '32kb' }), (req, res) => {
    res.json({ ok: true, ...compileD2ScriptToSvg(String(req.body?.script || '')) });
  });

  app.post('/api/studio/likec4/model', studioRateLimit, express.json({ limit: '16kb' }), (req, res) => {
    const lvl = req.body?.level;
    const level = lvl === 'C1' || lvl === 'C3' || lvl === 'C4' ? lvl : 'C2';
    res.json({ ok: true, ...buildLikeC4ArchitectureModel(level, String(req.body?.focus || 'Riffan TV')) });
  });

  app.post('/api/studio/spec-kit/generate', studioRateLimit, express.json({ limit: '32kb' }), (req, res) => {
    res.json({ ok: true, ...generateSpecKitArtifacts(String(req.body?.idea || '')) });
  });

  app.post('/api/studio/napkin/diagram', studioRateLimit, express.json({ limit: '32kb' }), (req, res) => {
    const validLayouts = ['timeline', 'funnel', 'mindmap', 'venn', 'matrix', 'flowchart'] as const;
    const layout = validLayouts.includes(req.body?.layout) ? req.body.layout : 'timeline';
    res.json({ ok: true, ...generateNapkinDiagramSvg(String(req.body?.text || ''), layout) });
  });
}
