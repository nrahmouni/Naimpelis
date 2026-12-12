export interface VideoAudioTap {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
  captureDest: MediaStreamAudioDestinationNode;
}

const tapMap = new WeakMap<HTMLVideoElement, VideoAudioTap>();

export function getOrCreateVideoAudioTap(video: HTMLVideoElement): VideoAudioTap | null {
  const existing = tapMap.get(video);
  if (existing) return existing;
  if (typeof window === 'undefined') return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(video);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    const captureDest = ctx.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(ctx.destination);
    source.connect(captureDest);
    const tap: VideoAudioTap = { ctx, source, analyser, captureDest };
    tapMap.set(video, tap);
    return tap;
  } catch {
    return null;
  }
}

export function createAudioEnergyMonitor(
  video: HTMLVideoElement,
  onSample: (rms: number, tsMs: number, mediaTimeSec: number) => void,
  options: { intervalMs?: number; attachIfMissing?: boolean } = {}
): () => void {
  const existing = tapMap.get(video);
  const tap = existing ?? (options.attachIfMissing ? getOrCreateVideoAudioTap(video) : null);
  if (!tap) {
    return () => {};
  }

  const intervalMs = Math.max(80, options.intervalMs ?? 300);
  const data = new Uint8Array(tap.analyser.fftSize);
  const timer = window.setInterval(() => {
    if (video.paused || video.ended) return;
    try {
      tap.analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i += 1) {
        const norm = (data[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / data.length);
      onSample(rms, Date.now(), Number.isFinite(video.currentTime) ? video.currentTime : 0);
    } catch {
      // ignore audio read errors
    }
  }, intervalMs);

  return () => {
    window.clearInterval(timer);
  };
}
