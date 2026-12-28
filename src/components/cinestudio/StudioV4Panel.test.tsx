// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StudioV4Panel } from './StudioV4Panel';
import { useCineStudioV4, type StudioController } from './useCineStudioV4';

vi.mock('../../firebase', () => ({
  auth: { currentUser: { uid: 'demo' }, onAuthStateChanged: () => () => {} },
  buildAuthHeaders: () => ({ Authorization: 'Bearer test' }),
}));

let studio: StudioController;
function App() {
  studio = useCineStudioV4();
  return <StudioV4Panel studio={studio} />;
}
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const fetchMock = vi.fn();
const project = {
  id: 'existing',
  title: 'Demo',
  status: 'running',
  items: [],
  progress: 5,
  message: 'Analizando',
};
const respond = (data: unknown) => fetchMock.mockResolvedValueOnce(Response.json(data));
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock.mockReset());
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps V3 as the only option when the rollout flag is off', async () => {
  respond({ enabled: false });
  await act(async () => root.render(<App />));
  expect(studio.enabled).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('recovers a running job, polls and offers only verified downloads', async () => {
  respond({ enabled: true });
  respond({ projects: [project] });
  respond({
    ...project,
    status: 'incomplete',
    progress: 100,
    items: [
      { id: 'part-1', title: 'A', durationMs: 57400, videoUrl: '/a.mp4' },
      { id: 'part-2', title: 'B', durationMs: 21400, videoUrl: '/b.mp4', error: 'Muy corto' },
    ],
  });
  await act(async () => root.render(<App />));
  expect(studio.running).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  expect(studio.running).toBe(false);
  expect(host.querySelectorAll('video')).toHaveLength(1);
  expect(host.querySelector('a')?.getAttribute('href')).toBe('/a.mp4?download=1');
  expect(host.textContent).toContain('Muy corto');
});

it('guards duplicate taps and cancels through the server', async () => {
  respond({ enabled: true });
  respond({ projects: [] });
  respond({ ...project, status: 'idle' });
  respond(project);
  respond({ ...project, status: 'cancelled' });
  await act(async () => root.render(<App />));
  const run = () =>
    studio.run({
      title: 'Demo',
      preferLang: 'es',
      mediaType: 'movie',
      voiceId: 'es-ES-AlvaroNeural',
      partCount: 3,
      partDurationSec: 55,
      clipCount: 3,
      clipDurationSec: 55,
    });
  await act(async () => {
    await Promise.all([run(), run()]);
  });
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(studio.running).toBe(true);
  await act(async () => {
    await studio.update('cancel');
  });
  expect(studio.project?.status).toBe('cancelled');
  expect(fetchMock.mock.calls[4][0]).toBe('/api/cinestudio/v4/projects/existing/cancel');
});

it('displays real QA metrics, AI engine, script/matches exports, and music mood selector for recaps only', async () => {
  respond({ enabled: true });
  respond({
    projects: [
      {
        ...project,
        status: 'completed',
        progress: 100,
        provider: 'MediaSync',
        llmProvider: 'gemini',
        zipUrl: '/api/cinestudio/v4/projects/existing/zip',
        scriptUrl: '/api/cinestudio/v4/projects/existing/script',
        matchesUrl: '/api/cinestudio/v4/projects/existing/matches',
        items: [
          {
            id: 'part-1',
            title: 'Capítulo 1',
            copy: 'Resumen épico',
            durationMs: 56200,
            videoUrl: '/p1.mp4',
            framing: 'smart',
            musicMood: 'epic_tension',
            quality: { lufs: -14.2, truePeakDb: -1.1, avDriftMs: 12, width: 1080, height: 1920 },
          },
          {
            id: 'clip-1',
            title: 'Escena viral',
            copy: 'Clip original',
            durationMs: 36000,
            videoUrl: '/c1.mp4',
            framing: 'cinema',
            quality: { lufs: -13.9, truePeakDb: -1.3, avDriftMs: 8, width: 1080, height: 1920 },
          },
        ],
      },
    ],
  });
  await act(async () => root.render(<App />));
  // Expand completed project
  const toggleBtn = host.querySelector('button[aria-expanded]');
  expect(toggleBtn).not.toBeNull();
  await act(async () => {
    toggleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(host.textContent).toContain('Gemini');
  expect(host.textContent).toContain('-14.2 LUFS');
  expect(host.textContent).toContain('-1.1 dBTP');
  expect(host.textContent).toContain('12 ms');
  expect(host.textContent).toContain('Tensión épica');
  expect(host.querySelector('a[href="/api/cinestudio/v4/projects/existing/script"]')).not.toBeNull();
  expect(host.querySelector('a[href="/api/cinestudio/v4/projects/existing/matches"]')).not.toBeNull();
  // Only part-1 has the musicMood select; clip-1 does not
  expect(host.querySelectorAll('select[name="musicMood"]')).toHaveLength(1);
});
