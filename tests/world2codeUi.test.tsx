// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World2CodeWorldView } from '../src/components/world2code/World2CodeWorldView';
import {
  createWorld2CodePlayerHandle,
  postWorld2CodeKey,
  readWorld2CodePlayerState,
} from '../src/components/world2code/world2codeBridge';

function mockFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/auth/me')) {
      return new Response(JSON.stringify({ authenticated: false, user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/prompts')) {
      return new Response(JSON.stringify({ ok: true, prompts: { jobs: [{ id: 'job-1' }] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/code-file')) {
      return new Response(
        JSON.stringify({ ok: true, file: { path: 'play.html', bytes: 120, truncated: false, preview: '<canvas id="arena"></canvas>' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/code')) {
      return new Response(
        JSON.stringify({ ok: true, files: [{ path: 'play.html', bytes: 120, truncated: false }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: false, error: 'not mocked' }), { status: 404 });
  });
}

function makeFakeIframe(overrides?: Partial<Record<string, unknown>>) {
  const clicks: string[] = [];
  const dispatched: Array<{ type: string; code?: string }> = [];
  const elements: Record<string, any> = {
    play: {
      textContent: 'Play',
      click: () => clicks.push('play'),
    },
    drive: {
      textContent: 'Take over',
      hasAttribute: () => false,
      click: () => clicks.push('drive'),
    },
    reset: { textContent: 'Reset', click: () => clicks.push('reset') },
    seek: { value: '12', dispatchEvent: (e: Event) => dispatched.push({ type: e.type }) },
    time: { textContent: 'Frame 12 / 100' },
  };
  const links = [
    { getAttribute: () => '?demo=cafe&chapter=garden&embed=1', click: () => clicks.push('chapter:garden') },
    { getAttribute: () => '?demo=cafe&chapter=street&embed=1', click: () => clicks.push('chapter:street') },
  ];
  const fakeWindow: any = {
    demo: {
      frame: 12,
      chapter: 'garden',
      jump: (i: number) => dispatched.push({ type: `jump:${i}`, code: String(i) }),
    },
    dispatchEvent: (event: { type: string; code?: string }) => {
      dispatched.push({ type: event.type, code: event.code });
      return true;
    },
  };
  const fakeDocument: any = {
    body: { dataset: { ready: 'true' } },
    getElementById: (id: string) => elements[id] || null,
    querySelectorAll: () => links,
  };
  const iframe = {
    contentWindow: fakeWindow,
    contentDocument: fakeDocument,
    ...overrides,
  } as unknown as HTMLIFrameElement;
  return { iframe, clicks, dispatched };
}

describe('World2Code player bridge', () => {
  it('reads state and forwards keys/controls to the vendored player', () => {
    const { iframe, clicks, dispatched } = makeFakeIframe();
    const state = readWorld2CodePlayerState(iframe);
    expect(state?.frame).toBe(12);
    expect(state?.chapter).toBe('garden');

    const handle = createWorld2CodePlayerHandle(iframe);
    expect(handle.ready).toBe(true);
    expect(handle.canTakeOver).toBe(true);

    handle.takeover();
    handle.reset();
    handle.seekFrame(30);
    handle.tap('KeyE');
    handle.keyDown('KeyW');
    handle.keyUp('KeyW');
    expect(handle.setChapter('street')).toBe(true);

    expect(clicks).toContain('drive');
    expect(clicks).toContain('reset');
    expect(clicks).toContain('chapter:street');
    expect(dispatched.some((d) => d.type === 'jump:30')).toBe(true);
    expect(dispatched.filter((d) => d.code === 'KeyE').map((d) => d.type)).toEqual(['keydown', 'keyup']);
    expect(dispatched.some((d) => d.type === 'keydown' && d.code === 'KeyW')).toBe(true);
    expect(dispatched.some((d) => d.type === 'keyup' && d.code === 'KeyW')).toBe(true);
  });

  it('returns null state until the player sets data-ready', () => {
    const { iframe } = makeFakeIframe();
    (iframe.contentDocument as any).body.dataset.ready = '';
    expect(readWorld2CodePlayerState(iframe)).toBeNull();
  });

  it('bridges wukong duel through the nested embed iframe', () => {
    const nestedDispatch = vi.fn();
    const nestedDoc: any = { getElementById: () => null, dispatchEvent: nestedDispatch };
    const nestedWin: any = {
      document: nestedDoc,
      dispatchEvent: vi.fn(),
    };
    const outerDoc: any = {
      body: { dataset: {} },
      getElementById: (id: string) => {
        if (id === 'embed') {
          return {
            hasAttribute: () => false,
            getAttribute: () => 'demos/wukong/world/play.html?shot',
            contentWindow: nestedWin,
          };
        }
        if (id === 'viewer') return { hasAttribute: () => false };
        if (id === 'loading') return { hasAttribute: () => true };
        return null;
      },
      querySelectorAll: () => [],
    };
    const iframe = {
      contentWindow: { dispatchEvent: vi.fn() },
      contentDocument: outerDoc,
    } as unknown as HTMLIFrameElement;
    const handle = createWorld2CodePlayerHandle(iframe);
    expect(handle.canTakeOver).toBe(true);
    expect(handle.getState()).toEqual({ frame: 0, chapter: '', live: false, text: '', guide: '' });
    handle.keyDown('KeyJ');
    handle.keyUp('KeyJ');
    expect(nestedDispatch).toHaveBeenCalledTimes(2);
  });

  it('posts synthetic keys to sandboxed preview windows', () => {
    const postMessage = vi.fn();
    postWorld2CodeKey({ postMessage } as unknown as Window, 'KeyW', true);
    expect(postMessage).toHaveBeenCalledWith({ w2cKey: { code: 'KeyW', down: true, repeat: false } }, '*');
  });

  it('installs a postMessage -> KeyboardEvent bridge in generated/preview documents', async () => {
    const { buildStudioPreviewDocument, injectWorldTouchBridge, WORLD2CODE_STARTER_HTML } = await import(
      '../shared/world2code'
    );
    const doc = buildStudioPreviewDocument(WORLD2CODE_STARTER_HTML);
    expect(doc).toContain('__w2cBridgeInstalled');
    expect(doc).toContain('Content-Security-Policy');
    // Bridge sits inside <body>, after <head>
    expect(doc.indexOf('__w2cBridgeInstalled')).toBeGreaterThan(doc.indexOf('</head>'));
    // Idempotent
    expect(injectWorldTouchBridge(doc).match(/__w2cBridgeInstalled/g)!.length).toBeGreaterThan(1);
    expect(injectWorldTouchBridge(doc)).toBe(doc);
  });
});

describe('World2CodeWorldView', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    vi.stubGlobal('fetch', mockFetch());
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('renders the six-world gallery and opens a world in a fullscreen player sheet', async () => {
    await act(async () => {
      root.render(<World2CodeWorldView lang="es" />);
    });
    const gallery = document.querySelector('[data-testid="world2code-gallery"]');
    expect(gallery).toBeTruthy();
    const cards = gallery!.querySelectorAll('button.w2c-card');
    expect(cards).toHaveLength(6);

    await act(async () => {
      (cards[0] as HTMLButtonElement).click();
    });
    const player = document.body.querySelector('[data-testid="world2code-player"]') as HTMLIFrameElement | null;
    expect(player).toBeTruthy();
    expect(player!.getAttribute('src')).toContain('demo=cafe');
    expect(player!.getAttribute('src')).toContain('embed=1');
    // Chapter selector from the shared metadata
    const chapterButtons = document.body.querySelectorAll('.w2c-chapter-row button');
    expect(chapterButtons.length).toBe(5);
    // Touch controls mount with the joystick for walk worlds
    expect(document.body.querySelector('[data-testid="world2code-touch-controls"]')).toBeTruthy();
    expect(document.body.querySelector('.w2c-joystick')).toBeTruthy();
  });

  it('opens the inspector sheet and loads prompts and code', async () => {
    await act(async () => {
      root.render(<World2CodeWorldView lang="es" />);
    });
    const firstCard = document.querySelector('button.w2c-card') as HTMLButtonElement;
    await act(async () => {
      firstCard.click();
    });
    const inspectBtn = document.body.querySelector('[data-testid="world2code-inspect-open"]') as HTMLButtonElement;
    await act(async () => {
      inspectBtn.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const inspector = document.body.querySelector('[data-testid="world2code-inspector"]');
    expect(inspector).toBeTruthy();
    expect(inspector!.textContent).toContain('job-1');
  });

  it('shows the AI studio login gate for non-owner sessions', async () => {
    await act(async () => {
      root.render(<World2CodeWorldView lang="es" />);
    });
    const studioTab = Array.from(document.querySelectorAll('button[role="tab"]')).find((btn) =>
      btn.textContent?.includes('Estudio IA')
    ) as HTMLButtonElement;
    expect(studioTab).toBeTruthy();
    await act(async () => {
      studioTab.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    const studio = document.querySelector('[data-testid="world2code-studio"]');
    expect(studio).toBeTruthy();
    expect(document.body.querySelector('[data-testid="world2code-login"]')).toBeTruthy();
    expect((document.body.querySelector('[data-testid="world2code-create"]') as HTMLButtonElement).disabled).toBe(true);
    // Studio preview sandbox must never allow same-origin
    const frame = document.body.querySelector('[data-testid="world2code-studio-preview"]') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('srcdoc')).toContain('Content-Security-Policy');
  });
});
