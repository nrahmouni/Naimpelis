import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  buildCineStudioV3MasterPrompt,
  buildCineStudioV3MinimalExample,
  validateCineStudioV3Script,
} from '../shared/cineStudioV3';
import { resolveScreenplayContextMode } from '../shared/screenplayTypes';
import {
  buildLightweightScriptPackMarkdown,
  buildLightweightScriptPackZip,
} from '../server/services/cineStudioLightweightService';
import {
  resolveConsistentFramingMode,
  snapClipWindowToSrtCues,
} from '../server/services/cineStudioEngine';
import {
  alignScreenplayWithSrt,
  buildSceneContextArtifacts,
  jaccardSimilarity,
  levenshteinSimilarity,
} from '../server/services/screenplay/screenplayAligner';
import {
  classifyAndScoreScreenplay,
  computeContentHash,
  detectScreenplayFormat,
  extractScreenplayTextFromBuffer,
  extractTextFromFdx,
  extractTextFromFountain,
  extractTextFromHtml,
  parseScreenplayStructure,
} from '../server/services/screenplay/screenplayParser';
import {
  buildScreenplayMovieKey,
  processScreenplayBuffer,
  searchScreenplays,
} from '../server/services/screenplay/screenplayService';

// Realistic synthetic In Time (2011) screenplay snippet for deterministic offline unit tests
function buildInTimeScreenplaySample(): string {
  const scenes = [
    `INT. WILL SALAS APARTMENT - DAY

A bare room in Dayton. A fluorescent green digital clock glows on the forearm of WILL SALAS (28). It reads 23:41:09. He wakes sharply and checks his arm before glancing across the hall.

WILL
I don't have time. I don't have time to worry about how it happened. It is what it is. We're genetically engineered to stop aging at 25.

Rachel enters holding a worn tin box. Her eyes are tired, her hands trembling.

RACHEL
Happy birthday, Will. Twenty-eight years old and still running on fumes.

WILL
Mom, keep your hours. I'm taking the double shift at the factory.`,

    `EXT. DAYTON FACTORY - DAY

Lines of exhausted workers scan their wrists at steel gates. Security sirens pulse briefly as a worker collapses short of minutes.

WILL
(whispering)
Every minute they raise the price, another block runs dry.

Silence falls over the crowd as the foreman locks the turnstile.`,

    `INT. DAYTON BAR - NIGHT

Low neon light bounces off wet glasses. HENRY HAMILTON (105, looking 25) sits calmly at the far booth with more than a century glowing bright green on his arm.

HENRY
You want to know why I'm drinking here? Because for a few to be immortal, many must die.

WILL
You're flashing a hundred years in a twenty-four-hour zone. Are you trying to get killed?

FORTIS and his Minutemen kick open the door. Will pulls Henry out through the back alley.`,

    `EXT. DAYTON BRIDGE - DAWN

Will wakes on the floor of the abandoned factory next to an open window. His arm glows wildly: 116 YEARS. He sees Henry walking slowly toward the steel ledge over the river.

WILL
Henry! Stop! Wait!

Henry looks back peacefully and leans off the ledge into the grey mist below.`,

    `INT. NEW GREENWICH HOTEL - NIGHT

Crystal chandeliers tower above sleek marble. Will adjusts a tailored tuxedo and watches the elite dine calmly while seconds tick away without panic.

PHILIPPE WEIS
How much time do you have on that arm, Mr. Salas?

WILL
Enough to notice you never run anywhere.`,

    `INT. WEIS MANSION POKER ROOM - NIGHT

High stakes chips click across green felt. SYLVIA WEIS (27) stares across the table at Will, fascinated by his reckless calm.

SYLVIA
You're betting a thousand years on a pair of deuces?

WILL
If I have everything, I don't have to fear losing anything.`,

    `INT. TIMEKEEPER HEADQUARTERS - DAY

Fluorescent monitors track every glowing clock in the city. RAYMOND LEON (60s) studies Will's security photo on a glass display.

LEON
He didn't steal a century. A man gave it to him. Nobody crosses into New Greenwich by accident.`,

    `EXT. TIME ZONE BORDER - DAY

Concrete tollbooths slice the highway. A rusted bus rattles up to the crossing. The fare screen flips from one month to two months.

RACHEL
(panicked)
Will! The bus fare went up! I don't have enough to get home!

Will sprints down the asphalt, arm outstretched, tears burning in his eyes. Rachel runs toward him, her green clock flashing 00:00:04. She collapses just steps away.`,

    `EXT. WEIS BANK VAULT - DAY

Will and Sylvia burst through the reinforced glass doors holding twin steel cases filled with glowing time capsules.

SYLVIA
We just stole a million years.

WILL
No. We're returning what they stole from Dayton.`,

    `EXT. DAYTON STREETS - SUNSET

Hundreds of people line the cracked pavement as Will hands glowing time capsules directly into outstretched wrists.

WILL
Nobody should be immortal if even one person has to die for it.`,

    `INT. ABANDONED WAREHOUSE - NIGHT

A deleted rehearsal confrontation that never appeared in the final theatrical cut.

EXTRA GUARD
Leave the ledger behind and run before dawn.

WILL
I won't leave anyone in the dark.`,

    `EXT. HIGHWAY - NIGHT

Leon's matte-black cruiser roars past Will and Sylvia in a relentless pursuit along the glowing highway dividers.

LEON
Pull over now, Salas! You're disrupting the balance!`,
  ];

  return [
    'IN TIME',
    'Written by Andrew Niccol',
    'Final Shooting Script — 2011',
    '',
    ...scenes,
  ].join('\n\n');
}

