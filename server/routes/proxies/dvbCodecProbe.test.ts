import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDvbLiveFfmpegArgs, parseFfprobeStreamJson } from './dvbCodecProbe.ts';

test('parseFfprobeStreamJson skips uninitialized 0Hz audio stream 0:a:0 and selects valid 0:a:1', () => {
  const json = JSON.stringify({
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
        sample_rate: '0',
        channels: 0,
      },
      {
        codec_type: 'audio',
        codec_name: 'aac',
        profile: 'LC',
        sample_rate: '48000',
        channels: 2,
      },
    ],
  });

  const info = parseFfprobeStreamJson(json);
  assert.ok(info);
  assert.equal(info.hasAudio, true);
  assert.equal(info.audioSampleRate, 48000);
  assert.equal(info.audioChannels, 2);
  assert.equal(info.audioStreamIndex, 1);

  const args = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/u/p/123.ts',
    referer: '',
    profile: 'hd',
    isXtreamLive: true,
    playlistPath: '/tmp/test/index.m3u8',
    segmentPattern: '/tmp/test/seg_%05d.ts',
    probe: info,
  });
  const joined = args.join(' ');
  assert.ok(joined.includes('-map 0:a:1?'));
  assert.ok(joined.includes('-c:a copy'));
});

test('buildDvbLiveFfmpegArgs drops broken audio with -an when sample rate is 0 to prevent HLS mux header failure', () => {
  const json = JSON.stringify({
    streams: [
      {
        codec_type: 'video',
        codec_name: 'h264',
        pix_fmt: 'yuv420p',
        field_order: 'progressive',
        width: 1280,
        height: 720,
        avg_frame_rate: '50/1',
      },
      {
        codec_type: 'audio',
        codec_name: 'aac',
        sample_rate: '0',
        channels: 0,
      },
    ],
  });

  const info = parseFfprobeStreamJson(json);
  assert.ok(info);
  assert.equal(info.audioSampleRate, 0);

  const args = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/u/p/124.ts',
    referer: '',
    profile: 'hd',
    isXtreamLive: true,
    playlistPath: '/tmp/test/index.m3u8',
    segmentPattern: '/tmp/test/seg_%05d.ts',
    probe: info,
  });
  const joined = args.join(' ');
  assert.ok(!joined.includes('-c:a copy'));
  assert.ok(!joined.includes('-map 0:a:'));
  assert.ok(joined.includes(' -an '));
  assert.ok(joined.includes('-analyzeduration 1200000 -probesize 1500000'));
});

test('buildDvbLiveFfmpegArgs respects disableAudio and disableAudioCopy flags cleanly', () => {
  const probe = {
    videoCodec: 'h264',
    pixFmt: 'yuv420p',
    fieldOrder: 'progressive',
    width: 1920,
    height: 1080,
    fps: 25,
    audioCodec: 'aac',
    audioProfile: 'LC',
    hasAudio: true,
    audioSampleRate: 48000,
    audioChannels: 2,
  };

  const noCopyArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/u/p/125.ts',
    referer: '',
    profile: 'hd',
    isXtreamLive: true,
    playlistPath: '/tmp/test/index.m3u8',
    segmentPattern: '/tmp/test/seg_%05d.ts',
    probe,
    disableAudioCopy: true,
  }).join(' ');
  assert.ok(noCopyArgs.includes('-c:v copy'));
  assert.ok(noCopyArgs.includes('-c:a aac -ac 2 -ar 48000'));

  const mutedArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream: 'http://example.com/live/u/p/125.ts',
    referer: '',
    profile: 'hd',
    isXtreamLive: true,
    playlistPath: '/tmp/test/index.m3u8',
    segmentPattern: '/tmp/test/seg_%05d.ts',
    probe,
    disableAudio: true,
  }).join(' ');
  assert.ok(!mutedArgs.includes('-map 0:a:'));
  assert.ok(mutedArgs.includes(' -an '));
});
