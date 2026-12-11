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

interface NavigatorConnectionWithEvents extends NetworkConnectionSnapshot {
  addEventListener?: (type: 'change', listener: () => void) => void;
}

let cachedDefaultProfile: NetworkAdaptationProfile | null = null;
let connectionListenerBound = false;

export function readNavigatorConnection(): NetworkConnectionSnapshot {
  if (typeof navigator === 'undefined') return {};
  const conn = (navigator as unknown as { connection?: NavigatorConnectionWithEvents }).connection;
  if (conn && !connectionListenerBound && typeof conn.addEventListener === 'function') {
    connectionListenerBound = true;
    conn.addEventListener('change', () => {
      cachedDefaultProfile = null;
    });
  }
  return conn || {};
}

export function computeNetworkAdaptationProfile(
  conn?: NetworkConnectionSnapshot
): NetworkAdaptationProfile {
  const isDefaultCall = conn === undefined;
  if (isDefaultCall && cachedDefaultProfile) {
    return cachedDefaultProfile;
  }
  const activeConn = conn ?? readNavigatorConnection();
  const saveData = Boolean(activeConn.saveData);
  const effectiveType = String(activeConn.effectiveType || '4g').toLowerCase();
  const downlink =
    typeof activeConn.downlink === 'number' && Number.isFinite(activeConn.downlink)
      ? activeConn.downlink
      : 10;

  let profile: NetworkAdaptationProfile;
  if (saveData || effectiveType === 'slow-2g' || effectiveType === '2g' || downlink < 1.2) {
    profile = {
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
  } else if (effectiveType === '3g' || downlink < 3.5) {
    profile = {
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
  } else if (downlink >= 15) {
    profile = {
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
  } else {
    profile = {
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

  if (isDefaultCall) {
    cachedDefaultProfile = profile;
  }
  return profile;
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
