/**
 * @module server/services/selfHealingSupervisor
 * @description Autonomous Self-Healing Supervisor for RiffanTV.
 * Continuously monitors and auto-repairs without human intervention:
 *  1. Stale/dead manual channel track pins (auto-evicts dead pins so healthy tracks take over immediately).
 *  2. Core TDT & sports flagship channels whose #1 track is down, degraded, or unverified (proactively re-probes and promotes fastest healthy track).
 *  3. Dynamic VOD CDN health & throttling telemetry (visibility into auto-boosted 6x lookahead & circuit-broken hosts).
 *  4. Memory pressure guard (auto-trims warm segment cache when RSS exceeds 2.4 GB).
 *  5. Disk space guard (auto-purges stale temp work files when free disk drops below 6 GB).
 */
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.ts';
import { ENV } from '../config/env.ts';
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import {
  clearChannelTrackPriority,
  getChannelTrackPriorities,
} from './channelPriorityStore.ts';
import { isProviderCircuitOpen } from './providerCircuitBreaker.ts';
import { getVodHostHealthSnapshot } from './vodHostCircuitBreaker.ts';
import {
  getWarmSegmentCacheStats,
  trimWarmSegmentCacheForMemoryRelief,
} from '../routes/proxies/liveManifestWarmCache.ts';
import { applySyncedStreamsToChannels } from './iptvPlaylistService.ts';
import { DVB_LIVE_ROOT } from './dvbLiveSessionStore.ts';
import { getLiveChannelsFromRegistry } from './liveChannelsRepository.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from '../data/tdtDaznSportsChannels.ts';
import { isServerUnderMediaLoad, shouldRunBackgroundWorkerTasks } from './backgroundLoadGuard.ts';
import {
  autoDiscoverLocalVpnSidecar,
  getSpainGatewayPublicConfig,
} from './spainVpnGatewayService.ts';

export type SelfHealingCategory =
  | 'stale_pin_evicted'
  | 'tdt_channel_healed'
  | 'memory_relief'
  | 'disk_cleanup'
  | 'vod_throttle_detected'
  | 'spain_vpn_discovered';

export interface SelfHealingAction {
  ts: number;
  category: SelfHealingCategory;
  target: string;
  reason: string;
  resolution: string;
}

export interface SelfHealingSnapshot {
  status: 'healthy' | 'healing' | 'degraded';
  running: boolean;
  lastCycleAt: number | null;
  cyclesCompleted: number;
  totalActionsCount: number;
  recentActions: SelfHealingAction[];
  vodHosts: ReturnType<typeof getVodHostHealthSnapshot>;
  warmSegmentCache: ReturnType<typeof getWarmSegmentCacheStats>;
  spainVpn: ReturnType<typeof getSpainGatewayPublicConfig>;
  memory: {
    rssMb: number;
    heapUsedMb: number;
    reliefThresholdMb: number;
  };
  disk: {
    freeGb: number | null;
    totalGb: number | null;
    cleanupThresholdGb: number;
  };
  channelHealthSummary: ReturnType<typeof channelHealthMonitor.getSummary>;
}

const CORE_SELF_HEAL_CHANNEL_IDS = [
  'tdt-la1',
  'tdt-la2',
  'tdt-antena3',
  'tdt-cuatro',
  'tdt-telecinco',
  'tdt-lasexta',
  'tdt-teledeporte',
  'tdt-24h',
  'tdt-clan',
  'tdt-neox',
  'tdt-nova',
  'tdt-mega',
  'tdt-energy',
  // #1/#6: tdt-fdf y tdt-divinity retirados del catálogo (su única señal era el
  // headend muerto 90.163.85.113:8093) — ya no se auto-reparan ni se contabilizan.
  'tdt-boing',
  'mplus-laliga',
  'mplus-champions',
  'dazn-laliga',
];

const MAX_AUDIT_ACTIONS = 60;
const MEMORY_RELIEF_RSS_MB = 2400;
const DISK_CLEANUP_FREE_GB = 6;
const CYCLE_INTERVAL_MS = 90_000;
const MAX_FLAGSHIP_HEALS_PER_CYCLE = 6;

