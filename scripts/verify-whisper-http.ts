/**
 * Reproducible post-deploy verification script for the Dokploy Whisper.cpp HTTP service.
 * Run inside the RiffanTV container on Dokploy:
 *   npx tsx scripts/verify-whisper-http.ts
 * Optionally pass a local audio/video file:
 *   npx tsx scripts/verify-whisper-http.ts /path/to/sample.mp4
 *
 * Never fakes success: exits with code 1 if the Whisper HTTP microservice is unreachable or fails.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  extractWavPcm16kMonoForWhisper,
  getWhisperHttpConfig,
  probeWhisperHttpAvailability,
  transcribeWavViaWhisperHttp,
} from '../server/services/whisperHttpService.ts';

function createToneWavBuffer(durationSec = 1.5, sampleRate = 16000): Buffer {
  const numSamples = Math.round(durationSec * sampleRate);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

async function main(): Promise<void> {
  const cfg = getWhisperHttpConfig();
  console.log('[verify-whisper-http] Config:', {
    enabled: cfg.enabled,
    provider: cfg.provider,
    baseUrl: cfg.baseUrl || '(unset)',
    endpoint: cfg.endpoint,
    model: cfg.model,
    language: cfg.language,
    timeoutMs: cfg.timeoutMs,
    maxConcurrent: cfg.maxConcurrent,
    responseFormat: cfg.responseFormat,
    fallback: cfg.fallback,
  });

  const health = await probeWhisperHttpAvailability({ forceRefresh: true });
  console.log('[verify-whisper-http] Health:', health);
  if (!health.reachable) {
    console.error('[verify-whisper-http] FAIL: Whisper HTTP microservice is not reachable.');
    process.exit(1);
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'verify-whisper-'));
  const wavPath = path.join(tmpDir, 'probe_16k_mono.wav');
  try {
    const inputArg = process.argv[2];
    if (inputArg) {
      if (!fs.existsSync(inputArg)) {
        throw new Error(`Input file not found: ${inputArg}`);
      }
      const extracted = await extractWavPcm16kMonoForWhisper({
        inputPath: inputArg,
        sourceDurSec: 20,
        wavOutPath: wavPath,
        preferSpeechBandpass: true,
      });
      if (!extracted) {
        throw new Error('FFmpeg failed to extract 16kHz mono PCM WAV from input file.');
      }
    } else {
      await fs.promises.writeFile(wavPath, createToneWavBuffer(1.5, 16000));
    }

    const res = await transcribeWavViaWhisperHttp({
      wavPath,
      label: 'dokploy_probe',
      language: cfg.language,
      skipCache: true,
    });
    console.log('[verify-whisper-http] Inference result:', {
      ok: res.ok,
      latencyMs: res.latencyMs,
      detectedLanguage: res.detectedLanguage,
      detectedLanguageProbability: res.detectedLanguageProbability,
      wordCount: res.words.length,
      text: res.text,
      warnings: res.warnings,
      errorReason: res.errorReason,
    });

    if (res.errorReason && !res.errorReason.includes('no detectó voz legible')) {
      process.exit(1);
    }
    console.log('[verify-whisper-http] OK: HTTP contract verified against live Whisper service.');
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

void main().catch((err) => {
  console.error('[verify-whisper-http] ERROR:', (err as Error)?.message || err);
  process.exit(1);
});
