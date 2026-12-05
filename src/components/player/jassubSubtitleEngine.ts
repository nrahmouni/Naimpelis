/**
 * @module src/components/player/jassubSubtitleEngine
 * @description Lazy-loaded WebAssembly + Web Worker libass renderer (`ThaUnknown/jassub`)
 * for styled `.ass` / `.ssa` cinema & anime subtitles at 60 FPS off the main thread.
 */

export interface JassubRendererHandle {
  engine: 'jassub';
  setTrack: (assContent: string) => void;
  setTimeOffset: (offsetSec: number) => void;
  resize: () => void;
  destroy: () => void;
}

/**
 * Detects whether a subtitle payload or filename/URL uses Advanced SubStation Alpha (.ass / .ssa).
 */
export function isAssOrSsaSubtitle(rawContent?: string, nameOrUrl?: string): boolean {
  if (nameOrUrl && /\.(ass|ssa)(\?|#|$)/i.test(nameOrUrl.trim())) {
    return true;
  }
  if (!rawContent) return false;
  const head = rawContent.slice(0, 1200);
  return /\[Script Info\]/i.test(head) && (/\[V4\+? Styles\]/i.test(head) || /\[Events\]/i.test(head));
}

/**
 * Attaches a hardware-accelerated JASSUB libass canvas renderer to an HTMLVideoElement.
 * Falls back gracefully to null if WebAssembly/Worker initialization is unavailable.
 */
export async function attachJassubSubtitleRenderer(opts: {
  video: HTMLVideoElement;
  subContent: string;
  timeOffsetSec?: number;
}): Promise<JassubRendererHandle | null> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || !opts.video) {
    return null;
  }
  try {
    const mod = await import('jassub');
    const JASSUBCtor = (mod as unknown as { default?: new (cfg: Record<string, unknown>) => Record<string, unknown> }).default;
    if (typeof JASSUBCtor !== 'function') return null;

    const instance = new JASSUBCtor({
      video: opts.video,
      subContent: opts.subContent,
      timeOffset: opts.timeOffsetSec ?? 0,
      prescaleFactor: 0.85,
      maxRenderHeight: 1080,
      dropAllAnimations: false,
    }) as {
      setTrack?: (content: string) => void;
      timeOffset?: number;
      resize?: () => void;
      destroy?: () => void;
    };

    let destroyed = false;
    return {
      engine: 'jassub',
      setTrack(assContent: string) {
        if (destroyed) return;
        try {
          instance.setTrack?.(assContent);
        } catch {
          // ignore
        }
      },
      setTimeOffset(offsetSec: number) {
        if (destroyed) return;
        try {
          instance.timeOffset = offsetSec;
        } catch {
          // ignore
        }
      },
      resize() {
        if (destroyed) return;
        try {
          instance.resize?.();
        } catch {
          // ignore
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        try {
          instance.destroy?.();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}