const auditActions: SelfHealingAction[] = [];
let totalActionsCount = 0;
let cyclesCompleted = 0;
let lastCycleAt: number | null = null;
let supervisorTimer: ReturnType<typeof setInterval> | null = null;
let bootTimer: ReturnType<typeof setTimeout> | null = null;
let cycleInFlight: Promise<SelfHealingSnapshot> | null = null;

function recordHealingAction(
  category: SelfHealingCategory,
  target: string,
  reason: string,
  resolution: string
): void {
  const action: SelfHealingAction = {
    ts: Date.now(),
    category,
    target,
    reason,
    resolution,
  };
  totalActionsCount += 1;
  auditActions.unshift(action);
  if (auditActions.length > MAX_AUDIT_ACTIONS) {
    auditActions.length = MAX_AUDIT_ACTIONS;
  }
  logger.info(
    { component: 'self-healing', category, target, reason, resolution },
    'self_healing_action_applied'
  );
}

function getDiskStats(): { freeGb: number | null; totalGb: number | null } {
  try {
    const probePath = fs.existsSync('/app/data') ? '/app/data' : process.cwd();
    const st = fs.statfsSync(probePath);
    const blockSize = Number(st.bsize || 4096);
    const freeGb = Number(((Number(st.bavail || 0) * blockSize) / (1024 ** 3)).toFixed(2));
    const totalGb = Number(((Number(st.blocks || 0) * blockSize) / (1024 ** 3)).toFixed(2));
    return { freeGb, totalGb };
  } catch {
    return { freeGb: null, totalGb: null };
  }
}

function purgeOldFilesInDir(dirPath: string, maxAgeMs: number): number {
  let reclaimedBytes = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const now = Date.now();
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs < maxAgeMs) continue;
        if (entry.isFile()) {
          reclaimedBytes += st.size;
          fs.unlinkSync(full);
        }
      } catch {
        // ignore single file errors
      }
    }
  } catch {
    // ignore dir errors
  }
  return reclaimedBytes;
}

async function healStaleManualPins(): Promise<void> {
  const priorities = getChannelTrackPriorities();
  const entries = Object.entries(priorities);
  if (entries.length === 0) return;

  for (const [channelId, rule] of entries) {
    const url = String(rule.trackUrl || '');
    if (!url) continue;
    const health = channelHealthMonitor.getTrackHealth(url);
    const provMatch = url.match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
    const providerId = provMatch ? decodeURIComponent(provMatch[1]).toLowerCase() : '';
    const providerOpen = Boolean(
      providerId && (isProviderCircuitOpen(providerId) || isProviderCircuitOpen(`${providerId}:live`))
    );
    const isDeadHeadend = /90\.163\.85\.113(?:%3a|:)8093/i.test(url);
    const isDown =
      health?.status === 'down' ||
      (health?.failCount ?? 0) >= 3 ||
      (health?.qoeFailures ?? 0) >= 3;

    if (isDeadHeadend || providerOpen || isDown) {
      const reason = isDeadHeadend
        ? 'dead_headend_ip'
        : providerOpen
          ? `provider_circuit_open:${providerId}`
          : `track_unhealthy:${health?.status || 'down'}`;
      try {
        await clearChannelTrackPriority(channelId);
        recordHealingAction(
          'stale_pin_evicted',
          channelId,
          reason,
          `Evicted stale manual pin (${rule.trackLabel || url.slice(0, 60)}) so healthy tracks auto-rank #1`
        );
      } catch {
        // non-fatal
      }
    }
  }
}

