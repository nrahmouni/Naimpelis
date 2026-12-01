export interface VisualViewportRect {
  top: number;
  left: number;
  w: number;
  h: number;
}

export interface StageGeometryInput {
  vvTop: number;
  vvLeft: number;
  vvWidth: number;
  vvHeight: number;
  forceLandscapeRotation: boolean;
  isStageFullscreen: boolean;
  isNativeBrowserFullscreen: boolean;
}

export interface ComputedStageGeometry {
  stageRect: { top: number; left: number; width: number; height: number } | null;
  shouldRotate90: boolean;
  rotatedBox: { width: number; height: number } | null;
}

export function isIosOrIpadOsUserAgent(ua: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return true;
  return false;
}

export function isAppleSafariEngine(ua: string, maxTouchPoints = 0): boolean {
  if (isIosOrIpadOsUserAgent(ua, maxTouchPoints)) {
    return true;
  }
  const isMac = /Macintosh|AppleTV/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|EdgiOS|OPR|Android/i.test(ua);
  return isMac && isSafari;
}

export function isPhonePortraitDimensions(w: number, h: number): boolean {
  return h > w && Math.min(w, h) < 640;
}

export function readVisualViewportRect(): VisualViewportRect {
  if (typeof window === 'undefined') {
    return { top: 0, left: 0, w: 390, h: 844 };
  }
  const vv = window.visualViewport;
  const w = Math.max(240, Math.round(vv?.width || window.innerWidth || 390));
  const h = Math.max(240, Math.round(vv?.height || window.innerHeight || 844));
  const top = Math.max(0, Math.round(vv?.offsetTop || 0));
  const left = Math.max(0, Math.round(vv?.offsetLeft || 0));
  return { top, left, w, h };
}

export function computeFullscreenStageGeometry(input: StageGeometryInput): ComputedStageGeometry {
  if (!input.isStageFullscreen) {
    return { stageRect: null, shouldRotate90: false, rotatedBox: null };
  }

  const width = Math.max(240, Math.round(input.vvWidth || 390));
  const height = Math.max(240, Math.round(input.vvHeight || 844));
  const top = Math.max(0, Math.round(input.vvTop || 0));
  const left = Math.max(0, Math.round(input.vvLeft || 0));

  const stageRect = input.isNativeBrowserFullscreen
    ? null
    : { top, left, width, height };

  const shouldRotate90 = input.forceLandscapeRotation && height > width;
  const rotatedBox = shouldRotate90 ? { width: height, height: width } : null;

  return { stageRect, shouldRotate90, rotatedBox };
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitCurrentFullScreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitCancelFullScreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  webkitRequestFullScreen?: () => Promise<void> | void;
};

export function getDocumentFullscreenElement(doc?: Document): Element | null {
  const targetDoc = (doc ?? (typeof document !== 'undefined' ? document : undefined)) as
    | FullscreenDocument
    | undefined;
  if (!targetDoc) return null;
  return (
    targetDoc.fullscreenElement ||
    targetDoc.webkitFullscreenElement ||
    targetDoc.webkitCurrentFullScreenElement ||
    null
  );
}

export async function requestElementFullscreen(el: HTMLElement | null | undefined): Promise<boolean> {
  if (!el) return false;
  const target = el as FullscreenElement;
  if (typeof target.requestFullscreen === 'function') {
    await target.requestFullscreen();
    return true;
  }
  if (typeof target.webkitRequestFullscreen === 'function') {
    await target.webkitRequestFullscreen();
    return true;
  }
  if (typeof target.webkitRequestFullScreen === 'function') {
    await target.webkitRequestFullScreen();
    return true;
  }
  return false;
}

export async function exitDocumentFullscreen(doc?: Document): Promise<boolean> {
  const targetDoc = (doc ?? (typeof document !== 'undefined' ? document : undefined)) as
    | FullscreenDocument
    | undefined;
  if (!targetDoc) return false;
  if (typeof targetDoc.exitFullscreen === 'function' && targetDoc.fullscreenElement) {
    await targetDoc.exitFullscreen();
    return true;
  }
  if (typeof targetDoc.webkitExitFullscreen === 'function' && getDocumentFullscreenElement(targetDoc)) {
    await targetDoc.webkitExitFullscreen();
    return true;
  }
  if (typeof targetDoc.webkitCancelFullScreen === 'function' && getDocumentFullscreenElement(targetDoc)) {
    await targetDoc.webkitCancelFullScreen();
    return true;
  }
  return false;
}
