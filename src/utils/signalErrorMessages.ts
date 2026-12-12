const CLIENT_ERROR_MAP: Record<string, string> = {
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
  macroblock_corruption: 'Señal descartada por pixelado o corrupción de vídeo.',
  corrupt_or_green_video_frame: 'Señal descartada por fotogramas dañados.',
  silent_or_unplayable_audio: 'Señal descartada por llegar sin audio audible.',
  missing_audio_stream: 'Señal descartada por no incluir pista de audio.',
  missing_video_stream: 'Señal descartada por no incluir pista de vídeo.',
};

export function sanitizeClientSignalError(
  rawError?: string | null,
  fallback = 'La señal seleccionada no está operativa en este momento.'
): string {
  const raw = String(rawError || '').trim();
  if (!raw) return fallback;

  const lower = raw.toLowerCase();
  if (CLIENT_ERROR_MAP[lower]) {
    return CLIENT_ERROR_MAP[lower];
  }
  if (/^segment_http_\d+$/i.test(lower)) {
    return 'Esta fuente no respondió correctamente al solicitar el vídeo.';
  }
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(raw)) {
    return fallback;
  }
  return raw;
}
