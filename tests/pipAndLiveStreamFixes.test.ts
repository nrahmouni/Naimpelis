import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  TS_FIRST_PROVIDER_IDS,
  chooseLiveStreamProtocol,
} from '../server/services/providers/xtreamSignalSelector.ts';
import { pumpMpegTsPipeToFfmpeg } from '../server/routes/proxies/dvbCodecProbe.ts';
import {
  getUnifiedChinaSportChannels,
  VERIFIED_HK_TW_LIVE_CHANNELS,
} from '../server/services/providers/asianSportsBroadcasters.ts';
import {
  CHINESE_FOOTBALL_CHANNELS,
  getHydratedChinaLiveChannels,
} from '../server/extractors/chineseSports.ts';
import { detectNativeApkContext } from '../src/utils/versionSync.ts';
import { PassThrough } from 'node:stream';

test('chooseLiveStreamProtocol uses fast m3u8 HLS by default across providers and honors learned ts fallback', () => {
  assert.equal(TS_FIRST_PROVIDER_IDS.has('octopus-tv'), false);
  assert.equal(chooseLiveStreamProtocol('octopus-tv'), 'm3u8');
  assert.equal(chooseLiveStreamProtocol('octopus-tv', 'ts'), 'ts');
  assert.equal(chooseLiveStreamProtocol('shark-pro'), 'm3u8');
});

test('detectNativeApkContext never misclassifies Android Chrome browser as native APK shell', () => {
  const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '', pathname: '/series' },
      },
    });

    const chromeCtx = detectNativeApkContext();
    assert.equal(chromeCtx.isNativeApkShell, false);
    assert.equal(chromeCtx.isAndroidMobileApk, false);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { search: '?platform=android&apkv=306', pathname: '/' },
      },
    });
    const apkCtx = detectNativeApkContext();
    assert.equal(apkCtx.isNativeApkShell, true);
    assert.equal(apkCtx.isAndroidMobileApk, true);
    assert.equal(apkCtx.installedCode, 306);
  } finally {
    if (prevWindowDesc) Object.defineProperty(globalThis, 'window', prevWindowDesc);
    else delete (globalThis as Record<string, unknown>).window;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete (globalThis as Record<string, unknown>).navigator;
  }
});

test('pumpMpegTsPipeToFfmpeg reconnects cleanly across multiple EOF bursts without stalling', async () => {
  const mkPipe = (size: number) => {
    const chunk = new Uint8Array(size).fill(0x47);
    let sent = false;
    const ac = new AbortController();
    return {
      preamble: Buffer.alloc(size, 0x47),
      abortController: ac,
      probe: null,
      reader: {
        async read() {
          if (!sent) {
            sent = true;
            return { done: false as const, value: chunk };
          }
          return { done: true as const, value: undefined };
        },
        releaseLock() {},
        cancel: async () => {},
        closed: Promise.resolve(undefined),
      } as unknown as ReadableStreamDefaultReader<Uint8Array>,
    };
  };

  let reconnects = 0;
  let stalled = false;
  let dead = false;
  const stdin = new PassThrough();
  stdin.resume();

  pumpMpegTsPipeToFfmpeg({
    pipe: mkPipe(80_000),
    stdin,
    isDead: () => dead,
    onStall: () => {
      stalled = true;
    },
    reconnectFactory: async () => {
      reconnects += 1;
      if (reconnects >= 3) {
        dead = true;
        return null;
      }
      return mkPipe(80_000);
    },
  });

  await new Promise((r) => setTimeout(r, 900));
  assert.ok(reconnects >= 2, `Expected >=2 seamless reconnects across EOF bursts, got ${reconnects}`);
  assert.equal(stalled, false);
});

test('HK, Taiwan, and China channels contain only non-empty playable tracks and no dead cn-cctv5-2', async () => {
  assert.ok(VERIFIED_HK_TW_LIVE_CHANNELS.some((c) => c.region === 'HK'));
  assert.ok(VERIFIED_HK_TW_LIVE_CHANNELS.some((c) => c.region === 'TW'));

  const cctv5 = CHINESE_FOOTBALL_CHANNELS.find((c) => c.id === 'cn-cctv5');
  assert.ok(cctv5);
  assert.equal(
    cctv5.channels.some((tr) => tr.id === 'cn-cctv5-2'),
    false
  );

  const unified = await getUnifiedChinaSportChannels({ ensureWarm: false });
  assert.ok(unified.hk.length >= 5);
  assert.ok(unified.tw.length >= 10);
  assert.ok(unified.cn.length >= 9);

  const allCn = await getHydratedChinaLiveChannels({ ensureWarm: false });
  assert.ok(allCn.length >= 18);

  for (const ch of [...unified.hk, ...unified.tw, ...unified.cn, ...allCn]) {
    assert.ok(ch.channels.length > 0, `Channel ${ch.name} had 0 playable tracks`);
  }
});
