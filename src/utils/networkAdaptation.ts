export interface NetworkConnectionSnapshot {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
}

export interface NetworkAdaptationProfile {
  tier: 'saver' | 'congested' | 'standard' | 'fast';
  saveData: boolean;
  effectiveType: string;
  tmdbPosterSize: 'w185' | 'w342' | 'w500';
  tmdbBackdropSize: 'w300' | 'w780' | 'w1280';
  maxBufferLength: number;
  maxMaxBufferLength: number;
  capLevelToPlayerSize: boolean;
  defaultAbrEstimate: number;
  allowPrefetch: boolean;
}

export function readNavigatorConnection(): NetworkConnectionSnapshot {
  if (typeof navigator === 'undefined') return {};
  const conn = (navigator as unknown as { connection?: NetworkConnectionSnapshot }).connection;
  return conn || {};
}

export function computeNetworkAdaptationProfile(
  conn: NetworkConnectionSnapshot = readNavigatorConnection()
): NetworkAdaptationProfile {
  const saveData = Boolean(conn.saveData);
  const effectiveType = String(conn.effectiveType || '4g').toLowerCase();
  const downlink = typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : 10;

  if (saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || downlink < 1.2) {
    return {
      tier: saveData ? 'saver' : 'congested',
      saveData,
      effectiveType,
      tmdbPosterSize: 'w185',
      tmdbBackdropSize: 'w300',
      maxBufferLength: 18,
      maxMaxBufferLength: 36,
      capLevelToPlayerSize: true,
      defaultAbrEstimate: 700_000,
      allowPrefetch: false,
    };
  }

  if (effectiveType === '3g' || downlink < 3.5) {
    return {
      tier: 'congested',
      saveData: false,
      effectiveType,
      tmdbPosterSize: 'w342',
      tmdbBackdropSize: 'w780',
      maxBufferLength: 28,
      maxMaxBufferLength: 60,
      capLevelToPlayerSize: true,
      defaultAbrEstimate: 1_800_000,
      allowPrefetch: false,
    };
  }

  if (downlink >= 15) {
    return {
      tier: 'fast',
      saveData: false,
      effectiveType,
      tmdbPosterSize: 'w500',
      tmdbBackdropSize: 'w1280',
      maxBufferLength: 45,
      maxMaxBufferLength: 90,
      capLevelToPlayerSize: false,
      defaultAbrEstimate: 4_800_000,
      allowPrefetch: true,
    };
  }

  return {
    tier: 'standard',
    saveData: false,
    effectiveType,
    tmdbPosterSize: 'w342',
    tmdbBackdropSize: 'w780',
    maxBufferLength: 36,
    maxMaxBufferLength: 75,
    capLevelToPlayerSize: true,
    defaultAbrEstimate: 3_200_000,
    allowPrefetch: true,
  };
}

export function adaptTmdbImageUrl(
  rawUrl: string,
  kind: 'poster' | 'backdrop' = 'poster',
  conn?: NetworkConnectionSnapshot
): string {
  if (!rawUrl || !rawUrl.includes('image.tmdb.org/t/p/')) return rawUrl;
  const profile = computeNetworkAdaptationProfile(conn);
  if (profile.tier === 'fast' && kind === 'backdrop') return rawUrl;

  if (kind === 'poster') {
    if (profile.tier === 'saver' || profile.tier === 'congested') {
      return rawUrl.replace(/\/t\/p\/(?:original|w780|w500)\//i, `/t/p/${profile.tmdbPosterSize}/`);
    }
    return rawUrl;
  }

  if (profile.tier === 'saver') {
    return rawUrl.replace(/\/t\/p\/(?:original|w1280|w780)\//i, `/t/p/${profile.tmdbBackdropSize}/`);
  }
  return rawUrl;
}
