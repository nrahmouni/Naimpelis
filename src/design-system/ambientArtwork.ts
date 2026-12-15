// Reuse the decoded frame. A cross-origin image can still be painted on a
// display-only canvas even when the browser blocks reading its pixels.
export function dominantTint(pixels: Uint8ClampedArray) {
  const bins = new Map<number, number[]>();
  let best: number[] | undefined;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
    const peak = Math.max(r,g,b);
    if (pixels[i+3] < 128 || peak < 36 || Math.min(r,g,b) > 226) continue;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) ?? [0,0,0,0];
    bin[0] += r;
    bin[1] += g;
    bin[2] += b;
    bin[3]++;
    bins.set(key, bin);
    if (!best || bin[3] > best[3]) best = bin;
  }
  if (!best) return null;
  const scale = Math.min(2, 178 * best[3] / Math.max(best[0],best[1],best[2]));
  return best.slice(0,3).map(v => Math.round(v / best![3] * scale));
}

export function paintAmbient(image: HTMLImageElement) {
  const output = image.closest('.rtv-art-frame')?.querySelector('canvas');
  if (!output || !image.naturalWidth) return;
  const header = image.closest('.rtv-app-main')?.querySelector<HTMLCanvasElement>('.rtv-header-light');
  const sample = document.createElement('canvas');
  sample.width = sample.height = 16;
  const ctx = sample.getContext('2d');
  const paint = output.getContext('2d');
  if (!ctx || !paint) return;
  try {
    ctx.drawImage(image, 0, 0, 16, 16);
    const rgb = dominantTint(ctx.getImageData(0, 0, 16, 16).data);
    if (rgb) {
      paint.fillStyle = 'rgb(' + rgb.join(',') + ')';
      paint.fillRect(0,0,1,1);
      header?.getContext('2d')?.drawImage(output,0,0);
      return;
    }
  } catch {
    // No second request or change to the original image's CORS settings.
  }
  paint.drawImage(sample,0,0,1,1);
  header?.getContext('2d')?.drawImage(output,0,0);
}
