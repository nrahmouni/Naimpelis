import React, { useEffect, useRef, useState } from 'react';
import type { StreamRefreshPhase } from './playerTypes';

export interface FrameHealthSample {
  corrupt: boolean;
  reason?: 'green_frame' | 'flat_grey';
}

let sharedProbeCanvas: HTMLCanvasElement | null = null;
let sharedProbeCtx: CanvasRenderingContext2D | null = null;

function getSharedProbeContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!sharedProbeCanvas) {
    sharedProbeCanvas = document.createElement('canvas');
    sharedProbeCanvas.width = 16;
    sharedProbeCanvas.height = 9;
    sharedProbeCtx = sharedProbeCanvas.getContext('2d', { willReadFrequently: true });
  }
  return sharedProbeCtx;
}

/**
 * Ultra-fast (<0.2ms) pixel guard sampling a 16x9 downscaled bitmap from HTMLVideoElement.
 * Detects FFmpeg/H.264 #005200 YUV-zero green frames, neon macroblock green artifacts,
 * and flat grey corrupt frames. Fails open on CORS taint.
 */
export function evaluateVideoElementFrameHealth(
  video: HTMLVideoElement | null | undefined
): FrameHealthSample {
  if (!video || video.readyState < 2 || video.videoWidth < 16 || video.videoHeight < 16) {
    return { corrupt: false };
  }

  try {
    const ctx = getSharedProbeContext();
    if (!ctx) return { corrupt: false };

    ctx.drawImage(video, 0, 0, 16, 9);
    const { data } = ctx.getImageData(0, 0, 16, 9);
    const totalPixels = data.length / 4;
    if (totalPixels === 0) return { corrupt: false };

    const quantizedColors = new Set<string>();
    let greenPixels = 0;
    let uniformGreyPixels = 0;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      quantizedColors.add(`${r >> 4}-${g >> 4}-${b >> 4}`);

      if (g >= 55 && r <= 28 && b <= 28 && g >= Math.max(r, b) * 2) {
        greenPixels += 1;
      }
      if (Math.abs(r - g) <= 6 && Math.abs(g - b) <= 6 && r >= 96 && r <= 160) {
        uniformGreyPixels += 1;
      }
    }

    if (greenPixels / totalPixels >= 0.42) {
      return { corrupt: true, reason: 'green_frame' };
    }
    if (quantizedColors.size <= 3 && uniformGreyPixels / totalPixels >= 0.7) {
      return { corrupt: true, reason: 'flat_grey' };
    }
    return { corrupt: false };
  } catch {
    return { corrupt: false };
  }
}

export function reportClientGreenFrameBlocked(channelTitle?: string): void {
  if (typeof fetch !== 'function') return;
  try {
    void fetch('/api/live/qoe-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        greenFrameBlocked: true,
        channelName: channelTitle || '',
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore telemetry errors
  }
}

interface LiveAntiGreenFreezeOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamUrl: string;
  title?: string;
  streamRefreshPhase: StreamRefreshPhase;
  aspectMode: 'contain' | 'cover' | 'fill';
  pausedByThermal?: boolean;
}

/**
 * Lightweight 2D Canvas Freeze-Frame & Anti-Green Guard used when WebGL2 enhancer is off or on Smart TVs.
 * Caches the last known clean decoded frame and displays it immediately if a `#005200` green screen,
 * flat grey artifact, or source hot-swap stall occurs.
 */
export const LiveAntiGreenFreezeOverlay: React.FC<LiveAntiGreenFreezeOverlayProps> = ({
  videoRef,
  streamUrl,
  title,
  streamRefreshPhase,
  aspectMode,
  pausedByThermal = false,
}) => {
  const freezeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [holdActive, setHoldActive] = useState(false);
  const hasCleanSnapshotRef = useRef(false);
  const lastReportAtRef = useRef(0);

  useEffect(() => {
    hasCleanSnapshotRef.current = false;
    setHoldActive(false);
  }, [streamUrl]);

  useEffect(() => {
    if (pausedByThermal) {
      setHoldActive(false);
      return;
    }

    const intervalMs = 220;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = freezeCanvasRef.current;
      if (!video || !canvas) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (video.readyState < 2 || video.videoWidth < 16 || video.videoHeight < 16) {
        if (streamRefreshPhase !== 'idle' && hasCleanSnapshotRef.current) {
          setHoldActive(true);
        }
        return;
      }

      const health = evaluateVideoElementFrameHealth(video);
      if (health.corrupt) {
        if (hasCleanSnapshotRef.current) {
          setHoldActive(true);
        }
        const now = Date.now();
        if (now - lastReportAtRef.current > 4_000) {
          lastReportAtRef.current = now;
          reportClientGreenFrameBlocked(title);
        }
        return;
      }

      if (streamRefreshPhase === 'switching' || streamRefreshPhase === 'reconnecting') {
        if (hasCleanSnapshotRef.current) setHoldActive(true);
        return;
      }

      try {
        const targetW = Math.min(640, video.videoWidth);
        const targetH = Math.min(360, video.videoHeight);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          hasCleanSnapshotRef.current = true;
          setHoldActive(false);
        }
      } catch {
        hasCleanSnapshotRef.current = false;
        setHoldActive(false);
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [videoRef, streamRefreshPhase, title, pausedByThermal]);

  const objectFitClass =
    aspectMode === 'cover'
      ? 'object-cover'
      : aspectMode === 'fill'
      ? 'object-fill'
      : 'object-contain';

  return React.createElement('canvas', {
    ref: freezeCanvasRef,
    'aria-hidden': true,
    'data-anti-green-hold': holdActive ? 'true' : 'false',
    className: `absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-75 ${objectFitClass} ${
      holdActive ? 'opacity-100 z-[8]' : 'opacity-0 -z-10'
    }`,
  });
};
