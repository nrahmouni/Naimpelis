import { useLayoutEffect, useRef, useState } from 'react';
import { classifyLiveFramePixels } from './hlsHealthWatchdog';

export type LivePictureState = 'pending' | 'ready' | 'uninspectable' | 'corrupt';
export const CORRUPT_PRESENTATION_EVENT = 'riffan-corrupt-presentation';

/** Small local sample; no extra decoder or request to the source. */
export function useLivePresentationGate(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  url: string,
  enabled: boolean,
  extracting: boolean,
  failed: boolean,
  live = true
): LivePictureState {
  const [snapshot, setSnapshot] = useState<{url:string;state:LivePictureState}>({url:'',state:'pending'});
  const extractingRef = useRef(extracting);
  extractingRef.current = extracting;
  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!enabled || !video || !url || failed) return;
    let disposed = false;
    let notified = false;
    let lastTime = -1;
    let good = 0;
    let bad = 0;
    let unreadable = 0;
    let state: LivePictureState = 'pending';
    let canvasBlocked = false;
    const canvas = document.createElement('canvas');
    canvas.width = 32; canvas.height = 18;
    const ctx = live ? canvas.getContext('2d', {willReadFrequently:true}) : null;
    const publish = (next: LivePictureState) => {
      if (disposed || next === state) return;
      state = next; setSnapshot({url,state:next});
    };
    const reset = () => {
      good = bad = unreadable = 0; lastTime = -1; notified = false;
      canvasBlocked = false;
      // Reset the canvas origin-clean flag on a new media source.
      canvas.width = 32;
      state = 'pending'; setSnapshot({url,state:'pending'});
    };
    reset();
    const tick = () => {
      if (disposed || extractingRef.current || document.visibilityState === 'hidden' ||
          video.paused || video.ended || video.seeking || video.readyState < 2 ||
          video.videoWidth < 16 || video.videoHeight < 16) return;
      const mediaTime = video.currentTime;
      if (lastTime >= 0 && Math.abs(mediaTime-lastTime) < .035) return;
      lastTime = mediaTime;
      // Pixel inspection is a startup compatibility check, not a reason to
      // interrupt a session that already presented usable video.
      if (state === 'ready' || state === 'uninspectable') return;
      // A film may legitimately start with a still studio logo or a black frame.
      // For VOD require advancing media time, not a particular image color.
      if (!live) {
        if (++good >= 2) publish('ready');
        return;
      }
      let result: ReturnType<typeof classifyLiveFramePixels> | null = null;
      if (ctx && !canvasBlocked) {
        try {
          ctx.drawImage(video,0,0,32,18);
          result = classifyLiveFramePixels(ctx.getImageData(0,0,32,18).data);
        } catch { canvasBlocked = true; }
      }
      if (!result) {
        good = bad = 0;
        if (++unreadable >= 3 && state !== 'corrupt') publish('uninspectable');
      } else if (result.corrupt) {
        good = unreadable = 0;
        bad++;
        // Uniform pixels with an advancing clock are not a decoder failure.
        if (bad >= 10 && !video.error) {
          publish('uninspectable');
        } else if (bad >= 10 && !notified) {
          publish('corrupt');
          notified = true;
          video.dispatchEvent(new Event(CORRUPT_PRESENTATION_EVENT));
        }
      } else {
        bad = unreadable = 0;
        if (++good >= 2) { notified = false; publish('ready'); }
      }
    };
    const resetTimeSample = () => { lastTime = -1; good = 0; bad = 0; unreadable = 0; };
    video.addEventListener('seeking',resetTimeSample);
    video.addEventListener('loadstart',reset);
    video.addEventListener('emptied',reset);
    const interval = window.setInterval(tick,220);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      video.removeEventListener('seeking',resetTimeSample);
      video.removeEventListener('loadstart',reset);
      video.removeEventListener('emptied',reset);
    };
  },[url,enabled,failed,videoRef,live]);
  return enabled && !failed && snapshot.url === url ? snapshot.state : 'pending';
}
