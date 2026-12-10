export interface RankableVerifiedSignal {
  langVerified?: boolean;
  signalLatencyMs?: number;
  qualityScore?: number;
  height?: number;
  macroblockErrors?: number;
  mseIncompatible?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  epgVerified?: boolean;
  epgMatched?: boolean;
  visualStatus?: 'live_match' | 'slate_waiting' | 'promo_trap' | 'live_broadcast_other' | 'unknown';
  isWarmServer?: boolean;
  isOfficialTdt?: boolean;
  isScraperFallback?: boolean;
}

function visualStatusRank(status?: RankableVerifiedSignal['visualStatus']): number {
  if (status === 'live_match') return 0;
  if (status === 'live_broadcast_other') return 1;
  if (status === 'slate_waiting') return 3;
  if (status === 'promo_trap') return 4;
  return 2; // unknown / unprobed neutral
}

function serverTrustRank(signal: RankableVerifiedSignal): number {
  if (signal.isOfficialTdt || signal.isWarmServer) return 0;
  if (signal.isScraperFallback) return 2;
  return 1;
}

function isTvHeavyCodecOr4k(signal: RankableVerifiedSignal): boolean {
  const vc = String(signal.videoCodec || '').toLowerCase();
  const h = typeof signal.height === 'number' ? signal.height : 0;
  return /hevc|h\.?265|x265|hvc1|hev1/i.test(vc) || h >= 2000;
}

export function rankVerifiedSignals<T extends RankableVerifiedSignal>(
  list: T[],
  options?: { tvMode?: boolean }
): T[] {
  if (!Array.isArray(list) || list.length <= 1) return Array.isArray(list) ? [...list] : [];
  const tvMode = Boolean(options?.tvMode);
  return [...list].sort((a, b) => {
    const aVis = visualStatusRank(a.visualStatus);
    const bVis = visualStatusRank(b.visualStatus);
    if ((aVis === 3) !== (bVis === 3)) {
      return aVis === 3 ? 1 : -1;
    }

    // EPG Tier: 0 = verified & matched, 1 = unverified (neutral), 2 = verified mismatch
    const aEpgTier = a.epgVerified ? (a.epgMatched ? 0 : 2) : 1;
    const bEpgTier = b.epgVerified ? (b.epgMatched ? 0 : 2) : 1;
    if (aEpgTier !== bEpgTier) return aEpgTier - bEpgTier;

    const aIncompatible = Boolean(a.mseIncompatible);
    const bIncompatible = Boolean(b.mseIncompatible);
    if (aIncompatible !== bIncompatible) return aIncompatible ? 1 : -1;

    if (aVis !== bVis) return aVis - bVis;

    if (tvMode) {
      const aHeavy = isTvHeavyCodecOr4k(a);
      const bHeavy = isTvHeavyCodecOr4k(b);
      if (aHeavy !== bHeavy) return aHeavy ? 1 : -1;
    }

    const aErrors = typeof a.macroblockErrors === 'number' ? a.macroblockErrors : 0;
    const bErrors = typeof b.macroblockErrors === 'number' ? b.macroblockErrors : 0;
    if ((aErrors === 0) !== (bErrors === 0)) {
      return aErrors === 0 ? -1 : 1;
    }
    if (aErrors !== bErrors) return aErrors - bErrors;

    const aLang = Boolean(a.langVerified);
    const bLang = Boolean(b.langVerified);
    if (aLang !== bLang) return aLang ? -1 : 1;

    const aTrust = serverTrustRank(a);
    const bTrust = serverTrustRank(b);
    if (aTrust !== bTrust) return aTrust - bTrust;

    const aHeavy = isTvHeavyCodecOr4k(a);
    const bHeavy = isTvHeavyCodecOr4k(b);
    if (aHeavy !== bHeavy) return aHeavy ? 1 : -1;

    const aScore = typeof a.qualityScore === 'number' ? a.qualityScore : (a.height || 0);
    const bScore = typeof b.qualityScore === 'number' ? b.qualityScore : (b.height || 0);
    if (aScore !== bScore) return bScore - aScore;

    const aHeight = typeof a.height === 'number' ? a.height : 0;
    const bHeight = typeof b.height === 'number' ? b.height : 0;
    if (aHeight !== bHeight) return bHeight - aHeight;

    const aLatency = typeof a.signalLatencyMs === 'number' ? a.signalLatencyMs : 9999;
    const bLatency = typeof b.signalLatencyMs === 'number' ? b.signalLatencyMs : 9999;
    return aLatency - bLatency;
  });
}

export function sanitizeSignalErrorReason(reason: string): string {
  const raw = String(reason || '').trim();
  if (!raw) return 'Señal temporalmente no disponible. Prueba otra fuente.';

  const lower = raw.toLowerCase();
  if (/macroblock|corrupt|h264|invalid_nal|decode/.test(lower)) {
    return 'Se detectó inestabilidad de vídeo en esta señal. Cambiando a fuente limpia.';
  }
  if (/timeout|timed out|abort/.test(lower)) {
    return 'Tiempo de espera agotado al conectar con esta señal.';
  }
  if (/401|403|unauthorized|forbidden/.test(lower)) {
    return 'Acceso restringido temporalmente en esta fuente.';
  }
  if (/404|not found|410|expired/.test(lower)) {
    return 'Esta emisión ya no está activa en esta fuente.';
  }
  if (/502|503|504|500|bad gateway/.test(lower)) {
    return 'Servidor de emisión saturado temporalmente.';
  }

  // Never leak upstream URLs, IPs, ports, or user credentials to client UI
  const scrubbed = raw
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[origen]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[nodo]')
    .replace(/(?:user|username|pass|password|token|key)=[^\s&]+/gi, '$1=***')
    .trim();

  return scrubbed.slice(0, 160) || 'Señal no disponible temporalmente.';
}
