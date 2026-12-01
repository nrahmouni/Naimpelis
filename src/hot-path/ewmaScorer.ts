import type { ChannelHealthStatus } from '../core';
import type { CircuitStatus } from './circuitBreaker';

export interface EwmaSourceSample {
  readonly key: string;
  readonly ewmaTtfbMs: number;
  readonly ewmaParseMs: number;
  readonly ewmaRebufferRate: number;
  readonly sampleCount: number;
  readonly updatedAtMs: number;
}

const ALPHA = 0.35;
const MAX_TRACKED_SOURCES = 400;

export function computeStabilityScore(sample: EwmaSourceSample | undefined, circuit: CircuitStatus): number {
  if (circuit === 'OPEN') return 0;
  if (!sample) return circuit === 'HALF_OPEN' ? 45 : 75;

  const ttfbPenalty = Math.min(55, Math.max(0, (sample.ewmaTtfbMs - 180) / 45));
  const parsePenalty = Math.min(20, Math.max(0, (sample.ewmaParseMs - 80) / 35));
  const rebufferPenalty = Math.min(45, sample.ewmaRebufferRate * 65);
  const halfOpenPenalty = circuit === 'HALF_OPEN' ? 18 : 0;

  const baseFloor = circuit === 'HALF_OPEN' ? 16 : 20;
  return Math.max(
    baseFloor,
    Math.min(100, Math.round(100 - ttfbPenalty - parsePenalty - rebufferPenalty - halfOpenPenalty))
  );
}

export function classifyChannelHealthStatus(
  score: number,
  ewmaTtfbMs: number | null,
  circuit: CircuitStatus
): ChannelHealthStatus {
  if (circuit === 'OPEN' || score <= 15) return 'OFFLINE';
  if (circuit === 'HALF_OPEN' || score < 60 || (ewmaTtfbMs !== null && ewmaTtfbMs > 1800)) {
    return 'UNSTABLE';
  }
  return 'STABLE';
}

export class EwmaStreamScorer {
  private readonly samples = new Map<string, EwmaSourceSample>();

  public recordProbe(
    key: string,
    metrics: { ttfbMs: number; manifestParseMs?: number; rebuffered?: boolean; ok: boolean },
    nowMs: number = Date.now()
  ): EwmaSourceSample {
    const cleanKey = key.trim();
    const prev = this.samples.get(cleanKey);
    const clampedTtfb = Math.max(5, Math.min(10_000, metrics.ttfbMs));
    const clampedParse = Math.max(1, Math.min(4_000, metrics.manifestParseMs ?? 25));
    const rebufferObs = metrics.ok ? (metrics.rebuffered ? 0.5 : 0) : 1;

    const next: EwmaSourceSample = prev
      ? {
          key: cleanKey,
          ewmaTtfbMs: Math.round(ALPHA * clampedTtfb + (1 - ALPHA) * prev.ewmaTtfbMs),
          ewmaParseMs: Math.round(ALPHA * clampedParse + (1 - ALPHA) * prev.ewmaParseMs),
          ewmaRebufferRate: Number(
            (ALPHA * rebufferObs + (1 - ALPHA) * prev.ewmaRebufferRate).toFixed(3)
          ),
          sampleCount: prev.sampleCount + 1,
          updatedAtMs: nowMs,
        }
      : {
          key: cleanKey,
          ewmaTtfbMs: clampedTtfb,
          ewmaParseMs: clampedParse,
          ewmaRebufferRate: rebufferObs,
          sampleCount: 1,
          updatedAtMs: nowMs,
        };

    this.samples.set(cleanKey, next);
    if (this.samples.size > MAX_TRACKED_SOURCES) {
      const oldestKey = this.samples.keys().next().value;
      if (oldestKey) this.samples.delete(oldestKey);
    }
    return next;
  }

  public getSample(key: string): EwmaSourceSample | undefined {
    return this.samples.get(key.trim());
  }

  public getScore(key: string, circuit: CircuitStatus): number {
    return computeStabilityScore(this.samples.get(key.trim()), circuit);
  }

  public reset(): void {
    this.samples.clear();
  }
}

export const ewmaStreamScorer = new EwmaStreamScorer();
