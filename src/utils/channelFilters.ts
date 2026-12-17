/**
 * Shared channel hygiene helpers for Live TV & Xtream provider listings.
 */

const DIVIDER_RUN_REGEX = /(?:[▼▲●★☆◆◇■□►◄•━─═]{2,}|[=\-*_~#]{3,})/;
const PURE_SYMBOL_REGEX = /^[=\-*_~#•★▼▲◆■►◄|.\s]{2,}$/;

export function isDividerPlaceholderChannelName(rawName: string | null | undefined): boolean {
  const clean = String(rawName || '').trim();
  if (!clean) return true;
  if (DIVIDER_RUN_REGEX.test(clean)) return true;
  if (PURE_SYMBOL_REGEX.test(clean)) return true;
  // Section dividers like "== DEPORTES ==" or "# VIP #" without real content beyond markers
  const stripped = clean.replace(/[▼▲●★☆◆◇■□►◄•=\-*_~#|\s]+/g, '');
  if (!stripped) return true;
  if (/^(?:separator|divider|section)$/i.test(stripped)) return true;
  return false;
}

import type { SpanishTdtChannel, TdtCategory } from '../types';
const sportsCategories = new Set<TdtCategory>([
  'dazn', 'uk_sports', 'china_football', 'beinsports', 'bein_arabic',
  'espn', 'dsports', 'world_cricket', 'rbtv_sports', 'hk_tw_sports',
]);
export function isSportsZapChannel(channel: Pick<SpanishTdtChannel, 'category' | 'id' | 'name'>): boolean {
  if (sportsCategories.has(channel.category)) return true;
  return /laliga|hypermotion|champions|campeones|eurosport|teledeporte|\btdp\b|\bgol\b|\bdeportes?\b|\bsports?\b|\bgolf\b|\bvamos\b|dazn|bein/i.test(`${channel.id} ${channel.name}`);
}
