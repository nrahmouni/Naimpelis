export type BenchmarkChannelGroup =
  | 'laliga_movistar'
  | 'champions'
  | 'dazn'
  | 'tdt';

export type BenchmarkRunMode = 'standard' | 'deep';

export interface ChannelTrackPriorityRule {
  channelId: string;
  trackUrl: string;
  trackLabel: string;
  providerId: string;
  updatedAt: number;
  updatedBy: string;
}

export interface TrackBenchmarkMetrics {
  trackId: string;
  label: string;
  quality: string;
  lang: string;
  sourceUrl: string;
  providerId: string;
  providerName: string;
  isCurrentPrimary: boolean;
  isManualPriority: boolean;
  recommendedRank: number;
  score: number;
  status: 'up' | 'degraded' | 'down' | 'unknown';
  httpStatus?: number;
  failureReason?: string;
  manifestMs?: number;
  segmentMs?: number;
  segmentBytes?: number;
  throughputKbps?: number;
  estimatedBitrateKbps?: number;
  bufferMarginRatio?: number;
  targetDurationSec?: number;
  segmentCount?: number;
  continuityScore: number;
  continuityProbes: number;
  continuityOk: number;
  probeRounds?: number;
  probeRoundsOk?: number;
  jitterMs?: number;
  p95LatencyMs?: number;
  sequenceAdvanced?: boolean | null;
  sequenceStalled?: boolean;
  containerValid?: boolean;
  failCount: number;
  qoeRebuffers: number;
  qoeFailures: number;
  historicalCuts: number;
  avgStableDurationMs?: number;
  videoCodec?: string;
  audioCodec?: string;
  audioOnly: boolean;
  isHevc: boolean;
  verdict: string;
  measuredAt: number;
}

export interface ChannelBenchmarkEntry {
  channelId: string;
  dial: number;
  name: string;
  network: string;
  category: string;
  group: BenchmarkChannelGroup;
  currentPrimaryUrl: string;
  currentPrimaryLabel: string;
  currentPrimaryScore: number;
  recommendedUrl: string;
  recommendedLabel: string;
  recommendedScore: number;
  hasBetterAlternative: boolean;
  manualPriorityUrl?: string;
  totalTracks: number;
  upTracks: number;
  degradedTracks: number;
  downTracks: number;
  totalCuts: number;
  bestTrackLatencyMs?: number;
  tracks: TrackBenchmarkMetrics[];
  measuredAt: number;
}

export interface ChannelBenchmarkProviderStat {
  providerId: string;
  providerName: string;
  tracksCount: number;
  upCount: number;
  upRatePct: number;
  avgScore: number;
  avgLatencyMs: number;
  avgJitterMs?: number;
  avgBufferMargin?: number;
  stalledCount?: number;
  cuts: number;
  topFailureReason?: string;
}

export interface ChannelBenchmarkGroupSummary {
  group: BenchmarkChannelGroup;
  label: string;
  channelsCount: number;
  upChannelsCount: number;
  tracksCount: number;
  upTracksCount: number;
  totalCuts: number;
  betterAlternativesCount: number;
  topProviders: ChannelBenchmarkProviderStat[];
}

export interface ChannelBenchmarkSnapshot {
  ok: true;
  running: boolean;
  runningGroup: BenchmarkChannelGroup | 'all' | null;
  runningMode?: BenchmarkRunMode | null;
  progressDone: number;
  progressTotal: number;
  lastRunAt: number | null;
  lastRunDurationMs: number | null;
  lastRunGroup: BenchmarkChannelGroup | 'all' | null;
  lastRunMode?: BenchmarkRunMode | null;
  totalChannels: number;
  totalTracks: number;
  upTracks: number;
  degradedTracks: number;
  downTracks: number;
  betterAlternativesCount: number;
  priorities: Record<string, ChannelTrackPriorityRule>;
  groupSummaries: ChannelBenchmarkGroupSummary[];
  channels: ChannelBenchmarkEntry[];
}
