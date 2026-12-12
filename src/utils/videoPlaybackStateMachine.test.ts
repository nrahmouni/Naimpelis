import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  acquireSingleHardwareDecoder,
  classifyHttpOrMediaFailure,
  classifyYouTubeEmbedError,
  computeRetryBackoffMs,
  createPlaylistSequenceTracker,
  createPtsDiscontinuityGuard,
  detectHlsPlatformStrategy,
  findNextBufferedGapJumpSec,
  formatYouTubeEmbedErrorMessage,
  getActiveHardwareDecoderSlot,
  normalizeAndValidateVideoSource,
  playbackFsmTransition,
  probeCodecSupport,
  releaseHardwareDecoder,
  resolvePlaybackModeFromTrack,
  selectNextAlternativeTrackIndex,
  selectPlayableHlsLevelIndices,
  shouldUseLowMemoryTvBuffer,
} from './videoPlaybackStateMachine';
import type { StreamTrack } from '../types';

test('detectHlsPlatformStrategy selects native_hls for Safari/iOS and smart TV live feeds', () => {
  assert.equal(
    detectHlsPlatformStrategy({
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
      canPlayNativeHls: true,
      hlsJsSupported: true,
      isTvMode: false,
      url: 'https://example.com/live/master.m3u8',
    }),
    'native_hls'
  );

  assert.equal(
    detectHlsPlatformStrategy({
      ua: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36',
      maxTouchPoints: 0,
      canPlayNativeHls: true,
      hlsJsSupported: true,
      isTvMode: true,
      url: '/api/dvb-live/antena3/master.m3u8',
    }),
    'native_hls'
  );
});

test('detectHlsPlatformStrategy selects hls_js for Desktop Chrome and falls back cleanly', () => {
  assert.equal(
    detectHlsPlatformStrategy({
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36',
      maxTouchPoints: 0,
      canPlayNativeHls: false,
      hlsJsSupported: true,
      isTvMode: false,
      url: 'https://cdn.example.com/stream.m3u8',
    }),
    'hls_js'
  );

  assert.equal(
    detectHlsPlatformStrategy({
      ua: 'LegacyDevice',
      maxTouchPoints: 0,
      canPlayNativeHls: false,
      hlsJsSupported: false,
      isTvMode: false,
      url: 'https://cdn.example.com/stream.m3u8',
    }),
    'unsupported'
  );
});

test('normalizeAndValidateVideoSource accepts valid URLs and rejects unsafe/empty inputs', () => {
  assert.deepEqual(normalizeAndValidateVideoSource('  /api/dvb-live/la1/index.m3u8  ', 'hls'), {
    valid: true,
    normalizedUrl: '/api/dvb-live/la1/index.m3u8',
  });

  assert.deepEqual(normalizeAndValidateVideoSource('blob:https://app.local/1234', 'direct'), {
    valid: true,
    normalizedUrl: 'blob:https://app.local/1234',
  });

  assert.deepEqual(
    normalizeAndValidateVideoSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'),
    {
      valid: true,
      normalizedUrl: 'dQw4w9WgXcQ',
    }
  );

  assert.deepEqual(normalizeAndValidateVideoSource('   ', 'hls'), {
    valid: false,
    normalizedUrl: '',
    reason: 'empty',
  });

  assert.deepEqual(normalizeAndValidateVideoSource('javascript:alert(1)', 'direct'), {
    valid: false,
    normalizedUrl: '',
    reason: 'unsafe_scheme',
  });

  assert.deepEqual(normalizeAndValidateVideoSource('not a valid url', 'direct'), {
    valid: false,
    normalizedUrl: '',
    reason: 'malformed_url',
  });
});

test('computeRetryBackoffMs caps bounded exponential backoff', () => {
  assert.equal(computeRetryBackoffMs(0, 600, 8000), 600);
  assert.equal(computeRetryBackoffMs(1, 600, 8000), 1200);
  assert.equal(computeRetryBackoffMs(2, 600, 8000), 2400);
  assert.equal(computeRetryBackoffMs(3, 600, 8000), 4800);
  assert.equal(computeRetryBackoffMs(10, 600, 8000), 8000);
});

test('selectNextAlternativeTrackIndex skips failed URLs and wraps around', () => {
  const tracks: StreamTrack[] = [
    { id: 't0', label: 'Primary', lang: 'es', sourceUrl: 'https://a.example/0.m3u8', resolverType: 'direct_hls' },
    { id: 't1', label: 'Backup 1', lang: 'es', sourceUrl: 'https://a.example/1.m3u8', resolverType: 'direct_hls' },
    { id: 't2', label: 'Backup 2', lang: 'es', sourceUrl: 'https://a.example/2.m3u8', resolverType: 'direct_hls' },
  ];
  const failed = new Set<string>(['https://a.example/1.m3u8']);
  assert.equal(selectNextAlternativeTrackIndex(tracks, 0, failed), 2);

  failed.add('https://a.example/2.m3u8');
  assert.equal(selectNextAlternativeTrackIndex(tracks, 0, failed), null);
});

