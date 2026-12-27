import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { FFMPEG_BIN } from '../../routes/proxies/proxyUtils.ts';

export type SourceProgress = (message: string, progress: number) => void;

// FFmpeg reports media time, not the unreliable Content-Length of an HLS playlist.
export function transfer(
  args: string[],
  seconds: number,
  provider: string,
  signal: AbortSignal,
  report: SourceProgress,
) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      FFMPEG_BIN,
      ['-nostdin', '-v', 'error', '-y', '-progress', 'pipe:1', '-nostats', ...args],
      { signal, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let lastMediaUs = 0,
      lastChange = Date.now(),
      lastUpdate = 0,
      stalled = false;
    const started = Date.now();
    const guard = setInterval(() => {
      if (Date.now() - lastChange > 45000 || Date.now() - started > 3600000) {
        stalled = true;
        child.kill('SIGKILL');
      }
    }, 2000);
    const lines = createInterface({ input: child.stdout });
    let failure: unknown;
    lines.on('line', (line) => {
      if (!line.startsWith('out_time_us=') || signal.aborted || failure) return;
      const time = Number(line.slice(12));
      if (!Number.isFinite(time) || time <= lastMediaUs) return;
      lastMediaUs = time;
      lastChange = Date.now();
      const fraction = Math.min(0.99, time / (seconds * 1e6));
      if (lastChange - lastUpdate < 2000 && fraction < 0.99) return;
      lastUpdate = lastChange;
      try {
        report(
          provider + ' · Preparando vídeo ' + Math.floor(fraction * 100) + ' %',
          4 + Math.floor(5 * fraction),
        );
      } catch (e) {
        failure = e;
        child.kill('SIGKILL');
      }
    });
    child.on('error', (e) => {
      failure = e;
    });
    child.once('close', (code) => {
      clearInterval(guard);
      lines.close();
      if (signal.aborted) return reject(signal.reason);
      if (failure) return reject(failure);
      if (stalled || code !== 0) return reject(new Error(stalled ? 'transfer_timeout' : 'transfer_failed'));
      resolve();
    });
  });
}
