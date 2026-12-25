import { markPlaybackTraceEvent } from '../../utils/playbackDiagnosticTracer';

type Phase = 'starting' | 'playing' | 'paused' | 'buffering' | 'recovering' | 'switching' | 'ended' | 'error';
type Recovery = { reason: string; run: () => void; needsStop: boolean };

/** One lifetime per media source. UI changes never own recovery or replace the video. */
export function createPlaybackContinuity(video: HTMLVideoElement, generation: number, live: boolean) {
  let phase: Phase = 'starting';
  let presented = false;
  let disposed = false;
  let pending: Recovery | undefined;
  let clock = video.currentTime;
  let lastProgress = performance.now();
  let stableSince = 0;
  let restarted = false;
  let fallbackAttempted = false;
  let onPersistentStop: ((action: 'resume' | 'fallback') => void) | undefined;

  function transition(next: Phase, reason: string) {
    if (disposed || phase === next) return;
    phase = next;
    markPlaybackTraceEvent('continuity', { generation, phase, reason, ct: video.currentTime });
  }
  function suspended() {
    return video.dataset.riffanUserPaused === '1' || video.dataset.riffanVodSeekHold === '1' ||
      video.seeking || video.ended ||
      document.visibilityState === 'hidden' || navigator.onLine === false;
  }
  function resetClock() {
    clock = video.currentTime;
    lastProgress = performance.now();
    stableSince = 0;
  }
  function sample() {
    if (disposed || phase === 'switching') return;
    if (suspended() || (video.paused && !video.error && presented)) {
      resetClock();
      if (video.ended) {
        pending = undefined;
        transition('ended', 'ended');
      } else transition('paused', 'suspended');
      return;
    }
    const now = performance.now();
    if (Math.abs(video.currentTime - clock) >= 0.08 && video.videoWidth > 0 && !video.paused) {
      clock = video.currentTime;
      lastProgress = now;
      presented = true;
      if (!stableSince) stableSince = now;
      if (now - stableSince >= 12000) restarted = fallbackAttempted = false;
      transition('playing', 'clock');
    }
    const frozen = now - lastProgress;
    if (pending) {
      if (pending.needsStop && presented && !video.error && frozen < 2500) return;
      const task = pending;
      pending = undefined;
      resetClock();
      transition('recovering', task.reason);
      task.run();
      return;
    }
    if (!presented || frozen < 2500 || phase === 'error') return;
    stableSince = 0;
    transition('buffering', 'clock_stopped');
    // Live HLS has its own longer thresholds and never uses VOD seek policy.
    if (live || !onPersistentStop) return;
    if (frozen >= 30000 && !fallbackAttempted) {
      fallbackAttempted = true;
      onPersistentStop('fallback');
    } else if (frozen >= 10000 && !restarted) {
      restarted = true;
      onPersistentStop('resume');
    }
  }
  const timer = window.setInterval(sample, 1000);
  const resets = ['pause', 'seeking', 'seeked', 'playing', 'ended'];
  resets.forEach(event => video.addEventListener(event, resetClock));
  document.addEventListener('visibilitychange', resetClock);
  window.addEventListener('online', sample);
  return {
    get started() { return presented; },
    get waiting() { return Boolean(pending); },
    get suspended() { return suspended(); },
    transition,
    noteFragment() {
      // A new segment after a pending network reconnect supersedes that retry.
      if (pending?.reason === 'network_retry') pending = undefined;
    },
    onVodStop(callback: (action: 'resume' | 'fallback') => void) { onPersistentStop = callback; },
    // Fatal errors can stop HLS downloads while several playable segments remain.
    // Keep only one action. A decoder error takes precedence over a network retry.
    schedule(reason: string, run: () => void, needsStop = false) {
      if (disposed || phase === 'switching' || video.ended) return;
      if (pending && !video.error) return;
      pending = { reason, run, needsStop };
      sample();
    },
    dispose() {
      disposed = true;
      pending = undefined;
      onPersistentStop = undefined;
      window.clearInterval(timer);
      resets.forEach(event => video.removeEventListener(event, resetClock));
      document.removeEventListener('visibilitychange', resetClock);
      window.removeEventListener('online', sample);
    },
  };
}
