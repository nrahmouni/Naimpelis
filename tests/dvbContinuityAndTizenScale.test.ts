import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractHighestDvbSegmentSeq,
  rewriteLiveDvbPlaylistFromDisk,
} from '../server/routes/proxies/dvbUpstreamHelpers.ts';
import { buildDvbLiveFfmpegArgs } from '../server/routes/proxies/dvbCodecProbe.ts';

describe('DVB live playlist continuity across FFmpeg restarts', () => {
  it('extracts the highest segment sequence number from HLS playlists', () => {
    const playlist = [
      '#EXTM3U',
      '#EXT-X-MEDIA-SEQUENCE:40',
      '#EXTINF:2.000,',
      'seg_00040.ts',
      '#EXTINF:2.000,',
      'seg_00041.ts',
      '#EXTINF:2.000,',
      'seg_00042.ts',
    ].join('\n');
    expect(extractHighestDvbSegmentSeq(playlist)).toBe(42);
    expect(extractHighestDvbSegmentSeq('#EXTM3U\n')).toBe(-1);
  });

  it('injects discontinuity tags before restarted boundary segments and drops them once out of window', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riffan-dvb-test-'));
    try {
      const playlistPath = path.join(tmpDir, 'index.m3u8');
      fs.writeFileSync(
        playlistPath,
        [
          '#EXTM3U',
          '#EXT-X-VERSION:3',
          '#EXT-X-TARGETDURATION:2',
          '#EXT-X-MEDIA-SEQUENCE:44',
          '#EXTINF:2.000,',
          'seg_00044.ts',
          '#EXTINF:2.000,',
          'seg_00046.ts',
          '#EXTINF:2.000,',
          'seg_00047.ts',
        ].join('\n')
      );

      const withBoundary = rewriteLiveDvbPlaylistFromDisk('dvb_test', tmpDir, '', {
        startNumber: 46,
        restartCount: 2,
      });
      expect(withBoundary).not.toBeNull();
      expect(withBoundary).toContain('#EXT-X-DISCONTINUITY-SEQUENCE:1');
      expect(withBoundary).toContain('#EXT-X-DISCONTINUITY\n#EXTINF:2.000,\n/api/dvb-live/dvb_test/seg_00046.ts');
      const lines = (withBoundary || '').trim().split('\n');
      const idxSeg46 = lines.indexOf('/api/dvb-live/dvb_test/seg_00046.ts');
      expect(idxSeg46).toBeGreaterThan(1);
      expect(lines[idxSeg46 - 2]).toBe('#EXT-X-DISCONTINUITY');
      expect(lines[idxSeg46 - 1]).toBe('#EXTINF:2.000,');

      // Once boundary segment slides out of the sliding window, DISCONTINUITY-SEQUENCE advances without inline tag
      fs.writeFileSync(
        playlistPath,
        [
          '#EXTM3U',
          '#EXT-X-VERSION:3',
          '#EXT-X-TARGETDURATION:2',
          '#EXT-X-MEDIA-SEQUENCE:48',
          '#EXTINF:2.000,',
          'seg_00048.ts',
          '#EXTINF:2.000,',
          'seg_00049.ts',
        ].join('\n')
      );
      const rolledOut = rewriteLiveDvbPlaylistFromDisk('dvb_test', tmpDir, 'https://tv.example', {
        startNumber: 46,
        restartCount: 2,
      });
      expect(rolledOut).toContain('#EXT-X-DISCONTINUITY-SEQUENCE:2');
      expect(rolledOut).not.toContain('#EXT-X-DISCONTINUITY\n');
      expect(rolledOut).toContain('https://tv.example/api/dvb-live/dvb_test/seg_00048.ts');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('builds resilient FFmpeg arguments with monotonic start_number and extended DVB window', () => {
    const args = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://90.163.85.113:8093/stream/19/index.m3u8',
      referer: '',
      profile: 'hd',
      isXtreamLive: false,
      playlistPath: '/tmp/dvb_boing/index.m3u8',
      segmentPattern: '/tmp/dvb_boing/seg_%05d.ts',
      probe: null,
      startNumber: 46,
    });
    const rwIdx = args.indexOf('-rw_timeout');
    expect(rwIdx).toBeGreaterThan(-1);
    expect(args[rwIdx + 1]).toBe('12000000');

    const listSizeIdx = args.indexOf('-hls_list_size');
    expect(listSizeIdx).toBeGreaterThan(-1);
    expect(args[listSizeIdx + 1]).toBe('30');

    const startNumIdx = args.indexOf('-start_number');
    expect(startNumIdx).toBeGreaterThan(-1);
    expect(args[startNumIdx + 1]).toBe('46');
  });
});