test('shouldUseLowMemoryTvBuffer detects Tizen/webOS and explicit TV mode', () => {
  assert.equal(shouldUseLowMemoryTvBuffer('Tizen 6.5', false), true);
  assert.equal(shouldUseLowMemoryTvBuffer('Web0S', false), true);
  assert.equal(shouldUseLowMemoryTvBuffer('Chrome/126', true), true);
  assert.equal(shouldUseLowMemoryTvBuffer('Chrome/126 Windows', false), false);
});

test('classifyYouTubeEmbedError classifies blocked embed codes cleanly', () => {
  assert.equal(classifyYouTubeEmbedError(100).reason, 'not_found');
  assert.equal(classifyYouTubeEmbedError(150).reason, 'embed_blocked');
  assert.equal(classifyYouTubeEmbedError(153).reason, 'embed_blocked');
  assert.equal(classifyYouTubeEmbedError(5).reason, 'playback_error');
  assert.ok(formatYouTubeEmbedErrorMessage(150).length > 10);
});

test('resolvePlaybackModeFromTrack maps resolverType accurately', () => {
  assert.equal(
    resolvePlaybackModeFromTrack({ id: '1', label: 'HLS', lang: 'es', sourceUrl: 'https://a.example/x.m3u8', resolverType: 'direct_hls' }, 'direct'),
    'hls'
  );
  assert.equal(
    resolvePlaybackModeFromTrack({ id: '2', label: 'YT', lang: 'es', sourceUrl: 'https://youtu.be/dQw4w9WgXcQ', resolverType: 'youtube' }, 'direct'),
    'youtube'
  );
  assert.equal(
    resolvePlaybackModeFromTrack({ id: '3', label: 'MP4', lang: 'es', sourceUrl: 'https://a.example/v.mp4', resolverType: 'direct_mp4' }, 'hls'),
    'direct'
  );
  assert.equal(resolvePlaybackModeFromTrack(undefined, 'hls'), 'hls');
});

test('probeCodecSupport rejects silent Dolby AC-3 / E-AC-3 levels when browser lacks audio decoder', () => {
  const onlyAacBrowser = (mime: string) => {
    const match = mime.match(/codecs="([^"]+)"/i);
    if (!match) return false;
    return match[1]
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .every((c) => c.startsWith('avc1') || c.startsWith('mp4a'));
  };

  const dolbyProbe = probeCodecSupport(
    { videoCodec: 'avc1.640028', audioCodec: 'ec-3' },
    onlyAacBrowser
  );
  assert.equal(dolbyProbe.supported, false);
  assert.equal(dolbyProbe.videoSupported, true);
  assert.equal(dolbyProbe.audioSupported, false);
  assert.equal(dolbyProbe.silentDolbyRejected, true);
  assert.equal(dolbyProbe.reason, 'codec_unsupported');

  const levelSplit = selectPlayableHlsLevelIndices(
    [
      { videoCodec: 'avc1.640028', audioCodec: 'ec-3' },
      { videoCodec: 'avc1.64001f', audioCodec: 'mp4a.40.2' },
    ],
    onlyAacBrowser
  );
  assert.deepEqual(levelSplit.playableIndices, [1]);
  assert.deepEqual(levelSplit.unsupportedIndices, [0]);
  assert.deepEqual(levelSplit.silentAudioIndices, [0]);
});

test('createPlaylistSequenceTracker flags stale live playlists without falsely flagging progressing ones', () => {
  const tracker = createPlaylistSequenceTracker({ staleThresholdCount: 3, staleMinMs: 9000 });
  assert.equal(tracker.observe({ endSN: 100, totalDuration: 24, targetDurationSec: 4, isLive: true, nowMs: 1000 }).stale, false);
  assert.equal(tracker.observe({ endSN: 100, totalDuration: 24, targetDurationSec: 4, isLive: true, nowMs: 5000 }).stale, false);
  assert.equal(tracker.observe({ endSN: 100, totalDuration: 24, targetDurationSec: 4, isLive: true, nowMs: 9000 }).stale, false);
  const res = tracker.observe({ endSN: 100, totalDuration: 24, targetDurationSec: 4, isLive: true, nowMs: 13000 });
  assert.equal(res.stale, true);

  // Advancing sequence resets staleness
  const recovered = tracker.observe({ endSN: 101, totalDuration: 28, targetDurationSec: 4, isLive: true, nowMs: 14000 });
  assert.equal(recovered.stale, false);
  assert.equal(recovered.stagnantUpdates, 0);
});

