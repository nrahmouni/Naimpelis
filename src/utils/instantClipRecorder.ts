/**
 * Instant Clip & Goal Replay Engine
 * - Captures 16:9 HD (1024x576) or 9:16 Shorts (576x1024) clips with official RiffanTV logo watermark & broadcast audio
 * - Supports custom durations (seconds or minutes), early stop ("save now"), and AbortSignal
 * - Supports a lightweight background Rolling Replay Buffer (up to 3 min) for instant retroactive goal capture
 * - Guarantees universal WhatsApp/Telegram-ready H.264/AAC .mp4 output via /api/clips/render-mp4
 */

import { getCaptureAudioStreamForVideo } from './videoAudioTap';
import type { HlsSegmentDvrBuffer } from './hlsSegmentDvrBuffer';

export type ClipAspectRatio = '16:9' | '9:16';
export type ClipCropMode = 'letterbox' | 'smart_pan';

export interface ClipCaptureOptions {
  videoElement: HTMLVideoElement;
  durationSec: number;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  title?: string;
  watermarkText?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number, elapsedSec: number) => void;
  onRecorderReady?: (stopAndSaveNow: () => void) => void;
  onStageChange?: (stage: 'recording' | 'converting_mp4') => void;
}

export interface GeneratedClipResult {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  durationSec: number;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  isMp4: boolean;
  posterBlob?: Blob;
  posterUrl?: string;
  sharedId?: string;
  audioPeakSec?: number;
  missingClipsCount?: number;
}

const CLIP_ASPECT_STORAGE_KEY = 'riffan_clip_aspect_v1';
const CLIP_CROP_STORAGE_KEY = 'riffan_clip_crop_mode_v1';

export function loadPreferredClipAspect(): ClipAspectRatio {
  if (typeof localStorage === 'undefined') return '9:16';
  try {
    return localStorage.getItem(CLIP_ASPECT_STORAGE_KEY) === '16:9' ? '16:9' : '9:16';
  } catch {
    return '9:16';
  }
}

export function savePreferredClipAspect(ratio: ClipAspectRatio): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CLIP_ASPECT_STORAGE_KEY, ratio);
  } catch {
    // ignore storage errors
  }
}

export function loadPreferredCropMode(): ClipCropMode {
  if (typeof localStorage === 'undefined') return 'letterbox';
  try {
    return localStorage.getItem(CLIP_CROP_STORAGE_KEY) === 'smart_pan' ? 'smart_pan' : 'letterbox';
  } catch {
    return 'letterbox';
  }
}

export function savePreferredCropMode(mode: ClipCropMode): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CLIP_CROP_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

let cachedLogoImg: HTMLImageElement | null = null;
let inFlightLogoPromise: Promise<HTMLImageElement | null> | null = null;

function loadOfficialRiffanLogo(): Promise<HTMLImageElement | null> {
  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    return Promise.resolve(cachedLogoImg);
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (!inFlightLogoPromise) {
    inFlightLogoPromise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (img.naturalWidth > 0) {
          cachedLogoImg = img;
          resolve(img);
        } else {
          resolve(null);
        }
        inFlightLogoPromise = null;
      };
      img.onerror = () => {
        inFlightLogoPromise = null;
        resolve(null);
      };
      img.src = '/logo-mark.png';
    });
  }
  return inFlightLogoPromise;
}

export function isMediaRecorderSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
}

export function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm',
    'video/webm;codecs=vp9,opus',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported query
    }
  }
  return 'video/webm';
}

