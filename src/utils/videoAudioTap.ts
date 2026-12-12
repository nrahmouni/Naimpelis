/**
 * Shared Web Audio tap for <video> elements.
 * HTMLMediaElement.createMediaElementSource() can only ever be called once per element.
 * Storing the graph entry in a WeakMap lets audio EQ/surround (useCinemaPlatformApis),
 * the Instant Clip recorder, and the live crowd/commentator audio spike detector
 * share one audio graph without throwing InvalidStateError.
 */

export interface VideoAudioTapNode {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  captureDest: MediaStreamAudioDestinationNode;
  analyser: AnalyserNode;
}

const videoAudioTapMap = new WeakMap<HTMLVideoElement, VideoAudioTapNode>();

function resolveAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

export function hasVideoAudioTap(video: HTMLVideoElement | null | undefined): boolean {
  return Boolean(video && videoAudioTapMap.has(video));
}

export function getExistingVideoAudioTap(
  video: HTMLVideoElement | null | undefined
): VideoAudioTapNode | null {
  if (!video) return null;
  return videoAudioTapMap.get(video) || null;
}

export function getOrCreateVideoAudioTap(video: HTMLVideoElement): VideoAudioTapNode | null {
  const existing = videoAudioTapMap.get(video);
  if (existing) {
    if (existing.ctx.state === 'suspended') {
      existing.ctx.resume().catch(() => {});
    }
    return existing;
  }

  const AudioCtx = resolveAudioContextCtor();
  if (!AudioCtx) return null;

  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(video);
    const captureDest = ctx.createMediaStreamDestination();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;

    // Connect directly by default so audio always plays, records, and analyses safely
    source.connect(ctx.destination);
    source.connect(captureDest);
    source.connect(analyser);

    const entry: VideoAudioTapNode = { ctx, source, captureDest, analyser };
    videoAudioTapMap.set(video, entry);
    return entry;
  } catch {
    return null;
  }
}

export function getCaptureAudioStreamForVideo(video: HTMLVideoElement): MediaStream | null {
  // Prefer existing Web Audio tap (includes Stadium Surround / Vocal Boost / Night EQ)
  const existing = getExistingVideoAudioTap(video);
  if (existing) {
    if (existing.ctx.state === 'suspended') {
      existing.ctx.resume().catch(() => {});
    }
    if (existing.captureDest.stream.getAudioTracks().length > 0) {
      return existing.captureDest.stream;
    }
  }

  // Otherwise try native captureStream() first to avoid attaching Web Audio if unnecessary
  try {
    const elWithCapture = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const streamFn = elWithCapture.captureStream || elWithCapture.mozCaptureStream;
    if (typeof streamFn === 'function') {
      const vidStream = streamFn.call(video);
      if (vidStream && vidStream.getAudioTracks().length > 0) {
        return vidStream;
      }
    }
  } catch {
    // Fallback to shared Web Audio tap below
  }

  const tap = getOrCreateVideoAudioTap(video);
  if (tap && tap.captureDest.stream.getAudioTracks().length > 0) {
    return tap.captureDest.stream;
  }
  return null;
}

/**
 * Samples normalized audio RMS [0..1] from the existing VideoAudioTapNode without creating
 * duplicate MediaElementAudioSourceNodes. Never forces AudioContext creation on cross-origin
 * video unless the tap already exists or attachIfMissing is true.
 */
export function createAudioEnergyMonitor(
  video: HTMLVideoElement,
  onSample: (rms: number, timestampMs: number, mediaTimeSec: number) => void,
  options?: { intervalMs?: number; attachIfMissing?: boolean }
): () => void {
  const intervalMs = Math.max(150, Math.round(options?.intervalMs ?? 250));
  const attachIfMissing = options?.attachIfMissing ?? true;
  let tap = getExistingVideoAudioTap(video);
  if (!tap && attachIfMissing) {
    tap = getOrCreateVideoAudioTap(video);
  }
  if (!tap) {
    return () => {};
  }

  const analyser = tap.analyser;
  const buf = new Uint8Array(analyser.fftSize);
  let stopped = false;

  const timer = setInterval(() => {
    if (stopped || video.paused || video.muted || video.readyState < 2) {
      return;
    }
    try {
      analyser.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const norm = (buf[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, buf.length));
      onSample(rms, Date.now(), Number.isFinite(video.currentTime) ? video.currentTime : 0);
    } catch {
      // ignore muted/cross-origin edge cases
    }
  }, intervalMs);

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
