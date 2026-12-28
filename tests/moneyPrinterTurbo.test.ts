import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  buildAspectScaleCropFilter,
  buildFallbackMoneyPrinterScript,
  buildMoneyPrinterAssSubtitles,
  frameSizeForAspect,
  parseMoneyPrinterScriptJson,
  planClipSegments,
} from '../shared/moneyPrinterTurbo';
import {
  createMoneyPrinterJob,
  deleteMoneyPrinterJob,
  generateMoneyPrinterScript,
  getMoneyPrinterJob,
  patchMoneyPrinterJob,
  resolveMoneyPrinterExportPath,
  searchPexelsVideoUrl,
} from '../server/services/moneyPrinterTurbo';

const VALID_SCRIPT = {
  topic: 'Morning focus',
  title: 'Win the first hour',
  script:
    'Stop waiting for motivation. If morning focus keeps failing you, the problem is not discipline. You start too big and quit too early. Shrink the action until it feels silly. Do it before you open another tab. Repeat tomorrow at the same time. Momentum comes from boring consistency. Save this and try the smaller version once today.',
  searchTerms: ['sunrise city', 'focused workspace', 'time lapse clouds', 'walking street'],
  hashtags: ['shorts', 'habits'],
};

describe('MoneyPrinter Turbo shared helpers', () => {
  it('parses fenced JSON script payloads', () => {
    const raw = '```json\n' + JSON.stringify(VALID_SCRIPT) + '\n```';
    const parsed = parseMoneyPrinterScriptJson(raw, { language: 'en' });
    expect(parsed.searchTerms.length).toBeGreaterThanOrEqual(4);
    expect(parsed.script.split(/\s+/).length).toBeGreaterThanOrEqual(12);
  });

  it('builds aspect-aware scale/crop filters', () => {
    expect(buildAspectScaleCropFilter(frameSizeForAspect('9:16'))).toContain('1080:1920');
    expect(buildAspectScaleCropFilter(frameSizeForAspect('16:9'))).toContain('1920:1080');
    expect(buildAspectScaleCropFilter(frameSizeForAspect('1:1'))).toContain('1080:1080');
  });

  it('plans clip segments from audio duration and pace', () => {
    const plan = planClipSegments({ totalDurationSec: 30, clipPaceSec: 4 });
    expect(plan.clipCount).toBeGreaterThanOrEqual(4);
    expect(plan.clipDurationSec).toBeGreaterThan(3);
  });

  it('renders ASS subtitles with play resolution and style', () => {
    const ass = buildMoneyPrinterAssSubtitles({
      frame: frameSizeForAspect('9:16'),
      style: {
        position: 'bottom',
        fontSize: 68,
        primaryColor: '#FFFFFF',
        outlineColor: '#000000',
        box: true,
      },
      cues: [{ startSec: 0.1, endSec: 1.4, text: 'HELLO\\NWORLD' }],
    });
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('PlayResY: 1920');
    expect(ass).toContain('Dialogue:');
    expect(ass).toContain('HELLO');
  });

  it('provides offline fallback script when LLM unavailable', () => {
    const script = buildFallbackMoneyPrinterScript({ topic: 'Test topic', language: 'es' });
    expect(script.searchTerms.length).toBeGreaterThanOrEqual(3);
    expect(script.script.length).toBeGreaterThan(40);
  });
});

describe('MoneyPrinter Turbo job lifecycle', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates, patches and deletes jobs in memory', async () => {
    const job = createMoneyPrinterJob({ stage: 'Queued' });
    expect(job.id).toMatch(/^mpt_/);
    patchMoneyPrinterJob(job.id, { progress: 40, stage: 'Voice' }, 'log line');
    expect(getMoneyPrinterJob(job.id)?.progress).toBe(40);
    await deleteMoneyPrinterJob(job.id);
    expect(getMoneyPrinterJob(job.id)).toBeNull();
  });

  it('resolves safe export paths under data/moneyprinter', () => {
    const full = resolveMoneyPrinterExportPath('mpt_001.mp4');
    expect(full).toContain('moneyprinter');
    expect(full.endsWith('mpt_001.mp4')).toBe(true);
    expect(() => resolveMoneyPrinterExportPath('../evil.mp4')).toThrow();
  });

  it('uses fallback script provider when no free cascade keys exist', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', '');
    const result = await generateMoneyPrinterScript({ topic: 'Hábitos matutinos', language: 'es' });
    expect(result.provider).toBe('fallback_script');
    expect(result.script.searchTerms.length).toBeGreaterThanOrEqual(3);
  });

  it('does not call Pexels without API key', async () => {
    vi.stubEnv('PEXELS_API_KEY', '');
    await expect(searchPexelsVideoUrl('city')).resolves.toBeNull();
  });
});