function drawFallbackRiffanCrest(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const r = size * 0.24;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, r);
  const bg = ctx.createLinearGradient(x, y, x + size, y + size);
  bg.addColorStop(0, '#171A2B');
  bg.addColorStop(1, '#05060A');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const legGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  legGrad.addColorStop(0, '#9146FF');
  legGrad.addColorStop(1, '#38BDF8');
  ctx.fillStyle = legGrad;
  ctx.font = `900 ${Math.round(size * 0.62)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('R', x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

function drawOfficialWatermark(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  targetWidth: number,
  targetHeight: number,
  watermarkText: string,
  title: string
) {
  ctx.save();
  ctx.globalAlpha = 0.94;
  const badgeX = 16;
  const badgeY = 16;
  const badgeH = 46;
  const badgeW = 192;

  ctx.fillStyle = 'rgba(6, 7, 12, 0.66)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 12);
  ctx.fill();
  ctx.stroke();

  const iconSize = 32;
  const iconX = badgeX + 8;
  const iconY = badgeY + (badgeH - iconSize) / 2;
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(iconX, iconY, iconSize, iconSize, 7);
    ctx.clip();
    ctx.drawImage(logoImg, iconX, iconY, iconSize, iconSize);
    ctx.restore();
  } else {
    drawFallbackRiffanCrest(ctx, iconX, iconY, iconSize);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 14px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(watermarkText || 'RIFFAN TV', iconX + iconSize + 10, badgeY + badgeH / 2 + 0.5);

  if (title) {
    ctx.globalAlpha = 0.88;
    const cleanTitle = title.replace(/\s+/g, ' ').trim().slice(0, 44);
    ctx.fillStyle = 'rgba(5, 6, 10, 0.66)';
    ctx.beginPath();
    ctx.roundRect(16, targetHeight - 44, Math.min(targetWidth - 32, 460), 28, 8);
    ctx.fill();

    ctx.fillStyle = '#F4F4F5';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(cleanTitle, 26, targetHeight - 30);
  }
  ctx.restore();
}

function base64JpegToBlobAndUrl(b64: string | null): {
  posterBlob?: Blob;
  posterUrl?: string;
} {
  if (!b64 || typeof atob !== 'function') return {};
  try {
    const raw = atob(b64.trim());
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
      arr[i] = raw.charCodeAt(i);
    }
    const posterBlob = new Blob([arr], { type: 'image/jpeg' });
    const posterUrl = URL.createObjectURL(posterBlob);
    return { posterBlob, posterUrl };
  } catch {
    return {};
  }
}

export async function renderClipBlobToMp4({
  blob,
  aspectRatio,
  cropMode = 'letterbox',
  autoCenterAudio = false,
  title,
  scoreLabel,
  fileNameBase,
  alreadyWatermarked,
  trimLastSec,
  inputFormat,
  startOffsetSec,
  durationSec,
  signal,
}: {
  blob: Blob;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  autoCenterAudio?: boolean;
  title?: string;
  scoreLabel?: string;
  fileNameBase: string;
  alreadyWatermarked: boolean;
  trimLastSec?: number;
  inputFormat?: 'ts' | 'fmp4' | 'mp4' | 'webm';
  startOffsetSec?: number;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<{
  blob: Blob;
  isMp4: boolean;
  durationSec?: number;
  posterBlob?: Blob;
  posterUrl?: string;
  audioPeakSec?: number;
}> {
  try {
    const params = new URLSearchParams({
      aspect: aspectRatio,
      cropMode,
      alreadyWatermarked: alreadyWatermarked ? '1' : '0',
      filename: fileNameBase,
    });
    if (autoCenterAudio) params.set('autoCenterAudio', '1');
    if (title) params.set('title', title.slice(0, 46));
    if (scoreLabel) params.set('scoreLabel', scoreLabel.slice(0, 28));
    if (inputFormat) params.set('inputFormat', inputFormat);
    if (typeof startOffsetSec === 'number' && Number.isFinite(startOffsetSec) && startOffsetSec >= 0) {
      params.set('startOffsetSec', startOffsetSec.toFixed(2));
    }
    if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= 3) {
      params.set('durationSec', String(Math.round(durationSec)));
    }
    if (trimLastSec && trimLastSec > 0) {
      params.set('trimLastSec', String(Math.round(trimLastSec)));
    }

    const res = await fetch(`/api/clips/render-mp4?${params.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': blob.type || 'video/webm',
      },
      body: blob,
      signal,
    });

    if (res.ok) {
      const posterHeader = res.headers?.get?.('X-Clip-Poster-Base64') ?? null;
      const durHeader = Number(res.headers?.get?.('X-Clip-Duration-Sec') || 0);
      const peakHeader = Number(res.headers?.get?.('X-Clip-Audio-Peak-Sec') || -1);
      const mp4Blob = await res.blob();
      if (mp4Blob && mp4Blob.size > 1024) {
        const poster = base64JpegToBlobAndUrl(posterHeader);
        return {
          blob: mp4Blob,
          isMp4: true,
          durationSec: Number.isFinite(durHeader) && durHeader > 0 ? durHeader : undefined,
          audioPeakSec: Number.isFinite(peakHeader) && peakHeader >= 0 ? peakHeader : undefined,
          ...poster,
        };
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw err;
    }
  }

  return { blob, isMp4: blob.type.toLowerCase().includes('mp4') };
}

