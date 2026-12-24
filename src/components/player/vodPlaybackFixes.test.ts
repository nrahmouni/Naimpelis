import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeQuotaStepDownConfig,
  computeVodBufferBudget,
  pickVodTrackSwitchResumeSec,
} from './playbackRecoveryPolicy';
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
  assert.equal(mobile.maxBufferLength, 45);
  assert.equal(mobile.maxBufferSize, 64_000_000);
  assert.equal(mobile.backBufferLength, 15);
  assert.ok(desktop.maxBufferLength > mobile.maxBufferLength);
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
