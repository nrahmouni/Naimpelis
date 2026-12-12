import type { SpanishTdtChannel, TdtCategory } from '../../types';
const sportsCategories = new Set<TdtCategory>([
  'dazn', 'uk_sports', 'china_football', 'beinsports', 'bein_arabic',
  'espn', 'dsports', 'world_cricket', 'rbtv_sports', 'hk_tw_sports',
]);
export function isSportsZapChannel(channel: Pick<SpanishTdtChannel, 'category' | 'id' | 'name'>): boolean {
  if (sportsCategories.has(channel.category)) return true;
  return /laliga|hypermotion|champions|campeones|eurosport|teledeporte|\btdp\b|\bgol\b|\bdeportes?\b|\bsports?\b|\bgolf\b|\bvamos\b|dazn|bein/i.test(`${channel.id} ${channel.name}`);
}