export async function exportHlsBufferWindowAsMp4({
  hlsBuffer,
  aspectRatio,
  cropMode = 'letterbox',
  autoCenterAudio = false,
  title,
  scoreLabel,
  centerTimestampMs,
  centerMediaTimeSec,
  preSec = 18,
  postSec = 10,
  fromEndSec,
  signal,
}: {
  hlsBuffer: HlsSegmentDvrBuffer;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  autoCenterAudio?: boolean;
  title: string;
  scoreLabel?: string;
  centerTimestampMs?: number;
  centerMediaTimeSec?: number;
  preSec?: number;
  postSec?: number;
  fromEndSec?: number;
  signal?: AbortSignal;
}): Promise<GeneratedClipResult & { centerTimestampMs: number }> {
  // When autoCenterAudio is active and no explicit center was locked, extract a wider ~42s buffer so server FFmpeg aligns the exact goal roar
  const extractFromEnd =
    autoCenterAudio && centerTimestampMs === undefined && centerMediaTimeSec === undefined
      ? Math.max(fromEndSec ?? 28, 40)
      : fromEndSec;

  const extracted = await hlsBuffer.extractWindowBlob({
    centerTimestampMs,
    centerMediaTimeSec,
    preSec,
    postSec,
    fromEndSec: extractFromEnd,
  });

  const safeTitle = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  const baseName = `riffantv_hls_${safeTitle || 'clip'}_${Date.now()}`;
  const targetDur =
    typeof fromEndSec === 'number'
      ? Math.min(45, fromEndSec)
      : Math.max(8, Math.round(preSec + postSec));

  const rendered = await renderClipBlobToMp4({
    blob: extracted.blob,
    aspectRatio,
    cropMode,
    autoCenterAudio,
    title,
    scoreLabel,
    fileNameBase: baseName,
    alreadyWatermarked: false,
    inputFormat: extracted.inputFormat,
    startOffsetSec: autoCenterAudio ? undefined : extracted.startOffsetSec,
    durationSec: targetDur,
    signal,
  });

  if (!rendered.isMp4) {
    throw new Error('Server MP4 conversion unavailable for HLS segments');
  }

  return {
    blob: rendered.blob,
    blobUrl: URL.createObjectURL(rendered.blob),
    fileName: `${baseName}.mp4`,
    durationSec: rendered.durationSec || extracted.actualDurationSec,
    aspectRatio,
    cropMode,
    isMp4: true,
    posterBlob: rendered.posterBlob,
    posterUrl: rendered.posterUrl,
    audioPeakSec: rendered.audioPeakSec,
    centerTimestampMs: extracted.centerTimestampMs,
  };
}

export async function captureServerLiveWindowAsMp4(opts: {
  streamUrl: string;
  aspectRatio: ClipAspectRatio;
  cropMode?: ClipCropMode;
  title: string;
  matchTitle?: string;
  scoreLabel?: string;
  minuteLabel?: string;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<GeneratedClipResult> {
  const durationSec = Math.min(60, Math.max(10, Math.round(opts.durationSec || 28)));
  const res = await fetch('/api/clips/capture-live', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      streamUrl: opts.streamUrl,
      aspectRatio: opts.aspectRatio,
      cropMode: opts.cropMode || 'letterbox',
      title: opts.title,
      matchTitle: opts.matchTitle || opts.title,
      scoreLabel: opts.scoreLabel || '',
      minuteLabel: opts.minuteLabel || 'EN VIVO',
      durationSec,
    }),
    signal: opts.signal,
  });
  if (!res.ok) {
    throw new Error('Server live capture unavailable');
  }
  const posterHeader = res.headers?.get?.('X-Clip-Poster-Base64') ?? null;
  const durHeader = Number(res.headers?.get?.('X-Clip-Duration-Sec') || 28);
  const sharedId = res.headers?.get?.('X-Clip-Shared-Id') || undefined;
  const mp4Blob = await res.blob();
  if (!mp4Blob || mp4Blob.size < 1024) {
    throw new Error('Empty captured MP4');
  }
  const poster = base64JpegToBlobAndUrl(posterHeader);
  const safeTitle = opts.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  return {
    blob: mp4Blob,
    blobUrl: URL.createObjectURL(mp4Blob),
    fileName: `riffantv_live_${safeTitle || 'gol'}_${Date.now()}.mp4`,
    durationSec: Number.isFinite(durHeader) && durHeader > 0 ? durHeader : 28,
    aspectRatio: opts.aspectRatio,
    cropMode: opts.cropMode || 'letterbox',
    isMp4: true,
    sharedId,
    ...poster,
  };
}

