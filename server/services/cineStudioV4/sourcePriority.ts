export const providers = ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Belix'];
/** Nombre legible de cualquier candidato; nunca devuelve undefined. */
export function providerLabel(candidate: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
  streamUrl?: string;
}): string {
  const hint = providerHint(candidate) + ' ' + String(candidate.streamUrl || '').toLowerCase();
  if (/bingetrix|bigntrx/.test(hint)) return 'BingeTrix';
  if (hint.includes('movidy')) return 'Movidy';
  if (hint.includes('gnula')) return 'GnulaHD';
  if (hint.includes('seriesmetro')) return 'SeriesMetro';
  if (hint.includes('shark')) return 'Shark Pro';
  if (hint.includes('24tv')) return '24TV';
  if (hint.includes('belix')) return 'Belix';
  return candidate.providerName?.trim() || candidate.label?.trim() || 'Fuente';
}

/** Proveedores VOD internos de Riffan (/api/providers/vod/...), que no tienen espejo HLS. */
export function isInternalVodCandidate(candidate: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
  streamUrl?: string;
}): boolean {
  const url = String(candidate.streamUrl || '').trim();
  // Solo se consideran internos las rutas del propio backend (/api/providers/vod/...),
  // nunca una URL externa que contenga ese texto en su path.
  const internalPath = /^\/api\/(?:providers\/(?:vod|series-stream)|belix\/vod)\//i.test(url);
  if (internalPath) return true;
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      const local =
        parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1';
      if (!local) return false;
      if (/^\/api\/(?:providers\/(?:vod|series-stream)|belix\/vod)\//i.test(parsed.pathname)) return true;
    } catch {
      return false;
    }
  }
  const hint = providerHint(candidate);
  return /provider(?:24tv|sharkpro|belix)/.test(hint);
}

export function providerHint(c: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
}): string {
  return [c.providerId, c.providerName, c.trackId ?? c.id, c.label, c.resolverType, c.pageUrl]
    .join(' ')
    .toLowerCase()
    .replace(/[-_ ]/g, '');
}

export function isAllowedCineStudioProvider(c: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
  streamUrl?: string;
}): boolean {
  const hint = providerHint(c);
  if (/bingetrix|bigntrx|movidy|gnula|seriesmetro|belix/.test(hint)) return true;
  return isInternalVodCandidate(c);
}

export function priority(c: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
  streamUrl?: string;
}): number {
  const hint = providerHint(c);
  if (/bingetrix|bigntrx/.test(hint)) return 0;
  if (hint.includes('movidy')) return 1;
  if (hint.includes('gnula')) return 2;
  if (hint.includes('seriesmetro')) return 3;
  if (hint.includes('belix')) return 4;
  // Descarga directa del backend propio: último recurso real cuando los espejos fallan.
  if (isInternalVodCandidate(c)) return 5;
  return 9;
}