async function healFlagshipTdtAndSportsChannels(): Promise<void> {
  const merged = [
    ...applySyncedStreamsToChannels(getLiveChannelsFromRegistry()),
    ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
  ];
  const byId = new Map<string, (typeof merged)[number]>();
  for (const ch of merged) {
    if (ch?.id && !byId.has(ch.id)) {
      byId.set(ch.id, ch);
    }
  }

  const needingRepair: Array<(typeof merged)[number]> = [];
  for (const chId of CORE_SELF_HEAL_CHANNEL_IDS) {
    const ch = byId.get(chId);
    if (!ch || !Array.isArray(ch.channels) || ch.channels.length === 0) continue;

    // Check if the channel already has a verified healthy fast primary track
    const primary = ch.channels[0];
    const primaryHealth = primary ? channelHealthMonitor.getTrackHealth(primary.sourceUrl) : undefined;
    const anyVerifiedUp = ch.channels.some((tr) => {
      const h = channelHealthMonitor.getTrackHealth(tr.sourceUrl);
      return h?.status === 'up' && (h.failCount ?? 0) === 0 && (h.qoeFailures ?? 0) === 0;
    });

    const primaryIsBrokenOrUnknown =
      !primaryHealth ||
      primaryHealth.status === 'down' ||
      primaryHealth.status === 'degraded' ||
      (primaryHealth.failCount ?? 0) > 0 ||
      (primaryHealth.qoeFailures ?? 0) > 0;

    if (!anyVerifiedUp || primaryIsBrokenOrUnknown) {
      needingRepair.push(ch);
      if (needingRepair.length >= MAX_FLAGSHIP_HEALS_PER_CYCLE) break;
    }
  }

  if (needingRepair.length === 0) return;

  await channelHealthMonitor
    .prewarmFlagshipSignals(needingRepair, needingRepair.length, { force: true })
    .catch(() => {});

  for (const ch of needingRepair) {
    const healthyTracks = ch.channels
      .map((tr) => ({ tr, h: channelHealthMonitor.getTrackHealth(tr.sourceUrl) }))
      .filter((x) => x.h?.status === 'up' && (x.h.failCount ?? 0) === 0)
      .sort((a, b) => (a.h?.latencyMs ?? 9999) - (b.h?.latencyMs ?? 9999));
    if (healthyTracks.length > 0) {
      const best = healthyTracks[0];
      recordHealingAction(
        'tdt_channel_healed',
        ch.id,
        'primary_unverified_or_degraded',
        `Verified fastest healthy track: ${best.tr.label || best.tr.id} (${best.h?.latencyMs ?? 0}ms)`
      );
    }
  }
}

/**
 * #20 (auditoría 100 puntos): borra directorios de sesión DVB huérfanos.
 * Las sesiones activas reescriben su playlist cada pocos segundos, por lo que
 * solo se eliminan las que llevan más de `maxAgeMs` sin tocarse.
 */
function purgeStaleSessionDirs(dirPath: string, maxAgeMs: number): number {
  let removed = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const now = Date.now();
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dirPath, entry.name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs < maxAgeMs) continue;
        fs.rmSync(full, { recursive: true, force: true });
        removed += 1;
      } catch {
        // ignore single directory errors
      }
    }
  } catch {
    // ignore missing dir
  }
  return removed;
}

function guardMemoryAndDisk(): void {
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / (1024 * 1024));
  if (rssMb >= MEMORY_RELIEF_RSS_MB) {
    const reclaimedBytes = trimWarmSegmentCacheForMemoryRelief(24 * 1024 * 1024);
    if (reclaimedBytes > 0) {
      recordHealingAction(
        'memory_relief',
        'warm-segment-cache',
        `rss_${rssMb}mb_exceeds_${MEMORY_RELIEF_RSS_MB}mb`,
        `Trimmed ${Math.round(reclaimedBytes / (1024 * 1024))} MB from VOD warm segment cache`
      );
    }
  }

  const disk = getDiskStats();
  if (disk.freeGb !== null && disk.freeGb < DISK_CLEANUP_FREE_GB) {
    const reclaimedTmp = purgeOldFilesInDir('/tmp/cinestudio-work', 6 * 3600 * 1000);
    const reclaimedCache = purgeOldFilesInDir('/app/data/cinestudio-cache', 24 * 3600 * 1000);
    const totalReclaimedMb = Math.round((reclaimedTmp + reclaimedCache) / (1024 * 1024));
    if (totalReclaimedMb > 0) {
      recordHealingAction(
        'disk_cleanup',
        'local-storage',
        `free_disk_${disk.freeGb}gb_below_${DISK_CLEANUP_FREE_GB}gb`,
        `Auto-purged ${totalReclaimedMb} MB of stale temporary cache files`
      );
    }
  }

  // #20: purga incondicional de residuos del headend DVB en cada ciclo de
  // auto-reparación (complementa la purga al arrancar de ensureDvbLiveRootReady
  // y el borrado del directorio de sesión al cerrar cada transcodificación).
  const removedDvbDirs = purgeStaleSessionDirs(DVB_LIVE_ROOT, 12 * 3600 * 1000);
  if (removedDvbDirs > 0) {
    recordHealingAction(
      'disk_cleanup',
      'dvb-live-tmp',
      'orphan_dvb_session_dirs',
      `Auto-purged ${removedDvbDirs} orphan DVB live session directories (>12h stale)`
    );
  }
}

