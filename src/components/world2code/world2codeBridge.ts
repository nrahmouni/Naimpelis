/**
 * Isolated adapter between the RiffanTV World2Code UI and the vendored upstream
 * player (public/vendor/world2code). Every DOM id / window.demo assumption of
 * the vendor lives in this file so a re-vendoring only needs to update it.
 *
 * The player iframe is same-origin, so keyboard events dispatched into its
 * window (or into the nested wukong duel iframe) reach the upstream listeners:
 * `app.js` only inspects `e.code` and modifiers, it never requires `isTrusted`.
 */

export interface World2CodePlayerState {
  frame: number;
  chapter: string;
  live: boolean;
  text: string;
  guide: string;
}

export interface World2CodePlayerHandle {
  readonly ready: boolean;
  readonly canTakeOver: boolean;
  play(): void;
  pause(): void;
  takeover(): void;
  reset(): void;
  seekFrame(frame: number): void;
  setChapter(chapter: string): boolean;
  getState(): World2CodePlayerState | null;
  keyDown(code: string, repeat?: boolean): void;
  keyUp(code: string): void;
  tap(code: string): void;
  blurAll(): void;
}

function windowOf(iframe: HTMLIFrameElement | null): Window | null {
  if (!iframe) return null;
  try {
    return iframe.contentWindow;
  } catch {
    return null;
  }
}

function docOf(iframe: HTMLIFrameElement | null): Document | null {
  try {
    return iframe?.contentDocument || null;
  } catch {
    return null;
  }
}

function clickId(iframe: HTMLIFrameElement | null, id: string): boolean {
  const doc = docOf(iframe);
  const el = doc?.getElementById(id) as HTMLElement | null;
  if (!el) return false;
  try {
    el.click();
    return true;
  } catch {
    return false;
  }
}

function readText(iframe: HTMLIFrameElement | null, id: string): string {
  const doc = docOf(iframe);
  const el = doc?.getElementById(id);
  return el?.textContent?.trim() || '';
}

function isPlaying(iframe: HTMLIFrameElement | null): boolean {
  return readText(iframe, 'play').toLowerCase().startsWith('pause');
}

function isLive(iframe: HTMLIFrameElement | null): boolean {
  // During live play the vendor relabels the drive button "Back to replay".
  return readText(iframe, 'drive').toLowerCase().includes('replay');
}

/** In the wukong duel the world runs inside a nested #embed iframe. */
function nestedDuelWindow(iframe: HTMLIFrameElement | null): Window | null {
  const doc = docOf(iframe);
  const embed = doc?.getElementById('embed') as HTMLIFrameElement | null;
  if (!embed || embed.hasAttribute('hidden')) return null;
  if (!embed.getAttribute('src')) return null;
  try {
    const win = embed.contentWindow;
    if (win && win.document) return win;
  } catch {
    return null;
  }
  return null;
}

/** True when the player document has finished booting (standard or duel). */
export function isWorld2CodePlayerReady(iframe: HTMLIFrameElement | null): boolean {
  const doc = docOf(iframe);
  if (!doc) return false;
  if (doc.body?.dataset?.ready === 'true') return true;
  // Duel mode (wukong) never sets data-ready; it loads a nested iframe and hides "loading".
  const viewer = doc.getElementById('viewer');
  const loading = doc.getElementById('loading');
  if (viewer && !viewer.hasAttribute('hidden') && loading && loading.hasAttribute('hidden')) {
    return Boolean(nestedDuelWindow(iframe));
  }
  return false;
}

/** State probe for the vendor player. Returns null while it is not ready. */
export function readWorld2CodePlayerState(iframe: HTMLIFrameElement | null): World2CodePlayerState | null {
  const win = windowOf(iframe);
  const doc = docOf(iframe);
  if (!win || !doc) return null;
  if (!isWorld2CodePlayerReady(iframe)) return null;
  const demo = (win as unknown as { demo?: { frame?: number; chapter?: string } }).demo;
  if (!demo) {
    // Duel mode has no replay timeline.
    return { frame: 0, chapter: '', live: false, text: '', guide: '' };
  }
  const seek = doc.getElementById('seek') as HTMLInputElement | null;
  const frame = Number.isFinite(Number(demo.frame)) ? Number(demo.frame) : Number(seek?.value || 0);
  return {
    frame,
    chapter: String(demo.chapter || ''),
    live: isLive(iframe),
    text: readText(iframe, 'time'),
    guide: readText(iframe, 'guide'),
  };
}

