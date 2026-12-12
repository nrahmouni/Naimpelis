export interface VisualViewportRect {
  w: number;
  h: number;
  top: number;
  left: number;
}

export interface FullscreenStageRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface FullscreenStageGeometry {
  shouldRotate90: boolean;
  stageRect: FullscreenStageRect | null;
  rotatedBox: { width: number; height: number } | null;
}

export function isIosOrIpadOsUserAgent(ua: string, maxTouchPoints = 0): boolean {
  const lower = (ua || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(lower)) return true;
  if (/macintosh/.test(lower) && maxTouchPoints > 1) return true;
  return false;
}

export function isPhonePortraitDimensions(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  return height > width && Math.min(width, height) <= 540;
}

export function readVisualViewportRect(): VisualViewportRect {
  if (typeof window === 'undefined') {
    return { w: 1280, h: 720, top: 0, left: 0 };
  }
  const vv = window.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0) {
    return {
      w: Math.round(vv.width),
      h: Math.round(vv.height),
      top: Math.round(vv.offsetTop || 0),
      left: Math.round(vv.offsetLeft || 0),
    };
  }
  return {
    w: Math.round(window.innerWidth || 1280),
    h: Math.round(window.innerHeight || 720),
    top: 0,
    left: 0,
  };
}

interface DocumentWithVendorFullscreen extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

interface ElementWithVendorFullscreen extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

export function getDocumentFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as DocumentWithVendorFullscreen;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

export async function requestElementFullscreen(element: HTMLElement | null): Promise<boolean> {
  if (!element) return false;
  const el = element as ElementWithVendorFullscreen;
  if (typeof el.requestFullscreen === 'function') {
    await el.requestFullscreen();
    return true;
  }
  if (typeof el.webkitRequestFullscreen === 'function') {
    await el.webkitRequestFullscreen();
    return true;
  }
  if (typeof el.mozRequestFullScreen === 'function') {
    await el.mozRequestFullScreen();
    return true;
  }
  if (typeof el.msRequestFullscreen === 'function') {
    await el.msRequestFullscreen();
    return true;
  }
  return false;
}

export async function exitDocumentFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (!getDocumentFullscreenElement()) return false;
  const doc = document as DocumentWithVendorFullscreen;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
      return true;
    }
    if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
      return true;
    }
    if (typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen();
      return true;
    }
    if (typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen();
      return true;
    }
  } catch {
    // ignore fullscreen exit rejection
  }
  return false;
}

export function computeFullscreenStageGeometry(params: {
  vvTop: number;
  vvLeft: number;
  vvWidth: number;
  vvHeight: number;
  forceLandscapeRotation: boolean;
  isStageFullscreen: boolean;
  isNativeBrowserFullscreen: boolean;
}): FullscreenStageGeometry {
  if (!params.isStageFullscreen) {
    return { shouldRotate90: false, stageRect: null, rotatedBox: null };
  }
  const width = Math.max(1, Math.round(params.vvWidth || 1280));
  const height = Math.max(1, Math.round(params.vvHeight || 720));
  const shouldRotate90 =
    Boolean(params.forceLandscapeRotation) &&
    !params.isNativeBrowserFullscreen &&
    height > width;

  const stageRect: FullscreenStageRect = params.isNativeBrowserFullscreen
    ? { top: 0, left: 0, width, height }
    : {
        top: Math.max(0, Math.round(params.vvTop || 0)),
        left: Math.max(0, Math.round(params.vvLeft || 0)),
        width,
        height,
      };

  const rotatedBox = shouldRotate90 ? { width: height, height: width } : null;
  return { shouldRotate90, stageRect, rotatedBox };
}
