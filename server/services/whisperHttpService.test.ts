import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearWhisperHttpCacheForTest,
  getWhisperQueueSnapshot,
  isMeaningfulSubtitleText,
  parseWhisperHttpVerboseJson,
  probeWhisperHttpAvailability,
  reconcileWhisperWordsWithReferenceText,
  transcribeWavViaWhisperHttp,
} from './whisperHttpService';
import { mergeContiguousViralCuts } from './cineStudioEngine';
import { buildCineStudioV3MasterPrompt } from '../../shared/cineStudioV3';

function createMinimalPcmWavBuffer(durationSec = 1, sampleRate = 16000): Buffer {
  const numSamples = Math.max(1600, Math.round(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

test('parseWhisperHttpVerboseJson merges subwords, attaches punctuation, ignores t_dtw=-1, and converts ms', () => {
  const parsed = parseWhisperHttpVerboseJson({
    task: 'transcribe',
    language: 'spanish',
    duration: 4.5,
    text: '¡Hola, mundo!',
    detected_language: 'spanish',
    detected_language_probability: 0.96,
    segments: [
      {
        id: 0,
        start: 0.0,
        end: 3.5,
        text: '¡Hola, mundo! ...',
        words: [
          { word: ' ¡', start: 0.1, end: 0.15, t_dtw: -1, probability: 0.9 },
          { word: 'Ho', start: 0.15, end: 0.35, t_dtw: -1, probability: 0.88 },
          { word: 'la', start: 0.35, end: 0.55, t_dtw: -1, probability: 0.91 },
          { word: ',', start: 0.55, end: 0.6, t_dtw: -1, probability: 0.99 },
          { word: ' mun', start: 0.8, end: 1.0, t_dtw: -1, probability: 0.2 }, // low prob (<0.25)
          { word: 'do', start: 1.0, end: 1.25, t_dtw: -1, probability: 0.93 },
          { word: '!', start: 1.25, end: 1.3, t_dtw: -1, probability: 0.95 },
          { word: ' ...', start: 2.0, end: 2.5, t_dtw: -1, probability: 0.8 },
        ],
      },
    ],
  });

  assert.equal(parsed.detectedLanguage, 'spanish');
  assert.equal(parsed.detectedLanguageProbability, 0.96);
  assert.equal(parsed.anomalyCount, 0, 't_dtw=-1 must NOT be treated as an error or anomaly');
  assert.equal(parsed.words.length, 2);
  assert.equal(parsed.words[0].text, '¡Hola,');
  assert.equal(parsed.words[0].startMs, 100);
  assert.equal(parsed.words[0].endMs, 600);
  assert.equal(parsed.words[1].text, 'mundo!');
  assert.equal(parsed.words[1].lowConfidence, true);
  assert.equal(parsed.lowConfidenceCount, 1);
  assert.ok(!parsed.words.some((w) => w.text === '...' || w.text === ',' || w.text === '!'));
});

test('parseWhisperHttpVerboseJson scales timestamps cleanly for playbackRate and offset', () => {
  const parsed = parseWhisperHttpVerboseJson(
    {
      segments: [
        {
          start: 0,
          end: 2.0,
          text: 'Corre ahora',
          words: [
            { word: ' Corre', start: 0.5, end: 1.0, t_dtw: -1, probability: 0.9 },
            { word: ' ahora', start: 1.0, end: 1.5, t_dtw: -1, probability: 0.92 },
          ],
        },
      ],
    },
    { playbackRate: 1.25, timelineOffsetSec: 0.5 }
  );

  assert.equal(parsed.words[0].startSec, 0.9);
  assert.equal(parsed.words[0].endSec, 1.3);
  assert.equal(parsed.words[1].startSec, 1.3);
  assert.equal(parsed.words[1].endSec, 1.7);
});

test('reconcileWhisperWordsWithReferenceText fixes narration spelling while preserving real Whisper timestamps', () => {
  const words = [
    { text: 'Mecan', startSec: 0.2, endSec: 0.6, probability: 0.45 },
    { text: 'entro', startSec: 0.65, endSec: 1.0, probability: 0.85 },
  ];
  const fixed = reconcileWhisperWordsWithReferenceText(words, 'M3GAN entró');
  assert.equal(fixed[0].text, 'M3GAN');
  assert.equal(fixed[0].startSec, 0.2);
  assert.equal(fixed[0].endSec, 0.6);
  assert.equal(fixed[1].text, 'entró');
  assert.equal(fixed[1].startSec, 0.65);
});

test('isMeaningfulSubtitleText rejects ellipsis, punctuation-only, and Mexican credit lines', () => {
  assert.equal(isMeaningfulSubtitleText('...'), false);
  assert.equal(isMeaningfulSubtitleText('—'), false);
  assert.equal(isMeaningfulSubtitleText('[música]'), false);
  assert.equal(isMeaningfulSubtitleText('Subtitulaje realizado en: Central Enter México'), false);
  assert.equal(isMeaningfulSubtitleText('Esta es la parte en la que corres.'), true);
});

test('mergeContiguousViralCuts merges 24ms micro-cuts into one continuous pass and strips placeholder dialogue', () => {
  const merged = mergeContiguousViralCuts(
    [
      { startSec: 10, endSec: 13, dialogue: 'Hola' },
      { startSec: 13.024, endSec: 16, dialogue: '...' },
      { startSec: 16.048, endSec: 19, dialogue: 'corre' },
      { startSec: 25, endSec: 30, dialogue: 'final' },
    ],
    { maxGapSec: 1.5, maxMergedDurSec: 45 }
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].startSec, 10);
  assert.equal(merged[0].endSec, 19);
  assert.equal(merged[0].dialogue, 'Hola corre');
  assert.equal(merged[1].startSec, 25);
});

test('HTTP Whisper client posts multipart/form-data, enforces maxConcurrent=1, caches by SHA-256, and reports unreachable honestly', async () => {
  clearWhisperHttpCacheForTest();
  let requestCount = 0;
  let maxObservedInFlight = 0;
  let inFlight = 0;
  let lastContentType = '';
  let lastBodyText = '';

  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/inference') {
      requestCount += 1;
      inFlight += 1;
      maxObservedInFlight = Math.max(maxObservedInFlight, inFlight);
      lastContentType = String(req.headers['content-type'] || '');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        lastBodyText = Buffer.concat(chunks).toString('utf8');
        setTimeout(() => {
          inFlight -= 1;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              task: 'transcribe',
              language: 'spanish',
              duration: 1.0,
              text: 'Hola mundo',
              detected_language: 'spanish',
              detected_language_probability: 0.99,
              segments: [
                {
                  id: 0,
                  start: 0.0,
                  end: 1.0,
                  text: 'Hola mundo',
                  words: [
                    { word: ' Hola', start: 0.1, end: 0.4, t_dtw: -1, probability: 0.95 },
                    { word: ' mundo', start: 0.45, end: 0.9, t_dtw: -1, probability: 0.96 },
                  ],
                },
              ],
            })
          );
        }, 60);
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'whisper-http-test-'));
  const wav1 = path.join(tmpDir, 'clip1.wav');
  const wav2 = path.join(tmpDir, 'clip2.wav');
  await fs.promises.writeFile(wav1, createMinimalPcmWavBuffer(1.0, 16000));
  await fs.promises.writeFile(wav2, createMinimalPcmWavBuffer(1.2, 16000));

  const prevEnv = { ...process.env };
  try {
    process.env.WHISPER_ENABLED = 'true';
    process.env.WHISPER_PROVIDER = 'http';
    process.env.WHISPER_BASE_URL = `http://127.0.0.1:${addr.port}`;
    process.env.WHISPER_ENDPOINT = '/inference';
    process.env.WHISPER_MODEL = 'small';
    process.env.WHISPER_LANGUAGE = 'es';
    process.env.WHISPER_MAX_CONCURRENT = '1';
    process.env.WHISPER_RESPONSE_FORMAT = 'verbose_json';
    process.env.WHISPER_TIMEOUT_MS = '15000';
    process.env.WHISPER_CACHE_DIR = path.join(tmpDir, 'whisper-cache');

    const health = await probeWhisperHttpAvailability({ forceRefresh: true });
    assert.equal(health.reachable, true);
    assert.equal(health.model, 'small');

    // Concurrent calls with distinct audio must serialize at maxConcurrent=1
    const [r1, r2] = await Promise.all([
      transcribeWavViaWhisperHttp({ wavPath: wav1, label: 'clip1', language: 'es' }),
      transcribeWavViaWhisperHttp({ wavPath: wav2, label: 'clip2', language: 'es' }),
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(maxObservedInFlight, 1, 'queue must enforce max 1 concurrent request');
    assert.match(lastContentType, /multipart\/form-data/i);
    assert.match(lastBodyText, /name="response_format"[\s\S]*verbose_json/);
    assert.match(lastBodyText, /name="language"[\s\S]*es/);
    assert.match(lastBodyText, /name="temperature"[\s\S]*0\.0/);
    assert.match(lastBodyText, /name="split_on_word"[\s\S]*true/);
    assert.equal(requestCount, 2);

    // Repeating wav1 hits cache (does NOT issue HTTP request #3)
    const r1Cached = await transcribeWavViaWhisperHttp({ wavPath: wav1, label: 'clip1-cached', language: 'es' });
    assert.equal(r1Cached.ok, true);
    assert.equal(r1Cached.cacheHit, true);
    assert.equal(requestCount, 2);

    const queueSnap = getWhisperQueueSnapshot();
    assert.ok(queueSnap.cacheHits >= 1);

    // Unreachable port must honestly report reachable=false
    process.env.WHISPER_BASE_URL = 'http://127.0.0.1:1';
    const downHealth = await probeWhisperHttpAvailability({ forceRefresh: true });
    assert.equal(downHealth.reachable, false);
    assert.ok(downHealth.errorReason);
  } finally {
    process.env = prevEnv;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('parseWhisperHttpVerboseJson suppresses high no_speech_prob hallucinations and strips bracket/paren sound tags', () => {
  const parsed = parseWhisperHttpVerboseJson({
    segments: [
      {
        id: 0,
        start: 0,
        end: 2.0,
        no_speech_prob: 0.91,
        text: 'Gracias por ver',
        words: [
          { word: ' Gracias', start: 0.2, end: 0.8, probability: 0.7 },
          { word: ' por', start: 0.8, end: 1.1, probability: 0.7 },
          { word: ' ver', start: 1.1, end: 1.6, probability: 0.7 },
        ],
      },
      {
        id: 1,
        start: 2.0,
        end: 4.5,
        no_speech_prob: 0.12,
        text: '(música) [APLAUSOS] Corre ahora',
        words: [
          { word: ' (música)', start: 2.1, end: 2.5, probability: 0.9 },
          { word: ' [APLAUSOS]', start: 2.6, end: 2.9, probability: 0.9 },
          { word: ' Corre', start: 3.0, end: 3.4, probability: 0.95 },
          { word: ' ahora', start: 3.5, end: 4.0, probability: 0.96 },
        ],
      },
    ],
  });
  assert.deepEqual(
    parsed.words.map((w) => w.text),
    ['Corre', 'ahora']
  );
});

test('PROMPT_MAESTRO reflects confirmed Whisper HTTP availability accurately', () => {
  const promptOnline = buildCineStudioV3MasterPrompt({
    title: 'M3GAN',
    year: '2022',
    partCount: 2,
    durationMs: 6000000,
    fps: 24,
    lang: 'ES',
    transcriberReady: true,
    transcriberEngine: 'whisper_http',
    transcriberModel: 'small',
  });
  assert.match(promptOnline, /WHISPER HTTP ACTIVO \(small\)/);

  const promptOffline = buildCineStudioV3MasterPrompt({
    title: 'M3GAN',
    year: '2022',
    partCount: 2,
    durationMs: 6000000,
    fps: 24,
    lang: 'ES',
    transcriberReady: false,
    transcriberEngine: 'audio_aligner_only',
  });
  assert.match(promptOffline, /WHISPER NO DISPONIBLE/);
});
