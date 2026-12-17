export function isChunkOrModuleLoadError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message || '' : String(err || '');
  const msg = raw.toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('expected a javascript-or-wasm module script') ||
    msg.includes('mime type of "text/html"') ||
    msg.includes("unexpected token '<'") ||
    msg.includes("reading 'usestate'") ||
    msg.includes("reading 'useref'") ||
    msg.includes("reading 'useeffect'") ||
    msg.includes("reading 'usecontext'") ||
    msg.includes("reading 'usememo'") ||
    msg.includes('invalid hook call')
  );
}

/** Only treat parser EOF as a broken chunk when a dynamic import actually rejected.
 * JSON parsing errors elsewhere are not evidence of a failed JavaScript module.
 */
export function isLazyModuleLoadError(err:unknown):boolean {
  if(isChunkOrModuleLoadError(err))return true;
  const message=err instanceof Error?err.message:String(err||'');
  return /^(unexpected end of input|unexpected eof|unexpected end of script|unterminated (?:string|template|comment)(?: literal)?)\.?$/i.test(message.trim());
}

export function computeErrorCode(msg: string): string {
  let hash = 2166136261;
  for (let i = 0; i < msg.length; i++) {
    hash ^= msg.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `RTV-${(hash >>> 0).toString(16).toUpperCase().padStart(6, '0').slice(0, 6)}`;
}

/**
 * Strips internal preview domains (e.g. ais-dev-*.run.app), localhost origins,
 * and source file paths (/src/components/...) before showing or copying diagnostics
 * to end users in published builds (tvriffan.ai.studio).
 */
export function sanitizeErrorDiagnostics(rawMessage: string): {
  safeDetail: string;
  moduleHint: string;
} {
  const raw = String(rawMessage || '').trim();
  if (!raw) {
    return { safeDetail: '', moduleHint: '' };
  }

  let moduleHint = '';
  const modMatch = raw.match(/\/([A-Za-z0-9_-]+)\.(?:tsx?|jsx?|mjs|js)(?:\?|$)/i);
  if (modMatch?.[1]) {
    moduleHint = modMatch[1].replace(/-[a-f0-9]{6,}$/i, '');
  }

  if (isChunkOrModuleLoadError(raw)) {
    return {
      safeDetail: moduleHint ? `Módulo pendiente de actualización: ${moduleHint}` : 'Módulo pendiente de actualización',
      moduleHint,
    };
  }

  const sanitized = raw
    .replace(/https?:\/\/[^\s/$.?#].[^\s)]*/gi, '[origen]')
    .replace(/(?:\/[A-Za-z0-9._-]+)+\.(?:tsx?|jsx?|mjs|cjs|js)(?::\d+:\d+)?/gi, '[módulo]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  return { safeDetail: sanitized, moduleHint };
}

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
