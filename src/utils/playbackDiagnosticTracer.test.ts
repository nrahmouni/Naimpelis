import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  beginPlaybackTrace,
  getActivePlaybackDiagnosticError,
  markPlaybackTraceError,
  markPlaybackTraceFailover,
  markPlaybackTracePlaying,
  markPlaybackTraceRebuffer,
  resetPlaybackTracerForTests,
} from './playbackDiagnosticTracer.ts';

test('getActivePlaybackDiagnosticError clears stale manifestLoadTimeOut once failover starts playing', () => {
  resetPlaybackTracerForTests();
  beginPlaybackTrace({
    channelId: 'tdt-antena3',
    title: 'Antena 3',
    contentType: 'live',
    trigger: 'tdt_click',
    trackCount: 3,
    activeTrackIndex: 0,
    sourceUrl: '/api/providers/live/24tv/182817.m3u8',
  });

  markPlaybackTraceError('hls:networkError', { details: 'manifestLoadTimeOut' }, true);
  assert.equal(getActivePlaybackDiagnosticError(), 'manifestLoadTimeOut');

  markPlaybackTraceFailover({
    reason: 'live_http_manifestLoadTimeOut',
    fromTrackIndex: 0,
    toTrackIndex: 1,
    nextSourceUrl: '/api/belix/stream/743023.m3u8',
  });
  assert.equal(getActivePlaybackDiagnosticError(), 'live_http_manifestLoadTimeOut');

  markPlaybackTracePlaying({ videoWidth: 1280, videoHeight: 720, readyState: 4, bufferedAheadSec: 6 });
  assert.equal(getActivePlaybackDiagnosticError(), null);

  // Subsequent error on the active track is still reported until playback recovers
  markPlaybackTraceRebuffer('waiting');
  markPlaybackTraceError('hls:networkError', { details: 'levelLoadTimeOut' }, false);
  assert.equal(getActivePlaybackDiagnosticError(), 'levelLoadTimeOut');

  markPlaybackTracePlaying({ videoWidth: 1280, videoHeight: 720, readyState: 4, bufferedAheadSec: 8 });
  assert.equal(getActivePlaybackDiagnosticError(), null);

  resetPlaybackTracerForTests();
});
