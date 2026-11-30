import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  alignEpgSlot,
  calibrateClock,
  computeMatchClock,
  getClockSkewMs,
  nowUtcMs,
  resetMasterClock,
} from '../src/core/masterClock';
import { hotMemoryStore } from '../src/hot-path/hotMemoryStore';
import {
  buildBuiltInIptvHlsConfig,
  detectStreamProtocol,
  pickBestAudioTrackId,
} from '../src/hot-path/hlsEngineController';
import {
  computeStateDrift,
  driftReconciler,
  RECONCILER_TICK_INTERVAL_MS,
} from '../src/reconciler/driftReconciler';

test('masterClock calibrates skew, EPG slot progress, and match clock accurately', () => {
  resetMasterClock();
  const skew = calibrateClock(1_700_000_005_000, 1_700_000_000_000, 1_700_000_000_200);
  assert.equal(skew, 4900);
  assert.equal(getClockSkewMs(), 4900);
  assert.equal(nowUtcMs(1_700_000_000_000), 1_700_000_004_900);

  const epg = alignEpgSlot(1_000_000, 1_600_000, 1_300_000);
  assert.equal(epg.isCurrent, true);
  assert.equal(epg.progressPct, 50);
  assert.equal(epg.remainingMin, 5);

  const pre = computeMatchClock(2_000_000, 'upcoming', 1_700_000);
  assert.equal(pre.phase, 'pre');
  assert.equal(pre.minutesUntilKickoff, 5);

  const live = computeMatchClock(1_000_000, 'live', 2_800_000);
  assert.equal(live.phase, 'live');
  assert.equal(live.elapsedSinceKickoffMin, 30);

  const ft = computeMatchClock(1_000_000, 'finished', 9_000_000);
  assert.equal(ft.phase, 'fulltime');
  resetMasterClock();
});

test('hotMemoryStore decouples userMuted from transient autoplayBlockedMute and purges telemetry', () => {
  hotMemoryStore.resetForTests();

  hotMemoryStore.setUserMutePreference(false, 0.85);
  assert.equal(hotMemoryStore.getPlaybackSnapshot().userMuted, false);
  assert.equal(hotMemoryStore.isEffectiveMuted(), false);

  hotMemoryStore.markAutoplayBlockedMute();
  const blockedSnap = hotMemoryStore.getPlaybackSnapshot();
  assert.equal(blockedSnap.autoplayBlockedMute, true);
  assert.equal(blockedSnap.userMuted, false);
  assert.equal(blockedSnap.muteReason, 'autoplay_blocked');
  assert.equal(hotMemoryStore.isEffectiveMuted(), true);

  hotMemoryStore.clearAutoplayBlockedMute();
  assert.equal(hotMemoryStore.getPlaybackSnapshot().autoplayBlockedMute, false);
  assert.equal(hotMemoryStore.getPlaybackSnapshot().userMuted, false);
  assert.equal(hotMemoryStore.isEffectiveMuted(), false);

  assert.equal(hotMemoryStore.toggleFavoriteChannelInstant('tdt-la1'), true);
  assert.deepEqual(hotMemoryStore.getFavoriteChannelIds(), ['tdt-la1']);
  assert.equal(hotMemoryStore.toggleFavoriteChannelInstant('tdt-la1'), false);
  assert.deepEqual(hotMemoryStore.getFavoriteChannelIds(), []);

  hotMemoryStore.pushTelemetry({ kind: 'segment_ok', detail: 'seg-1' });
  assert.equal(hotMemoryStore.peekTelemetry().length, 1);
  assert.equal(hotMemoryStore.purgeTelemetryBuffer(), 1);
  assert.equal(hotMemoryStore.peekTelemetry().length, 0);
});