const PLAYER_CHROME_STYLE_ID = 'w2c-embed-override';
const PLAYER_CHROME_CSS = [
  /* Our React UI provides the toolbar, chapter chips and help; hide the vendor chrome.
     #warning stays visible: app.js writes load errors there. */
  '#top,#parts,#bar,#guide{display:none!important}',
  'html.embed #loading{display:none!important}',
  /* Height chain: html/body -> main -> #viewer -> #stage must fill the iframe. */
  'html.embed,html.embed body{height:100%!important;min-height:0!important;width:100%!important;margin:0!important;overflow:hidden!important;background:#04050a!important}',
  'html.embed main{display:flex!important;flex-direction:column!important;width:100%!important;max-width:none!important;height:100%!important;min-height:0!important;padding:0!important;margin:0!important}',
  /* :not([hidden]) keeps the vendor [hidden]{display:none!important} behaviour while loading. */
  'html.embed #viewer:not([hidden]){display:flex!important;flex-direction:column!important;flex:1 1 auto!important;width:100%!important;height:100%!important;min-height:0!important}',
  'html.embed #stage{flex:1 1 auto!important;width:100%!important;height:100%!important;min-height:0!important;max-width:none!important;max-height:none!important;aspect-ratio:auto!important;margin:0!important;border-radius:0!important;overflow:hidden!important;background:#04050a!important}',
  /* Canvas keeps its intrinsic ratio with letterboxing instead of stretching. */
  'html.embed #stage #view{width:100%!important;height:100%!important;object-fit:contain!important}',
  /* Do not override #embed width/height: app.js fit() sets inline scale/width for wukong. */
].join('');

/**
 * Injects a small stylesheet into the same-origin vendor player so its stage
 * fills our sheet and only one set of controls is visible. Idempotent and safe
 * to call on every load/state tick.
 */
export function injectWorld2CodePlayerChrome(iframe: HTMLIFrameElement | null): void {
  const doc = docOf(iframe);
  if (!doc?.head) return;
  if (doc.getElementById(PLAYER_CHROME_STYLE_ID)) return;
  try {
    const style = doc.createElement('style');
    style.id = PLAYER_CHROME_STYLE_ID;
    style.textContent = PLAYER_CHROME_CSS;
    doc.head.appendChild(style);
  } catch {
    // ignore cross-origin or detached documents
  }
}

