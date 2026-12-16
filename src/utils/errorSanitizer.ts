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