export async function publishGoalClipToServer(opts: {
  clip: GeneratedClipResult;
  requestedId?: string;
  title: string;
  matchTitle: string;
  minuteLabel: string;
  scoreLabel: string;
}): Promise<{ clipId: string; sharePath: string; videoUrl: string; posterUrl?: string } | null> {
  if (!opts.clip.blob || opts.clip.blob.size < 1024 || opts.clip.blob.size > 34 * 1024 * 1024) {
    return null;
  }
  try {
    const params = new URLSearchParams({
      title: opts.title.slice(0, 64),
      matchTitle: opts.matchTitle.slice(0, 64),
      minuteLabel: opts.minuteLabel.slice(0, 24),
      scoreLabel: opts.scoreLabel.slice(0, 24),
      aspect: opts.clip.aspectRatio,
      cropMode: opts.clip.cropMode || 'letterbox',
      durationSec: String(Math.round(opts.clip.durationSec || 28)),
      filename: opts.clip.fileName,
    });
    if (opts.requestedId) params.set('clipId', opts.requestedId);
    const res = await fetch(`/api/clips/publish?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: opts.clip.blob,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.ok || !data?.clipId) return null;
    return {
      clipId: data.clipId,
      sharePath: data.sharePath,
      videoUrl: data.videoUrl,
      posterUrl: data.posterUrl,
    };
  } catch {
    return null;
  }
}

export async function fetchClipTimelinePreview(opts: {
  clipId?: string;
  blob?: Blob;
  signal?: AbortSignal;
}): Promise<{
  thumbnails: string[];
  audioPeaks: number[];
  peakSec: number | null;
  durationSec: number;
} | null> {
  try {
    const params = new URLSearchParams();
    if (opts.clipId) params.set('clipId', opts.clipId);
    const res = await fetch(`/api/clips/thumbnails?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: opts.clipId ? undefined : opts.blob,
      signal: opts.signal,
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.ok) return null;
    return {
      thumbnails: Array.isArray(json.thumbnails) ? json.thumbnails : [],
      audioPeaks: Array.isArray(json.audioPeaks) ? json.audioPeaks : [],
      peakSec: typeof json.peakSec === 'number' ? json.peakSec : null,
      durationSec: typeof json.durationSec === 'number' ? json.durationSec : 28,
    };
  } catch {
    return null;
  }
}

