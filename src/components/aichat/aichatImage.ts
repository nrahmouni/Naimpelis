const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.82;

export function isLikelyImageFile(file: File): boolean {
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  if (IMAGE_EXT.test(file.name || '')) return true;
  return !type || type === 'application/octet-stream';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] || '';
  return Math.floor((base64.length * 3) / 4);
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to HTMLImageElement for HEIC/odd Android MIME types.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode'));
      img.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sourceSize(source: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  if ('width' in source && 'height' in source) {
    return { width: source.width, height: source.height };
  }
  return { width: 0, height: 0 };
}

export async function compressImageFile(file: File): Promise<{ dataUrl: string; bytes: number; width: number; height: number }> {
  if (!isLikelyImageFile(file)) {
    throw new Error('El archivo no parece una imagen. Prueba JPG, PNG, WEBP, GIF o HEIC.');
  }
  let decoded: ImageBitmap | HTMLImageElement;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error('No se pudo leer la imagen. En Android, prueba a guardarla como JPG e inténtalo de nuevo.');
  }
  const { width, height } = sourceSize(decoded);
  if (!width || !height) {
    throw new Error('La imagen no tiene un tamaño válido.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador no puede comprimir la imagen.');
  ctx.drawImage(decoded, 0, 0, targetW, targetH);
  if ('close' in decoded && typeof decoded.close === 'function') decoded.close();
  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  if (!dataUrl.startsWith('data:image/jpeg')) {
    throw new Error('No se pudo comprimir la imagen.');
  }
  return { dataUrl, bytes: dataUrlBytes(dataUrl), width: targetW, height: targetH };
}
