// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getOrCreateVideoAudioTap,
  getCaptureAudioStreamForVideo,
  hasVideoAudioTap,
} from '../src/utils/videoAudioTap';
import {
  renderClipBlobToMp4,
  shareClipToSocial,
  type GeneratedClipResult,
} from '../src/utils/instantClipRecorder';
import { useAppStore } from '../src/store/useAppStore';

describe('Video Audio Tap WeakMap Deduplication', () => {
  const originalAudioContext = window.AudioContext;

  afterEach(() => {
    window.AudioContext = originalAudioContext;
  });

  it('creates MediaElementAudioSourceNode only once per video element', () => {
    const createMediaElementSource = vi.fn(() => ({
      connect: vi.fn(),
    }));
    const mockStream = {
      getAudioTracks: () => [{ kind: 'audio' } as MediaStreamTrack],
    } as unknown as MediaStream;
    const createMediaStreamDestination = vi.fn(() => ({
      stream: mockStream,
    }));

    class MockAudioContext {
      state = 'running';
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createMediaElementSource = createMediaElementSource;
      createMediaStreamDestination = createMediaStreamDestination;
      // El audio tap ahora también crea un analyser (audio spike detector
      // compartido); sin este método el código cae en el catch y devuelve null.
      createAnalyser = vi.fn(() => ({
        fftSize: 256,
        smoothingTimeConstant: 0.65,
        connect: vi.fn(),
      }));
    }

    window.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    const videoEl = document.createElement('video');
    expect(hasVideoAudioTap(videoEl)).toBe(false);

    const firstTap = getOrCreateVideoAudioTap(videoEl);
    const secondTap = getOrCreateVideoAudioTap(videoEl);
    const captureStream = getCaptureAudioStreamForVideo(videoEl);

    expect(firstTap).not.toBeNull();
    expect(secondTap).toBe(firstTap);
    expect(hasVideoAudioTap(videoEl)).toBe(true);
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(captureStream).toBe(mockStream);
  });
});

describe('Instant Clip MP4 Render & Social Sharing', () => {
  const originalFetch = globalThis.fetch;
  const originalOpen = window.open;
  const originalShare = navigator.share;
  const originalCanShare = navigator.canShare;

  beforeEach(() => {
    window.open = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.open = originalOpen;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: originalShare,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: originalCanShare,
    });
    vi.restoreAllMocks();
  });

  it('calls /api/clips/render-mp4 and returns converted video/mp4 blob', async () => {
    const mp4Bytes = new Uint8Array(2048).fill(7);
    const fakeMp4Blob = new Blob([mp4Bytes], { type: 'video/mp4' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => fakeMp4Blob,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const inputWebm = new Blob([new Uint8Array(2048).fill(1)], { type: 'video/webm' });
    const res = await renderClipBlobToMp4({
      blob: inputWebm,
      aspectRatio: '9:16',
      title: 'Gol Mbappé',
      fileNameBase: 'riffantv_gol_test',
      alreadyWatermarked: false,
      trimLastSec: 30,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/clips/render-mp4');
    expect(url).toContain('aspect=9%3A16');
    expect(url).toContain('alreadyWatermarked=0');
    expect(url).toContain('trimLastSec=30');
    expect(init.method).toBe('POST');
    expect(res.isMp4).toBe(true);
    expect(res.blob.size).toBe(2048);
  });

  it('uses native Web Share Level 2 with MP4 file attachment when supported', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: shareMock,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: canShareMock,
    });

    const clip: GeneratedClipResult = {
      blob: new Blob([new Uint8Array(2048)], { type: 'video/mp4' }),
      blobUrl: 'blob:http://localhost/test-mp4',
      fileName: 'riffantv_gol.mp4',
      durationSec: 30,
      aspectRatio: '9:16',
      isMp4: true,
    };

    const res = await shareClipToSocial({
      clip,
      title: 'Barça vs Madrid',
      targetUrl: 'https://riffantv.com/watch',
      platform: 'whatsapp',
    });

    expect(res).toEqual({ shared: true, method: 'web_share' });
    expect(shareMock).toHaveBeenCalledTimes(1);
    const payload = shareMock.mock.calls[0][0] as ShareData;
    expect(payload.files?.length).toBe(1);
    expect(payload.files?.[0].name).toBe('riffantv_gol.mp4');
    expect(window.open).not.toHaveBeenCalled();
  });

  it('downloads MP4 and opens anchor link without window.open on desktop WhatsApp fallback', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const clickedAnchors: { download: string; href: string; target: string }[] = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreateElement(tag);
      if (tag.toLowerCase() === 'a') {
        const anchor = el as HTMLAnchorElement;
        anchor.click = () => {
          clickedAnchors.push({
            download: anchor.download,
            href: anchor.href,
            target: anchor.target,
          });
        };
      }
      return el;
    });

    const clip: GeneratedClipResult = {
      blob: new Blob([new Uint8Array(2048)], { type: 'video/mp4' }),
      blobUrl: 'blob:http://localhost/test-mp4-fallback',
      fileName: 'riffantv_gol.mp4',
      durationSec: 15,
      aspectRatio: '16:9',
      isMp4: true,
    };

    const res = await shareClipToSocial({
      clip,
      title: 'Golazo',
      targetUrl: 'https://riffantv.com',
      platform: 'whatsapp',
    });

    expect(res).toEqual({ shared: true, method: 'download_and_link' });
    expect(window.open).not.toHaveBeenCalled();
    expect(clickedAnchors.length).toBe(2);
    expect(clickedAnchors[0].download).toBe('riffantv_gol.mp4');
    expect(clickedAnchors[1].href).toContain('https://api.whatsapp.com/send?text=');
    expect(clickedAnchors[1].target).toBe('_blank');
  });
});

describe('Live DVR, Ultra Low Latency, Stadium Audio, and Video Filters Store State', () => {
  it('keeps DVR opt-in and Vocal Boost enabled by default and supports live toggles', () => {
    const store = useAppStore.getState();

    expect(store.liveDvrEnabled).toBe(false);
    expect(store.vocalPreset).toBe('vocal');

    store.setLiveDvrEnabled(false);
    expect(useAppStore.getState().liveDvrEnabled).toBe(false);
    store.setLiveDvrEnabled(true);
    expect(useAppStore.getState().liveDvrEnabled).toBe(true);

    store.setUltraLowLatencyEnabled(true);
    expect(useAppStore.getState().ultraLowLatencyEnabled).toBe(true);

    store.setVocalPreset('stadium');
    expect(useAppStore.getState().vocalPreset).toBe('stadium');

    store.setVideoFilterPreset('oled');
    expect(useAppStore.getState().videoFilterPreset).toBe('oled');
  });
});
