import { describe, expect, it } from 'vitest';
import { buildTokenLabStudioPrompt } from '../shared/cineStudioTokenLabPrompt';
import {
  buildCineStudioV3MinimalExample,
  formatSecToTimestamp,
  isCineStudioV3ViralIssue,
  validateCineStudioV3Script,
  type CineStudioV3ClipSegment,
  type CineStudioV3NarratorSegment,
  type CineStudioV3Script,
} from '../shared/cineStudioV3';
import { parseExternalRecapScriptJson } from '../shared/studioChatPrompt';
import { TOKEN_LAB_PROMPT_LIMIT } from '../server/services/cineStudioTokenLab';

const options = {
  title: 'Hope',
  year: 2026,
  lang: 'ES' as const,
  partCount: 3,
  viralClipCount: 3,
  viralClipDurationSec: 55,
  targetPartDurationSec: 55,
  exportProfile: 'viral_growth_55s' as const,
  spoilerFree: true,
  captionPreset: 'viral_karaoke' as const,
  hideMovieTitleInSeo: false,
};

function maxSubtitles(): string {
  return Array.from({ length: 100 }, (_, i) => {
    const start = formatSecToTimestamp(3600 + i * 30).replace('.', ',');
    const end = formatSecToTimestamp(3603 + i * 30).replace('.', ',');
    return (i + 1) + '\n' + start + ' --> ' + end + '\n' + 'a'.repeat(150);
  }).join('\n\n');
}

function compliantScript(): CineStudioV3Script {
  const base = buildCineStudioV3MinimalExample({
    title: 'Prueba',
    lang: 'ES',
    includeHookB: false,
    includeViralClips: false,
    captionPreset: 'viral_karaoke',
  });
  let cursor = 10;
  const interval = (duration: number) => {
    const start = formatSecToTimestamp(cursor);
    cursor += duration;
    const result = { start, end: formatSecToTimestamp(cursor) };
    cursor += 1;
    return result;
  };
  const narrator = (id: string, durations: number[]): CineStudioV3NarratorSegment => ({
    id,
    type: 'narrator',
    text: 'Ella abre la puerta, pero alguien ya la esperaba.',
    visuals: durations.map((d) => interval(d)),
  });
  const clip = (id: string, dialogue: string): CineStudioV3ClipSegment => ({
    id,
    type: 'clip',
    ...interval(4),
    dialogue,
  });

  base.parts = [1, 2].map((part) => ({
    part,
    hookTitle: 'Alguien esperaba tras la puerta',
    segments: [
      narrator('p' + part + '_s1', [1.7, 2.2]),
      clip('p' + part + '_s2', 'No deberías haber vuelto.'),
      narrator('p' + part + '_s3', [2]),
      clip('p' + part + '_s4', 'Ya es demasiado tarde.'),
      narrator('p' + part + '_s5', [1.8]),
    ],
    cliffhanger: 'La voz del otro lado era la suya.',
  }));
  return base;
}

function viralCodes(script: CineStudioV3Script): string[] {
  return validateCineStudioV3Script(script).issues.filter(isCineStudioV3ViralIssue).map((i) => i.code);
}

describe('Token Lab viral prompt', () => {
  it('uses consistent hook, shot, dialogue and cliffhanger rules', () => {
    const prompt = buildTokenLabStudioPrompt(options, '');
    expect(prompt).toContain('Primer visual de cada parte <= 1.7 s');
    expect(prompt).toContain('1) HOOK 0–1.7 s');
    expect(prompt).toContain('Cada plano en visuals[] <= 2.2 s');
    expect(prompt).toContain('planos de 1.2–2.2 s (máximo 2.2 s por plano)');
    expect(prompt).not.toContain('1.5–3 s');
    expect(prompt).not.toContain('3.5 s');
    expect(prompt).toContain('ni más de 2 segmentos "narrator" consecutivos');
    expect(prompt).not.toContain('ni más de 3 segmentos "narrator" consecutivos');

    const line = prompt.split('\n').find((l) => l.startsWith('Ejemplo de estructura V3: '));
    expect(line).toBeDefined();
    const example = JSON.parse(line!.slice('Ejemplo de estructura V3: '.length));
    const segments = example.parts[0].segments;
    expect(segments.map((s: { id: string; type: string }) => [s.id, s.type])).toEqual([
      ['p1_s1', 'narrator'],
      ['p1_s2', 'clip'],
      ['p1_s3', 'narrator'],
      ['p1_s4', 'clip'],
      ['p1_s5', 'narrator'],
    ]);
    for (const segment of segments) {
      expect(Object.keys(segment).sort()).toEqual(
        segment.type === 'clip' ? ['dialogue', 'end', 'id', 'start', 'type'] : ['id', 'text', 'type', 'visuals']
      );
    }

    const checklist = prompt.split('\n').find((l) => l.startsWith('AUTOCONTROL'))!;
    expect(checklist).toContain('primer plano <= 1.7 s');
    expect(checklist).toContain('todos los planos de visuals[] <= 2.2 s');
    expect(checklist).toContain('el campo "cliffhanger" no vacío');
  });

  it('keeps a comfortable margin below the limit with the maximum subtitle sample', () => {
    const prompt = buildTokenLabStudioPrompt(options, maxSubtitles());
    const sample = prompt.split('Muestra de subtítulos con tiempos, ordenada cronológicamente:\n')[1];
    expect(sample.split('\n')).toHaveLength(35);
    expect(sample.length).toBe(35 * (29 + 1 + 95) + 34);
    expect(prompt.length).toBeLessThanOrEqual(TOKEN_LAB_PROMPT_LIMIT - 1000);
  });
});

