export const providers = ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Cinema'];
export function priority(c: {
  providerId?: string;
  providerName?: string;
  trackId?: string;
  id?: string;
  label?: string;
  resolverType?: string;
  pageUrl?: string;
}): number {
  const hint = [c.providerId, c.providerName, c.trackId ?? c.id, c.label, c.resolverType, c.pageUrl]
    .join(' ')
    .toLowerCase()
    .replace(/[-_ ]/g, '');
  if (/bingetrix|bigntrx/.test(hint)) return 0;
  if (hint.includes('movidy')) return 1;
  if (hint.includes('gnula')) return 2;
  if (hint.includes('seriesmetro')) return 3;
  return 4;
}
