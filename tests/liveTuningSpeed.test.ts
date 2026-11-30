import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { isDividerPlaceholderChannelName } from '../src/utils/channelFilters.ts';
import {
  buildDvbLiveFfmpegArgs,
  parseFfprobeStreamJson,
} from '../server/routes/proxies/dvbCodecProbe.ts';
import { normalizeAsianChannelGroupingKey } from '../server/services/providers/xtreamMultiProviderService.ts';
import { shouldRouteThroughSpainProxy } from '../server/services/spainVpnGatewayService.ts';

test('isDividerPlaceholderChannelName filters decorative separators while keeping real channels', () => {
  assert.equal(isDividerPlaceholderChannelName('▼●★ VIP DEPORTES ★●▼'), true);
  assert.equal(isDividerPlaceholderChannelName('---=== CINE ===---'), true);
  assert.equal(isDividerPlaceholderChannelName('   '), true);
  assert.equal(isDividerPlaceholderChannelName('SEPARATOR'), true);

  assert.equal(isDividerPlaceholderChannelName('La 1 HD'), false);
  assert.equal(isDividerPlaceholderChannelName('|4K| CA| SPORTSNET ONE 4K'), false);
  assert.equal(isDividerPlaceholderChannelName('CCTV 风云足球HD (欧冠/西甲/英超)'), false);
});

test('buildDvbLiveFfmpegArgs passes progressive H.264/AAC through with copy while transcoding HEVC/4K/50fps/EAC3 cleanly', () => {
  const h264AacProbe = parseFfprobeStreamJson(
    JSON.stringify({
      streams: [
        {
          codec_type: 'video',
          codec_name: 'h264',
          pix_fmt: 'yuv420p',
          field_order: 'progressive',
          width: 1920,
          height: 1080,
          avg_frame_rate: '25/1',
        },
        {
          codec_type: 'audio',
          codec_name: 'aac',
          profile: 'LC',
        },
      ],
    })
  );
  assert.ok(h264AacProbe);
  const argsH264 = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/h264.ts',
    referer: '',
    profile: 'iptv',
    isXtreamLive: true,
    playlistPath: '/tmp/out-h264.m3u8',
    segmentPattern: '/tmp/seg_h264_%03d.ts',
    probe: h264AacProbe,
  });
  assert.ok(argsH264.includes('copy'));
  assert.equal(argsH264.includes('libx264'), false);

  const hevc4kProbe = parseFfprobeStreamJson(
    JSON.stringify({
      streams: [
        {
          codec_type: 'video',
          codec_name: 'hevc',
          pix_fmt: 'yuv420p10le',
          field_order: 'progressive',
          width: 3840,
          height: 2160,
          avg_frame_rate: '50/1',
        },
        {
          codec_type: 'audio',
          codec_name: 'eac3',
        },
      ],
    })
  );
  assert.ok(hevc4kProbe);

  // Verify buildDvbLiveFfmpegArgs downscales 4K/50fps cleanly with libx264 for fast web/Tizen decode
  const args4k = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/4k.ts',
    referer: '',
    profile: 'iptv',
    isXtreamLive: true,
    playlistPath: '/tmp/out.m3u8',
    segmentPattern: '/tmp/seg_%03d.ts',
    probe: hevc4kProbe,
  });
  assert.ok(args4k.includes('libx264'));
  assert.ok(args4k.some((a) => a.includes('scale=1920:1080')));
  assert.ok(args4k.some((a) => a.includes('fps=25')));
});

test('normalizeAsianChannelGroupingKey unifies Chinese sports variants cleanly', () => {
  const k1 = normalizeAsianChannelGroupingKey('CCTV 风云足球 HD');
  const k2 = normalizeAsianChannelGroupingKey('CCTV 风云足球 1080P');
  assert.equal(k1, k2);

  const g1 = normalizeAsianChannelGroupingKey('CCTV-5+ 体育赛事 1080P');
  const g2 = normalizeAsianChannelGroupingKey('CCTV5+ 体育赛事');
  assert.ok(g1.includes('cctv'));
  assert.ok(g2.includes('cctv'));
});

test('Chinese and mainland sports streams never route through Spain egress proxy', () => {
  assert.equal(
    shouldRouteThroughSpainProxy('http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub'),
    false
  );
  assert.equal(
    shouldRouteThroughSpainProxy('http://63.141.230.178:82/gslb/zbdq5.m3u8?id=fyzq'),
    false
  );
});

