import type { HlsSegmentDvrBuffer } from './hlsSegmentDvrBuffer';

export type ClipAspectRatio = '16:9' | '9:16' | '1:1';
export type ClipCropMode = 'center' | 'smart_ball' | 'letterbox' | 'fill' | 'contain';

export interface GeneratedClipResult {
  blob: Blob;
  url: string;
  fileName: string;
  mimeType: string;
  durationSec: number;
  aspectRatio: ClipAspectRatio;
  serverClipUrl?: string;
  serverClipId?: string;
}

const PREF_ASPECT_KEY = 'riffan_clip_aspect_v1';
const PREF_CROP_KEY = 'riffan_clip_crop_v1';

export function loadPreferredClipAspect(): ClipAspectRatio {
  if (typeof window === 'undefined') return '16:9';
  const raw = localStorage.getItem(PREF_ASPECT_KEY);
  return raw === '9:16' || raw === '1:1' || raw === '16:9' ? raw : '16:9';
}

export function savePreferredClipAspect(ratio: ClipAspectRatio): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREF_ASPECT_KEY, ratio);
  } catch {
    // ignore
  }
}

export function loadPreferredCropMode(): ClipCropMode {
  if (typeof window === 'undefined') return 'center';
  const raw = localStorage.getItem(PREF_CROP_KEY);
  if (raw === 'smart_ball' || raw === 'letterbox' || raw === 'fill' || raw === 'contain') {
    return raw;
  }
  return 'center';
}

export function savePreferredCropMode(mode: ClipCropMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREF_CROP_KEY, mode);
  } catch {
    // ignore
  }
}

