export type AdminTabId =
  | 'overview'
  | 'master_catalog'
  | 'platforms'
  | 'channels'
  | 'content_ai'
  | 'rooms_logs'
  | 'traceability';

export type ObservabilityComponentId =
  | 'stream'
  | 'hls-proxy'
  | 'ffmpeg'
  | 'catalog'
  | 'storage'
  | 'database'
  | 'redis'
  | 'http'
  | 'frontend';

export interface ObservabilityEventItem {
  id: string;
  timestamp: string;
  ts: number;
  level: 'info' | 'warn' | 'error';
  component: ObservabilityComponentId;
  requestId?: string;
  durationMs?: number;
  message: string;
  context?: Record<string, unknown>;
}

export interface SubsystemSummaryItem {
  component: ObservabilityComponentId;
  label: string;
  status: 'healthy' | 'degraded' | 'error';
  lastEventAt: number | null;
  lastErrorAt: number | null;
  lastErrorMessage: string | null;
  recentErrorCount: number;
  recentWarnCount: number;
  totalErrors: number;
  totalWarnings: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
}

export interface LogFilesStatsItem {
  logsDir: string;
  appLogBytes: number;
  errorsLogBytes: number;
  totalLogBytes: number;
  maxAppLogBytes: number;
  maxErrorsLogBytes: number;
}

export interface ManagedDataFileItem {
  relativePath: string;
  name: string;
  folder: string;
  sizeBytes: number;
  updatedAt: number;
  isImage: boolean;
  protected: boolean;
  previewUrl?: string;
}

export interface StorageDiskInfo {
  path: string;
  totalGb: number;
  freeGb: number;
  availableGb: number;
  usedPct: number;
}

export interface HostMemoryInfo {
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
  systemFreeMb: number;
  systemAvailableMb: number;
  systemUsedMb: number;
  systemTotalMb: number;
  systemUsedPct: number;
  buffersCachedMb: number;
  systemSwapTotalMb?: number;
  systemSwapFreeMb?: number;
  memorySource: 'proc-meminfo' | 'os-mem';
}

