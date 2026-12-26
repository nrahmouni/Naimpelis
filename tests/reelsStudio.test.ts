import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeReferencesAndBuildStyleGuide,
  ensureReelsWorkspace,
  getOsFfmpegInstallCommand,
  getReelsEngineDependencies,
  parseStyleGuideRules,
  resolveSafeFileInFolder,
  saveReelsStyleGuide,
} from '../server/services/reelsStudioService';
import { buildCanonicalRoute, parseAppRoute } from '../src/shared/dedicatedRoutes';

describe('ReelsStudio service & routing', () => {
  let tmpRoot = '';
  const prevDir = process.env.REELS_STUDIO_DIR;

  beforeEach(async () => {
    tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'reels-studio-test-'));
    process.env.REELS_STUDIO_DIR = tmpRoot;
  });

  afterEach(async () => {
    if (prevDir === undefined) {
      delete process.env.REELS_STUDIO_DIR;
    } else {
      process.env.REELS_STUDIO_DIR = prevDir;
    }
    if (tmpRoot) {
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('creates reels-studio/{Videos,Referencias,Exportar,reglas/estilo.md} cleanly', async () => {
    const snap = await ensureReelsWorkspace();
    expect(snap.initialized).toBe(true);
    expect(snap.styleGuideExists).toBe(true);
    expect(fs.existsSync(path.join(tmpRoot, 'Videos'))).toBe(true);
    expect(fs.existsSync(path.join(tmpRoot, 'Referencias'))).toBe(true);
    expect(fs.existsSync(path.join(tmpRoot, 'Exportar'))).toBe(true);
    expect(fs.existsSync(path.join(tmpRoot, 'reglas', 'estilo.md'))).toBe(true);
  });

  it('blocks path traversal attempts in resolveSafeFileInFolder', async () => {
    await ensureReelsWorkspace();
    expect(() => resolveSafeFileInFolder('Videos', '../reglas/estilo.md')).toThrow();
    expect(() => resolveSafeFileInFolder('Exportar', '../../etc/passwd')).toThrow();
    const okPath = resolveSafeFileInFolder('Exportar', 'reel_01.mp4');
    expect(okPath).toBe(path.join(tmpRoot, 'Exportar', 'reel_01.mp4'));
  });

  it('generates and persists reglas/estilo.md and parses animation/sound rules', async () => {
    await ensureReelsWorkspace();
    const res = await analyzeReferencesAndBuildStyleGuide({
      pace: 'fast',
      transitions: 'Cortes rápidos al golpe cada 2.0–2.6 s.',
      animations: 'Todo entra con rebote.',
      sound: 'Whoosh en cada transición.',
    });
    expect(res.styleGuideContent).toContain('Cortes rápidos al golpe');
    expect(res.styleGuideContent).toContain('Todo entra con rebote');

    const rules = parseStyleGuideRules(res.styleGuideContent);
    expect(rules.enableBounce).toBe(true);
    expect(rules.enableWhoosh).toBe(true);
    expect(rules.cutIntervalSec).toBeCloseTo(2.0, 1);

    const updated = await saveReelsStyleGuide('# Custom Style\n- Sin rebote');
    expect(updated).toContain('Custom Style');
  });

  it('reports 4-tool engine dependencies with OS-aware FFmpeg install commands', async () => {
    expect(getOsFfmpegInstallCommand('win32')).toBe('winget install Gyan.FFmpeg');
    expect(getOsFfmpegInstallCommand('darwin')).toBe('brew install ffmpeg');
    expect(getOsFfmpegInstallCommand('linux')).toContain('apt install');

    const report = await getReelsEngineDependencies();
    expect(report.totalCount).toBe(4);
    expect(report.tools.map((t) => t.id)).toEqual(['hyperframes', 'ffmpeg', 'whisper', 'edge_tts']);
    // hyperframes, ffmpeg, and edge-tts-universal are installed in this project
    expect(report.tools.find((t) => t.id === 'hyperframes')?.installed).toBe(true);
    expect(report.tools.find((t) => t.id === 'ffmpeg')?.installed).toBe(true);
    expect(report.tools.find((t) => t.id === 'edge_tts')?.installed).toBe(true);
  });

  it('parses and builds /reelsstudio dedicated routes alongside /cinestudio', () => {
    expect(parseAppRoute('/reelsstudio')).toEqual({
      kind: 'world',
      world: 'reelsstudio',
      roomId: undefined,
    });
    expect(buildCanonicalRoute({ kind: 'world', world: 'reelsstudio' })).toBe('/reelsstudio');
  });
});