export function createWorld2CodePlayerHandle(iframe: HTMLIFrameElement | null): World2CodePlayerHandle {
  const win = windowOf(iframe);
  const doc = docOf(iframe);

  const dispatchKey = (type: 'keydown' | 'keyup', code: string, repeat = false) => {
    // Resolve the target dynamically: wukong's nested iframe boots later.
    // The main player listens on `window`, while the wukong duel listens on
    // `document`, so each target gets the event where its listeners live.
    const nested = nestedDuelWindow(iframe);
    const makeEvent = (target: Window): KeyboardEvent => {
      const ctor = (target as unknown as { KeyboardEvent?: typeof KeyboardEvent }).KeyboardEvent || KeyboardEvent;
      return new ctor(type, { code, key: code, bubbles: true, cancelable: true, repeat });
    };
    try {
      if (nested) {
        const targetDoc = nested.document;
        const view = targetDoc.defaultView || nested;
        targetDoc.dispatchEvent(makeEvent(view));
        return;
      }
      if (!win) return;
      win.dispatchEvent(makeEvent(win));
    } catch {
      // ignore cross-window failures
    }
  };

  return {
    get ready() {
      return isWorld2CodePlayerReady(iframe);
    },
    get canTakeOver() {
      const embed = doc?.getElementById('embed');
      if (embed && !embed.hasAttribute('hidden')) {
        // Duel world: live controls are always active, no "Take over" step.
        return true;
      }
      const drive = doc?.getElementById('drive');
      return Boolean(drive && !drive.hasAttribute('hidden'));
    },
    play() {
      if (nestedDuelWindow(iframe)) {
        if (isDuelPaused(iframe)) clickInDuel(iframe, 'pause');
        return;
      }
      if (!isPlaying(iframe)) clickId(iframe, 'play');
    },
    pause() {
      if (nestedDuelWindow(iframe)) {
        if (!isDuelPaused(iframe)) clickInDuel(iframe, 'pause');
        return;
      }
      if (isPlaying(iframe)) clickId(iframe, 'play');
    },
    takeover() {
      if (nestedDuelWindow(iframe)) return;
      clickId(iframe, 'drive');
    },
    reset() {
      if (nestedDuelWindow(iframe)) {
        clickInDuel(iframe, 'reset');
        return;
      }
      clickId(iframe, 'reset');
    },
    seekFrame(frame: number) {
      const demo = (win as unknown as { demo?: { jump?: (i: number) => void } })?.demo;
      if (demo?.jump) {
        try {
          demo.jump(frame);
          return;
        } catch {
          // fall back to the native slider
        }
      }
      const seek = doc?.getElementById('seek') as HTMLInputElement | null;
      if (!seek) return;
      seek.value = String(frame);
      seek.dispatchEvent(new Event('change', { bubbles: true }));
    },
    setChapter(chapter: string) {
      const links = doc?.querySelectorAll<HTMLAnchorElement>('#parts a');
      if (!links?.length) return false;
      for (const link of Array.from(links)) {
        if (link.getAttribute('href')?.includes(`chapter=${chapter}`)) {
          link.click();
          return true;
        }
      }
      return false;
    },
    getState() {
      return readWorld2CodePlayerState(iframe);
    },
    keyDown(code: string, repeat = false) {
      dispatchKey('keydown', code, repeat);
    },
    keyUp(code: string) {
      dispatchKey('keyup', code);
    },
    tap(code: string) {
      dispatchKey('keydown', code, false);
      dispatchKey('keyup', code, false);
    },
    blurAll() {
      const target = nestedDuelWindow(iframe) || win;
      if (!target) return;
      try {
        target.dispatchEvent(new Event('blur'));
      } catch {
        // ignore
      }
    },
  };
}

/** The wukong pause button toggles between "暂停 P" (paused) and "继续 P" (continue). */
function isDuelPaused(iframe: HTMLIFrameElement | null): boolean {
  const target = nestedDuelWindow(iframe);
  if (!target) return false;
  try {
    const text = target.document.getElementById('pause')?.textContent || '';
    return text.includes('继续');
  } catch {
    return false;
  }
}

function clickInDuel(iframe: HTMLIFrameElement | null, id: string): boolean {
  const target = nestedDuelWindow(iframe);
  if (!target) return false;
  try {
    const el = target.document.getElementById(id) as HTMLElement | null;
    if (!el) return false;
    el.click();
    return true;
  } catch {
    return false;
  }
}

/** Sends a synthetic key to a sandboxed preview iframe via postMessage. */
export function postWorld2CodeKey(
  target: Window | null,
  code: string,
  down: boolean,
  repeat = false
): void {
  if (!target) return;
  try {
    target.postMessage({ w2cKey: { code, down, repeat } }, '*');
  } catch {
    // ignore
  }
}

/** Resolves the sandboxed preview iframe's window for postMessage bridging. */
export function previewWindowOf(iframe: HTMLIFrameElement | null): Window | null {
  try {
    return iframe?.contentWindow || null;
  } catch {
    return null;
  }
}

/** Heuristic for showing on-screen touch controls on phones and small tablets. */
export function isTouchLikePointer(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900;
  } catch {
    return false;
  }
}
