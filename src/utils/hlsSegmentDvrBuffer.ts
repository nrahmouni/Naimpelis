import Hls from 'hls.js';

export interface HlsDvrSegment {
  sn: number;
  durationSec: number;
  capturedAtMs: number;
  bytes: Uint8Array;
}

export class HlsSegmentDvrBuffer {
  public readonly streamUrl: string;
  private readonly maxDurationSec: number;
  private segments: HlsDvrSegment[] = [];
  private initSegment: Uint8Array | null = null;
  private hlsInstance: Hls | null = null;
  private onFragLoadedBound: ((_evt: string, data: unknown) => void) | null = null;

  constructor(streamUrl: string, maxDurationSec = 600) {
    this.streamUrl = streamUrl;
    this.maxDurationSec = Math.max(30, maxDurationSec);
  }

  public attachToHls(hls: Hls): void {
    this.detach();
    this.hlsInstance = hls;
    this.onFragLoadedBound = (_evt: string, rawData: unknown) => {
      const data = rawData as {
        frag?: { sn?: number | string; duration?: number };
        payload?: ArrayBuffer;
      };
      const payload = data?.payload;
      if (!(payload instanceof ArrayBuffer) || payload.byteLength === 0) return;
      const bytes = new Uint8Array(payload.slice(0));
      if (data.frag?.sn === 'initSegment') {
        this.initSegment = bytes;
        return;
      }
      const sn = typeof data.frag?.sn === 'number' ? data.frag.sn : this.segments.length + 1;
      const durationSec = Math.max(0.5, Number(data.frag?.duration) || 4);
      this.segments.push({ sn, durationSec, capturedAtMs: Date.now(), bytes });
      this.trimBuffer();
    };
    hls.on(Hls.Events.FRAG_LOADED, this.onFragLoadedBound);
  }

  private trimBuffer(): void {
    let total = this.getBufferedSeconds();
    while (total > this.maxDurationSec && this.segments.length > 2) {
      const removed = this.segments.shift();
      if (removed) total -= removed.durationSec;
    }
  }

  public getBufferedSeconds(): number {
    return this.segments.reduce((acc, s) => acc + s.durationSec, 0);
  }

  public sliceLastSeconds(seconds: number): { initSegment: Uint8Array | null; segments: HlsDvrSegment[] } {
    const out: HlsDvrSegment[] = [];
    let acc = 0;
    for (let i = this.segments.length - 1; i >= 0; i -= 1) {
      out.unshift(this.segments[i]);
      acc += this.segments[i].durationSec;
      if (acc >= seconds) break;
    }
    return { initSegment: this.initSegment, segments: out };
  }

  public sliceWindowByCenterMs(
    centerMs: number,
    windowSec: number
  ): { initSegment: Uint8Array | null; segments: HlsDvrSegment[] } {
    const halfMs = (windowSec * 1000) / 2;
    const minMs = centerMs - halfMs;
    const maxMs = centerMs + halfMs;
    const matched = this.segments.filter((s) => s.capturedAtMs >= minMs && s.capturedAtMs <= maxMs);
    return {
      initSegment: this.initSegment,
      segments: matched.length > 0 ? matched : this.sliceLastSeconds(windowSec).segments,
    };
  }

  public detach(): void {
    if (this.hlsInstance && this.onFragLoadedBound) {
      try {
        this.hlsInstance.off(Hls.Events.FRAG_LOADED, this.onFragLoadedBound);
      } catch {
        // ignore
      }
    }
    this.hlsInstance = null;
    this.onFragLoadedBound = null;
  }

  public dispose(): void {
    this.detach();
    this.segments = [];
    this.initSegment = null;
  }
}
