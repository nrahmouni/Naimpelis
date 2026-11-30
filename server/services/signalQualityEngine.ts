export type MeasuredQualityTier = '4k' | '1080p' | '720p' | 'sd' | 'corrupt';

export interface MeasuredSignalMetrics {
  width?: number;
  height?: number;
  bitrateKbps?: number;
  fps?: number;
  macroblockErrors?: number;
  hasVideo?: boolean;
  hasAudio?: boolean;
  audible?: boolean;
  videoCodec?: string;
}

export interface MeasuredQualityEvaluation {
  qualityScore: number;
  tier: MeasuredQualityTier;
  isCleanHighDef: boolean;
}

export function computeMeasuredQualityScore(
  metrics: MeasuredSignalMetrics
): MeasuredQualityEvaluation {
  if (metrics.hasVideo === false) {
    return { qualityScore: 0, tier: 'corrupt', isCleanHighDef: false };
  }

  const width = Number(metrics.width || 0);
  const height = Number(metrics.height || 0);
  const normalizedHeight = height > 0 ? height : width > 0 ? Math.round((width * 9) / 16) : 0;
  const macroblocks = Math.max(0, Number(metrics.macroblockErrors || 0));

  let tier: MeasuredQualityTier = '720p';
  let score = 55;

  if (normalizedHeight >= 2000 || width >= 3600) {
    tier = '4k';
    score = 100;
  } else if (normalizedHeight >= 1000 || width >= 1800) {
    tier = '1080p';
    score = 86;
  } else if (normalizedHeight >= 700 || width >= 1200) {
    tier = '720p';
    score = 62;
  } else if (normalizedHeight > 0) {
    tier = 'sd';
    score = 40;
  }

  const bitrateKbps = Number(metrics.bitrateKbps || 0);
  if (bitrateKbps > 0) {
    if (bitrateKbps >= 4_500) score += 8;
    else if (bitrateKbps >= 2_200) score += 4;
    else if (bitrateKbps < 700) score -= 12;
    else if (bitrateKbps < 1_100) score -= 6;
  }

  const fps = Number(metrics.fps || 0);
  if (fps > 0) {
    if (fps >= 48) score += 5;
    else if (fps >= 24) score += 2;
    else if (fps < 18) score -= 10;
  }

  if (metrics.hasAudio === false || metrics.audible === false) {
    score -= 20;
  }

  if (macroblocks > 0) {
    score -= macroblocks * 25;
  }

  if (macroblocks >= 3) {
    tier = 'corrupt';
    score = Math.min(score, 15);
  }

  const clamped = Math.max(0, Math.min(115, Math.round(score)));
  const isCleanHighDef =
    normalizedHeight >= 1000 && macroblocks === 0 && tier !== 'corrupt' && clamped >= 75;

  return {
    qualityScore: clamped,
    tier,
    isCleanHighDef,
  };
}

export interface RankableVerifiedSignal {
  langVerified: boolean;
  signalLatencyMs: number;
  qualityScore?: number;
  height?: number;
  macroblockErrors?: number;
}

function getRankTier(entry: RankableVerifiedSignal): number {
  const mb = Math.max(0, entry.macroblockErrors || 0);
  if (mb >= 3) return 0;
  const q = entry.qualityScore;
  if (typeof q !== 'number') {
    if ((entry.height || 0) >= 1000 && mb === 0) return 3;
    return mb > 0 ? 1 : 2;
  }
  if (q >= 78 && mb === 0) return 4;
  if (q >= 58 && mb === 0) return 3;
  if (mb > 0 || q < 40) return 1;
  return 2;
}

