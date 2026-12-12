import type {
  BenchmarkChannelGroup,
  ChannelBenchmarkEntry,
  ChannelBenchmarkGroupSummary,
  ChannelBenchmarkProviderStat,
  TrackBenchmarkMetrics,
} from '../../src/shared/channelBenchmarkTypes.ts';

export const BENCHMARK_GROUP_LABELS: Record<BenchmarkChannelGroup, string> = {
  laliga_movistar: 'LaLiga y Movistar+',
  champions: 'Movistar Liga de Campeones',
  dazn: 'DAZN España',
  tdt: 'TDT España',
};

export const BENCHMARK_PROVIDER_NAMES: Record<string, string> = {
  'vod-4k': 'VOD 4K',
  '24tv': '24TV',
  'shark-pro': 'Shark Pro',
  'octopus-tv': 'Octopus TV',
  'sult-vo': 'Sult-Vo',
  'ultra-vip': 'Ultra VIP',
  belix: 'Belix TV',
  'dvb-es': 'TDT Directa ES',
  'official-cdn': 'CDN Oficial',
  futbolvivo: 'FutbolVivo',
  'web-scraper': 'Web / Embed',
  external: 'Externo',
};

export function classifyBenchmarkChannelGroup(channel: {
  id: string;
  name?: string;
  category?: string;
}): BenchmarkChannelGroup | null {
  const id = String(channel.id || '').trim().toLowerCase();
  const name = String(channel.name || '').trim().toLowerCase();
  const category = String(channel.category || '').trim().toLowerCase();

  if (
    id === 'mplus-champions' ||
    id.startsWith('mplus-champions') ||
    (id.startsWith('mplus-') && /champions|liga\s*de\s*campeones/i.test(name)) ||
    (id.startsWith('live-sports-') && /champions/i.test(`${id} ${name}`))
  ) {
    return 'champions';
  }

  if (
    id.startsWith('dazn-') ||
    (category === 'dazn' &&
      (id.startsWith('dazn-') ||
        id.startsWith('prov-es-belix-') ||
        id.startsWith('rbtv-ch-f1-') ||
        id.startsWith('rbtv-ch-laliga-')))
  ) {
    if (id.startsWith('dazn-')) return 'dazn';
  }

  if (
    id.startsWith('mplus-') ||
    (id.startsWith('live-sports-') && /laliga|movistar/i.test(`${id} ${name}`))
  ) {
    return 'laliga_movistar';
  }

  if (id.startsWith('tdt-') || id.startsWith('cat-')) {
    return 'tdt';
  }

  if (
    (id.startsWith('rbtv-ch-') || id.startsWith('ch-sport-')) &&
    /movistar|m\+|laliga|dazn|champions/i.test(name)
  ) {
    if (/champions/i.test(name)) return 'champions';
    if (/dazn/i.test(name)) return 'dazn';
    return 'laliga_movistar';
  }

  return null;
}

export function extractProviderMetaFromUrl(
  sourceUrl: string,
  label?: string
): { providerId: string; providerName: string } {
  const src = String(sourceUrl || '').trim();
  const provMatch = src.match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
  if (provMatch?.[1]) {
    const providerId = decodeURIComponent(provMatch[1]).toLowerCase();
    return {
      providerId,
      providerName: BENCHMARK_PROVIDER_NAMES[providerId] || providerId,
    };
  }
  if (src.startsWith('/api/belix/stream/')) {
    return { providerId: 'belix', providerName: BENCHMARK_PROVIDER_NAMES.belix };
  }
  if (src.startsWith('/api/futbolvivo/')) {
    return { providerId: 'futbolvivo', providerName: BENCHMARK_PROVIDER_NAMES.futbolvivo };
  }
  if (src.includes('90.163.85.113:8093') || src.startsWith('/api/dvb-live')) {
    return { providerId: 'dvb-es', providerName: BENCHMARK_PROVIDER_NAMES['dvb-es'] };
  }
  if (
    /rtvelivestream\.rtve\.es|otteravision\.com|ottera\.tv|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net|atresplayer|mediaset|jmp2\.uk|akamaized\.net|easybroadcast\.io|cloudfront\.net|fastly\.net/i.test(
      src
    )
  ) {
    return { providerId: 'official-cdn', providerName: BENCHMARK_PROVIDER_NAMES['official-cdn'] };
  }
  if (/footunder|tilinhd|streamxhd|rojadirectv/i.test(src)) {
    return { providerId: 'web-scraper', providerName: BENCHMARK_PROVIDER_NAMES['web-scraper'] };
  }

  const lbl = String(label || '').toLowerCase();
  if (lbl.includes('vod 4k')) return { providerId: 'vod-4k', providerName: 'VOD 4K' };
  if (lbl.includes('24tv')) return { providerId: '24tv', providerName: '24TV' };
  if (lbl.includes('shark')) return { providerId: 'shark-pro', providerName: 'Shark Pro' };
  if (lbl.includes('octopus')) return { providerId: 'octopus-tv', providerName: 'Octopus TV' };
  if (lbl.includes('sult')) return { providerId: 'sult-vo', providerName: 'Sult-Vo' };
  if (lbl.includes('ultra')) return { providerId: 'ultra-vip', providerName: 'Ultra VIP' };
  if (lbl.includes('belix')) return { providerId: 'belix', providerName: 'Belix TV' };

  return { providerId: 'external', providerName: BENCHMARK_PROVIDER_NAMES.external };
}

