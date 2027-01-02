import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  computeEffectiveHlsBufferLimits,
  computeQuotaStepDownConfig,
  computeVodBufferBudget,
  isPlaybackActivelyAdvancing,
  isTrackSessionVerified,
  isVodStartupOrResumeFrozen,
  pickVodTrackSwitchResumeSec,
  shouldForceVodDomSeek,
  shouldReleaseVodInitialPrebuffer,
  shouldReleaseVodSeekPrebuffer,
} from './playbackRecoveryPolicy';
import { getAudioPresetLabel } from '../../utils/playerAudioPresets';
import {
  beginPlaybackTrace,
  getActivePlaybackDiagnosticError,
  markPlaybackTraceError,
  markPlaybackTracePlaying,
  resetPlaybackTracerForTests,
} from '../../utils/playbackDiagnosticTracer';
import {
  compactTrackPillLabel,
  disambiguateTrackLabels,
  extractDistinguishingTrackName,
  sanitizeUserFacingSourceLabel,
} from './trackLabelUtils';

test('sanitizeUserFacingSourceLabel removes empty parentheses and orphaned middots', () => {
  assert.equal(
    sanitizeUserFacingSourceLabel(
      'Servidor ocupado o no disponible: Español Latino HD · GnulaHD (VidHide)',
      'Fuente'
    ),
    'Servidor ocupado o no disponible: Español Latino'
  );
  assert.equal(
    sanitizeUserFacingSourceLabel('Español Latino · ()', 'Fuente'),
    'Español Latino'
  );
  assert.equal(
    sanitizeUserFacingSourceLabel('GnulaHD (Vidara)', 'Servidor'),
    'Servidor'
  );
});

test('extractDistinguishingTrackName labels Xtream provider tracks and container clearly', () => {
  assert.equal(
    extractDistinguishingTrackName(
      {
        id: 'prov-1',
        label: '12 12 12 1x01',
        sourceUrl: '/api/providers/series-stream/belix-tv/12345.mkv?remux=1',
        resolverType: 'direct_mp4',
      },
      8,
      'es'
    ),
    'Belix Tv · MKV'
  );
});

test('extractDistinguishingTrackName prefers real host URL over gnula-vidhide id family', () => {
  assert.equal(
    extractDistinguishingTrackName(
      {
        id: 'gnula-vidhide-523922-lat-1',
        label: 'Español Latino HD · GnulaHD',
        sourceUrl: 'https://vidara.to/e/iUDhr16x577g0',
        resolverType: 'vidhide_hls',
      },
      3,
      'es'
    ),
    'GnulaHD · Vidara'
  );
  assert.equal(
    extractDistinguishingTrackName(
      {
        id: 'gnula-vidhide-523922-es-2',
        label: 'Castellano HD · GnulaHD',
        sourceUrl: 'https://bysevepoin.com/e/gap6rtee2n62',
        resolverType: 'vidhide_hls',
      },
      1,
      'es'
    ),
    'GnulaHD · Byse'
  );
});

test('disambiguateTrackLabels numbers duplicate server names while keeping unique labels clean', () => {
  assert.deepEqual(
    disambiguateTrackLabels([
      'GnulaHD · Vidara',
      'GnulaHD · VidHide',
      'GnulaHD · VidHide',
      'GnulaHD · VOE',
    ]),
    [
      'GnulaHD · Vidara',
      'GnulaHD · VidHide 1',
      'GnulaHD · VidHide 2',
      'GnulaHD · VOE',
    ]
  );
});

test('compactTrackPillLabel shortens provider/host labels for mobile pills', () => {
  assert.equal(compactTrackPillLabel('GnulaHD · Vidara'), 'Vidara');
  assert.equal(compactTrackPillLabel('GnulaHD · VidHide 2'), 'VidHide 2');
  assert.equal(compactTrackPillLabel('Movidy · #3'), 'Movidy');
  assert.equal(compactTrackPillLabel('Fuente 9'), 'Fuente 9');
});