export interface AdminOverviewSnapshot {
  ts: number;
  service: string;
  version: string;
  architecture: {
    controlPlane: {
      uptimeSec: number;
      nodeVersion: string;
      pid: number;
      cpuPercent: number;
      cpuCores: number;
      memory: HostMemoryInfo;
      storageDisk: StorageDiskInfo;
      eventLoop: {
        minMs: number;
        meanMs: number;
        p95Ms: number;
        p99Ms: number;
        maxMs: number;
      };
      http: {
        totalRequests: number;
        errors5xx: number;
        rateLimited429: number;
        avgLatencyMs: number;
      };
    };
    mediaPlane: {
      deploymentMode: string;
      mediaProxyOrigin: string | null;
      activeDvbFfmpegSessions: number;
      activeDvbSessions: number;
      nativeTransportPct: number;
      directPlayEligiblePct: number;
      metrics: {
        hlsRequests: number;
        tsRequests: number;
        dvbRequests: number;
        embedRequests: number;
        belixRequests: number;
        musicProxyRequests: number;
        activeMediaStreams: number;
        totalBytesProxied: number;
        nativeFetchSuccess: number;
        curlFallbackCount: number;
        directPlayEvaluated: number;
        directPlayEligible: number;
        vodManifestCacheHits: number;
        dvbTranscodeSuccess: number;
        dvbTranscodeErrors: number;
      };
    };
    worker: {
      mode: 'worker-thread' | 'in-process';
      healthy: boolean;
      sweepsCompleted: number;
      lastSweepDurationMs: number;
      lastSweepAt: number;
      lastError: string | null;
    };
    storage: {
      activeDriver: 'postgres-drizzle' | 'redis-rest' | 'memory-disk';
      postgresConfigured: boolean;
      postgresReady: boolean;
      postgresInitError: string | null;
      redisConfigured?: boolean;
      redisReady?: boolean;
      redisRestConfigured: boolean;
      diskFallbackPath: string;
      auditLogCount: number;
      postgres?: PostgresHealthInfo;
      redis?: RedisHealthInfo;
    };
    pubSub: {
      nodeId: string;
      mode: string;
      publishedCount: number;
      receivedCount: number;
      lastPublishedAt: number;
    };
    sse: {
      publicSseClients: number;
      adminSseClients: number;
      totalBroadcasts: number;
    };
    servicesMesh: Array<{
      id: string;
      name: string;
      version: string;
      status: 'healthy' | 'degraded' | 'open-circuit';
      requestsTotal: number;
      errorsTotal: number;
      avgLatencyMs: number;
      lastErrorAt: number | null;
      lastErrorMsg: string | null;
    }>;
  };
  verticals: {
    riffanTvWeb: {
      status: string;
      httpRequests: number;
      avgLatencyMs: number;
      errors5xx: number;
      rateLimited429: number;
      pwaCachingEnabled: boolean;
      qoe: PlatformQoeSummary | null;
    };
    googleTv: {
      packageName: string;
      versionName: string;
      versionCode: number;
      receiverRoute: string;
      qoe: PlatformQoeSummary | null;
    };
    androidMobile: {
      packageName: string;
      versionName: string;
      versionCode: number;
      qoe: PlatformQoeSummary | null;
    };
    riffanMusic: {
      packageName: string;
      versionName: string;
      versionCode: number;
      musicProxyRequests: number;
    };
    iptvAndChannels: {
      tdtChannelsCount: number;
      catalaChannelsCount: number;
      belixChannelsCount: number;
      rbtvChannelsCount: number;
      worldChannelsCount: number;
      iptvMeta?: {
        lastSyncedAt?: number;
        syncedChannelCount?: number;
        sourceCount?: number;
      };
      healthSummary: {
        isSweeping: boolean;
        lastSweepAt: number;
        lastSweepDurationMs: number;
        totalTracked: number;
        counts: { up: number; degraded: number; down: number; unknown: number };
      };
      problemTracks: Array<{
        url: string;
        status: string;
        latencyMs?: number;
        failCount?: number;
        checkedAt?: number;
        audioOnly?: boolean;
        videoCodec?: string;
        audioCodec?: string;
        statusCode?: number;
      }>;
      allTracksCount: number;
    };
    sportsAndFootball: {
      cachedMatchesCount: number;
      lastBoardRefreshAt: number;
      liveAgendaCount: number;
      permanent247Count: number;
    };
    vodCatalog: {
      schedulerRunning: boolean;
      totalIndexed: number;
      lastCycle: {
        startedAt: number;
        finishedAt: number;
        durationMs: number;
        totalIndexed: number;
        sources: Array<{ source: string; itemsIndexed: number; ok: boolean; durationMs: number }>;
      } | null;
      sources: Array<{ source: string; itemsIndexed: number; ok: boolean; durationMs: number }>;
    };
    watchParty: {
      roomsCount: number;
      connectedClientsCount: number;
      pubSubNodeId: string;
      pubSubMode: string;
    };
    aiEngine: {
      totalRequests: number;
      fallbackResponses: number;
      rateLimit429Count: number;
      overload503Count: number;
      liveVoiceSessions: number;
      geminiKeyConfigured: boolean;
    };
  };
  subsystems?: SubsystemSummaryItem[];
  logFiles?: LogFilesStatsItem;
  qoe: {
    totalSamples: number;
    byPlatform: Record<string, PlatformQoeSummary>;
    recent: Array<{
      id: string;
      ts: number;
      platform: string;
      startupMs: number;
      rebufferCount: number;
      resolution?: string;
      stallFailoverUsed?: boolean;
      failed?: boolean;
    }>;
  };
  clientVitals: {
    totalSamples: number;
    byPlatform: Record<string, { count: number; avgTtfbMs: number; avgFcpMs: number; pwaCount: number }>;
    byVertical: Record<string, number>;
    recent: Array<{
      id: string;
      ts: number;
      platform: string;
      vertical: string;
      ttfbMs?: number;
      fcpMs?: number;
      swActive: boolean;
      standalonePwa: boolean;
      effectiveNetworkType?: string;
    }>;
  };
  latencyHistory: Array<{
    ts: number;
    eventLoopP95Ms: number;
    httpAvgMs: number;
    rssMb: number;
    systemUsedMb: number;
    systemUsedPct: number;
  }>;
  runtimeEvents: Array<{
    id: string;
    ts: number;
    severity: 'info' | 'warn' | 'error';
    category: string;
    message: string;
    actor?: string;
  }>;
  auditEvents: Array<{
    eventId: string;
    actor: string;
    action: string;
    target: string;
    severity: 'info' | 'warn' | 'error';
    createdAt: number;
  }>;
  improvementsTotal: number;
  improvementsByPhase: Record<string, number>;
  featureFlags?: Array<{
    key: string;
    label: string;
    description: string;
    phase: string;
    enabled: boolean;
    updatedAt: number;
    updatedBy?: string;
  }>;
  usersSummary?: {
    totalUsers: number;
    googleLinkedUsers: number;
    adminUsers: number;
    activeLast24h: number;
  };
  streamStageTelemetry?: StreamStageTelemetrySnapshot;
  egressProxy?: AdminEgressProxySummary;
  /** Mejora 100 (oleada 10): synthetic health probe (misma fuente que /api/health). */
  synthetic?: {
    latest: {
      ts: number;
      ok: boolean;
      pgMs: number;
      redisMs: number;
      searchMs: number;
      searchHits: number;
      liveChannelsUp: number;
      liveChannelsTracked: number;
      issues: string[];
    } | null;
    history?: unknown[];
    okRatePct?: number;
  };
  /** Mejora 100 (oleada 10): self-healing supervisor (misma fuente que /api/health/self-healing). */
  selfHealing?: {
    status: 'healthy' | 'healing' | 'degraded';
    running: boolean;
    lastCycleAt: number | null;
    cyclesCompleted: number;
    totalActionsCount: number;
    recentActions: Array<{
      ts: number;
      category: string;
      target: string;
      reason: string;
      resolution: string;
    }>;
    memory?: { rssMb: number; heapUsedMb: number; reliefThresholdMb: number };
    disk?: { freeGb: number | null; totalGb: number | null; cleanupThresholdGb: number };
  };
}

