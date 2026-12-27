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
      clipDurationSec: 35,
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