function buildInTimeSrtSample(): string {
  return [
    '1',
    '00:00:40,000 --> 00:00:44,800',
    "I don't have time. I don't have time to worry about how it happened.",
    '',
    '2',
    '00:00:45,100 --> 00:00:49,200',
    "It is what it is. We're genetically engineered to stop aging at 25.",
    '',
    '3',
    '00:01:02,000 --> 00:01:05,800',
    'Happy birthday, Will. Twenty-eight years old and still running on fumes.',
    '',
    '4',
    '00:03:10,000 --> 00:03:14,500',
    'Every minute they raise the price, another block runs dry.',
    '',
    '5',
    '00:09:15,000 --> 00:09:20,400',
    'Because for a few to be immortal, many must die.',
    '',
    '6',
    '00:09:21,000 --> 00:09:25,000',
    "You're flashing a hundred years in a twenty-four-hour zone.",
    '',
    '7',
    '00:14:00,000 --> 00:14:02,800',
    'Henry! Stop! Wait!',
    '',
    '8',
    '00:24:10,000 --> 00:24:14,000',
    'How much time do you have on that arm, Mr. Salas?',
    '',
    '9',
    '00:28:40,000 --> 00:28:44,500',
    "You're betting a thousand years on a pair of deuces?",
    '',
    '10',
    '00:32:10,000 --> 00:32:14,200',
    "He didn't steal a century. A man gave it to him.",
    '',
    '11',
    '00:37:05,000 --> 00:37:09,500',
    "Will! The bus fare went up! I don't have enough to get home!",
    '',
    '12',
    '00:55:12,000 --> 00:55:16,800',
    'We are taking the vault and giving it back to Dayton right now.',
    '',
    '13',
    '00:56:00,000 --> 00:56:05,000',
    'Hey! Freeze right there, drop the keys on the floor!',
    '',
    '14',
    '01:02:10,000 --> 01:02:15,000',
    'Nobody should be immortal if even one person has to die for it.',
    '',
    '15',
    '01:12:40,000 --> 01:12:45,000',
    "Pull over now, Salas! You're disrupting the balance!",
    '',
  ].join('\n');
}