export interface AdminProviderAccountMask {
  index: number;
  maskedUsername: string;
  active: boolean;
}

export interface AdminProviderEntry {
  id: string;
  kind: 'belix' | 'xtream';
  name: string;
  accentColor: string;
  enabled: boolean;
  hasBaseUrl: boolean;
  manualOverride: boolean;
  seedVersion: number;
  activeAccountCount: number;
  totalAccountCount: number;
  accounts: AdminProviderAccountMask[];
  createdAt: number;
  updatedAt: number;
}

export interface AdminProviderSummaryCounts {
  id: string;
  kind: 'belix' | 'xtream';
  name: string;
  accentColor: string;
  enabled: boolean;
  status: 'ready' | 'syncing' | 'error';
  syncedAt: number | null;
  counts: { live: number; movies: number; series: number; total: number };
  errorMessage?: string;
}

export interface StreamStageStatsEntry {
  stage: 'dns_tcp' | 'tls' | 'manifest_http' | 'segment_http' | 'ffmpeg_startup';
  failures: number;
  successes: number;
  lastError: string | null;
  lastHost: string | null;
  lastStatusCode: number | null;
  lastLatencyMs: number | null;
  lastUpdatedAt: number | null;
}

export interface StreamStageTelemetrySnapshot {
  stages: {
    dns_tcp: StreamStageStatsEntry;
    tls: StreamStageStatsEntry;
    manifest_http: StreamStageStatsEntry;
    segment_http: StreamStageStatsEntry;
    ffmpeg_startup: StreamStageStatsEntry;
  };
  activeHostQueues: number;
  totalInteractiveInFlight: number;
  totalBackgroundInFlight: number;
}

