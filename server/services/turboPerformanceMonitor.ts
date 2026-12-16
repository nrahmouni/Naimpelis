/**
 * Bounded-cardinality performance monitor for RiffanTV Plan Turbo.
 * - Tracks fixed-size rolling latency windows (P50 / P95 / P99) without memory leaks.
 * - Explicitly separates edge handoffs, manifests, container-verified media segments/bytes,
 *   unverified partial byte-range slices, truncated transfers, and fallbacks so an HTTP 200,
 *   1-byte slice, truncated stream, or fallback is NEVER counted as verified Turbo media playback.
 * - Never retains source URLs, tokens, credentials, or viewer identifiers.
 */

export interface LatencyPercentiles {
  samples: number;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  avgMs: number | null;
}

export interface TurboPerformanceSnapshot {
  latencies: {
    ttfb: LatencyPercentiles;
    manifest: LatencyPercentiles;
    segment: LatencyPercentiles;
    legacyFallback: LatencyPercentiles;
  };
  mediaDelivery: {
    manifestsDelivered: number;
    verifiedMediaSegments: number;
    verifiedMediaBytes: number;
    partialRangeSegments: number;
    partialRangeBytes: number;
    mpegTsSegments: number;
    mp4BmffSegments: number;
    webVttSegments: number;
    prewarmedChildHits: number;
    skippedRedundantProbes: number;
  };
  transportShare: {
    turboServed: number;
    nodeLegacyServed: number;
    rustSharePct: number;
  };
  recovery: {
    cooldownTrips: number;
    cooldownRecoveries: number;
    redisSyncedTrips: number;
    corruptPayloadsBlocked: number;
    truncatedTransfersDetected: number;
    rangeMismatchesBlocked: number;
  };
  process: {
    rssMb: number;
    heapUsedMb: number;
    uptimeSec: number;
  };
}

class BoundedLatencyRing {
  private readonly buffer: number[];
  private readonly capacity: number;
  private cursor = 0;
  private count = 0;

  constructor(capacity = 256) {
    this.capacity = Math.max(16, capacity);
    this.buffer = new Array<number>(this.capacity);
  }

  record(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.buffer[this.cursor] = Math.round(ms * 10) / 10;
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  snapshot(): LatencyPercentiles {
    if (this.count === 0) {
      return { samples: 0, p50Ms: null, p95Ms: null, p99Ms: null, avgMs: null };
    }
    const values = this.buffer.slice(0, this.count).sort((a, b) => a - b);
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      samples: values.length,
      p50Ms: percentile(values, 0.5),
      p95Ms: percentile(values, 0.95),
      p99Ms: percentile(values, 0.99),
      avgMs: Math.round((sum / values.length) * 10) / 10,
    };
  }