describe('Screenplay Intelligence Engine — In Time (2011)', () => {
  const inTimeQuery = {
    title: 'In Time',
    originalTitle: 'In Time',
    translatedTitle: 'El precio del mañana',
    year: '2011',
    tmdbId: '49530',
    imdbId: 'tt1637688',
    director: 'Andrew Niccol',
    writer: 'Andrew Niccol',
    alternativeTitles: ["Now"],
    preferredLang: 'ES',
  };

  it('classifies shooting script vs dialogue transcript vs subtitles accurately', () => {
    const scriptText = buildInTimeScreenplaySample();
    const scriptClass = classifyAndScoreScreenplay({
      text: scriptText,
      format: 'txt',
      candidateTitle: 'In Time',
      candidateYear: '2011',
      candidateAuthor: 'Andrew Niccol',
      query: inTimeQuery,
    });

    expect(['shooting_script', 'original_screenplay', 'scene_action_script']).toContain(
      scriptClass.documentType
    );
    expect(scriptClass.quality.hasSluglines).toBe(true);
    expect(scriptClass.quality.hasActions).toBe(true);
    expect(scriptClass.quality.hasCharacters).toBe(true);
    expect(scriptClass.relevanceScore).toBeGreaterThanOrEqual(65);

    const transcriptText = [
      'In Time Movie Transcript',
      'WILL: I do not have time.',
      'RACHEL: Happy birthday Will.',
      'HENRY: For a few to be immortal many must die.',
      'SYLVIA: You bet a thousand years?',
      'LEON: Pull over now Salas.',
    ].join('\n');
    const transcriptClass = classifyAndScoreScreenplay({
      text: transcriptText,
      format: 'txt',
      candidateTitle: 'In Time Transcript',
      candidateYear: '2011',
      sourceUrl: 'https://example.com/in-time-transcript',
      query: inTimeQuery,
    });
    expect(transcriptClass.documentType).toBe('dialogue_transcript');
    expect(transcriptClass.documentType).not.toBe('original_screenplay');
    expect(transcriptClass.relevanceScore).toBeLessThan(scriptClass.relevanceScore);

    const srtClass = classifyAndScoreScreenplay({
      text: buildInTimeSrtSample(),
      format: 'srt',
      candidateTitle: 'In Time subtitles',
      candidateYear: '2011',
      query: inTimeQuery,
    });
    expect(srtClass.documentType).toBe('subtitles');
  });

  it('matches original and translated title with year and author boost', () => {
    const scriptText = buildInTimeScreenplaySample();
    const withAuthor = classifyAndScoreScreenplay({
      text: scriptText,
      format: 'txt',
      candidateTitle: 'In Time',
      candidateYear: '2011',
      candidateAuthor: 'Andrew Niccol',
      query: { ...inTimeQuery, title: 'El precio del mañana' },
    });
    const wrongYear = classifyAndScoreScreenplay({
      text: scriptText,
      format: 'txt',
      candidateTitle: 'Out of Time',
      candidateYear: '2003',
      query: inTimeQuery,
    });
    expect(withAuthor.relevanceScore).toBeGreaterThan(wrongYear.relevanceScore);
    expect(withAuthor.scoreBreakdown.titleMatch).toBeGreaterThan(
      wrongYear.scoreBreakdown.titleMatch
    );
    expect(withAuthor.scoreBreakdown.yearMatch).toBeGreaterThan(
      wrongYear.scoreBreakdown.yearMatch
    );
  });

  it('parses HTML, Fountain, FDX XML, DOCX zip, and PDF buffers cleanly', async () => {
    const sample = buildInTimeScreenplaySample();

    const html = `<html><head><title>In Time</title></head><body><nav>Home | Search | Ads</nav><script>alert(1)</script><pre>${sample}</pre><footer>Copyright</footer></body></html>`;
    const htmlExtracted = extractTextFromHtml(html);
    expect(htmlExtracted).toContain('INT. WILL SALAS APARTMENT - DAY');
    expect(htmlExtracted).not.toContain('alert(1)');
    expect(htmlExtracted).not.toContain('Home | Search');

    const fountain = `Title: In Time\nAuthor: Andrew Niccol\n\n/* internal note */\n${sample}`;
    const fountainExtracted = extractTextFromFountain(fountain);
    expect(fountainExtracted).toContain('INT. WILL SALAS APARTMENT - DAY');
    expect(fountainExtracted).not.toContain('internal note');

    const fdx = `<?xml version="1.0" encoding="UTF-8"?><FinalDraft><Content><Paragraph Type="Scene Heading"><Text>INT. DAYTON BAR - NIGHT</Text></Paragraph><Paragraph Type="Action"><Text>Henry looks at his glowing arm.</Text></Paragraph><Paragraph Type="Character"><Text>HENRY</Text></Paragraph><Paragraph Type="Dialogue"><Text>For a few to be immortal, many must die.</Text></Paragraph></Content></FinalDraft>`;
    const fdxExtracted = extractTextFromFdx(fdx);
    expect(fdxExtracted).toContain('INT. DAYTON BAR - NIGHT');
    expect(fdxExtracted).toContain('HENRY');
    expect(fdxExtracted).toContain('For a few to be immortal, many must die.');

    const docxZip = new JSZip();
    docxZip.file(
      'word/document.xml',
      `<w:document><w:body><w:p><w:r><w:t>EXT. DAYTON BRIDGE - DAWN</w:t></w:r></w:p><w:p><w:r><w:t>WILL</w:t></w:r></w:p><w:p><w:r><w:t>Henry! Stop!</w:t></w:r></w:p></w:body></w:document>`
    );
    const docxBuf = await docxZip.generateAsync({ type: 'nodebuffer' });
    const docxFormat = detectScreenplayFormat({
      fileName: 'in_time.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBuf,
    });
    expect(docxFormat).toBe('docx');
    const docxExtracted = await extractScreenplayTextFromBuffer({
      buffer: docxBuf,
      format: docxFormat,
    });
    expect(docxExtracted.text).toContain('EXT. DAYTON BRIDGE - DAWN');

    // Minimal uncompressed PDF stream with text operator Tj
    const fakePdf = Buffer.from(
      `%PDF-1.4\n1 0 obj<<>>endobj\nstream\nBT /F1 12 Tf (INT. DAYTON APARTMENT - DAY) Tj (WILL) Tj (I do not have time.) Tj ET\nendstream\n%%EOF`,
      'latin1'
    );
    const pdfFormat = detectScreenplayFormat({
      fileName: 'in_time.pdf',
      mimeType: 'application/pdf',
      buffer: fakePdf,
    });
    expect(pdfFormat).toBe('pdf');
    const pdfExtracted = await extractScreenplayTextFromBuffer({
      buffer: fakePdf,
      format: pdfFormat,
    });
    expect(pdfExtracted.text).toContain('INT. DAYTON APARTMENT - DAY');
  });

  it('deduplicates identical screenplay documents via SHA-256 hash', async () => {
    const sample = buildInTimeScreenplaySample();
    const buf = Buffer.from(sample, 'utf8');
    const docA = await processScreenplayBuffer({
      buffer: buf,
      fileName: 'in_time_script.txt',
      query: inTimeQuery,
      providerId: 'manual',
      providerName: 'Importación manual',
      downloadAllowed: true,
      redistributionAllowed: false,
      licenseNote: 'Manual upload',
    });
    const docB = await processScreenplayBuffer({
      buffer: buf,
      fileName: 'in_time_copy.txt',
      query: inTimeQuery,
      providerId: 'manual',
      providerName: 'Importación manual',
      downloadAllowed: true,
      redistributionAllowed: false,
      licenseNote: 'Manual upload',
    });
    expect(docA.contentHash).toBe(computeContentHash(docA.rawText));
    expect(docA.docId).toBe(docB.docId);
    expect(docA.movieKey).toBe(buildScreenplayMovieKey(inTimeQuery));
  });

  it('aligns screenplay deterministically with SRT, detects diffs, and never marks estimated timestamps frame-verified', async () => {
    const sample = buildInTimeScreenplaySample();
    const srt = buildInTimeSrtSample();
    const doc = await processScreenplayBuffer({
      buffer: Buffer.from(sample, 'utf8'),
      fileName: 'in_time.txt',
      query: inTimeQuery,
      providerId: 'manual',
      providerName: 'Importación manual',
      downloadAllowed: true,
      redistributionAllowed: false,
      licenseNote: 'Manual upload',
    });

    const parsed = parseScreenplayStructure(doc.rawText);
    expect(parsed.scenes.length).toBeGreaterThanOrEqual(10);
    expect(jaccardSimilarity('genetically engineered stop aging', 'stop aging genetically')).toBeGreaterThan(0.5);
    expect(levenshteinSimilarity('immortal many must die', 'immortal, many must die')).toBeGreaterThan(0.8);

    const alignment = alignScreenplayWithSrt({
      doc,
      srtText: srt,
      srtLanguage: 'en',
      durationMs: 4_500_000,
    });

    expect(alignment.alignmentPercent).toBeGreaterThanOrEqual(60);
    expect(alignment.alignedScenes).toBeGreaterThanOrEqual(8);
    expect(alignment.deletedScenesCount).toBeGreaterThanOrEqual(1); // warehouse deleted scene
    expect(
      alignment.sceneAlignments.every((s) => s.visuallyVerified === false)
    ).toBe(true);

    const artifacts = buildSceneContextArtifacts({
      doc,
      alignment,
      srtText: srt,
      hasVisualRefs: false,
      hasResearchMetadata: true,
    });
    expect(artifacts.sceneContext.length).toBeGreaterThan(0);
    expect(artifacts.sceneContext.some((s) => s.actionOrigin === 'script_described')).toBe(true);
    expect(artifacts.sceneContext.every((s) => s.visuallyVerified === false)).toBe(true);
    expect(artifacts.characterIndex.some((c) => c.name.includes('WILL'))).toBe(true);
    expect(artifacts.qualityReport.contextMode).toBe('B');

    // Cross-language without bridge SRT warns cleanly without inventing translations
    const esSrt = '1\n00:00:40,000 --> 00:00:44,000\nNo tengo tiempo para preocuparme de cómo pasó.\n';
    const crossLang = alignScreenplayWithSrt({
      doc,
      srtText: esSrt,
      srtLanguage: 'es',
      durationMs: 4_500_000,
    });
    expect(crossLang.usedBridgeSrt).toBe(false);
    expect(crossLang.warnings.some((w) => /puente|idioma distinto/i.test(w))).toBe(true);
  });

  it('exports enriched LightPack ZIP & compact MD with license gating and Modes A/B/C/D fallback', async () => {
    const sample = buildInTimeScreenplaySample();
    const srt = buildInTimeSrtSample();
    const doc = await processScreenplayBuffer({
      buffer: Buffer.from(sample, 'utf8'),
      fileName: 'in_time.txt',
      query: inTimeQuery,
      providerId: 'scriptslug',
      providerName: 'Script Slug',
      downloadAllowed: true,
      redistributionAllowed: false, // Must NOT embed screenplay_original.txt!
      licenseNote: 'Uso privado únicamente',
    });
    const alignment = alignScreenplayWithSrt({ doc, srtText: srt, srtLanguage: 'en' });
    const bundle = buildSceneContextArtifacts({
      doc,
      alignment,
      srtText: srt,
      hasVisualRefs: false,
      hasResearchMetadata: true,
    });

    const zipPack = await buildLightweightScriptPackZip({
      title: 'In Time',
      originalTitle: 'In Time',
      year: '2011',
      tmdbId: '49530',
      imdbId: 'tt1637688',
      lang: 'ES',
      partCount: 3,
      targetPartDurationSec: 75,
      srtText: srt,
      includeScreenplay: true,
      includeVisualRefs: false,
      screenplayBundle: {
        doc,
        alignment,
        ...bundle,
        sourceReferences: [
          {
            providerId: 'scriptslug',
            providerName: 'Script Slug',
            url: 'https://www.scriptslug.com/script/in-time-2011',
            documentType: doc.documentType,
            licenseNote: doc.licenseNote,
            downloadAllowed: true,
            redistributionAllowed: false,
            relevanceScore: doc.relevanceScore,
          },
        ],
      },
    });

    const zip = await JSZip.loadAsync(zipPack.zipBuffer);
    const names = Object.keys(zip.files);
    expect(names).toContain('manifest.json');
    expect(names).toContain('screenplay/screenplay_metadata.json');
    expect(names).toContain('screenplay/screenplay_alignment.json');
    expect(names).toContain('screenplay/scene_context.json');
    expect(names).toContain('research/character_index.json');
    expect(names).toContain('research/narrative_timeline.json');
    expect(names).toContain('qa/alignment_report.json');
    expect(names).toContain('qa/source_quality_report.json');
    // License gate: non-manual doc without redistributionAllowed MUST omit raw original text
    expect(names).not.toContain('screenplay/screenplay_original.txt');
    expect(zipPack.manifest.contextMode).toBe('B');

    // Mode C fallback when no screenplay is included
    const mdNoScript = buildLightweightScriptPackMarkdown({
      title: 'In Time',
      year: '2011',
      lang: 'ES',
      partCount: 3,
      targetPartDurationSec: 75,
      srtText: srt,
      includeScreenplay: false,
      screenplayBundle: null,
    });
    expect(mdNoScript.manifest.contextMode).toBe('C');
    expect(mdNoScript.markdown).toContain('Modo C');

    // Mode resolution helper
    expect(
      resolveScreenplayContextMode({
        hasScreenplay: true,
        hasSrt: true,
        hasResearch: true,
        hasVisualRefs: true,
      })
    ).toBe('A');
    expect(
      resolveScreenplayContextMode({
        hasScreenplay: false,
        hasSrt: true,
        hasResearch: false,
        hasVisualRefs: false,
      })
    ).toBe('D');
  });

  it('preserves Master Prompt V3 rules, JSON V3 compatibility, and render audit helpers', () => {
    const prompt = buildCineStudioV3MasterPrompt({
      title: 'In Time',
      year: '2011',
      partCount: 3,
      targetPartDurationSec: 75,
      lang: 'ES',
      srtFileName: 'subtitles.srt',
      screenplayContext: {
        mode: 'B',
        hasScreenplay: true,
        documentTypeLabel: 'Guion definitivo de rodaje',
        language: 'en',
        sceneCount: 12,
        alignmentPercent: 78,
        deletedScenesCount: 1,
        modifiedDialoguesCount: 1,
        reorderedScenesCount: 0,
        addedSequencesCount: 1,
        relevanceScore: 88,
      },
    });
    expect(prompt).toContain('10.');
    expect(prompt).toContain('research_inferred');
    expect(prompt).toContain('70% narración / 30% clips explosivos');
    expect(prompt).toContain('dialoguePeaks');

    const example = buildCineStudioV3MinimalExample({ title: 'In Time', year: '2011', lang: 'ES' });
    const validation = validateCineStudioV3Script(example);
    expect(validation.valid).toBe(true);

    // Clip boundary snapping protects spoken words
    const snapped = snapClipWindowToSrtCues({
      startSec: 10.6,
      endSec: 14.2,
      cues: [
        { startSec: 9.9, endSec: 12.1, text: 'I do not have time to waste.' },
        { startSec: 12.4, endSec: 14.9, text: 'Keep your hours safe.' },
      ],
      preRollSec: 0.14,
      postRollSec: 0.2,
      maxExtendSec: 1.5,
    });
    expect(snapped.snapped).toBe(true);
    expect(snapped.startSec).toBeLessThan(9.9);
    expect(snapped.endSec).toBeGreaterThan(14.9);

    // Consistent framing mode prevents 16:9 blur <-> 9:16 crop ping-pong
    expect(
      resolveConsistentFramingMode({
        requested: 'letterbox_blur',
        projectDefault: 'smart_pan',
        focusType: 'single_subject',
        aspectRatio: '9:16',
      })
    ).toBe('smart_pan');
    expect(
      resolveConsistentFramingMode({
        requested: 'full_vertical',
        projectDefault: 'cinematic_hybrid',
        focusType: 'two_subjects',
        aspectRatio: '9:16',
      })
    ).toBe('cinematic_hybrid');
  });

  it('executes live multi-provider search probe for In Time (2011) safely without failing on blocked providers', async () => {
    const res = await searchScreenplays({
      query: inTimeQuery,
      forceRefresh: true,
      timeoutMs: 4_500,
      maxConcurrency: 3,
    });
    expect(res.providers.length).toBe(6);
    expect(res.cancelled).toBe(false);
    // Log provider outcomes for honest diagnostic reporting
    const summary = res.providers.map((p) => `${p.providerId}:${p.status}(${p.resultsCount})`).join(', ');
    console.info(`[In Time live search probe] ${summary}`);
  }, 25_000);
});
