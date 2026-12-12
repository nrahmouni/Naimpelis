import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ROOT_DIR } from '../config/env.ts';
import { FFMPEG_BIN, HAS_FFPROBE_BIN } from '../routes/proxies/proxyUtils.ts';
import { logger } from '../utils/logger.ts';
import {
  analyzePcm16MonoBeatGrid,
  type AudioBeatAnalysisResult,
} from '../../shared/beatSyncEngine.ts';

export interface OpenSourceRenderCapabilities {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  pythonAvailable: boolean;
  librosaAvailable: boolean;
  manimAvailable: boolean;
  blenderCliAvailable: boolean;
  activeBeatEngine: 'librosa_python' | 'ffmpeg_pcm_dsp';
  activeMotionEngine: 'manim_python' | 'ffmpeg_svg_parametric';
  checkedAt: number;
}

const LIBROSA_SCRIPT_PATH = path.resolve(
  ROOT_DIR,
  'server',
  'scripts',
  'librosa_beat_analyze.py'
);

const ALLOWED_MEDIA_ROOTS = [
  path.resolve(ROOT_DIR, 'data'),
  path.resolve(ROOT_DIR, 'tmp'),
  path.resolve(os.tmpdir()),
];

let cachedCapabilities: OpenSourceRenderCapabilities | null = null;

function isPathConfinedToAllowedRoots(candidatePath: string): string | null {
  const resolved = path.resolve(candidatePath);
  for (const root of ALLOWED_MEDIA_ROOTS) {
    const normalizedRoot = path.resolve(root);
    if (
      resolved === normalizedRoot ||
      resolved.startsWith(normalizedRoot + path.sep)
    ) {
      return resolved;
    }
  }
  return null;
}

function runProbeCommand(
  cmd: string,
  args: string[],
  timeoutMs = 3500
): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, stdout: '' });
        return;
      }
      resolve({ ok: true, stdout: String(stdout || '').trim() });
    });
  });
}

export async function detectOpenSourceRenderCapabilities(
  forceRefresh = false
): Promise<OpenSourceRenderCapabilities> {
  if (cachedCapabilities && !forceRefresh && Date.now() - cachedCapabilities.checkedAt < 60_000) {
    return cachedCapabilities;
  }

  const [ffmpegProbe, pyProbe, blenderProbe] = await Promise.all([
    runProbeCommand(FFMPEG_BIN, ['-version'], 3000),
    runProbeCommand(
      'python3',
      [
        '-c',
        'import importlib.util,json; print(json.dumps({"librosa":bool(importlib.util.find_spec("librosa")),"manim":bool(importlib.util.find_spec("manim"))}))',
      ],
      4000
    ),
    runProbeCommand('blender', ['--version'], 2500),
  ]);

  let librosaAvailable = false;
  let manimAvailable = false;
  if (pyProbe.ok && pyProbe.stdout) {
    try {
      const parsed = JSON.parse(pyProbe.stdout) as { librosa?: boolean; manim?: boolean };
      librosaAvailable = Boolean(parsed.librosa);
      manimAvailable = Boolean(parsed.manim);
    } catch {
      // keep defaults
    }
  }

  cachedCapabilities = {
    ffmpegAvailable: ffmpegProbe.ok,
    ffprobeAvailable: HAS_FFPROBE_BIN,
    pythonAvailable: pyProbe.ok,
    librosaAvailable,
    manimAvailable,
    blenderCliAvailable: blenderProbe.ok,
    activeBeatEngine: librosaAvailable ? 'librosa_python' : 'ffmpeg_pcm_dsp',
    activeMotionEngine: manimAvailable ? 'manim_python' : 'ffmpeg_svg_parametric',
    checkedAt: Date.now(),
  };

  return cachedCapabilities;
}

function runLibrosaPythonAnalyzer(safeFilePath: string): Promise<AudioBeatAnalysisResult | null> {
  if (!fs.existsSync(LIBROSA_SCRIPT_PATH)) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      'python3',
      [LIBROSA_SCRIPT_PATH, safeFilePath],
      { timeout: 25_000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout)) as Partial<AudioBeatAnalysisResult> & {
            ok?: boolean;
          };
          if (!parsed.ok || typeof parsed.bpm !== 'number' || !Array.isArray(parsed.beatsSec)) {
            resolve(null);
            return;
          }
          resolve({
            engine: 'librosa_python',
            durationSec: Number(parsed.durationSec || 0),
            sampleRate: Number(parsed.sampleRate || 22050),
            bpm: Number(parsed.bpm),
            beatIntervalSec: Number(parsed.beatIntervalSec || 60 / Math.max(45, parsed.bpm)),
            confidence: Number(parsed.confidence ?? 0.85),
            beatsSec: parsed.beatsSec,
            downbeatsSec: Array.isArray(parsed.downbeatsSec) ? parsed.downbeatsSec : [],
            onsetPeaksSec: Array.isArray(parsed.onsetPeaksSec) ? parsed.onsetPeaksSec : [],
            energyCurve: Array.isArray(parsed.energyCurve) ? parsed.energyCurve : [],
          });
        } catch {
          resolve(null);
        }
      }
    );
  });
}

function decodeMonoPcm16ViaFfmpeg(
  safeFilePath: string,
  sampleRate = 22050,
  maxDurationSec = 180
): Promise<Int16Array | null> {
  return new Promise((resolve) => {
    const args = [
      '-v',
      'error',
      '-i',
      safeFilePath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(sampleRate),
      '-t',
      String(maxDurationSec),
      '-f',
      's16le',
      'pipe:1',
    ];
    execFile(
      FFMPEG_BIN,
      args,
      {
        encoding: 'buffer',
        maxBuffer: 18 * 1024 * 1024,
        timeout: 22_000,
      },
      (err, stdout) => {
        if (err || !stdout || stdout.length < 2048) {
          resolve(null);
          return;
        }
        const alignedByteLength = stdout.byteLength - (stdout.byteLength % 2);
        const copied = Buffer.allocUnsafe(alignedByteLength);
        stdout.copy(copied, 0, 0, alignedByteLength);
        resolve(new Int16Array(copied.buffer, copied.byteOffset, alignedByteLength / 2));
      }
    );
  });
}

/**
 * Analyze a local audio or video media file (strictly confined to data/tmp dirs).
 * Automatically uses Python `librosa` when installed, or decodes real PCM via FFmpeg
 * and executes our real spectral-flux & autocorrelation DSP engine.
 */
export async function analyzeLocalMediaBeats(
  candidateFilePath: string
): Promise<AudioBeatAnalysisResult | null> {
  const safePath = isPathConfinedToAllowedRoots(candidateFilePath);
  if (!safePath || !fs.existsSync(safePath)) {
    logger.warn({ candidateFilePath }, 'audio_beat_analyzer_rejected_path');
    return null;
  }

  const caps = await detectOpenSourceRenderCapabilities();
  if (caps.librosaAvailable) {
    const librosaResult = await runLibrosaPythonAnalyzer(safePath);
    if (librosaResult) return librosaResult;
  }

  const sampleRate = 22050;
  const pcm = await decodeMonoPcm16ViaFfmpeg(safePath, sampleRate, 180);
  if (!pcm) return null;
  return analyzePcm16MonoBeatGrid(pcm, sampleRate);
}