import { isCleanAacPublicCdnUrl, buildHlsProxyUrl, buildTsProxyUrl } from '../server/extractors/httpHelperParts/curlAndH2Client.ts';
import { runInNewContext } from 'node:vm';

describe('Tizen live recovery, clean AAC CDNs (Clan/RTVE), and 10-foot UI scale guards', () => {
  it('treats /api/dvb-live/ and live HLS proxy 404/502/503 as recoverable and resets recovery budget after sustained playback', () => {
    const core = fs.readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url), 'utf8');
    expect(core).toContain('function scheduleTvStandbyAutoRetry(ch)');
    expect(core).toContain('tvHealthyStreakSince');
    expect(core).toContain('maxLiveNetRetries = isDvbOrLiveProxy ? 4 : (isRecoverableLiveHls ? 3 : 2)');
    expect(core).toContain('!isDvbOrLiveProxy &&');
    expect(core).toContain('if (samsung && !activeLiveChannel._stage2ManifestRetried && hlsInstance && currentUrl)');
    expect(core).toContain("if(ch.id&&typeof clearCachedTvPreplay==='function')clearCachedTvPreplay(ch.id);");

    const modes = fs.readFileSync(new URL('../public/tv/tv-player-modes.js', import.meta.url), 'utf8');
    expect(modes).toContain('function clearCachedTvPreplay(chId)');
  });

  it('never forces per-segment FFmpeg AAC remuxing on clean AAC public CDNs like Clan OtteraVision or RTVE', () => {
    expect(isCleanAacPublicCdnUrl('https://lge-lgla2.otteravision.com/lge/lgcla/lgcla.m3u8')).toBe(true);
    expect(isCleanAacPublicCdnUrl('https://rtvelivestream.rtve.es/rtvesec/clan/clan_main.m3u8')).toBe(true);
    expect(isCleanAacPublicCdnUrl('http://90.163.85.113:8093/stream/59/index.m3u8')).toBe(false);

    expect(
      buildHlsProxyUrl('https://lge-lgla2.otteravision.com/lge/lgcla/lgcla.m3u8', '', true)
    ).not.toContain('aac=1');
    expect(
      buildTsProxyUrl('https://rtvelivestream.rtve.es/rtvesec/clan/seg1.ts', '', true)
    ).not.toContain('aac=1');
    expect(
      buildTsProxyUrl('http://90.163.85.113:8093/stream/59/seg1.ts', '', false)
    ).toContain('aac=1');

    const core = fs.readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url), 'utf8');
    const helper = core.slice(core.indexOf('function tvShouldForceAac'), core.indexOf('function markVideoFrameActive'));
    const force = runInNewContext(`${helper}\ntvShouldForceAac;`, {}) as (u: string, s: boolean, g: boolean) => boolean;
    expect(force('/api/hls-proxy/stream.m3u8?abs=1', true, false)).toBe(true);
    expect(
      force(
        '/api/hls-proxy/stream.m3u8?abs=1&url=' +
          encodeURIComponent('https://lge-lgla2.otteravision.com/lge/lgcla/lgcla.m3u8'),
        true,
        false
      )
    ).toBe(false);
    expect(
      force(
        '/api/hls-proxy/stream.m3u8?abs=1&url=' +
          encodeURIComponent('https://rtvelivestream.rtve.es/rtvesec/clan/clan_main.m3u8'),
        true,
        false
      )
    ).toBe(false);
  });

  it('enlarges Tizen receiver menus, game catalog grid, exit pill, and Snake Party HUD without zooming canvas', () => {
    const density = fs.readFileSync(new URL('../public/tv/tv-density.css', import.meta.url), 'utf8');
    const gamesCss = fs.readFileSync(new URL('../public/tv/tv-games.css', import.meta.url), 'utf8');
    const gamesJs = fs.readFileSync(new URL('../public/tv/tv-games.js', import.meta.url), 'utf8');
    const snakeCss = fs.readFileSync(new URL('../public/games/snakeclassic/style.css', import.meta.url), 'utf8');

    expect(density).toContain('.tv-legacy-nav {display:none!important;}');
    expect(density).toContain('width:clamp(192px,15.5vw,272px)');
    expect(gamesCss).toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
    expect(gamesJs).toContain('font:800 19px Arial,sans-serif');
    expect(gamesJs).toContain('function injectTvGameHudScaleStyles(frame)');
    expect(gamesJs).toContain("styleEl.id = 'tv-10ft-game-hud-override'");
    expect(gamesJs).toContain('.is-tv-hud-large #hud:not(.dr-plate)');
    expect(snakeCss).toContain('.snake-tv .title-block{padding-right:196px}');
    expect(snakeCss).toContain('object-fit:contain');
  });
});