test('built-in fast IPTV player detects protocols, optimizes sync edge, and avoids Audio Description PIDs', () => {
  assert.equal(detectStreamProtocol('/api/belix/stream/123'), 'belix_xtream');
  assert.equal(detectStreamProtocol('/api/dvb-live/tdt-antena3.m3u8?aac=1'), 'dvb_live');
  assert.equal(detectStreamProtocol('/api/iptv/live/tdt-la1.m3u8'), 'iptv_direct');
  assert.equal(detectStreamProtocol('https://cdn.example.com/movie.mp4'), 'direct_mp4');
  assert.equal(detectStreamProtocol('https://cdn.example.com/vod/master.m3u8'), 'hls_vod');

  const cfg = buildBuiltInIptvHlsConfig({
    protocol: 'iptv_direct',
    isLive: true,
  });
  assert.equal(cfg.liveSyncDurationCount, 1);
  assert.equal(cfg.lowLatencyMode, true);

  const selectedAudio = pickBestAudioTrackId([
    { id: 0, name: 'Audio Description (AD)', lang: 'es', default: true },
    { id: 1, name: 'English Stereo', lang: 'en' },
    { id: 2, name: 'Castellano AAC', lang: 'spa' },
  ]);
  assert.equal(selectedAudio, 2);
});

test('driftReconciler uses 10s cadence, converges drift to 0, and purges hot telemetry on seal', async () => {
  assert.equal(RECONCILER_TICK_INTERVAL_MS, 10_000);
  hotMemoryStore.resetForTests();
  driftReconciler.resetForTests();

  hotMemoryStore.startPlaybackSession({
    itemId: 'tdt-antena3',
    kind: 'live_channel',
    title: 'Antena 3 HD',
    streamUrl: '/api/dvb-live/tdt-antena3.m3u8?aac=1',
    activeSourceIndex: 0,
    protocol: 'dvb_live',
    isLive: true,
    positionSec: 0,
  });
  hotMemoryStore.pushTelemetry({ kind: 'manifest_ready', detail: 'antena3' });

  const preDrift = driftReconciler.getCurrentDrift();
  assert.equal(preDrift.isZeroDrift, false);
  assert.equal(preDrift.channelChanged, true);

  const remainingTriggers = [
    'onEnded',
    'onChannelSwitch',
    'onServerFailover',
    'onMatchFullTime',
  ] as const;

  const firstCheckpoint = await driftReconciler.sealCheckpoint('onPause');
  assert.ok(firstCheckpoint);
  assert.equal(firstCheckpoint.trigger, 'onPause');
  assert.equal(hotMemoryStore.peekTelemetry().length, 0);

  const convergedDrift = computeStateDrift(
    hotMemoryStore.getPlaybackSnapshot(),
    hotMemoryStore.getFavoriteChannelIds(),
    firstCheckpoint
  );
  assert.equal(convergedDrift.isZeroDrift, true);

  for (const trig of remainingTriggers) {
    hotMemoryStore.pushTelemetry({ kind: 'tick_probe', detail: trig });
    const cp = await driftReconciler.sealCheckpoint(trig);
    assert.ok(cp);
    assert.equal(hotMemoryStore.peekTelemetry().length, 0);
  }
  driftReconciler.resetForTests();
});

test('4-layer architecture preserves strict DAG direction with zero backward/circular imports', () => {
  const root = process.cwd();
  const layerOrder: Record<string, number> = {
    core: 0,
    'hot-path': 1,
    'cold-path': 1,
    reconciler: 2,
  };

  const scanLayer = (layer: keyof typeof layerOrder) => {
    const dir = path.join(root, 'src', layer);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.ts'));
    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      const importRegex = /from\s+['"](\.\.\/[^'"]+)['"]/g;
      let match: RegExpExecArray | null;
      while ((match = importRegex.exec(content)) !== null) {
        const target = match[1].replace(/^\.\.\//, '').split('/')[0];
        if (target in layerOrder) {
          assert.ok(
            layerOrder[target] < layerOrder[layer],
            `Illegal cross-layer import ${layer}/${file} -> ${target}`
          );
        }
      }
    }
  };

  scanLayer('core');
  scanLayer('hot-path');
  scanLayer('cold-path');
  scanLayer('reconciler');
});
