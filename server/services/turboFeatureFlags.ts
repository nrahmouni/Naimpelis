/**
 * @module server/services/turboFeatureFlags
 * @description Independent runtime feature flags for RiffanTV Plan Turbo Universal.
 * Allows enabling/disabling Tuliprox, Turbo Edge Direct, VOD acceleration,
 * predictive prewarming, and mid-stream recovery independently without code changes.
 */

export interface TurboFeatureFlags {
  modeEnabled: boolean;
  edgeHandoffEnabled: boolean;
  tuliproxEnabled: boolean;
  directEdgeEnabled: boolean;
  directDynamicLiveEnabled: boolean;
  directDynamicVodEnabled: boolean;
  vodEnabled: boolean;
  prewarmEnabled: boolean;
  recoveryEnabled: boolean;
  authorizedDirectHosts: ReadonlySet<string>;
}

function parseFlag(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return true;
  if (v === '0' || v === 'false' || v === 'off' || v === 'no') return false;
  return defaultValue;
}

function parseHostAllowlist(rawSources: Array<string | undefined>): Set<string> {
  const hosts = new Set<string>();
  for (const raw of rawSources) {
    if (!raw) continue;
    for (const part of raw.split(/[\s,;]+/)) {
      const clean = part.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]?.split(':')[0] || '';
      if (clean && /^[a-z0-9.-]+$/.test(clean) && clean.includes('.')) {
        hosts.add(clean);
      }
    }
  }
  return hosts;
}

export function readTurboFeatureFlags(
  env: NodeJS.ProcessEnv = process.env
): TurboFeatureFlags {
  const modeEnabled = parseFlag(env.TURBOSTREAM_MODE, false);
  const edgeHandoffEnabled = modeEnabled && parseFlag(env.TURBOSTREAM_EDGE_ENABLED, false);
  const tuliproxEnabled = modeEnabled && parseFlag(env.TURBOSTREAM_TULIPROX_ENABLED, true);
  const directEdgeEnabled = modeEnabled && parseFlag(env.TURBOSTREAM_DIRECT_ENABLED, true);
  const vodEnabled = modeEnabled && parseFlag(env.TURBOSTREAM_VOD_ENABLED, true);
  // Dynamic sources outside the static approved map require explicit opt-in + authorized hosts.
  const directDynamicLiveEnabled =
    directEdgeEnabled && parseFlag(env.TURBOSTREAM_DIRECT_LIVE_ENABLED, false);
  const directDynamicVodEnabled =
    directEdgeEnabled && vodEnabled && parseFlag(env.TURBOSTREAM_DIRECT_VOD_ENABLED, false);
  const prewarmEnabled = modeEnabled && parseFlag(env.TURBOSTREAM_PREWARM_ENABLED, true);
  const recoveryEnabled = parseFlag(env.TURBOSTREAM_RECOVERY_ENABLED, true);

  const authorizedDirectHosts = parseHostAllowlist([
    env.TURBOSTREAM_DIRECT_ALLOWED_HOSTS,
    env.AUTHORIZED_VOD_MEDIA_HOSTS,
    env.RBTV_AUTHORIZED_STREAM_HOSTS,
  ]);

  return {
    modeEnabled,
    edgeHandoffEnabled,
    tuliproxEnabled,
    directEdgeEnabled,
    directDynamicLiveEnabled,
    directDynamicVodEnabled,
    vodEnabled,
    prewarmEnabled,
    recoveryEnabled,
    authorizedDirectHosts,
  };
}

/**
 * Checks whether a hostname matches an explicitly configured authorized direct host
 * (exact host match or subdomain match, never wildcards).
 */
export function isAuthorizedDirectHostname(
  hostname: string,
  authorizedHosts: ReadonlySet<string>
): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean || authorizedHosts.size === 0) return false;
  if (authorizedHosts.has(clean)) return true;
  for (const allowed of authorizedHosts) {
    if (clean.endsWith(`.${allowed}`)) return true;
  }
  return false;
}

export function serializeTurboFeatureFlags(flags: TurboFeatureFlags): Record<string, boolean | number> {
  return {
    modeEnabled: flags.modeEnabled,
    edgeHandoffEnabled: flags.edgeHandoffEnabled,
    tuliproxEnabled: flags.tuliproxEnabled,
    directEdgeEnabled: flags.directEdgeEnabled,
    directDynamicLiveEnabled: flags.directDynamicLiveEnabled,
    directDynamicVodEnabled: flags.directDynamicVodEnabled,
    vodEnabled: flags.vodEnabled,
    prewarmEnabled: flags.prewarmEnabled,
    recoveryEnabled: flags.recoveryEnabled,
    authorizedDirectHostCount: flags.authorizedDirectHosts.size,
  };
}