test('computeVodBufferBudget caps mobile VOD quota below desktop MSE pressure', () => {
  const mobile = computeVodBufferBudget({ isTvClient: false, isMobileClient: true });
  const desktop = computeVodBufferBudget({ isTvClient: false, isMobileClient: false });
  assert.equal(mobile.maxBufferLength, 60);
  assert.equal(mobile.maxMaxBufferLength, 120);
  assert.equal(mobile.maxBufferSize, 75_000_000);
  assert.equal(mobile.backBufferLength, 15);
  assert.equal(desktop.maxBufferLength, 120);
  assert.equal(desktop.maxMaxBufferLength, 240);
  assert.ok(desktop.maxBufferLength > mobile.maxBufferLength);
});

test('computeEffectiveHlsBufferLimits gives VOD full cushion without Chrome 36s netProfile clamp', () => {
  const mobileBudget = computeVodBufferBudget({ isTvClient: false, isMobileClient: true });
  const desktopBudget = computeVodBufferBudget({ isTvClient: false, isMobileClient: false });
  const tvBudget = computeVodBufferBudget({ isTvClient: true, isMobileClient: false });

  const mobileVod = computeEffectiveHlsBufferLimits({
    isLive: false,
    liveDvrEnabled: false,
    useLowLatency: false,
    isTvClient: false,
    saveData: false,
    netMaxBufferLength: 36,
    netMaxMaxBufferLength: 75,
    vodBudget: mobileBudget,
  });
  assert.deepEqual(mobileVod, { maxBufferLength: 60, maxMaxBufferLength: 120 });

  const desktopVod = computeEffectiveHlsBufferLimits({
    isLive: false,
    liveDvrEnabled: false,
    useLowLatency: false,
    isTvClient: false,
    saveData: false,
    netMaxBufferLength: 36,
    netMaxMaxBufferLength: 75,
    vodBudget: desktopBudget,
  });
  assert.deepEqual(desktopVod, { maxBufferLength: 120, maxMaxBufferLength: 240 });

  const tvVod = computeEffectiveHlsBufferLimits({
    isLive: false,
    liveDvrEnabled: false,
    useLowLatency: false,
    isTvClient: true,
    saveData: false,
    netMaxBufferLength: 36,
    netMaxMaxBufferLength: 75,
    vodBudget: tvBudget,
  });
  assert.deepEqual(tvVod, { maxBufferLength: 45, maxMaxBufferLength: 90 });

  const saverVod = computeEffectiveHlsBufferLimits({
    isLive: false,
    liveDvrEnabled: false,
    useLowLatency: false,
    isTvClient: false,
    saveData: true,
    netMaxBufferLength: 18,
    netMaxMaxBufferLength: 36,
    vodBudget: mobileBudget,
  });
  assert.deepEqual(saverVod, { maxBufferLength: 30, maxMaxBufferLength: 60 });
});

test('shouldReleaseVodInitialPrebuffer holds tiny initial fragments and releases on >=3.5s cushion or bounded 1.8s timeout', () => {
  assert.equal(
    shouldReleaseVodInitialPrebuffer({
      bufferedAheadSec: 1.5,
      currentPosSec: 0,
      durationSec: 2700,
      elapsedSinceFirstFragMs: 400,
    }),
    false
  );
  assert.equal(
    shouldReleaseVodInitialPrebuffer({
      bufferedAheadSec: 5.0,
      currentPosSec: 0,
      durationSec: 2700,
      elapsedSinceFirstFragMs: 250,
    }),
    true
  );
  assert.equal(
    shouldReleaseVodInitialPrebuffer({
      bufferedAheadSec: 1.5,
      currentPosSec: 0,
      durationSec: 2700,
      elapsedSinceFirstFragMs: 1_850,
    }),
    true
  );
  assert.equal(
    shouldReleaseVodInitialPrebuffer({
      bufferedAheadSec: 1.5,
      currentPosSec: 2697.5,
      durationSec: 2700,
      elapsedSinceFirstFragMs: 100,
    }),
    true
  );
});

