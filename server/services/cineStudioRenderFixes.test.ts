import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  buildAssSubtitleDocument,
  buildFramingVideoFilter,
  buildSceneAudioFilterGraph,
  chunkWordsForDynamicCaptions,
  getSecondaryNeuralVoice,
} from './cineStudioEngine.js';
import { buildLightweightScriptPackZip } from './cineStudioLightweightService.js';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  validateCineStudioV3Script,
} from '../../shared/cineStudioV3.js';

describe('CineStudio Pro audio, voice, subtitle, framing, interleaving & addictive recap upgrades', () => {
  it('keeps Castilian Spanish secondary voice strictly in es-ES instead of en-US Multilingual', () => {
    const secondaryEs = getSecondaryNeuralVoice('es-ES-AlvaroNeural', 'ES');
    expect(secondaryEs.startsWith('es-ES-')).toBe(true);
    expect(secondaryEs).not.toContain('en-US');

    const secondaryLat = getSecondaryNeuralVoice('es-MX-JorgeNeural', 'LAT');
    expect(secondaryLat.startsWith('es-')).toBe(true);
  });

  it('pads [orig] before sidechaincompress/amix and uses duration=longest so narrator is never cut mid-word', () => {
    const graph = buildSceneAudioFilterGraph({
      useSrcAudio: true,
      hasNarAudio: true,
      duckingEnabled: true,
      isInterleavedScene: true,
      isPureOriginalMode: false,
      aPrep: 'asetpts=PTS-STARTPTS',
      atempoChain: '',
      origVol: 0.16,
      narPresenceChain: 'highpass=f=85,aresample=48000,aformat=channel_layouts=stereo,volume=1.22',
      duckAttackMs: 25,
      duckReleaseMs: 280,
      finalTargetDur: 5.4,
    });

    expect(graph).toContain('apad=whole_dur=5.400,atrim=0:5.400,asetpts=PTS-STARTPTS[orig]');
    expect(graph).toContain('amix=inputs=2:duration=longest:dropout_transition=2:normalize=0');
    expect(graph).not.toContain('duration=first');
    expect(graph).toContain('volume=0.120');
    expect(graph).toContain('afade=t=out:st=5.300:d=0.09');
  });

  it('boosts dialogue clarity on pure original movie clip blocks without narrator overlap', () => {
    const graph = buildSceneAudioFilterGraph({
      useSrcAudio: true,
      hasNarAudio: false,
      duckingEnabled: true,
      isInterleavedScene: false,
      isPureOriginalMode: true,
      aPrep: 'asetpts=PTS-STARTPTS',
      atempoChain: '',
      origVol: 1.0,
      narPresenceChain: '',
      duckAttackMs: 25,
      duckReleaseMs: 280,
      finalTargetDur: 4.5,
    });

    expect(graph).toContain('highpass=f=75,equalizer=f=2800');
    expect(graph).toContain('acompressor=threshold=-18dB:ratio=3.2:attack=12:release=200:makeup=2.2dB');
    expect(graph).toContain('volume=1.00');
    expect(graph).toContain('apad=whole_dur=4.500,atrim=0:4.500,asetpts=PTS-STARTPTS[aout]');
    expect(graph).not.toContain('[1:a]');
  });

  it('wraps long Spanish karaoke subtitles inside 720px width and sets WrapStyle: 0', () => {
    const words = [
      { text: 'Decide', startSec: 0.0, endSec: 0.45 },
      { text: 'enfrentarse', startSec: 0.45, endSec: 1.05 },
      { text: 'nuevamente', startSec: 1.05, endSec: 1.65 },
    ];
    const cues = chunkWordsForDynamicCaptions(words, 0, 3, 28);
    expect(cues.length).toBeGreaterThanOrEqual(2);

    const ass = buildAssSubtitleDocument({
      cues: [{ startSec: 0, endSec: 1.7, text: 'Decide enfrentarse nuevamente', words }],
      preset: 'viral_karaoke',
      width: 720,
      height: 1280,
      captionsConfig: {
        fontSize: 50,
        maxWordsPerBlock: 4,
        maxLines: 2,
      },
    });

    expect(ass).toContain('WrapStyle: 0');
    expect(ass).not.toContain('WrapStyle: 2');
    const dialogueLine = ass.split('\n').find((l) => l.startsWith('Dialogue:')) || '';
    expect(dialogueLine).toContain('\\N');
  });

  it('does not inject artificial #05060A black pad bars in cinematic_hybrid with camera motion', () => {
    const vf = buildFramingVideoFilter({
      aspectRatio: '9:16',
      reframeMode: 'cinematic_hybrid',
      targetW: 720,
      targetH: 1280,
      vPrep: 'setpts=PTS-STARTPTS',
      pan: 0.5,
      dynamicZoom: false,
      camera: 'slow_zoom_in',
      durationSec: 5,
      applyCamera: true,
      fastCamera: true,
    });

    expect(vf).toContain('[bgblur][fgsc]overlay=(W-w)/2:(H-h)/2');
    expect(vf).toContain('force_original_aspect_ratio=decrease');
    expect(vf).toContain('boxblur=6:1');
    expect(vf).not.toContain('color=#05060A');
  });

  it('mandates addictive storytelling, cold-open teaser montage, and 70/30 interleaving in V3 prompt and QA', () => {
    const promptEs = buildCineStudioV3MasterPrompt({
      title: 'La Odisea',
      year: '2026',
      partCount: 3,
      lang: 'ES',
      durationMs: 6540000,
    });
    expect(promptEs).toContain('80% narración / 20% clips explosivos');
    expect(promptEs).toContain('viralClips[]');
    expect(promptEs).toContain('alternateHook');
    expect(promptEs).toContain('dialoguePeaks');
    expect(promptEs).toContain('2–4 por parte');
    expect(promptEs).not.toContain('revealComment');
    const hiddenTitlePrompt = buildCineStudioV3MasterPrompt({
      title: 'La Odisea',
      year: '2026',
      partCount: 3,
      lang: 'ES',
      durationMs: 6540000,
      hideMovieTitleInSeo: true,
    });
    expect(hiddenTitlePrompt).toContain('revealComment');

    const example = buildCineStudioV3MinimalExample({ title: 'La Odisea', lang: 'ES' });
    expect(example.retention?.targetNarrationRatio).toBe(0.8);
    expect(example.parts[0].segments[0].type).toBe('narrator');
    expect(example.parts[0].segments.some((s) => s.type === 'clip')).toBe(true);

    const classicExample = buildCineStudioV3MinimalExample({
      title: 'La Odisea',
      lang: 'ES',
      exportProfile: 'classic',
    });
    expect(classicExample.retention?.targetNarrationRatio).toBe(0.7);

    const narratorOnlyScript = {
      ...example,
      parts: example.parts.map((p) => ({
        ...p,
        segments: p.segments.filter((s) => s.type === 'narrator'),
      })),
    };
    const qa = validateCineStudioV3Script(narratorOnlyScript, { sourceDurationSec: 5400 });
    expect(qa.issues.some((i) => i.code === 'MISSING_ORIGINAL_DIALOGUE_CLIPS')).toBe(true);
  });

  it('allows a 2-beat cold-open hook and flags monotonous 5+ narrator runs and missing narrativeThread', () => {
    const base = buildCineStudioV3MinimalExample({ title: 'Demo', lang: 'ES', durationMs: 600_000 });
    const twoBeatOpen = {
      ...base,
      narrativeThread: {
        centralQuestion: '¿Podrá escapar antes del amanecer?',
        tone: 'tenso y vertiginoso',
        hookStyle: 'cold_open_montage' as const,
        keyScenesMap: [{ label: 'Traición inicial', timestamp: '00:02:10.000' }],
      },
      parts: [
        {
          ...base.parts[0],
          segments: [
            {
              id: 'p1_s1',
              type: 'narrator' as const,
              isFlashforward: true,
              text: 'Todo empezó cuando decidió no mirar atrás.',
              visuals: [
                { start: '00:05:10.000', end: '00:05:12.000', isFlashforward: true, verification: { status: 'research_inferred' as const, referenceIds: [] } },
                { start: '00:08:20.000', end: '00:08:22.200', isFlashforward: true, verification: { status: 'research_inferred' as const, referenceIds: [] } },
              ],
            },
            {
              id: 'p1_s2',
              type: 'clip' as const,
              start: '00:09:10.000',
              end: '00:09:12.500',
              isFlashforward: true,
              audioMode: 'original' as const,
              dialogue: 'No hay vuelta atrás.',
              verification: { status: 'srt_inferred' as const, referenceIds: [] },
            },
            ...[1, 2, 3, 4, 5].map((n) => ({
              id: `p1_n${n}`,
              type: 'narrator' as const,
              text: `Escena ${n} avanza el conflicto.`,
              visuals: [
                {
                  start: `00:0${n}:00.000`,
                  end: `00:0${n}:04.000`,
                  verification: { status: 'research_inferred' as const, referenceIds: [] },
                },
              ],
            })),
            {
              id: 'p1_c1',
              type: 'clip' as const,
              start: '00:06:00.000',
              end: '00:06:04.000',
              audioMode: 'original' as const,
              dialogue: 'Escucha esto.',
              verification: { status: 'srt_inferred' as const, referenceIds: [] },
            },
          ],
        },
        {
          part: 2,
          hookTitle: 'La trampa',
          threadBridge: 'Justo después de aquella traición...',
          segments: [
            {
              id: 'p2_c1',
              type: 'clip' as const,
              start: '00:07:00.000',
              end: '00:07:04.000',
              audioMode: 'original' as const,
              dialogue: 'Ya es tarde.',
              verification: { status: 'srt_inferred' as const, referenceIds: [] },
            },
          ],
        },
      ],
    };

    const res = validateCineStudioV3Script(twoBeatOpen, { sourceDurationSec: 600 });
    expect(res.issues.some((i) => i.code === 'FLASHFORWARD_NOT_AT_START')).toBe(false);
    expect(res.issues.some((i) => i.code === 'MONOTONOUS_NARRATOR_RUN')).toBe(true);
    expect(res.issues.some((i) => i.code === 'MISSING_NARRATIVE_THREAD')).toBe(false);
    expect(res.valid).toBe(true);
    expect(res.script?.narrativeThread?.centralQuestion).toBe('¿Podrá escapar antes del amanecer?');
    expect(res.script?.parts[1]?.threadBridge).toBe('Justo después de aquella traición...');
  });

  it('embeds deterministic subtitleTimelineSummary inside lightweight pack movie_metadata.json', async () => {
    const srt = Array.from({ length: 16 }, (_, idx) => {
      const startSec = idx * 30;
      const endSec = startSec + 4;
      const fmt = (s: number) => {
        const hh = String(Math.floor(s / 3600)).padStart(2, '0');
        const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
        const ss = String(s % 60).padStart(2, '0');
        return `${hh}:${mm}:${ss},000`;
      };
      return `${idx + 1}\n${fmt(startSec)} --> ${fmt(endSec)}\nEscena clave número ${idx + 1} con tensión real.\n`;
    }).join('\n');

    const pack = await buildLightweightScriptPackZip({
      title: 'La Odisea',
      year: '2026',
      lang: 'ES',
      partCount: 3,
      durationMs: 480_000,
      srtText: srt,
    });
    const zip = await JSZip.loadAsync(pack.zipBuffer);
    const metaRaw = await zip.file('movie_metadata.json')?.async('string');
    expect(metaRaw).toBeTruthy();
    const meta = JSON.parse(metaRaw || '{}') as {
      subtitleTimelineSummary?: Array<{ intensity: string; sampleLines: string[] }>;
      exportDefaults?: { targetNarrationRatio?: number; hookStyle?: string };
    };
    expect(Array.isArray(meta.subtitleTimelineSummary)).toBe(true);
    expect((meta.subtitleTimelineSummary || []).length).toBeGreaterThanOrEqual(4);
    expect(meta.subtitleTimelineSummary?.[0]?.sampleLines.length).toBeGreaterThan(0);
    expect(meta.exportDefaults?.targetNarrationRatio).toBe(0.8);
    expect(meta.exportDefaults?.hookStyle).toBe('cold_open_montage');
  });

  it('includes strict chronology, clip sentence rules, sourceVideoUrl, and segment IDs on CHRONOLOGY_VIOLATION', async () => {
    const testUrl = 'https://cdn.example.com/movies/odyssey/master.m3u8';
    const promptEs = buildCineStudioV3MasterPrompt({
      title: 'La Odisea',
      year: '2026',
      partCount: 3,
      lang: 'ES',
      durationMs: 6540000,
      sourceVideoUrl: testUrl,
    });
    expect(promptEs).toContain(testUrl);
    expect(promptEs).toContain('CRONOLOGÍA MONÓTONA ESTRICTA');
    expect(promptEs).toContain('ENCUADRE CINEMATOGRÁFICO');
    expect(promptEs).toContain('frases completas del SRT');
    expect(promptEs).toContain('blurred_background');

    const promptEn = buildCineStudioV3MasterPrompt({
      title: 'The Odyssey',
      year: '2026',
      partCount: 3,
      lang: 'EN',
      durationMs: 6540000,
      sourceVideoUrl: testUrl,
    });
    expect(promptEn).toContain(testUrl);
    expect(promptEn).toContain('CINEMATIC FRAMING');
    expect(promptEn).toContain('blurred_background');

    const pack = await buildLightweightScriptPackZip({
      title: 'La Odisea',
      year: '2026',
      lang: 'ES',
      partCount: 3,
      durationMs: 600_000,
      sourceVideoUrl: testUrl,
    });
    const zip = await JSZip.loadAsync(pack.zipBuffer);
    const metaRaw = await zip.file('movie_metadata.json')?.async('string');
    const promptRaw = await zip.file('PROMPT_MAESTRO.md')?.async('string');
    expect(JSON.parse(metaRaw || '{}').sourceVideoUrl).toBe(testUrl);
    expect(promptRaw).toContain(testUrl);

    const base = buildCineStudioV3MinimalExample({ title: 'La Odisea', lang: 'ES', durationMs: 600_000 });
    const badChrono = {
      ...base,
      parts: [
        {
          ...base.parts[0],
          segments: [
            {
              id: 'p1_s1',
              type: 'narrator' as const,
              text: 'Primera escena.',
              visuals: [
                {
                  start: '00:05:00.000',
                  end: '00:05:04.000',
                  verification: { status: 'research_inferred' as const, referenceIds: [] },
                },
              ],
            },
            {
              id: 'p1_s2',
              type: 'clip' as const,
              start: '00:03:10.000',
              end: '00:03:14.000',
              audioMode: 'original' as const,
              dialogue: 'Retroceso ilegal.',
              verification: { status: 'srt_inferred' as const, referenceIds: [] },
            },
          ],
        },
      ],
    };
    const qa = validateCineStudioV3Script(badChrono, { sourceDurationSec: 600 });
    const chronoErr = qa.issues.find((i) => i.code === 'CHRONOLOGY_VIOLATION');
    expect(chronoErr).toBeDefined();
    expect(chronoErr?.message).toContain('p1_s2');
    expect(chronoErr?.message).toContain('p1_s1');
  });
});
