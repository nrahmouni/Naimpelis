/**
 * Intelligent Streaming Router for RiffanTV Plan Turbo.
 * Evaluates stream format, device compatibility, route health/latency EWMA,
 * circuit-breaker status, and gateway capacity to choose between:
 *   - 'turbo-edge'   (same-origin 307 handoff to dedicated riffan-turbo-edge -> Tuliprox)
 *   - 'turbo-inline' (in-process bridge -> Tuliprox when edge handoff is disabled)
 *   - 'node-legacy'  (existing Node.js proxy engine)
 *
 * Strictly aggregates bounded decision counts (zero URLs, tokens, or viewer IDs).
 */
import { isTurboHls, type TurboKind, type TurboRoute } from './turboStreamRouting.ts';
import { parseSingleByteRange } from './turboSegmentValidator.ts';

export type ClientDeviceClass =
  | 'web'
  | 'mobile-ios'
  | 'mobile-android'
  | 'android-tv'
  | 'tizen'
  | 'webos';

export type DetectedStreamKind = TurboKind | 'vod-fmp4' | 'unknown';

export type TransportTarget =
  | 'turbo-edge'
  | 'turbo-inline'
  | 'turbo-direct-edge'
  | 'turbo-direct-inline'
  | 'node-legacy';

export type RoutingReason =
  | 'approved'
  | 'directPreferred'
  | 'directAuthorized'
  | 'featureDisabled'
  | 'disabled'
  | 'excluded'
  | 'requiresLegacy'
  | 'unapproved'
  | 'formatMismatch'
  | 'cooling'
  | 'capacityBackpressure'
  | 'unsupportedRange'
  | 'degradedRoute';

export interface RouteHealthSample {
  ewmaLatencyMs: number;
  recentSuccesses: number;
  recentFailures: number;
  lastUpdatedAt: number;
}

export interface TransportDecision {
  target: TransportTarget;
  reason: RoutingReason;
  deviceClass: ClientDeviceClass;
  detectedKind: DetectedStreamKind;
}

export interface EvaluateTransportInput {
  enabled: boolean;
  edgeEnabled: boolean;
  format: 'hls' | 'binary';
  method: string;
  excluded: boolean;
  requiresLegacy: boolean;
  rangeHeader: string;
  userAgent: string;
  route: TurboRoute | undefined;
  isCooling: boolean;
  activeInFlight: number;
  maxInFlight: number;
  sourceUrl: string;
  tuliproxEnabled?: boolean;
  directEdgeEnabled?: boolean;
  vodEnabled?: boolean;
  preferDirectForRoute?: boolean;
  directAuthorizedDynamic?: boolean;
  dynamicRouteId?: string;
  hasCustomReferer?: boolean;
}

export function detectClientDeviceClass(userAgent: string): ClientDeviceClass {
  const ua = userAgent.toLowerCase();
  if (ua.includes('tizen')) return 'tizen';
  if (ua.includes('web0s') || ua.includes('webos') || ua.includes('netcast')) return 'webos';
  if (
    ua.includes('android tv') ||
    ua.includes('aftt') ||
    ua.includes('aftb') ||
    ua.includes('aftm') ||
    ua.includes('afts') ||
    ua.includes('bravia') ||
    ua.includes('shield') ||
    ua.includes('googletv') ||
    ua.includes('smarttv')
  ) {
    return 'android-tv';
  }
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) return 'mobile-ios';
  if (ua.includes('android')) return 'mobile-android';
  return 'web';
}

export function detectStreamKind(
  sourceUrl: string,
  format: 'hls' | 'binary',
  route?: TurboRoute
): DetectedStreamKind {
  if (route) return route.kind;
  const lower = sourceUrl.toLowerCase();
  if (format === 'hls' || /\.m3u8(?:\?|$)/i.test(lower)) {
    return /\/(?:movie|series|vod)\//i.test(lower) ? 'vod-hls' : 'live-hls';
  }
  if (/\.(?:m4s|cmfv|cmfa)(?:\?|$)/i.test(lower)) return 'vod-fmp4';
  if (/\.mp4(?:\?|$)/i.test(lower)) return 'vod-mp4';
  if (/\.ts(?:\?|$)/i.test(lower)) return 'live-ts';
  return 'unknown';
}