test('createPtsDiscontinuityGuard jumps buffer holes and blacklists broken renditions before failover', () => {
  const guard = createPtsDiscontinuityGuard({ maxLevelRecoveries: 2 });
  const gapSec = findNextBufferedGapJumpSec(
    [
      { start: 0, end: 10 },
      { start: 11.2, end: 18 },
    ],
    10.1
  );
  assert.ok(gapSec !== null && Math.abs(gapSec - 11.24) < 1e-6);

  assert.equal(
    guard.recordMediaFault({
      detail: 'bufferSeekOverHole',
      hasBufferedHoleAhead: true,
      nowMs: 1000,
    }),
    'jump_hole'
  );

  // First fault on same frag triggers recover, repeat blacklists level when alternatives exist
  assert.equal(
    guard.recordMediaFault({
      detail: 'fragParsingError',
      level: 2,
      fragSn: 55,
      hasAlternativeLevels: true,
      nowMs: 2000,
    }),
    'recover_media'
  );
  assert.equal(
    guard.recordMediaFault({
      detail: 'fragParsingError',
      level: 2,
      fragSn: 55,
      hasAlternativeLevels: true,
      nowMs: 3000,
    }),
    'blacklist_level'
  );
  assert.equal(guard.isLevelBlacklisted(2), true);
});

test('classifyHttpOrMediaFailure distinguishes signed URL expiry, range absence, CORS, codecs, and abort', () => {
  assert.equal(classifyHttpOrMediaFailure({ aborted: true }).kind, 'abort');
  const expired = classifyHttpOrMediaFailure({ httpStatus: 403 });
  assert.equal(expired.kind, 'signed_url_expired');
  assert.equal(expired.requiresReResolution, true);

  assert.equal(
    classifyHttpOrMediaFailure({ httpStatus: 200, isRangeRequest: true, acceptRangesHeader: 'none' }).kind,
    'range_unsupported'
  );
  assert.equal(
    classifyHttpOrMediaFailure({ httpStatus: 0, isCrossOrigin: true }).kind,
    'cors_blocked'
  );
  assert.equal(
    classifyHttpOrMediaFailure({ mediaErrorCode: 4 }).kind,
    'codec_unsupported'
  );
  assert.equal(
    classifyHttpOrMediaFailure({ mediaErrorCode: 3 }).kind,
    'pts_discontinuity'
  );
});

test('playbackFsmTransition handles aborts silently and exhausts bounded recovery attempts', () => {
  const aborted = playbackFsmTransition({ status: 'loading' }, { type: 'FAIL', kind: 'abort', message: 'aborted' });
  assert.deepEqual(aborted, { status: 'idle' });

  const r1 = playbackFsmTransition({ status: 'playing' }, { type: 'RECOVER', kind: 'playlist_stale', maxAttempts: 2 });
  assert.deepEqual(r1, { status: 'recovering', attempt: 1, maxAttempts: 2, reason: 'playlist_stale' });
  const r2 = playbackFsmTransition(r1, { type: 'RECOVER', kind: 'playlist_stale', maxAttempts: 2 });
  assert.deepEqual(r2, { status: 'recovering', attempt: 2, maxAttempts: 2, reason: 'playlist_stale' });
  const r3 = playbackFsmTransition(r2, { type: 'RECOVER', kind: 'playlist_stale', maxAttempts: 2 });
  assert.equal(r3.status, 'error');
  if (r3.status === 'error') {
    assert.equal(r3.kind, 'playlist_stale');
  }
});

test('acquireSingleHardwareDecoder evicts previous decoder slot cleanly before mounting next preview', () => {
  const events: string[] = [];
  const releaseFirst = acquireSingleHardwareDecoder('main-hls', () => {
    events.push('released:main-hls');
  });
  assert.equal(getActiveHardwareDecoderSlot(), 'main-hls');

  const releaseSecond = acquireSingleHardwareDecoder('goal-replay-preview', () => {
    events.push('released:goal-replay-preview');
  });
  assert.equal(getActiveHardwareDecoderSlot(), 'goal-replay-preview');
  assert.deepEqual(events, ['released:main-hls']);

  // Calling stale releaser must be a no-op
  releaseFirst();
  assert.equal(getActiveHardwareDecoderSlot(), 'goal-replay-preview');

  releaseSecond();
  assert.equal(getActiveHardwareDecoderSlot(), null);
  assert.deepEqual(events, ['released:main-hls', 'released:goal-replay-preview']);

  releaseHardwareDecoder();
  assert.equal(getActiveHardwareDecoderSlot(), null);
});