export function inspectSegmentContainerValidity(buffer: Uint8Array): boolean {
  if (!buffer || buffer.length < 188) return false;
  // MPEG-TS sync byte 0x47 check (at 0 and at packet boundary 188 if enough bytes)
  if (buffer[0] === 0x47) {
    if (buffer.length >= 376) {
      return buffer[188] === 0x47;
    }
    return true;
  }
  // fMP4 / ISO-BMFF box signatures ('ftyp', 'moof', 'styp', 'sidx') in bytes 4..8
  if (buffer.length >= 12) {
    const boxType = String.fromCharCode(buffer[4], buffer[5], buffer[6], buffer[7]);
    if (boxType === 'ftyp' || boxType === 'moof' || boxType === 'styp' || boxType === 'sidx') {
      return true;
    }
  }
  // AAC ADTS sync word 0xFFFx
  if (buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) {
    return true;
  }
  // ID3-wrapped AAC HLS audio segment ('ID3')
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return true;
  }
  return false;
}

export function computeLatencyJitterAndP95(samples: number[]): {
  jitterMs: number;
  p95LatencyMs: number;
} {
  const clean = samples.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
  if (clean.length === 0) return { jitterMs: 0, p95LatencyMs: 0 };
  const sorted = [...clean].sort((a, b) => a - b);
  const minVal = sorted[0];
  const maxVal = sorted[sorted.length - 1];
  const p95Idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95));
  return {
    jitterMs: Math.max(0, Math.round(maxVal - minVal)),
    p95LatencyMs: Math.round(sorted[p95Idx]),
  };
}

export interface ScoreTrackInput {
  status: 'up' | 'degraded' | 'down' | 'unknown';
  manifestMs?: number;
  segmentMs?: number;
  throughputKbps?: number;
  estimatedBitrateKbps?: number;
  bufferMarginRatio?: number;
  continuityProbes: number;
  continuityOk: number;
  probeRounds?: number;
  probeRoundsOk?: number;
  jitterMs?: number;
  sequenceAdvanced?: boolean | null;
  sequenceStalled?: boolean;
  containerValid?: boolean;
  failCount: number;
  qoeRebuffers: number;
  qoeFailures: number;
  historicalCuts: number;
  audioOnly: boolean;
  isHevc: boolean;
  failureReason?: string;
  httpStatus?: number;
  quality?: string;
}