const MAX_TRACKED_ROUTE_HEALTH = 512;
const HEALTH_STALE_MS = 10 * 60_000;
const DEGRADED_MIN_SAMPLES = 6;
const DEGRADED_FAILURE_RATIO = 0.75;
const DEGRADED_MIN_LATENCY_SAMPLES = 3;
const DEGRADED_EWMA_LATENCY_MS = 2800;

function isRouteDegraded(health: RouteHealthSample): boolean {
  const total = health.recentSuccesses + health.recentFailures;
  if (total >= DEGRADED_MIN_SAMPLES && health.recentFailures / total >= DEGRADED_FAILURE_RATIO) {
    return true;
  }
  if (total >= DEGRADED_MIN_LATENCY_SAMPLES && health.ewmaLatencyMs > DEGRADED_EWMA_LATENCY_MS) {
    return true;
  }
  return false;
}

export class IntelligentStreamingRouter {
  private readonly routeHealth = new Map<string, RouteHealthSample>();
  private readonly byDevice: Record<ClientDeviceClass, { turbo: number; legacy: number }> = {
    web: { turbo: 0, legacy: 0 },
    'mobile-ios': { turbo: 0, legacy: 0 },
    'mobile-android': { turbo: 0, legacy: 0 },
    'android-tv': { turbo: 0, legacy: 0 },
    tizen: { turbo: 0, legacy: 0 },
    webos: { turbo: 0, legacy: 0 },
  };
  private readonly byReason: Record<RoutingReason, number> = {
    approved: 0,
    directPreferred: 0,
    directAuthorized: 0,
    featureDisabled: 0,
    disabled: 0,
    excluded: 0,
    requiresLegacy: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    capacityBackpressure: 0,
    unsupportedRange: 0,
    degradedRoute: 0,
  };

  evaluate(input: EvaluateTransportInput, now = Date.now()): TransportDecision {
    const deviceClass = detectClientDeviceClass(input.userAgent);
    const detectedKind = detectStreamKind(input.sourceUrl, input.format, input.route);

    const decide = (target: TransportTarget, reason: RoutingReason): TransportDecision => {
      this.byReason[reason]++;
      if (target === 'node-legacy') this.byDevice[deviceClass].legacy++;
      else this.byDevice[deviceClass].turbo++;
      return { target, reason, deviceClass, detectedKind };
    };

    const allowedMethod =
      input.method === 'GET' || (input.method === 'HEAD' && input.format === 'binary');
    if (!allowedMethod || input.excluded) {
      return decide('node-legacy', 'excluded');
    }
    if (!input.enabled) {
      return decide('node-legacy', 'disabled');
    }
    if (input.requiresLegacy) {
      return decide('node-legacy', 'requiresLegacy');
    }
    if (input.rangeHeader && !parseSingleByteRange(input.rangeHeader).valid) {
      return decide('node-legacy', 'unsupportedRange');
    }
    if (input.isCooling) {
      return decide('node-legacy', 'cooling');
    }
    if (!input.edgeEnabled && input.activeInFlight >= input.maxInFlight) {
      return decide('node-legacy', 'capacityBackpressure');
    }

    const tuliproxEnabled = input.tuliproxEnabled ?? true;
    const directEdgeEnabled = input.directEdgeEnabled ?? false;
    const vodEnabled = input.vodEnabled ?? true;

    if (input.route) {
      if (isTurboHls(input.route) !== (input.format === 'hls')) {
        return decide('node-legacy', 'formatMismatch');
      }
      const isVodRoute = input.route.kind === 'vod-hls' || input.route.kind === 'vod-mp4';
      if (isVodRoute && !vodEnabled) {
        return decide('node-legacy', 'featureDisabled');
      }

      const health = this.getFreshHealth(input.route.id, now);
      if (health && isRouteDegraded(health)) {
        return decide('node-legacy', 'degradedRoute');
      }

      const mustUseDirect =
        Boolean(input.preferDirectForRoute) || Boolean(input.hasCustomReferer) || !tuliproxEnabled;
      if (mustUseDirect) {
        if (directEdgeEnabled) {
          return decide(
            input.edgeEnabled ? 'turbo-direct-edge' : 'turbo-direct-inline',
            'directPreferred'
          );
        }
        return decide('node-legacy', input.hasCustomReferer ? 'requiresLegacy' : 'featureDisabled');
      }

      return decide(input.edgeEnabled ? 'turbo-edge' : 'turbo-inline', 'approved');
    }

    if (directEdgeEnabled && input.directAuthorizedDynamic) {
      const isVodDetected =
        detectedKind === 'vod-hls' || detectedKind === 'vod-mp4' || detectedKind === 'vod-fmp4';
      if (isVodDetected && !vodEnabled) {
        return decide('node-legacy', 'featureDisabled');
      }
      if (input.dynamicRouteId) {
        const dynHealth = this.getFreshHealth(input.dynamicRouteId, now);
        if (dynHealth && isRouteDegraded(dynHealth)) {
          return decide('node-legacy', 'degradedRoute');
        }
      }
      return decide(
        input.edgeEnabled ? 'turbo-direct-edge' : 'turbo-direct-inline',
        'directAuthorized'
      );
    }

    return decide('node-legacy', 'unapproved');
  }

