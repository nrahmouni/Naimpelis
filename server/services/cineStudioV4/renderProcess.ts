import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { FFMPEG_BIN, FFPROBE_BIN } from '../../routes/proxies/proxyUtils.ts';

const exec = promisify(execFile);

// Never propagate command lines (which may include signed URLs) to the API.
async function run(binary: string, args: string[], signal?: AbortSignal, cwd?: string) {
  signal?.throwIfAborted();
  try {
    return await exec(binary, args, {
      cwd,
      signal,
      encoding: 'utf8',
      timeout: binary === FFPROBE_BIN ? 30_000 : 600_000,
      maxBuffer: 4 * 1024 * 1024,
      killSignal: 'SIGKILL',
    });
  } catch (error) {
    signal?.throwIfAborted();
    const code = (error as NodeJS.ErrnoException).code;
    throw new Error(`${binary === FFPROBE_BIN ? 'ffprobe' : 'ffmpeg'}: ${code ?? 'timeout'}`);
  }
}

export function ffmpeg(args: string[], signal?: AbortSignal, cwd?: string) {
  return run(
    FFMPEG_BIN,
    [
      '-nostdin',
      '-hide_banner',
      '-nostats',
      '-y',
      '-filter_complex_threads',
      '2',
      '-filter_threads',
      '2',
      '-threads',
      '0',
      ...args,
    ],
    signal,
    cwd,
  );
}

interface Stream {
  width: number;
  height: number;
  codec_name: string;
  codec_type: string;
  sample_rate: string;
  pix_fmt: string;
  avg_frame_rate: string;
  r_frame_rate: string;
  duration: string;
  start_time: string;
  nb_frames: string;
}

export async function inspect(file: string, signal?: AbortSignal) {
  const { stdout } = await run(
    FFPROBE_BIN,
    ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file],
    signal,
  );
  const { streams, format } = JSON.parse(stdout) as { streams: Stream[]; format: { duration: string } };
  return {
    video: streams.find((s) => s.codec_type === 'video'),
    audio: streams.find((s) => s.codec_type === 'audio'),
    durationMs: Math.round(Number(format.duration) * 1000),
  };
}
