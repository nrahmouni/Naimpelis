/**
 * Instant Clip Engine (Client-Side Canvas/MediaRecorder rolling buffer)
 * Captures 15s to 30s clips from the HTML5 video element with 16:9 / 9:16 crop,
 * RiffanTV watermark logo badge, audio track capture, and direct sharing.
 */

export interface ClipCaptureOptions {
  videoElement: HTMLVideoElement;
  durationSec: number; // e.g. 15 or 30
  aspectRatio: '16:9' | '9:16';
  title?: string;
  watermarkText?: string;
  onProgress?: (pct: number) => void;
}

export interface GeneratedClipResult {
  blob: Blob;
  blobUrl: string;
  fileName: string;
  durationSec: number;
  aspectRatio: '16:9' | '9:16';
}

export function isMediaRecorderSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
}

export function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

export async function recordInstantClipFromVideo({
  videoElement,
  durationSec = 15,
  aspectRatio = '16:9',
  title = 'RiffanTV Highlights',
  watermarkText = 'RiffanTV LIVE',
  onProgress,
}: ClipCaptureOptions): Promise<GeneratedClipResult> {
  if (!videoElement) {
    throw new Error('Video element not available');
  }

  const targetWidth = aspectRatio === '9:16' ? 720 : 1280;
  const targetHeight = aspectRatio === '9:16' ? 1280 : 720;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context not supported');

  const canvasStream = canvas.captureStream(30);

  // Robust audio stream capture
  try {
    const elWithCapture = videoElement as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const streamFn = elWithCapture.captureStream || elWithCapture.mozCaptureStream;
    if (typeof streamFn === 'function') {
      const vidStream = streamFn.call(videoElement);
      const audioTracks = vidStream.getAudioTracks();
      if (audioTracks.length > 0) {
        canvasStream.addTrack(audioTracks[0]);
      }
    } else {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        const dest = audioCtx.createMediaStreamDestination();
        const source = audioCtx.createMediaElementSource(videoElement);
        source.connect(dest);
        source.connect(audioCtx.destination);
        const audioTracks = dest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          canvasStream.addTrack(audioTracks[0]);
        }
      }
    }
  } catch {
    // Cross-origin audio or capture restriction fallback
  }

  const mimeType = getSupportedMimeType();
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise((resolve, reject) => {
    let animId: number;
    const startTime = Date.now();
    const totalMs = durationSec * 1000;

    const drawFrame = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(100, Math.round((elapsed / totalMs) * 100));
      if (onProgress) onProgress(progress);

      if (videoElement.readyState >= 2) {
        const vw = videoElement.videoWidth || 1280;
        const vh = videoElement.videoHeight || 720;

        if (aspectRatio === '9:16') {
          ctx.filter = 'blur(18px) brightness(0.55)';
          ctx.drawImage(videoElement, 0, 0, targetWidth, targetHeight);
          ctx.filter = 'none';

          const scale = targetWidth / vw;
          const scaledH = vh * scale;
          const offsetY = (targetHeight - scaledH) / 2;
          ctx.drawImage(videoElement, 0, offsetY, targetWidth, scaledH);
        } else {
          ctx.drawImage(videoElement, 0, 0, targetWidth, targetHeight);
        }

        // Draw RiffanTV Badge & Watermark Logo
        ctx.save();
        ctx.fillStyle = 'rgba(13, 13, 20, 0.78)';
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(24, 24, 190, 42, 12);
        ctx.fill();
        ctx.stroke();

        // Logo icon circle
        ctx.fillStyle = '#9146FF';
        ctx.beginPath();
        ctx.arc(45, 45, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('R', 45, 45);

        // Watermark text
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(watermarkText, 66, 45);

        // Title banner bottom
        if (title) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          ctx.beginPath();
          ctx.roundRect(24, targetHeight - 52, targetWidth - 48, 36, 10);
          ctx.fill();

          ctx.fillStyle = '#E4E4E7';
          ctx.font = '12px sans-serif';
          ctx.fillText(`⚽ ${title.slice(0, 45)}`, 38, targetHeight - 30);
        }
        ctx.restore();
      }

      if (elapsed < totalMs) {
        animId = requestAnimationFrame(drawFrame);
      } else {
        cancelAnimationFrame(animId);
        recorder.stop();
      }
    };

    recorder.onstop = () => {
      const finalBlob = new Blob(chunks, { type: mimeType });
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const safeTitle = title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
      const fileName = `riffan_goal_${safeTitle}_${Date.now()}.${ext}`;
      const blobUrl = URL.createObjectURL(finalBlob);

      resolve({
        blob: finalBlob,
        blobUrl,
        fileName,
        durationSec,
        aspectRatio,
      });
    };

    recorder.onerror = (err) => {
      cancelAnimationFrame(animId);
      reject(err);
    };

    recorder.start(250);
    animId = requestAnimationFrame(drawFrame);
  });
}

export async function shareClipToSocial({
  clip,
  title = 'Gol y repetición en RiffanTV',
  targetUrl,
  platform,
}: {
  clip: GeneratedClipResult;
  title?: string;
  targetUrl?: string;
  platform?: 'whatsapp' | 'telegram' | 'native';
}): Promise<{ shared: boolean; method: 'web_share' | 'link' | 'download' }> {
  const shareText = `¡Repetición instantánea del gol! ⚽🔥 Míralo en RiffanTV: ${targetUrl || 'https://riffantv.com'}`;

  if (
    platform === 'native' &&
    typeof navigator !== 'undefined' &&
    navigator.share &&
    navigator.canShare
  ) {
    try {
      const file = new File([clip.blob], clip.fileName, { type: clip.blob.type });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          text: shareText,
          files: [file],
        });
        return { shared: true, method: 'web_share' };
      }
    } catch {
      // fallback
    }
  }

  if (platform === 'whatsapp') {
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    return { shared: true, method: 'link' };
  }

  if (platform === 'telegram') {
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(targetUrl || window.location.href)}&text=${encodeURIComponent(shareText)}`;
    window.open(tgUrl, '_blank', 'noopener,noreferrer');
    return { shared: true, method: 'link' };
  }

  const a = document.createElement('a');
  a.href = clip.blobUrl;
  a.download = clip.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return { shared: true, method: 'download' };
}