let lastVpnDiscoverAt = 0;

export async function runSelfHealingCycle(options?: {
  force?: boolean;
  includeNetworkProbes?: boolean;
}): Promise<SelfHealingSnapshot> {
  if (cycleInFlight) return cycleInFlight;
  cycleInFlight = (async () => {
    try {
      guardMemoryAndDisk();
      await healStaleManualPins();
      const allowProbes =
        options?.includeNetworkProbes ?? (!process.env.VITEST && ENV.nodeEnv !== 'test');
      if (allowProbes && !getSpainGatewayPublicConfig().enabled && Date.now() - lastVpnDiscoverAt > 5 * 60_000) {
        lastVpnDiscoverAt = Date.now();
        const disc = await autoDiscoverLocalVpnSidecar().catch(() => null);
        if (disc?.discovered && disc.proxyUrl) {
          recordHealingAction(
            'spain_vpn_discovered',
            'spain-vpn-gateway',
            'sidecar_detected',
            `Auto-activated local Spain VPN sidecar (${disc.label || disc.proxyUrl})`
          );
        }
      }
      if (allowProbes && (options?.force || !isServerUnderMediaLoad())) {
        await healFlagshipTdtAndSportsChannels();
      }
      cyclesCompleted += 1;
      lastCycleAt = Date.now();
    } catch (err) {
      logger.warn({ err, component: 'self-healing' }, 'self_healing_cycle_error');
    } finally {
      cycleInFlight = null;
    }
    return getSelfHealingSnapshot();
  })();
  return cycleInFlight;
}

export function getSelfHealingSnapshot(): SelfHealingSnapshot {
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / (1024 * 1024));
  const heapUsedMb = Math.round(mem.heapUsed / (1024 * 1024));
  const disk = getDiskStats();
  const vodHosts = getVodHostHealthSnapshot();
  const warmSegmentCache = getWarmSegmentCacheStats();
  const spainVpn = getSpainGatewayPublicConfig();
  const channelHealthSummary = channelHealthMonitor.getSummary();

  const status: SelfHealingSnapshot['status'] =
    cycleInFlight !== null
      ? 'healing'
      : rssMb >= MEMORY_RELIEF_RSS_MB || (disk.freeGb !== null && disk.freeGb < DISK_CLEANUP_FREE_GB)
        ? 'degraded'
        : 'healthy';

  return {
    status,
    running: Boolean(supervisorTimer),
    lastCycleAt,
    cyclesCompleted,
    totalActionsCount,
    recentActions: auditActions.slice(0, 30),
    vodHosts,
    warmSegmentCache,
    spainVpn,
    memory: {
      rssMb,
      heapUsedMb,
      reliefThresholdMb: MEMORY_RELIEF_RSS_MB,
    },
    disk: {
      freeGb: disk.freeGb,
      totalGb: disk.totalGb,
      cleanupThresholdGb: DISK_CLEANUP_FREE_GB,
    },
    channelHealthSummary,
  };
}

export function startSelfHealingSupervisor(): void {
  if (supervisorTimer || ENV.nodeEnv === 'test' || process.env.VITEST) return;
  if (!shouldRunBackgroundWorkerTasks()) return;

  bootTimer = setTimeout(() => {
    bootTimer = null;
    void runSelfHealingCycle({ force: true }).catch(() => {});
  }, 15_000);
  bootTimer.unref?.();

  supervisorTimer = setInterval(() => {
    void runSelfHealingCycle().catch(() => {});
  }, CYCLE_INTERVAL_MS);
  supervisorTimer.unref?.();

  logger.info(
    {
      component: 'self-healing',
      intervalMs: CYCLE_INTERVAL_MS,
      coreChannels: CORE_SELF_HEAL_CHANNEL_IDS.length,
    },
    'self_healing_supervisor_started'
  );
}

export function stopSelfHealingSupervisor(): void {
  if (bootTimer) {
    clearTimeout(bootTimer);
    bootTimer = null;
  }
  if (supervisorTimer) {
    clearInterval(supervisorTimer);
    supervisorTimer = null;
  }
}
