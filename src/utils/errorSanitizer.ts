export interface SanitizedDiagnostics {
  safeDetail: string;
  code: string;
}

export function computeErrorCode(rawMessage: string): string {
  const str = String(rawMessage || 'unknown');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(6, '0').slice(0, 6);
  return `RTV-${hex}`;
}

export function isChunkOrModuleLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|error loading dynamically imported module|Unable to preload CSS/i.test(
    msg
  );
}

export function sanitizeErrorDiagnostics(raw: unknown): SanitizedDiagnostics {
  const msg = raw instanceof Error ? raw.message : String(raw || '');
  const scrubbed = msg
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/(?:token|key|secret|password|auth)=[^\s&]+/gi, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
  return {
    safeDetail: scrubbed,
    code: computeErrorCode(msg),
  };
}