  recordOutcome(routeId: string, ok: boolean, latencyMs: number, now = Date.now()): void {
    const current = this.getFreshHealth(routeId, now);
    if (!current) {
      if (this.routeHealth.size >= MAX_TRACKED_ROUTE_HEALTH) {
        const oldestKey = this.routeHealth.keys().next().value;
        if (oldestKey) this.routeHealth.delete(oldestKey);
      }
      this.routeHealth.set(routeId, {
        ewmaLatencyMs: Math.max(0, latencyMs),
        recentSuccesses: ok ? 1 : 0,
        recentFailures: ok ? 0 : 1,
        lastUpdatedAt: now,
      });
      return;
    }

    const alpha = 0.25;
    current.ewmaLatencyMs =
      Math.round((current.ewmaLatencyMs * (1 - alpha) + Math.max(0, latencyMs) * alpha) * 10) / 10;
    // Sliding decay so recovered routes heal cleanly
    if (current.recentSuccesses + current.recentFailures >= 20) {
      current.recentSuccesses = Math.floor(current.recentSuccesses * 0.6);
      current.recentFailures = Math.floor(current.recentFailures * 0.6);
    }
    if (ok) current.recentSuccesses++;
    else current.recentFailures++;
    current.lastUpdatedAt = now;
  }

  clearRouteHealth(routeId: string): void {
    this.routeHealth.delete(routeId);
  }

  getSnapshot() {
    return {
      trackedRoutes: this.routeHealth.size,
      byReason: { ...this.byReason },
      byDevice: {
        web: { ...this.byDevice.web },
        'mobile-ios': { ...this.byDevice['mobile-ios'] },
        'mobile-android': { ...this.byDevice['mobile-android'] },
        'android-tv': { ...this.byDevice['android-tv'] },
        tizen: { ...this.byDevice.tizen },
        webos: { ...this.byDevice.webos },
      },
    };
  }

  private getFreshHealth(routeId: string, now: number): RouteHealthSample | null {
    const sample = this.routeHealth.get(routeId);
    if (!sample) return null;
    if (now - sample.lastUpdatedAt > HEALTH_STALE_MS) {
      this.routeHealth.delete(routeId);
      return null;
    }
    return sample;
  }
}