describe('V3 viral validation warnings', () => {
  it('accepts exact boundary durations and compliant parts without viral warnings', () => {
    const script = compliantScript();
    const result = validateCineStudioV3Script(script);
    expect(result.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(result.valid).toBe(true);
    expect(viralCodes(script)).toEqual([]);
    const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
    expect(parsed.v3Issues!.filter(isCineStudioV3ViralIssue)).toEqual([]);
  });

  it('warns about a long hook without blocking the import', () => {
    const script = compliantScript();
    const first = script.parts[0].segments[0] as CineStudioV3NarratorSegment;
    first.visuals[0].end = formatSecToTimestamp(11.8);
    const result = validateCineStudioV3Script(script);
    expect(result.valid).toBe(true);
    expect(result.issues.filter(isCineStudioV3ViralIssue)).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'VIRAL_HOOK_TOO_LONG', part: 1, segmentId: 'p1_s1' }),
    ]);
  });

  it('warns about narrator shots longer than 2.2 s, but not about original dialogue clips', () => {
    const script = compliantScript();
    const middle = script.parts[1].segments[2] as CineStudioV3NarratorSegment;
    middle.visuals[0].end = formatSecToTimestamp(
      Number(middle.visuals[0].start.slice(6)) +
        Number(middle.visuals[0].start.slice(3, 5)) * 60 +
        2.5
    );
    expect(validateCineStudioV3Script(script).issues.filter(isCineStudioV3ViralIssue)).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'VIRAL_SHOT_TOO_LONG', part: 2, segmentId: 'p2_s3' }),
    ]);
  });

  it('warns when a part has fewer than two original dialogue clips', () => {
    const script = compliantScript();
    (script.parts[0].segments[1] as CineStudioV3ClipSegment).dialogue = '   ';
    script.parts[1].segments = script.parts[1].segments.filter((s) => s.type !== 'clip');
    const issues = validateCineStudioV3Script(script).issues.filter(isCineStudioV3ViralIssue);
    expect(issues.map((i) => [i.code, i.part, i.severity])).toEqual([
      ['VIRAL_INSUFFICIENT_DIALOGUE_CLIPS', 1, 'warning'],
      ['VIRAL_INSUFFICIENT_DIALOGUE_CLIPS', 2, 'warning'],
    ]);
  });

  it('warns about missing or blank cliffhangers, including the final part', () => {
    const script = compliantScript();
    delete script.parts[0].cliffhanger;
    script.parts[1].cliffhanger = '   ';
    const result = validateCineStudioV3Script(script);
    expect(result.valid).toBe(true);
    expect(result.issues.filter(isCineStudioV3ViralIssue).map((i) => [i.code, i.part])).toEqual([
      ['VIRAL_MISSING_CLIFFHANGER', 1],
      ['VIRAL_MISSING_CLIFFHANGER', 2],
    ]);
  });

  it('exposes every viral warning to the importer while keeping the script importable', () => {
    const script = compliantScript();
    const first = script.parts[0].segments[0] as CineStudioV3NarratorSegment;
    first.visuals[0].end = formatSecToTimestamp(13);
    script.parts[0].segments.splice(3, 1);
    script.parts[0].cliffhanger = '';

    const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
    const issues = parsed.v3Issues!.filter(isCineStudioV3ViralIssue);
    expect(issues.map((i) => i.code).sort()).toEqual([
      'VIRAL_HOOK_TOO_LONG',
      'VIRAL_INSUFFICIENT_DIALOGUE_CLIPS',
      'VIRAL_MISSING_CLIFFHANGER',
      'VIRAL_SHOT_TOO_LONG',
    ]);
    for (const issue of issues) expect(parsed.warnings).toContain(issue.message);
    expect(parsed.parts).toHaveLength(2);
  });

  it('does not require recap rules for standalone viral clips', () => {
    const script = compliantScript();
    script.parts = [];
    script.viralClips = [
      {
        id: 'v1',
        rank: 1,
        title: 'Escena',
        hookTitle: 'Gancho',
        cuts: [{ start: '00:01:00.000', end: '00:01:25.000' }],
      },
    ];
    expect(viralCodes(script)).toEqual([]);
  });

  it('applies current caption and SEO defaults while preserving explicit choices', () => {
    const script = compliantScript();
    script.captions = { style: 'viral_karaoke' };
    delete script.export!.hideMovieTitleInSeo;
    const parsed = parseExternalRecapScriptJson(JSON.stringify(script));
    expect(parsed.hideMovieTitleInSeo).toBe(false);
    expect(parsed.captionsConfig?.fontSize).toBe(58);
    expect(parsed.captionsConfig?.strokeWidth).toBe(5.5);
    expect(parsed.optimizedScriptV3?.captions?.fontSize).toBe(58);

    script.captions = { style: 'viral_karaoke', fontSize: 44, strokeWidth: 3 };
    script.export!.hideMovieTitleInSeo = true;
    const custom = parseExternalRecapScriptJson(JSON.stringify(script));
    expect(custom.hideMovieTitleInSeo).toBe(true);
    expect(custom.captionsConfig?.fontSize).toBe(44);
    expect(custom.captionsConfig?.strokeWidth).toBe(3);
  });
});