test('computeQuotaStepDownConfig shrinks backBuffer first and steps down smoothly', () => {
  const first = computeQuotaStepDownConfig({
    currentMaxBufferLength: 45,
    currentBackBufferLength: 15,
  });
  assert.equal(first.backBufferLength, 7);
  assert.equal(first.maxBufferLength, 27);

  const second = computeQuotaStepDownConfig({
    currentMaxBufferLength: first.maxBufferLength,
    currentBackBufferLength: first.backBufferLength,
  });
  assert.equal(second.backBufferLength, 4);
  assert.equal(second.maxBufferLength, 20);
});

test('pickVodTrackSwitchResumeSec preserves last valid position when bouncing off remux/short track', () => {
  assert.equal(
    pickVodTrackSwitchResumeSec({
      currentTime: 1,
      duration: 5,
      lastValidVodTimeSec: 18,
      isRemuxOrIncomplete: true,
    }),
    18
  );
  assert.equal(
    pickVodTrackSwitchResumeSec({
      currentTime: 245,
      duration: 3200,
      lastValidVodTimeSec: 210,
      isRemuxOrIncomplete: false,
    }),
    245
  );
  assert.equal(
    pickVodTrackSwitchResumeSec({
      currentTime: 12,
      duration: 3200,
      lastValidVodTimeSec: 120,
      isRemuxOrIncomplete: false,
    }),
    12
  );
});

test('shouldForceVodDomSeek avoids double-seek race when hls.js owns startPosition', () => {
  assert.equal(
    shouldForceVodDomSeek({
      currentTime: 0,
      resumeSec: 105,
      hlsOwnsStartPosition: true,
      didShowInitialResumeToast: false,
      hasBufferedOrFrag: false,
    }),
    false
  );
  assert.equal(
    shouldForceVodDomSeek({
      currentTime: 103,
      resumeSec: 105,
      hlsOwnsStartPosition: true,
      didShowInitialResumeToast: false,
      hasBufferedOrFrag: true,
    }),
    false
  );
  assert.equal(
    shouldForceVodDomSeek({
      currentTime: 0,
      resumeSec: 105,
      hlsOwnsStartPosition: true,
      didShowInitialResumeToast: false,
      hasBufferedOrFrag: true,
    }),
    true
  );
  assert.equal(
    shouldForceVodDomSeek({
      currentTime: 0,
      resumeSec: 105,
      hlsOwnsStartPosition: false,
      didShowInitialResumeToast: false,
      hasBufferedOrFrag: false,
    }),
    true
  );
});

test('isVodStartupOrResumeFrozen detects frozen resumed keyframe with zero buffer', () => {
  assert.equal(
    isVodStartupOrResumeFrozen({
      isLive: false,
      paused: false,
      seeking: false,
      ended: false,
      readyState: 2,
      videoWidth: 1920,
      currentTime: 105,
      bufferedAheadSec: 0,
      clockAdvanced: false,
    }),
    true
  );
  assert.equal(
    isVodStartupOrResumeFrozen({
      isLive: false,
      paused: false,
      seeking: false,
      ended: false,
      readyState: 3,
      videoWidth: 1920,
      currentTime: 105,
      bufferedAheadSec: 4.5,
      clockAdvanced: true,
    }),
    false
  );
  assert.equal(
    isVodStartupOrResumeFrozen({
      isLive: false,
      paused: true,
      seeking: false,
      ended: false,
      readyState: 2,
      videoWidth: 1920,
      currentTime: 105,
      bufferedAheadSec: 0,
      clockAdvanced: false,
    }),
    false
  );
});