export function rankVerifiedSignals<T extends RankableVerifiedSignal>(candidates: readonly T[]): T[] {
  return [...candidates].sort((a, b) => {
    if (a.langVerified !== b.langVerified) {
      return a.langVerified ? -1 : 1;
    }

    const aMb = Math.max(0, a.macroblockErrors || 0);
    const bMb = Math.max(0, b.macroblockErrors || 0);
    if ((aMb > 0) !== (bMb > 0)) {
      return aMb === 0 ? -1 : 1;
    }

    const aTier = getRankTier(a);
    const bTier = getRankTier(b);
    if (aTier !== bTier) {
      return bTier - aTier;
    }

    const aQuality = typeof a.qualityScore === 'number' ? a.qualityScore : 55;
    const bQuality = typeof b.qualityScore === 'number' ? b.qualityScore : 55;
    if (Math.abs(bQuality - aQuality) >= 12) {
      return bQuality - aQuality;
    }

    return (a.signalLatencyMs || 0) - (b.signalLatencyMs || 0);
  });
}

const EXACT_SIGNAL_ERROR_MAP: Record<string, string> = {
  auth_or_403: 'Esta fuente restringió el acceso temporalmente. Probando otra señal.',
  segment_http_401: 'Esta fuente requiere nueva autorización. Probando señal alternativa.',
  segment_http_403: 'Esta fuente no tiene acceso autorizado ahora mismo.',
  segment_http_404: 'Este canal no está emitiendo en esa fuente en este momento.',
  segment_http_410: 'La emisión de esa fuente ya ha finalizado.',
  segment_http_429: 'El servidor de origen está saturado temporalmente.',
  segment_http_500: 'El servidor de origen devolvió un fallo temporal.',
  segment_http_502: 'El servidor de origen no responde correctamente.',
  segment_http_503: 'Fuente temporalmente no disponible.',
  segment_http_504: 'Tiempo de espera agotado al recibir vídeo de origen.',
  segment_transport_error: 'No se pudo recibir vídeo estable desde esa fuente.',
  av_verification_exception: 'No se pudo comprobar la señal en este instante.',
  provider_live_unreachable: 'Servidor de canales sin respuesta en este instante.',
  provider_av_failed: 'La fuente no entrega vídeo y audio válidos.',
  provider_ts_av_failed: 'El flujo de vídeo no es reproducible en este instante.',
  av_probe_error: 'Error al analizar la calidad de la señal.',
  macroblock_corruption: 'Señal descartada por pixelado o corrupción de vídeo.',
  corrupt_or_green_video_frame: 'Señal descartada por fotogramas dañados.',
  silent_or_unplayable_audio: 'Señal descartada por llegar sin audio audible.',
  missing_audio_stream: 'Señal descartada por no incluir pista de audio.',
  missing_video_stream: 'Señal descartada por no incluir pista de vídeo.',
  invalid_or_nosignal_m3u8: 'Esta fuente no tiene emisión activa ahora mismo.',
  hls_declares_no_audio_codec: 'Señal sin pista de audio compatible.',
  empty_playlist: 'La señal no contiene segmentos activos.',
  external_audio_rendition_silent: 'La pista de audio externa de la señal está muda.',
  variant_playlist_unreachable: 'No se pudo abrir la variante de vídeo HD.',
  subplaylist_unreachable: 'No se pudo abrir la lista de segmentos de la señal.',
  html_or_json_error_payload: 'La fuente devolvió una respuesta no válida.',
  missing_ts_or_mp4_sync: 'El formato de vídeo de esta fuente está dañado.',
  flat_corrupt_buffer: 'La señal contiene datos de vídeo vacíos o corruptos.',
  buffer_too_small: 'La señal no envió suficientes datos de vídeo.',
  invalid_provider_or_stream: 'Fuente no válida o no disponible.',
};

export function sanitizeSignalErrorReason(rawReason?: string | null): string {
  const raw = String(rawReason || '').trim();
  if (!raw) {
    return 'Esta señal no está disponible en este instante.';
  }

  const normalized = raw.toLowerCase();
  if (EXACT_SIGNAL_ERROR_MAP[normalized]) {
    return EXACT_SIGNAL_ERROR_MAP[normalized];
  }

  if (/^segment_http_\d+$/i.test(normalized)) {
    return 'Esta fuente no respondió correctamente al solicitar el vídeo.';
  }

  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(raw)) {
    return 'Esta fuente no responde en este instante. Probando alternativa.';
  }

  return raw;
}
