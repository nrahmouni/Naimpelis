/**
 * Frame-accurate Cinetic Canvas renderer.
 * Uses headless Chrome/Chromium when available (same contract as Cinetic Studio
 * canvas_movie.py). Falls back to an FFmpeg drawtext proof if Chrome is missing
 * and the film still uses the compiled spec.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import {
  frameSizeForCineticAspect,
  type CineticFilmSpec,
} from '../../shared/cineticStudio.ts';
import { logger } from '../utils/logger.ts';

export function resolveCineticFfmpeg(): string {
  const candidates = [process.env.FFMPEG_PATH, '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate === 'ffmpeg' || fs.existsSync(candidate)) return candidate;
  }
  return 'ffmpeg';
}

export function resolveCineticChrome(): string | null {
  const candidates = [
    process.env.CINETIC_CHROME_PATH,
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/local/bin/google-chrome',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function run(cmd: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${path.basename(cmd)} agotó el tiempo de espera.`));
    }, timeoutMs);
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(cmd)} salió con código ${code}: ${stderr.slice(-400)}`));
    });
  });
}

async function waitForJson(url: string, timeoutMs: number): Promise<unknown> {
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw lastError instanceof Error ? lastError : new Error('Chrome DevTools no respondió.');
}

class CdpClient {
  private seq = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  constructor(private readonly ws: WebSocket) {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { id?: number; result?: unknown; error?: { message?: string } };
        if (!msg.id) return;
        const waiter = this.pending.get(msg.id);
        if (!waiter) return;
        this.pending.delete(msg.id);
        if (msg.error) waiter.reject(new Error(msg.error.message || 'CDP error'));
        else waiter.resolve(msg.result);
      } catch {
        // ignore malformed frames
      }
    });
  }

  send(method: string, params?: Record<string, unknown>, timeoutMs = 15_000): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function withChromePage<T>(
  chromePath: string,
  pageUrl: string,
  width: number,
  height: number,
  fn: (cdp: CdpClient) => Promise<T>
): Promise<T> {
  const userData = await fsp.mkdtemp(path.join(os.tmpdir(), 'cinetic-chrome-'));
  const port = 9200 + Math.floor(Math.random() * 400);
  const child: ChildProcess = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--mute-audio',
      `--window-size=${width},${height}`,
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  try {
    await waitForJson(`http://127.0.0.1:${port}/json/version`, 12_000);
    const targets = (await waitForJson(`http://127.0.0.1:${port}/json/list`, 4_000)) as Array<{
      type?: string;
      webSocketDebuggerUrl?: string;
    }>;
    const page = targets.find((row) => row.webSocketDebuggerUrl && (row.type === 'page' || !row.type));
    if (!page?.webSocketDebuggerUrl) throw new Error('No se abrió una pestaña de Chrome.');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const cdp = new CdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: pageUrl });
    await new Promise((r) => setTimeout(r, 250));
    const result = await fn(cdp);
    ws.close();
    return result;
  } finally {
    child.kill('SIGKILL');
    await fsp.rm(userData, { recursive: true, force: true }).catch(() => {});
  }
}

async function evaluate<T>(cdp: CdpClient, expression: string, timeoutMs = 15_000): Promise<T> {
  const result = (await cdp.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    timeoutMs
  )) as { result?: { value?: T }; exceptionDetails?: { text?: string } };
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Error evaluando la animación.');
  }
  return result.result?.value as T;
}

export async function renderCineticHtmlToMp4(opts: {
  htmlPath: string;
  outputPath: string;
  musicPath?: string | null;
  spec: CineticFilmSpec;
  onProgress?: (progress: number, step: string) => void;
}): Promise<{ renderer: 'chrome' | 'ffmpeg-fallback' }> {
  const chrome = resolveCineticChrome();
  const ffmpeg = resolveCineticFfmpeg();
  const frame = frameSizeForCineticAspect(opts.spec.aspect);
  await fsp.mkdir(path.dirname(opts.outputPath), { recursive: true });

  if (chrome) {
    try {
      await renderWithChrome({ ...opts, chrome, ffmpeg, frame });
      return { renderer: 'chrome' };
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'cinetic_chrome_render_failed');
    }
  }

  await renderWithFfmpegFallback({ ...opts, ffmpeg, frame });
  return { renderer: 'ffmpeg-fallback' };
}

async function renderWithChrome(opts: {
  htmlPath: string;
  outputPath: string;
  musicPath?: string | null;
  spec: CineticFilmSpec;
  chrome: string;
  ffmpeg: string;
  frame: { width: number; height: number };
  onProgress?: (progress: number, step: string) => void;
}): Promise<void> {
  const html = await fsp.readFile(opts.htmlPath, 'utf8');
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;",
    });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('No se pudo abrir el servidor local de render.');
  }
  const pageUrl = `http://127.0.0.1:${address.port}/film.html?cinetic=render`;
  const framesDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'cinetic-frames-'));

  try {
    opts.onProgress?.(12, 'Abriendo el lienzo Cinetic');
    await withChromePage(opts.chrome, pageUrl, opts.frame.width, opts.frame.height, async (cdp) => {
      const meta = await evaluate<{ frames: number; fps: number }>(
        cdp,
        ` (async () => {
            const film = window.cinetic;
            if (!film || typeof film.draw !== 'function') throw new Error('Falta window.cinetic.draw');
            await film.ready;
            await document.fonts.ready;
            return { frames: film.frames, fps: film.fps };
          })() `,
        20_000
      );
      const frames = Math.max(1, Math.min(24 * 30, Number(meta.frames) || Math.round(opts.spec.durationSec * opts.spec.fps)));
      const fps = Math.max(12, Math.min(30, Number(meta.fps) || opts.spec.fps));
      for (let i = 0; i < frames; i++) {
        const dataUrl = await evaluate<string>(
          cdp,
          `(() => {
              const film = window.cinetic;
              film.draw(${i} / ${fps}, ${i});
              return film.canvas.toDataURL('image/png');
            })()`,
          10_000
        );
        const b64 = String(dataUrl || '').split(',')[1];
        if (!b64) throw new Error('El lienzo no devolvió un fotograma.');
        await fsp.writeFile(path.join(framesDir, `f${String(i).padStart(5, '0')}.png`), Buffer.from(b64, 'base64'));
        if (i % 8 === 0) {
          opts.onProgress?.(12 + Math.round((i / frames) * 68), `Fotograma ${i + 1}/${frames}`);
        }
      }
      opts.onProgress?.(84, 'Montando vídeo y música');
      await muxFrames({
        ffmpeg: opts.ffmpeg,
        framesDir,
        fps,
        musicPath: opts.musicPath,
        outputPath: opts.outputPath,
        durationSec: frames / fps,
      });
    });
  } finally {
    server.close();
    await fsp.rm(framesDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function muxFrames(opts: {
  ffmpeg: string;
  framesDir: string;
  fps: number;
  musicPath?: string | null;
  outputPath: string;
  durationSec: number;
}): Promise<void> {
  const args = [
    '-y',
    '-framerate',
    String(opts.fps),
    '-i',
    path.join(opts.framesDir, 'f%05d.png'),
  ];
  if (opts.musicPath && fs.existsSync(opts.musicPath)) {
    args.push('-stream_loop', '-1', '-i', opts.musicPath);
    args.push(
      '-filter_complex',
      `[1:a]volume=0.22,afade=t=in:st=0:d=0.4,afade=t=out:st=${Math.max(0.4, opts.durationSec - 0.8)}:d=0.8[a]`,
      '-map',
      '0:v',
      '-map',
      '[a]',
      '-shortest'
    );
  }
  args.push(
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    opts.outputPath
  );
  await run(opts.ffmpeg, args, 180_000);
}

function escapeDrawtext(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '\\%');
}

async function renderWithFfmpegFallback(opts: {
  outputPath: string;
  musicPath?: string | null;
  spec: CineticFilmSpec;
  ffmpeg: string;
  frame: { width: number; height: number };
  onProgress?: (progress: number, step: string) => void;
}): Promise<void> {
  opts.onProgress?.(20, 'Render FFmpeg de respaldo');
  const font = fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
    ? '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    : '';
  const fontOpt = font ? `:fontfile=${font}` : '';
  const draws = opts.spec.scenes.map((scene) => {
    const enable = `between(t\\,${scene.startSec}\\,${scene.endSec})`;
    const headline = escapeDrawtext(scene.headline);
    const sub = escapeDrawtext(scene.subline || '');
    return [
      `drawtext=text='${headline}'${fontOpt}:fontsize=42:fontcolor=${opts.spec.palette.ink}:x=(w-text_w)/2:y=(h-text_h)/2-20:enable='${enable}'`,
      sub
        ? `drawtext=text='${sub}'${fontOpt}:fontsize=22:fontcolor=${opts.spec.palette.muted}:x=(w-text_w)/2:y=(h-text_h)/2+36:enable='${enable}'`
        : '',
    ]
      .filter(Boolean)
      .join(',');
  });
  const vf = [
    `scale=${opts.frame.width}:${opts.frame.height}`,
    ...draws,
  ].join(',');
  const args = [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${opts.spec.palette.bg}:s=${opts.frame.width}x${opts.frame.height}:d=${opts.spec.durationSec}:r=${opts.spec.fps}`,
  ];
  if (opts.musicPath && fs.existsSync(opts.musicPath)) {
    args.push('-stream_loop', '-1', '-i', opts.musicPath);
  }
  args.push('-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast');
  if (opts.musicPath && fs.existsSync(opts.musicPath)) {
    args.push('-c:a', 'aac', '-shortest', '-b:a', '160k');
  }
  args.push('-movflags', '+faststart', opts.outputPath);
  await run(opts.ffmpeg, args, 120_000);
  opts.onProgress?.(90, 'Exportación de respaldo lista');
}