export function scoreTrackBenchmark(input: ScoreTrackInput): {
  score: number;
  continuityScore: number;
  verdict: string;
} {
  const totalProbes = Math.max(0, input.continuityProbes);
  const okProbes = Math.max(0, Math.min(totalProbes, input.continuityOk));
  const continuityScore =
    totalProbes > 0
      ? Math.round((okProbes / totalProbes) * 100)
      : input.status === 'up'
        ? 85
        : input.status === 'degraded'
          ? 50
          : 0;

  if (input.status === 'down') {
    const reason = String(input.failureReason || '').toLowerCase();
    const verdict =
      reason === 'promo_trap_1001'
        ? 'Trampa promo (descartada)'
        : reason === 'belix_disconnected'
          ? 'Belix desconectado'
          : reason === 'invalid_segment_binary'
            ? 'Segmento corrupto'
            : input.httpStatus
              ? `Caído HTTP ${input.httpStatus}`
              : reason.includes('timeout')
                ? 'Timeout sin respuesta'
                : 'Señal caída';
    return {
      score: Math.max(0, Math.min(12, Math.round(continuityScore * 0.1))),
      continuityScore,
      verdict,
    };
  }

  let score = input.status === 'up' ? 68 : input.status === 'degraded' ? 40 : 24;

  // Continuity across real segment downloads
  if (totalProbes > 0) {
    score += Math.round((okProbes / totalProbes) * 15) - (totalProbes - okProbes) * 12;
  }

  // Multi-round consistency
  if (typeof input.probeRounds === 'number' && input.probeRounds > 1) {
    const roundsOk = Math.max(0, Math.min(input.probeRounds, input.probeRoundsOk ?? 0));
    const roundRatio = roundsOk / input.probeRounds;
    if (roundRatio === 1) score += 3;
    else if (roundRatio >= 0.6) score -= 12;
    else score -= 24;
  }

  // Live HLS sequence advance vs stalled encoder detection
  if (input.sequenceStalled) {
    score -= 28;
  } else if (input.sequenceAdvanced === true) {
    score += 3;
  }

  // Real binary MPEG-TS / fMP4 / AAC integrity
  if (input.containerValid === false) {
    score -= 24;
  }

  // Stability & historical cut penalties
  score -= Math.min(28, input.historicalCuts * 7);
  score -= Math.min(20, input.qoeFailures * 5);
  score -= Math.min(14, input.qoeRebuffers * 2);
  score -= Math.min(16, input.failCount * 4);

  // Latency & startup speed
  const latency =
    typeof input.segmentMs === 'number' && typeof input.manifestMs === 'number'
      ? Math.round(input.manifestMs * 0.6 + input.segmentMs * 0.4)
      : input.manifestMs ?? input.segmentMs;

  if (typeof latency === 'number' && Number.isFinite(latency)) {
    if (latency <= 550) score += 10;
    else if (latency <= 1100) score += 7;
    else if (latency <= 2000) score += 4;
    else if (latency <= 3200) score += 1;
    else if (latency <= 5500) score -= 8;
    else score -= 16;
  }

  // Latency jitter stability across requests
  if (typeof input.jitterMs === 'number' && Number.isFinite(input.jitterMs)) {
    if (input.jitterMs > 1800) score -= 12;
    else if (input.jitterMs > 850) score -= 6;
    else if (input.jitterMs <= 250 && (input.probeRounds ?? 1) > 1) score += 2;
  }

  // Buffer safety margin (download speed vs stream bitrate)
  if (typeof input.bufferMarginRatio === 'number' && Number.isFinite(input.bufferMarginRatio)) {
    if (input.bufferMarginRatio < 1.1) score = Math.min(64, score - 24);
    else if (input.bufferMarginRatio < 1.5) score -= 8;
    else if (input.bufferMarginRatio >= 2.5) score += 3;
  } else if (typeof input.throughputKbps === 'number' && Number.isFinite(input.throughputKbps)) {
    if (input.throughputKbps >= 1800) score += 3;
    else if (input.throughputKbps >= 700) score += 1;
    else if (input.throughputKbps > 0 && input.throughputKbps < 180) score -= 6;
  }

  // Resolution / codec compatibility
  if (input.audioOnly) {
    score = Math.min(35, score - 28);
  } else if (input.isHevc) {
    score -= 9;
  } else {
    score += 3;
  }

  const q = String(input.quality || '').toLowerCase();
  if (!input.audioOnly && !input.isHevc) {
    if (q.includes('1080') || q.includes('fhd')) score += 2;
    else if (q.includes('576') || q.includes('480') || q.includes('sd')) score -= 3;
  }

  const boundedScore = Math.max(0, Math.min(100, Math.round(score)));

  let verdict = 'Operativa';
  if (input.audioOnly) {
    verdict = 'Solo audio (sin vídeo)';
  } else if (input.sequenceStalled) {
    verdict = 'Stream congelado (sin avance)';
  } else if (input.containerValid === false) {
    verdict = 'Segmento binario inválido';
  } else if (input.status === 'unknown') {
    verdict = 'Sin verificar aún';
  } else if (
    typeof input.bufferMarginRatio === 'number' &&
    input.bufferMarginRatio < 1.1
  ) {
    verdict = `Margen bajo (${input.bufferMarginRatio.toFixed(1)}x) · riesgo corte`;
  } else if (
    typeof input.probeRounds === 'number' &&
    input.probeRounds > 1 &&
    (input.probeRoundsOk ?? 0) < input.probeRounds
  ) {
    verdict = `Intermitente (${input.probeRoundsOk ?? 0}/${input.probeRounds} rondas)`;
  } else if (input.historicalCuts >= 3 || input.qoeRebuffers >= 3) {
    verdict = `Inestable (${input.historicalCuts} cortes · ${input.qoeRebuffers} rebúfer)`;
  } else if (typeof latency === 'number' && latency >= 4500) {
    verdict = `Muy lenta (${(latency / 1000).toFixed(1)}s)`;
  } else if (typeof input.jitterMs === 'number' && input.jitterMs > 1200) {
    verdict = `Jitter alto (${input.jitterMs} ms)`;
  } else if (input.isHevc) {
    verdict = 'HEVC (menor compatibilidad)';
  } else if (boundedScore >= 86 && input.historicalCuts === 0) {
    verdict = input.sequenceAdvanced ? 'Óptima · vivo verificado' : 'Óptima · 0 cortes';
  } else if (boundedScore >= 72) {
    verdict = 'Estable';
  } else {
    verdict = 'Degradada';
  }

  return {
    score: boundedScore,
    continuityScore,
    verdict,
  };
}