function buildClipFileName(title: string, ext = 'mp4'): string {
  const slug = String(title || 'riffan-clip')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${slug || 'riffan-clip'}-${Date.now().toString(36)}.${ext}`;
}

export class RollingClipBufferController {
  private chunks: Array<{ blob: Blob; tsMs: number }> = [];
  private readonly maxSec: number;
  private recorder: MediaRecorder | null = null;
  private disposed = false;

  constructor(videoOrOptions?: HTMLVideoElement | { videoElement?: HTMLVideoElement; maxDurationSec?: number }, maxSec = 45) {
    const video =
      videoOrOptions && 'tagName' in videoOrOptions
        ? videoOrOptions
        : videoOrOptions?.videoElement;
    this.maxSec =
      videoOrOptions && !('tagName' in videoOrOptions) && videoOrOptions.maxDurationSec
        ? videoOrOptions.maxDurationSec
        : maxSec;

    if (video && typeof MediaRecorder !== 'undefined') {
      try {
        const stream =
          (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
        if (stream && stream.getTracks().length > 0) {
          const rec = new MediaRecorder(stream);
          rec.ondataavailable = (ev) => {
            if (this.disposed || !ev.data || ev.data.size === 0) return;
            const now = Date.now();
            this.chunks.push({ blob: ev.data, tsMs: now });
            const cutoff = now - this.maxSec * 1000;
            this.chunks = this.chunks.filter((c) => c.tsMs >= cutoff);
          };
          rec.start(1000);
          this.recorder = rec;
        }
      } catch {
        // captureStream may be blocked on CORS-tainted video elements
      }
    }
  }

  public getBufferedSeconds(): number {
    if (this.chunks.length === 0) return 0;
    const span = (Date.now() - this.chunks[0].tsMs) / 1000;
    return Math.max(this.chunks.length, Math.min(this.maxSec, Math.round(span)));
  }

  public exportLastSeconds(durationSec: number): Blob | null {
    if (this.chunks.length === 0) return null;
    const cutoff = Date.now() - Math.max(3, durationSec) * 1000;
    const selected = this.chunks.filter((c) => c.tsMs >= cutoff);
    const list = selected.length > 0 ? selected : this.chunks;
    return new Blob(list.map((c) => c.blob), { type: list[0].blob.type || 'video/webm' });
  }

  public dispose(): void {
    this.disposed = true;
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.stop();
      }
    } catch {
      // ignore
    }
    this.recorder = null;
    this.chunks = [];
  }
}

export async function renderClipBlobToMp4(params: {
  blob: Blob;
  aspectRatio?: ClipAspectRatio;
  cropMode?: ClipCropMode;
  title?: string;
  scoreLabel?: string;
  watermarkText?: string;
  durationSec?: number;
}): Promise<GeneratedClipResult> {
  const aspectRatio = params.aspectRatio || '16:9';
  const form = new FormData();
  form.append('clip', params.blob, 'input.webm');
  form.append('aspectRatio', aspectRatio);
  if (params.cropMode) form.append('cropMode', params.cropMode);
  if (params.title) form.append('title', params.title);
  if (params.scoreLabel) form.append('scoreLabel', params.scoreLabel);

  try {
    const res = await fetch('/api/clips/render', { method: 'POST', body: form });
    if (res.ok) {
      const mp4Blob = await res.blob();
      return {
        blob: mp4Blob,
        url: URL.createObjectURL(mp4Blob),
        fileName: buildClipFileName(params.title || 'clip', 'mp4'),
        mimeType: mp4Blob.type || 'video/mp4',
        durationSec: params.durationSec ?? 15,
        aspectRatio,
      };
    }
  } catch {
    // Fallback to raw client blob
  }

  return {
    blob: params.blob,
    url: URL.createObjectURL(params.blob),
    fileName: buildClipFileName(params.title || 'clip', 'webm'),
    mimeType: params.blob.type || 'video/webm',
    durationSec: params.durationSec ?? 15,
    aspectRatio,
  };
}

export async function exportHlsBufferWindowAsMp4(params: {
  hlsBuffer: HlsSegmentDvrBuffer;
  fromEndSec?: number;
  centerMs?: number;
  durationSec?: number;
  aspectRatio?: ClipAspectRatio;
  cropMode?: ClipCropMode;
  title?: string;
  scoreLabel?: string;
  watermarkText?: string;
  onProgress?: (pct: number) => void;
}): Promise<GeneratedClipResult> {
  const dur = params.durationSec ?? params.fromEndSec ?? 18;
  const sliced =
    typeof params.centerMs === 'number'
      ? params.hlsBuffer.sliceWindowByCenterMs(params.centerMs, dur)
      : params.hlsBuffer.sliceLastSeconds(dur);
  const parts: BlobPart[] = [];
  if (sliced.initSegment) parts.push(new Uint8Array(sliced.initSegment));
  for (const seg of sliced.segments) parts.push(new Uint8Array(seg.bytes));
  const rawBlob = new Blob(parts, { type: 'video/mp2t' });
  params.onProgress?.(60);
  const rendered = await renderClipBlobToMp4({
    blob: rawBlob,
    aspectRatio: params.aspectRatio,
    cropMode: params.cropMode,
    title: params.title,
    scoreLabel: params.scoreLabel,
    watermarkText: params.watermarkText,
    durationSec: dur,
  });
  params.onProgress?.(100);
  return rendered;
}

export async function recordInstantClipFromVideo(params: {
  videoElement: HTMLVideoElement;
  durationSec: number;
  aspectRatio?: ClipAspectRatio;
  title?: string;
  watermarkText?: string;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<GeneratedClipResult> {
  const aspectRatio = params.aspectRatio || '16:9';
  const durationMs = Math.max(2000, Math.min(45_000, Math.round(params.durationSec * 1000)));
  const video = params.videoElement as HTMLVideoElement & { captureStream?: () => MediaStream };
  const stream = video.captureStream?.();
  if (!stream) {
    throw new Error('La grabación directa no está disponible en este navegador para esta señal.');
  }

  return new Promise((resolve, reject) => {
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    const startMs = Date.now();

    const tick = window.setInterval(() => {
      const pct = Math.min(95, Math.round(((Date.now() - startMs) / durationMs) * 100));
      params.onProgress?.(pct);
    }, 250);

    const stopRec = () => {
      window.clearInterval(tick);
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };

    const stopTimer = window.setTimeout(stopRec, durationMs);
    const onAbort = () => {
      window.clearTimeout(stopTimer);
      stopRec();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    params.signal?.addEventListener('abort', onAbort, { once: true });

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      window.clearTimeout(stopTimer);
      window.clearInterval(tick);
      params.signal?.removeEventListener('abort', onAbort);
      const blob = new Blob(chunks, { type: chunks[0]?.type || 'video/webm' });
      params.onProgress?.(100);
      resolve({
        blob,
        url: URL.createObjectURL(blob),
        fileName: buildClipFileName(params.title || 'clip', 'webm'),
        mimeType: blob.type || 'video/webm',
        durationSec: params.durationSec,
        aspectRatio,
      });
    };
    recorder.onerror = () => {
      window.clearTimeout(stopTimer);
      window.clearInterval(tick);
      reject(new Error('Error grabando el clip instantáneo.'));
    };
    recorder.start(500);
  });
}

export async function captureServerLiveWindowAsMp4(params: {
  streamUrl: string;
  durationSec?: number;
  aspectRatio?: ClipAspectRatio;
  cropMode?: ClipCropMode;
  title?: string;
  scoreLabel?: string;
}): Promise<GeneratedClipResult> {
  const res = await fetch('/api/clips/capture-live', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error('No se pudo capturar la ventana en directo.');
  const blob = await res.blob();
  return {
    blob,
    url: URL.createObjectURL(blob),
    fileName: buildClipFileName(params.title || 'goal', 'mp4'),
    mimeType: blob.type || 'video/mp4',
    durationSec: params.durationSec ?? 18,
    aspectRatio: params.aspectRatio || '16:9',
  };
}

export async function trimRenderedClipMp4(params: {
  blob: Blob;
  startSec: number;
  endSec: number;
  aspectRatio?: ClipAspectRatio;
  title?: string;
}): Promise<GeneratedClipResult> {
  const form = new FormData();
  form.append('clip', params.blob, 'input.mp4');
  form.append('startSec', String(params.startSec));
  form.append('endSec', String(params.endSec));
  const res = await fetch('/api/clips/trim', { method: 'POST', body: form });
  if (!res.ok) {
    return {
      blob: params.blob,
      url: URL.createObjectURL(params.blob),
      fileName: buildClipFileName(params.title || 'trimmed', 'mp4'),
      mimeType: params.blob.type || 'video/mp4',
      durationSec: Math.max(1, params.endSec - params.startSec),
      aspectRatio: params.aspectRatio || '16:9',
    };
  }
  const trimmedBlob = await res.blob();
  return {
    blob: trimmedBlob,
    url: URL.createObjectURL(trimmedBlob),
    fileName: buildClipFileName(params.title || 'trimmed', 'mp4'),
    mimeType: trimmedBlob.type || 'video/mp4',
    durationSec: Math.max(1, params.endSec - params.startSec),
    aspectRatio: params.aspectRatio || '16:9',
  };
}

export async function compileGoalHighlightsMp4(params: {
  clips: GeneratedClipResult[];
  title?: string;
  aspectRatio?: ClipAspectRatio;
}): Promise<GeneratedClipResult> {
  const form = new FormData();
  params.clips.forEach((c, idx) => form.append('clips', c.blob, `goal-${idx}.mp4`));
  if (params.title) form.append('title', params.title);
  const res = await fetch('/api/clips/compile-highlights', { method: 'POST', body: form });
  if (!res.ok) {
    const first = params.clips[0];
    if (!first) throw new Error('No hay goles para compilar.');
    return first;
  }
  const blob = await res.blob();
  return {
    blob,
    url: URL.createObjectURL(blob),
    fileName: buildClipFileName(params.title || 'highlights', 'mp4'),
    mimeType: blob.type || 'video/mp4',
    durationSec: params.clips.reduce((acc, c) => acc + (c.durationSec || 15), 0),
    aspectRatio: params.aspectRatio || '16:9',
  };
}

export async function publishGoalClipToServer(params: {
  clip: GeneratedClipResult;
  matchKey?: string;
  title?: string;
  minuteLabel?: string;
  scoreLabel?: string;
}): Promise<{ id: string; url: string } | null> {
  try {
    const form = new FormData();
    form.append('clip', params.clip.blob, params.clip.fileName);
    if (params.matchKey) form.append('matchKey', params.matchKey);
    if (params.title) form.append('title', params.title);
    if (params.minuteLabel) form.append('minuteLabel', params.minuteLabel);
    if (params.scoreLabel) form.append('scoreLabel', params.scoreLabel);
    const res = await fetch('/api/clips/publish', { method: 'POST', body: form });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; url?: string };
    if (data.id && data.url) return { id: data.id, url: data.url };
    return null;
  } catch {
    return null;
  }
}

export async function fetchClipTimelinePreview(params: {
  blob: Blob;
  frameCount?: number;
}): Promise<string[]> {
  try {
    const form = new FormData();
    form.append('clip', params.blob, 'preview.mp4');
    form.append('frameCount', String(params.frameCount ?? 8));
    const res = await fetch('/api/clips/timeline-preview', { method: 'POST', body: form });
    if (!res.ok) return [];
    const data = (await res.json()) as { frames?: string[] };
    return Array.isArray(data.frames) ? data.frames : [];
  } catch {
    return [];
  }
}

export async function shareClipToSocial(params: {
  clip: GeneratedClipResult;
  title?: string;
  targetUrl?: string;
  platform?: string;
}): Promise<'shared' | 'downloaded'> {
  const file = new File([params.clip.blob], params.clip.fileName, {
    type: params.clip.mimeType || 'video/mp4',
  });
  if (
    params.platform &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: params.title || 'RiffanTV Clip',
        files: [file],
      });
      return 'shared';
    } catch {
      // fall through to download
    }
  }
  if (typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = params.clip.url;
    a.download = params.clip.fileName;
    document.body.appendChild(a);
    try {
      a.click();
    } finally {
      a.remove();
    }
  }
  return 'downloaded';
}