export interface AdminEgressProxySummary {
  configured: boolean;
  enabled: boolean;
  protocol: string;
  maskedProxyUrl: string | null;
  scope: string;
  egressDomains: string[];
  streamEgressConfigured: boolean;
  maskedStreamEgressProxyUrl: string | null;
}

export interface PlatformQoeSummary {
  count: number;
  p50StartupMs: number;
  p95StartupMs: number;
  avgRebuffers: number;
  failovers: number;
  failures: number;
}

export interface PostgresHealthInfo {
  configured: boolean;
  ready: boolean;
  host: string | null;
  port: number | null;
  database: string | null;
  pool: {
    max: number;
    totalCount: number;
    idleCount: number;
    waitingCount: number;
  };
  migrationsApplied: number;
  migrationsTotal: number;
  lastQueryLatencyMs: number | null;
  lastError: string | null;
}

export interface RedisHealthInfo {
  configured: boolean;
  ready: boolean;
  mode: 'redis' | 'memory-fallback';
  source: 'redis_url' | 'redis_env' | 'none';
  host: string | null;
  port: number | null;
  username: string | null;
  keyPrefix: string;
  lastConnectedAt: number | null;
  lastError: string | null;
  reconnectAttempts: number;
  lastLatencyMs: number | null;
  usedMemoryMb: number | null;
  connectedClients: number | null;
  totalCommands: number;
  failedCommands: number;
  fallbackHits: number;
  memoryCacheEntries: number;
  activeMemoryLocks: number;
}

export interface ServerMetricsPointItem {
  ts: number;
  cpuPercent: number;
  systemCpuPercent: number;
  load1m: number;
  load5m: number;
  load15m: number;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  systemUsedMb: number;
  systemTotalMb: number;
  systemUsedPct: number;
  eventLoopP95Ms: number;
  httpAvgMs: number;
  pgLatencyMs: number | null;
  pgPoolActive: number;
  pgPoolIdle: number;
  activeStreams: number;
  cineRendering: number;
  cineQueued: number;
  quarantinesActive: number;
  redisReady: boolean;
  redisLatencyMs: number | null;
  redisMemoryMb: number | null;
}

export interface ServerMetricsApiResponse {
  ok: true;
  ts: number;
  windowMinutes: number;
  sampleIntervalSec: number;
  current: {
    cpuPercent: number;
    systemCpuPercent: number;
    cpuCores: number;
    loadAvg: { m1: number; m5: number; m15: number };
    memory: {
      rssMb: number;
      heapUsedMb: number;
      heapTotalMb: number;
      systemUsedMb: number;
      systemTotalMb: number;
      systemAvailableMb: number;
      systemUsedPct: number;
    };
    eventLoopP95Ms: number;
    httpAvgMs: number;
    postgres: PostgresHealthInfo;
    redis: RedisHealthInfo;
    streaming: {
      activeStreams: number;
      activeDvbSessions: number;
      channelsUp: number;
      channelsDegraded: number;
      channelsDown: number;
    };
  };
  history: ServerMetricsPointItem[];
}

export type DokployServiceTag =
  | 'riffantv'
  | 'postgres'
  | 'redis'
  | 'dokploy'
  | 'other';

export interface DockerContainerSummaryItem {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  serviceTag: DokployServiceTag;
}

export interface DokployLogEntryItem {
  id: string;
  ts: number;
  timestamp: string;
  level: 'error' | 'warn' | 'info';
  source: 'docker' | 'local-app' | 'postgres-cuts';
  service: DokployServiceTag;
  containerName: string;
  message: string;
}

export interface DokployLogsApiResponse {
  ok: true;
  ts: number;
  dockerSocketPath: string;
  dockerSocketAvailable: boolean;
  dockerSocketError: string | null;
  setupInstructions: string[];
  containers: DockerContainerSummaryItem[];
  entries: DokployLogEntryItem[];
  counts: {
    total: number;
    errors: number;
    warnings: number;
  };
}
