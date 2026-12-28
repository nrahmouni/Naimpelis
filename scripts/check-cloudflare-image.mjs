/** Test the configured Workers AI account. Never print tokens, account IDs or server bodies. */
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const model = '@cf/black-forest-labs/flux-1-schnell';
const prompt = 'Portrait of a cheerful golden retriever dog sitting on a green meadow, warm afternoon sunlight, no text';

export async function checkCloudflareImage({ env = process.env, request = fetch, generate = false, output } = {}) {
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !token) throw new Error('missing_credentials');
  const base = 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(account) + '/ai/';
  const call = (path, body) => request(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(body ? 45000 : 10000),
  });
  const catalog = await call('models/search?search=flux-1-schnell');
  if (!catalog.ok) return { phase: 'catalog', status: catalog.status };
  const data = await catalog.json();
  if (!Array.isArray(data.result) || !data.result.some(item => item.name === model)) {
    return { phase: 'catalog', status: catalog.status, found: false };
  }
  if (!generate) return { phase: 'catalog', status: catalog.status, found: true, model };
  // Explicit deployment-owner attestation is necessary: an AI-only token cannot read billing.
  if (env.CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED !== '1') throw new Error('free_plan_not_confirmed');
  const response = await call('run/' + model, { prompt, steps: 4 });
  if (!response.ok) return { phase: 'generate', status: response.status };
  const image = response.headers.get('content-type')?.startsWith('image/')
    ? Buffer.from(await response.arrayBuffer())
    : Buffer.from((await response.json()).result?.image || '', 'base64');
  if (image.length < 256 || image.length > 10 * 1024 * 1024) throw new Error('invalid_image_size');
  const probe = spawnSync('ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'pipe', '-f', 'image2pipe', '-show_entries',
    'stream=codec_name,width,height', '-of', 'json', 'pipe:0',
  ], { input: image, timeout: 5000 });
  if (probe.status !== 0) throw new Error('image_probe_failed');
  const info = JSON.parse(probe.stdout.toString()).streams?.[0];
  if (!['mjpeg','png','webp'].includes(info?.codec_name) || !(info.width > 0 && info.height > 0)) {
    throw new Error('invalid_image');
  }
  if (output) await writeFile(output, image, { mode: 0o600, flag: 'wx' });
  return { phase: 'generate', status: response.status, model, bytes: image.length, ...info };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await checkCloudflareImage({ generate: process.argv[2] === '--generate', output: process.argv[3] });
    console.log(JSON.stringify(report));
    if (report.status !== 200 || report.found === false) process.exitCode = 1;
  } catch (error) {
    const safeErrors = ['missing_credentials','free_plan_not_confirmed','invalid_image_size','image_probe_failed','invalid_image'];
    console.error(safeErrors.includes(error.message) ? error.message : 'check_failed');
    process.exitCode = 1;
  }
}