export async function trimRenderedClipMp4(opts: {
  clipId?: string;
  clip: GeneratedClipResult;
  startSec: number;
  endSec: number;
  signal?: AbortSignal;
}): Promise<GeneratedClipResult> {
  const params = new URLSearchParams({
    startSec: opts.startSec.toFixed(2),
    endSec: opts.endSec.toFixed(2),
  });
  if (opts.clipId) params.set('clipId', opts.clipId);
  const res = await fetch(`/api/clips/trim-mp4?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'video/mp4' },
    body: opts.clipId ? undefined : opts.clip.blob,
    signal: opts.signal,
  });
  if (!res.ok) {
    throw new Error('No se pudo recortar el clip');
  }
  const posterHeader = res.headers?.get?.('X-Clip-Poster-Base64') ?? null;
  const durHeader = Number(res.headers?.get?.('X-Clip-Duration-Sec') || Math.round(opts.endSec - opts.startSec));
  const trimmedBlob = await res.blob();
  const poster = base64JpegToBlobAndUrl(posterHeader);
  return {
    ...opts.clip,
    blob: trimmedBlob,
    blobUrl: URL.createObjectURL(trimmedBlob),
    durationSec: Number.isFinite(durHeader) && durHeader > 0 ? durHeader : opts.clip.durationSec,
    posterBlob: poster.posterBlob || opts.clip.posterBlob,
    posterUrl: poster.posterUrl || opts.clip.posterUrl,
  };
}

export async function compileGoalHighlightsMp4(opts: {
  clipIds: string[];
  title: string;
  matchTitle: string;
  scoreLabel?: string;
  aspectRatio?: ClipAspectRatio;
  resolution?: '576p' | '720p' | '1080p';
  chapterLabels?: string[];
  transitionSec?: number;
  signal?: AbortSignal;
}): Promise<GeneratedClipResult> {
  const aspectRatio: ClipAspectRatio = opts.aspectRatio === '9:16' ? '9:16' : '16:9';
  const res = await fetch('/api/clips/compile-highlights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clipIds: opts.clipIds,
      title: opts.title,
      matchTitle: opts.matchTitle,
      scoreLabel: opts.scoreLabel || 'RESUMEN',
      aspectRatio,
      resolution: opts.resolution || '720p',
      chapterLabels: opts.chapterLabels,
      transitionSec: opts.transitionSec ?? 0.5,
    }),
    signal: opts.signal,
  });
  if (!res.ok) {
    throw new Error('No se pudo compilar el resumen del partido');
  }
  const posterHeader = res.headers?.get?.('X-Clip-Poster-Base64') ?? null;
  const durHeader = Number(res.headers?.get?.('X-Clip-Duration-Sec') || 45);
  const sharedId = res.headers?.get?.('X-Clip-Shared-Id') || undefined;
  const missingClipsRaw = Number(res.headers?.get?.('X-Missing-Clips-Count') || 0);
  const mp4Blob = await res.blob();
  const poster = base64JpegToBlobAndUrl(posterHeader);
  const safeTitle = opts.matchTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
  return {
    blob: mp4Blob,
    blobUrl: URL.createObjectURL(mp4Blob),
    fileName: `riffantv_resumen_${safeTitle || 'partido'}_${Date.now()}.mp4`,
    durationSec: Number.isFinite(durHeader) && durHeader > 0 ? durHeader : 45,
    aspectRatio,
    cropMode: 'letterbox',
    isMp4: true,
    sharedId,
    missingClipsCount: Number.isFinite(missingClipsRaw) && missingClipsRaw > 0 ? missingClipsRaw : undefined,
    ...poster,
  };
}

export async function recordInstantClipFromVideo({
  videoElement,
  durationSec = 15,
  aspectRatio = '9:16',
  title = 'RiffanTV Highlights',
  watermarkText = 'RIFFAN TV',
  signal,
  onProgress,
  onRecorderReady,
  onStageChange,
}: ClipCaptureOptions): Promise<GeneratedClipResult> {
  if (!videoElement) {
    throw new Error('Video element not available');
  }
  if (!isMediaRecorderSupported()) {
    throw new Error('MediaRecorder not supported in this browser');
  }
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const clampedDurationSec = Math.min(300, Math.max(3, Math.round(durationSec)));
  const logoImg = await loadOfficialRiffanLogo();

  // Exact target dimensions (divisible by 16 for H.264 encoder efficiency)
  const targetWidth = aspectRatio === '9:16' ? 576 : 1024;
  const targetHeight = aspectRatio === '9:16' ? 1024 : 576;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context not supported');

  const blurCanvas = document.createElement('canvas');
  blurCanvas.width = 48;
  blurCanvas.height = 85;
  const blurCtx = aspectRatio === '9:16' ? blurCanvas.getContext('2d', { alpha: false }) : null;

  onStageChange?.('recording');
  let canvasStream: MediaStream;
  let canvasTainted = false;
  try {
    canvasStream = canvas.captureStream(24);
  } catch {
    canvasTainted = true;
    const elWithCapture = videoElement as HTMLVideoElement & {
      captureStream?: (fps?: number) => MediaStream;
      mozCaptureStream?: (fps?: number) => MediaStream;
    };
    const fn = elWithCapture.captureStream || elWithCapture.mozCaptureStream;
    if (typeof fn !== 'function') throw new Error('captureStream not supported');
    canvasStream = fn.call(videoElement, 24);
  }

  const audioSourceStream = getCaptureAudioStreamForVideo(videoElement);
  if (audioSourceStream) {
    const audioTracks = audioSourceStream.getAudioTracks();
    if (audioTracks.length > 0) {
      canvasStream.addTrack(audioTracks[0]);
    }
  }

  const mimeType = getSupportedMimeType();
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: 2_200_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise((resolve, reject) => {
    let animId = 0;
    let stopped = false;
    let aborted = false;
    let lastDrawAt = 0;
    const frameIntervalMs = 1000 / 24;
    const startTime = Date.now();
    const totalMs = clampedDurationSec * 1000;

    const cleanupStreams = () => {
      if (animId) cancelAnimationFrame(animId);
      canvasStream.getVideoTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    };

    const stopRecording = () => {
      if (stopped) return;
      stopped = true;
      if (animId) cancelAnimationFrame(animId);
      if (recorder.state !== 'inactive') {
        try {
          recorder.requestData();
        } catch {
          // ignore
        }
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };

    const handleAbort = () => {
      aborted = true;
      stopRecording();
      cleanupStreams();
      reject(new DOMException('Recording cancelled', 'AbortError'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }
    onRecorderReady?.(stopRecording);

    const drawFrame = (nowTs: number) => {
      if (aborted || stopped) return;
      const elapsed = Date.now() - startTime;
      if (elapsed >= totalMs) {
        onProgress?.(100, clampedDurationSec);
        stopRecording();
        return;
      }

      if (!canvasTainted && nowTs - lastDrawAt >= frameIntervalMs - 2) {
        lastDrawAt = nowTs;
        const progress = Math.min(99, Math.round((elapsed / totalMs) * 100));
        onProgress?.(progress, Math.round(elapsed / 1000));

        ctx.fillStyle = '#05060A';
        ctx.fillRect(0, 0, targetWidth, targetHeight);

        if (videoElement.readyState >= 2) {
          const vw = videoElement.videoWidth || 1280;
          const vh = videoElement.videoHeight || 720;

          try {
            if (aspectRatio === '9:16') {
              if (blurCtx) {
                blurCtx.drawImage(videoElement, 0, 0, blurCanvas.width, blurCanvas.height);
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(blurCanvas, 0, 0, targetWidth, targetHeight);
              }
              ctx.fillStyle = 'rgba(5, 6, 12, 0.5)';
              ctx.fillRect(0, 0, targetWidth, targetHeight);

              const scale = targetWidth / Math.max(1, vw);
              const scaledH = vh * scale;
              const offsetY = (targetHeight - scaledH) / 2;
              ctx.drawImage(videoElement, 0, offsetY, targetWidth, scaledH);
            } else {
              const scale = Math.min(targetWidth / Math.max(1, vw), targetHeight / Math.max(1, vh));
              const drawW = Math.round(vw * scale);
              const drawH = Math.round(vh * scale);
              const drawX = Math.round((targetWidth - drawW) / 2);
              const drawY = Math.round((targetHeight - drawH) / 2);
              ctx.drawImage(videoElement, drawX, drawY, drawW, drawH);
            }
          } catch {
            canvasTainted = true;
          }
        }

        drawOfficialWatermark(ctx, logoImg, targetWidth, targetHeight, watermarkText, title);
      } else if (canvasTainted && nowTs - lastDrawAt >= 250) {
        lastDrawAt = nowTs;
        const progress = Math.min(99, Math.round((elapsed / totalMs) * 100));
        onProgress?.(progress, Math.round(elapsed / 1000));
      }

      animId = requestAnimationFrame(drawFrame);
    };

    recorder.onstop = async () => {
      signal?.removeEventListener('abort', handleAbort);
      cleanupStreams();
      if (aborted) return;

      const actualElapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      const rawBlob = new Blob(chunks, { type: mimeType });
      const safeTitle = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
      const baseName = `riffantv_${safeTitle || 'clip'}_${Date.now()}`;

      onStageChange?.('converting_mp4');
      try {
        const converted = await renderClipBlobToMp4({
          blob: rawBlob,
          aspectRatio,
          title,
          fileNameBase: baseName,
          alreadyWatermarked: !canvasTainted,
          signal,
        });
        const ext = converted.isMp4 ? 'mp4' : 'webm';
        const fileName = `${baseName}.${ext}`;
        const blobUrl = URL.createObjectURL(converted.blob);
        resolve({
          blob: converted.blob,
          blobUrl,
          fileName,
          durationSec: converted.durationSec || Math.min(clampedDurationSec, actualElapsedSec),
          aspectRatio,
          isMp4: converted.isMp4,
          posterBlob: converted.posterBlob,
          posterUrl: converted.posterUrl,
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          reject(err);
          return;
        }
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const fileName = `${baseName}.${ext}`;
        const blobUrl = URL.createObjectURL(rawBlob);
        resolve({
          blob: rawBlob,
          blobUrl,
          fileName,
          durationSec: Math.min(clampedDurationSec, actualElapsedSec),
          aspectRatio,
          isMp4: mimeType.includes('mp4'),
        });
      }
    };

    recorder.onerror = (err) => {
      signal?.removeEventListener('abort', handleAbort);
      cleanupStreams();
      if (!aborted) reject(err);
    };

    recorder.start(250);
    animId = requestAnimationFrame(drawFrame);
  });
}

interface BufferSegment {
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  lastChunkAt: number;
}

/**
 * Dual-overlapping ring buffer that maintains self-contained, header-complete segments
 * (up to 3 min) so retrospective Goal MP4 extraction has zero keyframe/timestamp gaps.
 */
export class RollingClipBufferController {
  private video: HTMLVideoElement;
  private primary: BufferSegment | null = null;
  private standby: BufferSegment | null = null;
  private rotationTimer: ReturnType<typeof setInterval> | null = null;
  private maxWindowMs: number;
  private mimeType = 'video/webm';

  constructor(video: HTMLVideoElement, maxWindowSec = 180) {
    this.video = video;
    this.maxWindowMs = Math.max(45, maxWindowSec) * 1000;
  }

  private buildStream(): MediaStream | null {
    const elWithCapture = this.video as HTMLVideoElement & {
      captureStream?: (fps?: number) => MediaStream;
      mozCaptureStream?: (fps?: number) => MediaStream;
    };
    const streamFn = elWithCapture.captureStream || elWithCapture.mozCaptureStream;
    if (typeof streamFn !== 'function') return null;

    const baseStream = streamFn.call(this.video, 24);
    const composed = new MediaStream();
    baseStream.getVideoTracks().forEach((t) => composed.addTrack(t));

    const audioTap = getCaptureAudioStreamForVideo(this.video);
    if (audioTap) {
      audioTap.getAudioTracks().forEach((t) => composed.addTrack(t));
    }

    return composed.getVideoTracks().length > 0 ? composed : null;
  }

  private spawnSegment(): BufferSegment | null {
    try {
      const stream = this.buildStream();
      if (!stream) return null;
      this.mimeType = getSupportedMimeType();
      const rec = new MediaRecorder(stream, {
        mimeType: this.mimeType,
        videoBitsPerSecond: 1_500_000,
      });
      const seg: BufferSegment = {
        recorder: rec,
        chunks: [],
        startedAt: Date.now(),
        lastChunkAt: Date.now(),
      };
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          seg.chunks.push(ev.data);
          seg.lastChunkAt = Date.now();
        }
      };
      rec.start(1000);
      return seg;
    } catch {
      return null;
    }
  }

  private stopSegment(seg: BufferSegment | null): void {
    if (!seg) return;
    if (seg.recorder.state !== 'inactive') {
      try {
        seg.recorder.stop();
      } catch {
        // ignore
      }
    }
    seg.chunks = [];
  }

  public isRunning(): boolean {
    return Boolean(this.primary && this.primary.recorder.state === 'recording');
  }

  public getBufferedSeconds(): number {
    const active = this.primary;
    if (!active || active.chunks.length === 0) return 0;
    return Math.min(
      Math.round(this.maxWindowMs / 1000),
      Math.max(0, Math.round((Date.now() - active.startedAt) / 1000))
    );
  }

  public start(): boolean {
    if (this.isRunning()) return true;
    if (!isMediaRecorderSupported()) return false;

    const seg = this.spawnSegment();
    if (!seg) return false;
    this.primary = seg;

    if (this.rotationTimer) clearInterval(this.rotationTimer);
    this.rotationTimer = setInterval(() => {
      if (!this.primary) return;
      const now = Date.now();
      const primaryAge = now - this.primary.startedAt;
      const overlapStartMs = Math.max(40_000, this.maxWindowMs - 40_000);

      if (!this.standby && primaryAge >= overlapStartMs) {
        this.standby = this.spawnSegment();
      }

      if (this.standby && now - this.standby.startedAt >= 35_000) {
        const oldPrimary = this.primary;
        this.primary = this.standby;
        this.standby = null;
        this.stopSegment(oldPrimary);
      }
    }, 3000);

    return true;
  }

  public stop(): void {
    if (this.rotationTimer) {
      clearInterval(this.rotationTimer);
      this.rotationTimer = null;
    }
    this.stopSegment(this.standby);
    this.stopSegment(this.primary);
    this.standby = null;
    this.primary = null;
  }

  public dispose(): void {
    this.stop();
  }

  public async exportLastSecondsAsMp4({
    seconds,
    aspectRatio,
    title,
    signal,
  }: {
    seconds: number;
    aspectRatio: ClipAspectRatio;
    title: string;
    signal?: AbortSignal;
  }): Promise<GeneratedClipResult> {
    const targetSec = Math.min(180, Math.max(5, Math.round(seconds)));
    const now = Date.now();
    const standbySec = this.standby ? (now - this.standby.startedAt) / 1000 : 0;
    const chosen =
      this.standby && this.standby.chunks.length > 0 && standbySec >= Math.min(targetSec, 35)
        ? this.standby
        : this.primary;

    if (!chosen || chosen.chunks.length === 0) {
      throw new Error('Replay buffer has no recorded frames yet');
    }

    if (chosen.recorder.state === 'recording') {
      try {
        chosen.recorder.requestData();
        await new Promise((r) => setTimeout(r, 80));
      } catch {
        // ignore
      }
    }

    const combinedBlob = new Blob([...chosen.chunks], { type: this.mimeType });
    const safeTitle = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
    const baseName = `riffantv_gol_${safeTitle || 'clip'}_${Date.now()}`;

    const rendered = await renderClipBlobToMp4({
      blob: combinedBlob,
      aspectRatio,
      title,
      fileNameBase: baseName,
      alreadyWatermarked: false,
      trimLastSec: targetSec,
      signal,
    });

    if (!rendered.isMp4) {
      throw new Error('Server MP4 conversion unavailable for rolling buffer');
    }

    const fileName = `${baseName}.mp4`;
    return {
      blob: rendered.blob,
      blobUrl: URL.createObjectURL(rendered.blob),
      fileName,
      durationSec: rendered.durationSec || Math.min(targetSec, Math.max(1, Math.round((now - chosen.startedAt) / 1000))),
      aspectRatio,
      isMp4: true,
      posterBlob: rendered.posterBlob,
      posterUrl: rendered.posterUrl,
    };
  }
}

function triggerAnchorDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function triggerExternalLinkTab(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareClipToSocial({
  clip,
  title = 'Gol en RiffanTV',
  targetUrl,
  platform,
}: {
  clip: GeneratedClipResult;
  title?: string;
  targetUrl?: string;
  platform?: 'whatsapp' | 'telegram' | 'native';
}): Promise<{ shared: boolean; method: 'web_share' | 'download_and_link' | 'download' }> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://tvriffan.ai.studio';
  const resolvedClipUrl = clip.sharedId
    ? `${origin}/gol/${encodeURIComponent(clip.sharedId)}`
    : targetUrl && !targetUrl.startsWith('blob:')
    ? targetUrl
    : origin;
  const cleanPageUrl = resolvedClipUrl;
  const shareText = `¡Mira este clip de ${title} en RiffanTV! ⚽🔥 ${cleanPageUrl}`;

  let resolvedBlob = clip.blob;
  let tempBlobUrl: string | null = null;
  if ((!resolvedBlob || resolvedBlob.size === 0) && clip.blobUrl && !clip.blobUrl.startsWith('blob:')) {
    try {
      const resp = await fetch(clip.blobUrl);
      if (resp.ok) {
        resolvedBlob = await resp.blob();
        tempBlobUrl = URL.createObjectURL(resolvedBlob);
      }
    } catch {
      // fallback to direct URL download if fetch fails
    }
  }

  const downloadHref = tempBlobUrl || clip.blobUrl;

  try {
    if (
      resolvedBlob &&
      resolvedBlob.size > 0 &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function'
    ) {
      try {
        const file = new File([resolvedBlob], clip.fileName, {
          type: resolvedBlob.type || 'video/mp4',
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title,
            text: shareText,
            files: [file],
          });
          return { shared: true, method: 'web_share' };
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return { shared: false, method: 'web_share' };
        }
      }
    }

    if (platform === 'whatsapp') {
      triggerAnchorDownload(downloadHref, clip.fileName);
      const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
      triggerExternalLinkTab(waUrl);
      return { shared: true, method: 'download_and_link' };
    }

    if (platform === 'telegram') {
      triggerAnchorDownload(downloadHref, clip.fileName);
      const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(cleanPageUrl)}&text=${encodeURIComponent(shareText)}`;
      triggerExternalLinkTab(tgUrl);
      return { shared: true, method: 'download_and_link' };
    }

    triggerAnchorDownload(downloadHref, clip.fileName);
    return { shared: true, method: 'download' };
  } finally {
    if (tempBlobUrl) {
      setTimeout(() => URL.revokeObjectURL(tempBlobUrl!), 5_000);
    }
  }
}
