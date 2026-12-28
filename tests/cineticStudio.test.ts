import { stubOfflineAiEnv } from './offlineAiEnv';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFallbackCineticFilm,
  compileCineticHtml,
  parseCineticFilmJson,
  validateCineticHtml,
} from '../shared/cineticStudio';
import { parseAppRoute, buildCanonicalRoute } from '../src/shared/dedicatedRoutes';
import {
  generateCineticProject,
  getCineticProject,
  getCineticStatus,
  resolveCineticExportPath,
  startCineticRenderJob,
  getCineticJob,
  updateCineticProjectHtml,
} from '../server/services/cineticStudio';
import { resolveCineticChrome, resolveCineticFfmpeg } from '../server/services/cineticRenderer';

stubOfflineAiEnv();

describe('Cinetic Studio shared helpers', () => {
  it('builds a fallback film from a brief', () => {
    const film = buildFallbackCineticFilm({
      brief: 'Una mariposa sale de la palabra VIDEO',
      language: 'es',
      durationSec: 12,
      aspect: '16:9',
    });
    expect(film.scenes.length).toBeGreaterThanOrEqual(3);
    expect(film.durationSec).toBe(12);
    expect(film.palette.accent).toMatch(/^#/);
  });

  it('parses fenced JSON director payloads', () => {
    const raw = '```json\n' + JSON.stringify({
      title: 'Video vivo',
      logline: 'La palabra se mueve',
      durationSec: 16,
      aspect: '9:16',
      palette: { bg: '#07080d', ink: '#f4f1ea', accent: '#7c5cff', muted: '#9aa3b5' },
      musicMood: 'epic',
      musicQuery: 'cinematic pulse',
      scenes: [
        { headline: 'VIDEO', subline: 'abre el plano', motion: 'rise' },
        { headline: 'La letra sigue', subline: 'el gesto', motion: 'orbit' },
        { headline: 'Cinetic', subline: 'código editable', motion: 'scale' },
      ],
    }) + '\n```';
    const film = parseCineticFilmJson(raw, { brief: 'lanzamiento cinetic', language: 'es' });
    expect(film.aspect).toBe('9:16');
    expect(film.musicMood).toBe('epic');
    expect(film.scenes).toHaveLength(3);
  });

  it('compiles editable Canvas HTML with the Cinetic contract', () => {
    const html = compileCineticHtml(buildFallbackCineticFilm({ brief: 'Lanzamiento de RiffanTV en movimiento' }));
    expect(html).toContain('window.cinetic');
    expect(html).toContain('draw');
    expect(html).toContain("get('cinetic') === 'render'");
    expect(validateCineticHtml(html)).toBe(html);
  });

  it('rejects animation code that opens the network', () => {
    expect(() =>
      validateCineticHtml(
        '<!DOCTYPE html><html><body><canvas></canvas><script>window.cinetic={draw(){}}; fetch("/secret");</script></body></html>'
      )
    ).toThrow(/red/);
  });

  it('parses and builds /cinetic dedicated routes', () => {
    expect(parseAppRoute('/cinetic')).toEqual({
      kind: 'world',
      world: 'cinetic',
      roomId: undefined,
    });
    expect(buildCanonicalRoute({ kind: 'world', world: 'cinetic' })).toBe('/cinetic');
  });
});

describe('Cinetic Studio jobs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reports runtime status without requiring Gemini', () => {
    const status = getCineticStatus();
    expect(status.geminiRequired).toBe(false);
    expect(status.license).toBe('MIT');
    expect(resolveCineticFfmpeg()).toBeTruthy();
  });

  it('generates a project offline and accepts edited HTML', async () => {
    const project = await generateCineticProject({
      brief: 'Explica por qué un eclipse no ocurre cada mes',
      language: 'es',
      durationSec: 8,
      aspect: '16:9',
    });
    expect(project.provider).toBe('fallback_spec');
    expect(project.html).toContain('window.cinetic');
    const edited = project.html.replace('Cinetic · de la idea al plano', 'La sombra de la Luna');
    const saved = await updateCineticProjectHtml(project.id, edited);
    expect(saved.html).toContain('La sombra de la Luna');
    expect(await getCineticProject(project.id)).toBeTruthy();
  });

  it('keeps export paths inside data/cinetic', () => {
    const full = resolveCineticExportPath('cinetic_cjobabc123.mp4');
    expect(full).toContain('cinetic');
    expect(() => resolveCineticExportPath('../secret.mp4')).toThrow();
  });

  it('renders a short film to MP4', async () => {
    const project = await generateCineticProject({
      brief: 'Un sting corto para RiffanTV con tipografía cinética',
      durationSec: 8,
      aspect: '16:9',
    });
    const job = await startCineticRenderJob(project.id);
    const started = Date.now();
    let current = getCineticJob(job.id);
    while (current && current.status !== 'completed' && current.status !== 'failed' && Date.now() - started < 120_000) {
      await new Promise((r) => setTimeout(r, 500));
      current = getCineticJob(job.id);
    }
    expect(current?.status).toBe('completed');
    expect(current?.outputUrl).toContain('/api/cinetic/jobs/');
    expect(resolveCineticChrome() === null || current?.renderer === 'chrome' || current?.renderer === 'ffmpeg-fallback').toBe(true);
  }, 130_000);
});
