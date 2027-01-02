/**
 * Android Activity PiP renders the WebView itself. Keep HLS attached to its
 * original video and isolate the picture without moving or cloning the node.
 */
export function isCompactAndroidPipViewport(width: number, height: number): boolean {
  return Number.isFinite(width) && Number.isFinite(height) &&
    width > 0 && height > 0 &&
    Math.min(width, height) <= 300 && Math.max(width, height) <= 520;
}

const STYLE_ID = 'riffan-native-pip-style';
const ROOT_ATTR = 'data-riffan-native-pip';
const VIDEO_ATTR = 'data-riffan-pip-video';
const ANCESTOR_ATTR = 'data-riffan-pip-ancestor';

const CSS = `
html[data-riffan-native-pip], html[data-riffan-native-pip] body {
  background: #000 !important; margin: 0 !important; padding: 0 !important;
  overflow: hidden !important;
}
html[data-riffan-native-pip] body * { visibility: hidden !important; }
html[data-riffan-native-pip] [data-riffan-pip-ancestor] {
  transform: none !important; translate: none !important; rotate: none !important;
  scale: none !important; filter: none !important; backdrop-filter: none !important;
  perspective: none !important; contain: none !important; content-visibility: visible !important;
  will-change: auto !important; overflow: visible !important; clip-path: none !important;
  mask: none !important; opacity: 1 !important; border-radius: 0 !important;
}
html[data-riffan-native-pip] :is(video,iframe)[data-riffan-pip-video] {
  visibility: visible !important; display: block !important;
  position: fixed !important; inset: 0 !important;
  width: 100vw !important; height: 100vh !important;
  min-width: 0 !important; min-height: 0 !important;
  max-width: none !important; max-height: none !important;
  object-fit: contain !important; object-position: center !important;
  margin: 0 !important; padding: 0 !important; border: 0 !important;
  border-radius: 0 !important; transform: none !important; filter: none !important;
  opacity: 1 !important; background: #000 !important; z-index: 2147483647 !important;
  pointer-events: none !important;
}
`;

export function setAndroidPipPresentation(video: HTMLVideoElement | HTMLIFrameElement | null, active: boolean): void {
  if (typeof document === 'undefined') return;
  if (!active || !video?.isConnected) {
    document.documentElement.removeAttribute(ROOT_ATTR);
    document.querySelectorAll(`[${VIDEO_ATTR}], [${ANCESTOR_ATTR}]`).forEach(node => {
      node.removeAttribute(VIDEO_ATTR);
      node.removeAttribute(ANCESTOR_ATTR);
    });
    return;
  }
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  document.querySelectorAll(`[${VIDEO_ATTR}], [${ANCESTOR_ATTR}]`).forEach(node => {
    node.removeAttribute(VIDEO_ATTR);
    node.removeAttribute(ANCESTOR_ATTR);
  });
  video.setAttribute(VIDEO_ATTR, '');
  for (let parent = video.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
    parent.setAttribute(ANCESTOR_ATTR, '');
  }
  document.documentElement.setAttribute(ROOT_ATTR, '');
}
