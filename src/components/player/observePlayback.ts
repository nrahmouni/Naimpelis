import { markPlaybackTraceEvent } from '../../utils/playbackDiagnosticTracer';

function tail(ranges: TimeRanges) {
  const values: string[] = [];
  for (let i = Math.max(0, ranges.length - 3); i < ranges.length; ++i) {
    values.push(ranges.start(i).toFixed(2) + '-' + ranges.end(i).toFixed(2));
  }
  return values.join(',');
}

/** One listener set per source. Never serialize media URLs or event payloads. */
export function observePlayback(video: HTMLVideoElement, generation: number) {
  const events = ['loadstart', 'emptied', 'loadedmetadata', 'canplay', 'playing', 'waiting',
    'stalled', 'pause', 'seeking', 'seeked', 'ended', 'error', 'timeupdate'];
  const last = new Map<string, number>();
  const record = ({ type }: Event) => {
    const now = Date.now();
    if (now - (last.get(type) ?? 0) < (type === 'timeupdate' ? 15000 : 500)) return;
    last.set(type, now);
    try {
      markPlaybackTraceEvent('media_' + type, {
        generation, ct: video.currentTime, rate: video.playbackRate,
        ready: video.readyState, network: video.networkState,
        frames: video.getVideoPlaybackQuality?.().totalVideoFrames ?? -1,
        buffered: tail(video.buffered), seekable: tail(video.seekable),
      });
    } catch { /* detached MediaSource */ }
  };
  events.forEach(name => video.addEventListener(name, record));
  return () => {
    events.forEach(name => video.removeEventListener(name, record));
    markPlaybackTraceEvent('engine_cleanup', { generation, ct: video.currentTime });
  };
}