test('Tizen TV player core & modes scripts remain strict ES5 syntax', () => {
  const files = ['public/tv/tv-player-core.js', 'public/tv/tv-player-modes.js'];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    // Must parse cleanly as classic ES5 script (no ES module import/export, arrow functions, const/let, classes, template literals)
    assert.doesNotThrow(() => new vm.Script(src, { filename: rel }));
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\b(?:const|let)\s+/.test(codeOnly), false, `${rel} must not use const/let`);
    assert.equal(/=>/.test(codeOnly), false, `${rel} must not use arrow functions`);
    assert.equal(/`/.test(codeOnly), false, `${rel} must not use template literals`);
  }
});

test('verifySignalHealth handles /api/providers/live URLs without ERR_INVALID_URL and fails closed when provider missing', async () => {
  const { verifySignalHealth } = await import('../server/services/prePlaybackVerifier.ts');
  const res = await verifySignalHealth({
    sourceUrl: '/api/providers/live/nonexistent_provider/12345.m3u8',
    resolverType: 'tdt_hls',
  });
  assert.equal(res.alive, false);
  assert.notEqual(res.reason, 'Tiempo de espera agotado al comprobar la señal');
});

test('h264FrameValidator and prePlaybackVerifier fail closed on network/timeout/HTTP errors', () => {
  const validatorSrc = fs.readFileSync(
    path.join(process.cwd(), 'server/extractors/h264FrameValidator.ts'),
    'utf8'
  );
  assert.equal(validatorSrc.includes("reason: 'segment_transport_error'"), true);
  assert.equal(validatorSrc.includes("reason: 'av_verification_exception'"), true);
  assert.equal(validatorSrc.includes('reason: `segment_http_${httpStatus || 502}`'), true);

  const verifierSrc = fs.readFileSync(
    path.join(process.cwd(), 'server/services/prePlaybackVerifier.ts'),
    'utf8'
  );
  assert.equal(verifierSrc.includes('.catch(() => false)'), true);
  assert.equal(verifierSrc.includes('resolvedStreamUrl'), true);
});

test('3D bloat and alarming mid-stream stall banners are removed from active UI screens', () => {
  const no3dFiles = [
    'src/components/LobbyScreen.tsx',
    'src/components/worlds/WorldShell.tsx',
    'src/components/home/HomeHeroSpotlight.tsx',
    'src/components/games/GamesHubLobby.tsx',
    'src/components/games/GameEffects.tsx',
    'src/components/games/arcade/ArcadeRetroStage.tsx',
  ];
  for (const rel of no3dFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.equal(/['"]three['"]|@rive-app\/canvas|CinemaProjectorCanvas|WorldSpatialStage3D|HomeHeroStage3D|RobotMascot3DBadge|RiveInteractiveBadge/.test(src), false, `${rel} must not reference removed 3D modules`);
  }

  const overlaysSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/player/PlayerStageOverlays.tsx'),
    'utf8'
  );
  assert.equal(overlaysSrc.includes('Señal detenida'), false);
  assert.equal(overlaysSrc.includes('Señal pausada'), false);
  assert.equal(overlaysSrc.includes('Cambiando a señal alternativa'), false);

  const i18nSrc = fs.readFileSync(path.join(process.cwd(), 'src/utils/i18n.ts'), 'utf8');
  assert.equal(i18nSrc.includes('Buscando la mejor señal'), false);
});

test('sportsExtractor and streamExtractRoutes handle internal AbortError timeouts gracefully without crashing', () => {
  const sportsSrc = fs.readFileSync(
    path.join(process.cwd(), 'server/extractors/sportsExtractor.ts'),
    'utf8'
  );
  assert.equal(
    sportsSrc.includes("if (signal?.aborted || (err as { name?: string })?.name === 'AbortError') throw err;"),
    false
  );
  assert.equal(sportsSrc.includes('if (signal?.aborted) throw err;'), true);

  const routesSrc = fs.readFileSync(
    path.join(process.cwd(), 'server/routes/streamExtractRoutes.ts'),
    'utf8'
  );
  assert.equal(routesSrc.includes("errName === 'AbortError'"), true);
  assert.equal(routesSrc.includes("logger.debug({ tmdbIdParam, mediaTypeParam, titleHint }, 'extract_stream_timeout')"), true);
});


