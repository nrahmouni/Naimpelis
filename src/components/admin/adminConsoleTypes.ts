export type AdminTabId =
  | 'overview'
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
  | 'ollama'
  | 'storage'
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

export interface OllamaCapabilityItem {
  id: string;
  feature: string;
  scope: 'movies' | 'series' | 'channels' | 'sports' | 'catalog' | 'assistant' | 'cinestudio' | 'admin';
  endpoint: string;
  engine: string;
  purpose: string;
}

export interface OllamaFallbackItem {
  feature: string;
  fallbackEngine: string;
  trigger: string;
}

export interface OllamaStatusData {
  configured: boolean;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  keepAlive: number | string;
  numCtx?: number;
  maxConcurrent: number;
  maxQueue: number;
  activeRequests: number;
  queuedRequests: number;
  healthy: boolean;
  modelAvailable: boolean;
  installedModels: string[];
  lastHealthCheckAt: number | null;
  lastHealthLatencyMs: number | null;
  totalCalls: number;
  successCalls: number;
  fallbackCalls: number;
  timeoutCalls: number;
  errorCalls: number;
  busyRejectedCalls: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastError: string | null;
  capabilities?: OllamaCapabilityItem[];
  fallbackResponsibilities?: OllamaFallbackItem[];
  activeIntegrations: Array<{
    feature: string;
    endpoint: string;
    purpose: string;
  }>;
  excludedHotPaths: string[];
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
      redisRestConfigured: boolean;
      diskFallbackPath: string;
      auditLogCount: number;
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
      ollama?: OllamaStatusData;
    };
  };
  subsystems?: SubsystemSummaryItem[];
  logFiles?: LogFilesStatsItem;
  ollama?: OllamaStatusData;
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
}

export interface PlatformQoeSummary {
  count: number;
  p50StartupMs: number;
  p95StartupMs: number;
  avgRebuffers: number;
  failovers: number;
  failures: number;
}