export function buildGroupSummaries(
  entries: ChannelBenchmarkEntry[]
): ChannelBenchmarkGroupSummary[] {
  const groups: BenchmarkChannelGroup[] = ['laliga_movistar', 'champions', 'dazn', 'tdt'];
  return groups.map((group) => {
    const groupChannels = entries.filter((e) => e.group === group);
    let upChannelsCount = 0;
    let tracksCount = 0;
    let upTracksCount = 0;
    let totalCuts = 0;
    let betterAlternativesCount = 0;

    const providerAcc = new Map<
      string,
      {
        providerId: string;
        providerName: string;
        tracksCount: number;
        upCount: number;
        scoreSum: number;
        latencySum: number;
        latencyCount: number;
        jitterSum: number;
        jitterCount: number;
        marginSum: number;
        marginCount: number;
        stalledCount: number;
        cuts: number;
        reasons: Map<string, number>;
      }
    >();

    for (const ch of groupChannels) {
      if (ch.upTracks > 0) upChannelsCount += 1;
      if (ch.hasBetterAlternative) betterAlternativesCount += 1;
      totalCuts += ch.totalCuts;
      for (const tr of ch.tracks) {
        tracksCount += 1;
        if (tr.status === 'up') upTracksCount += 1;
        const pKey = tr.providerId || 'external';
        const cur = providerAcc.get(pKey) || {
          providerId: pKey,
          providerName: tr.providerName || pKey,
          tracksCount: 0,
          upCount: 0,
          scoreSum: 0,
          latencySum: 0,
          latencyCount: 0,
          jitterSum: 0,
          jitterCount: 0,
          marginSum: 0,
          marginCount: 0,
          stalledCount: 0,
          cuts: 0,
          reasons: new Map<string, number>(),
        };
        cur.tracksCount += 1;
        if (tr.status === 'up') cur.upCount += 1;
        cur.scoreSum += tr.score;
        const lat = tr.manifestMs ?? tr.segmentMs;
        if (typeof lat === 'number' && lat > 0 && tr.status !== 'down') {
          cur.latencySum += lat;
          cur.latencyCount += 1;
        }
        if (typeof tr.jitterMs === 'number' && tr.jitterMs >= 0 && tr.status !== 'down') {
          cur.jitterSum += tr.jitterMs;
          cur.jitterCount += 1;
        }
        if (typeof tr.bufferMarginRatio === 'number' && tr.bufferMarginRatio > 0) {
          cur.marginSum += tr.bufferMarginRatio;
          cur.marginCount += 1;
        }
        if (tr.sequenceStalled) cur.stalledCount += 1;
        cur.cuts += tr.historicalCuts;
        if (tr.status === 'down' && tr.failureReason) {
          cur.reasons.set(tr.failureReason, (cur.reasons.get(tr.failureReason) || 0) + 1);
        }
        providerAcc.set(pKey, cur);
      }
    }

    const topProviders: ChannelBenchmarkProviderStat[] = Array.from(providerAcc.values())
      .map((p) => {
        const sortedReasons = Array.from(p.reasons.entries()).sort((a, b) => b[1] - a[1]);
        return {
          providerId: p.providerId,
          providerName: p.providerName,
          tracksCount: p.tracksCount,
          upCount: p.upCount,
          upRatePct: p.tracksCount > 0 ? Math.round((p.upCount / p.tracksCount) * 100) : 0,
          avgScore: p.tracksCount > 0 ? Math.round(p.scoreSum / p.tracksCount) : 0,
          avgLatencyMs: p.latencyCount > 0 ? Math.round(p.latencySum / p.latencyCount) : 0,
          avgJitterMs: p.jitterCount > 0 ? Math.round(p.jitterSum / p.jitterCount) : undefined,
          avgBufferMargin:
            p.marginCount > 0 ? Number((p.marginSum / p.marginCount).toFixed(1)) : undefined,
          stalledCount: p.stalledCount,
          cuts: p.cuts,
          topFailureReason: sortedReasons[0]?.[0],
        };
      })
      .sort((a, b) => b.avgScore - a.avgScore || b.upRatePct - a.upRatePct);

    return {
      group,
      label: BENCHMARK_GROUP_LABELS[group],
      channelsCount: groupChannels.length,
      upChannelsCount,
      tracksCount,
      upTracksCount,
      totalCuts,
      betterAlternativesCount,
      topProviders,
    };
  });
}

export function sortTracksForBenchmarkRecommendation(tracks: TrackBenchmarkMetrics[]): TrackBenchmarkMetrics[] {
  return [...tracks].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const latA = a.manifestMs ?? a.segmentMs ?? 99_999;
    const latB = b.manifestMs ?? b.segmentMs ?? 99_999;
    return latA - latB;
  });
}