  reset(): void {
    this.cursor = 0;
    this.count = 0;
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

export class TurboPerformanceMonitor {
  private readonly ttfb = new BoundedLatencyRing(256);
  private readonly manifest = new BoundedLatencyRing(256);
  private readonly segment = new BoundedLatencyRing(256);
  private readonly legacyFallback = new BoundedLatencyRing(128);

  private manifestsDelivered = 0;
  private verifiedMediaSegments = 0;
  private verifiedMediaBytes = 0;
  private partialRangeSegments = 0;
  private partialRangeBytes = 0;
  private mpegTsSegments = 0;
  private mp4BmffSegments = 0;
  private webVttSegments = 0;
  private prewarmedChildHits = 0;
  private skippedRedundantProbes = 0;

  private turboServed = 0;
  private nodeLegacyServed = 0;

  private cooldownTrips = 0;
  private cooldownRecoveries = 0;
  private redisSyncedTrips = 0;
  private corruptPayloadsBlocked = 0;
  private truncatedTransfersDetected = 0;
  private rangeMismatchesBlocked = 0;

  recordTtfb(ms: number): void {
    this.ttfb.record(ms);
  }

  recordManifestDelivered(ms: number, prewarmHit = false): void {
    this.manifestsDelivered++;
    this.turboServed++;
    this.manifest.record(ms);
    if (prewarmHit) this.prewarmedChildHits++;
  }

  recordVerifiedMediaSegment(
    ms: number,
    bytes: number,
    container: 'mpeg-ts' | 'mp4-bmff' | 'webvtt' | 'unknown'
  ): void {
    this.verifiedMediaSegments++;
    this.turboServed++;
    this.verifiedMediaBytes += Math.max(0, Math.round(bytes));
    this.segment.record(ms);
    if (container === 'mpeg-ts') this.mpegTsSegments++;
    else if (container === 'mp4-bmff') this.mp4BmffSegments++;
    else if (container === 'webvtt') this.webVttSegments++;
  }

  recordPartialRangeDelivery(ms: number, bytes: number): void {
    this.partialRangeSegments++;
    this.turboServed++;
    this.partialRangeBytes += Math.max(0, Math.round(bytes));
    this.segment.record(ms);
  }

  recordSkippedRedundantProbe(): void {
    this.skippedRedundantProbes++;
  }

  recordNodeLegacyFallback(ms?: number): void {
    this.nodeLegacyServed++;
    if (typeof ms === 'number') this.legacyFallback.record(ms);
  }

  recordCooldownTrip(redisSynced = false): void {
    this.cooldownTrips++;
    if (redisSynced) this.redisSyncedTrips++;
  }

  recordCooldownRecovery(): void {
    this.cooldownRecoveries++;
  }

  recordCorruptPayloadBlocked(): void {
    this.corruptPayloadsBlocked++;
  }

  recordTruncatedTransfer(): void {
    this.truncatedTransfersDetected++;
  }

  recordRangeMismatch(): void {
    this.rangeMismatchesBlocked++;
  }

  getSnapshot(): TurboPerformanceSnapshot {
    const totalTransport = this.turboServed + this.nodeLegacyServed;
    const mem = process.memoryUsage();
    return {
      latencies: {
        ttfb: this.ttfb.snapshot(),
        manifest: this.manifest.snapshot(),
        segment: this.segment.snapshot(),
        legacyFallback: this.legacyFallback.snapshot(),
      },
      mediaDelivery: {
        manifestsDelivered: this.manifestsDelivered,
        verifiedMediaSegments: this.verifiedMediaSegments,
        verifiedMediaBytes: this.verifiedMediaBytes,
        partialRangeSegments: this.partialRangeSegments,
        partialRangeBytes: this.partialRangeBytes,
        mpegTsSegments: this.mpegTsSegments,
        mp4BmffSegments: this.mp4BmffSegments,
        webVttSegments: this.webVttSegments,
        prewarmedChildHits: this.prewarmedChildHits,
        skippedRedundantProbes: this.skippedRedundantProbes,
      },
      transportShare: {
        turboServed: this.turboServed,
        nodeLegacyServed: this.nodeLegacyServed,
        rustSharePct:
          totalTransport > 0 ? Math.round((this.turboServed / totalTransport) * 1000) / 10 : 0,
      },
      recovery: {
        cooldownTrips: this.cooldownTrips,
        cooldownRecoveries: this.cooldownRecoveries,
        redisSyncedTrips: this.redisSyncedTrips,
        corruptPayloadsBlocked: this.corruptPayloadsBlocked,
        truncatedTransfersDetected: this.truncatedTransfersDetected,
        rangeMismatchesBlocked: this.rangeMismatchesBlocked,
      },
      process: {
        rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        uptimeSec: Math.round(process.uptime()),
      },
    };
  }

  reset(): void {
    this.ttfb.reset();
    this.manifest.reset();
    this.segment.reset();
    this.legacyFallback.reset();
    this.manifestsDelivered = 0;
    this.verifiedMediaSegments = 0;
    this.verifiedMediaBytes = 0;
    this.partialRangeSegments = 0;
    this.partialRangeBytes = 0;
    this.mpegTsSegments = 0;
    this.mp4BmffSegments = 0;
    this.webVttSegments = 0;
    this.prewarmedChildHits = 0;
    this.skippedRedundantProbes = 0;
    this.turboServed = 0;
    this.nodeLegacyServed = 0;
    this.cooldownTrips = 0;
    this.cooldownRecoveries = 0;
    this.redisSyncedTrips = 0;
    this.corruptPayloadsBlocked = 0;
    this.truncatedTransfersDetected = 0;
    this.rangeMismatchesBlocked = 0;
  }
}