test('isPlaybackActivelyAdvancing requires readyState >= 3 and decoded video dimensions', () => {
  assert.equal(
    isPlaybackActivelyAdvancing({
      isPlaying: true,
      isBuffering: false,
      hasError: false,
      readyState: 2,
      videoWidth: 1920,
    }),
    false
  );
  assert.equal(
    isPlaybackActivelyAdvancing({
      isPlaying: true,
      isBuffering: false,
      hasError: false,
      readyState: 3,
      videoWidth: 1920,
    }),
    true
  );
});

test('shouldReleaseVodSeekPrebuffer builds post-seek cushion before releasing playback', () => {
  assert.equal(
    shouldReleaseVodSeekPrebuffer({
      bufferedAheadSec: 1.4,
      currentPosSec: 420,
      durationSec: 2700,
      elapsedSinceFirstSeekFragMs: 400,
    }),
    false
  );
  assert.equal(
    shouldReleaseVodSeekPrebuffer({
      bufferedAheadSec: 5.8,
      currentPosSec: 420,
      durationSec: 2700,
      elapsedSinceFirstSeekFragMs: 600,
    }),
    true
  );
  assert.equal(
    shouldReleaseVodSeekPrebuffer({
      bufferedAheadSec: 2.1,
      currentPosSec: 420,
      durationSec: 2700,
      elapsedSinceFirstSeekFragMs: 2_900,
    }),
    true
  );
  assert.equal(
    shouldReleaseVodSeekPrebuffer({
      bufferedAheadSec: 1.5,
      currentPosSec: 2697.5,
      durationSec: 2700,
      elapsedSinceFirstSeekFragMs: 100,
    }),
    true
  );
});

test('isTrackSessionVerified stays stable across transient rebuffers once frames were presented', () => {
  assert.equal(
    isTrackSessionVerified({
      hasPresentedFramesInSession: true,
      hasActiveVideoFrames: false,
      isBuffering: true,
      isPlaying: true,
      hasError: false,
    }),
    true
  );
  assert.equal(
    isTrackSessionVerified({
      hasPresentedFramesInSession: false,
      hasActiveVideoFrames: false,
      isBuffering: true,
      isPlaying: true,
      hasError: false,
    }),
    false
  );
  assert.equal(
    isTrackSessionVerified({
      hasPresentedFramesInSession: true,
      hasActiveVideoFrames: true,
      isBuffering: false,
      isPlaying: true,
      hasError: true,
    }),
    false
  );
});

test('getAudioPresetLabel localizes audio EQ presets cleanly in EN, ES, and CA', () => {
  assert.equal(getAudioPresetLabel('flat', 'en'), 'Standard');
  assert.equal(getAudioPresetLabel('cinema', 'en'), 'OLED Cinema');
  assert.equal(getAudioPresetLabel('stadium', 'en'), 'Stadium Sports');
  assert.equal(getAudioPresetLabel('vocal', 'en'), 'Clear Voice');
  assert.equal(getAudioPresetLabel('spatial3d', 'en'), '3D Spatial');
  assert.equal(getAudioPresetLabel('cinema', 'es'), 'Cine OLED');
  assert.equal(getAudioPresetLabel('vocal', 'ca'), 'Veu Clara');
});

test('playbackDiagnosticTracer clears stale non-fatal bufferStalledError after playback resumes', () => {
  resetPlaybackTracerForTests();
  beginPlaybackTrace({
    title: '12 12 12 · 1x01',
    contentType: 'vod',
    trigger: 'test',
  });
  markPlaybackTracePlaying({ readyState: 4, videoWidth: 1920, videoHeight: 960 });
  assert.equal(getActivePlaybackDiagnosticError(), null);

  markPlaybackTraceError('hls_nonfatal', { details: 'bufferStalledError' }, false);
  assert.equal(getActivePlaybackDiagnosticError(), 'bufferStalledError');

  markPlaybackTracePlaying({ readyState: 4, videoWidth: 1920, videoHeight: 960 });
  assert.equal(getActivePlaybackDiagnosticError(), null);
  resetPlaybackTracerForTests();
});

