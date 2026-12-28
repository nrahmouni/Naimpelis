export const providers = ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Belix'];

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
}): boolean {
  const hint = providerHint(c);
  return /bingetrix|bigntrx|movidy|gnula|seriesmetro|belix/.test(hint);
}

export function priority(c: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
}): number {
  const hint = providerHint(c);
  if (/bingetrix|bigntrx/.test(hint)) return 0;
  if (hint.includes('movidy')) return 1;
  if (hint.includes('gnula')) return 2;
  if (hint.includes('seriesmetro')) return 3;
  if (hint.includes('belix')) return 4;
  return 9;
}
