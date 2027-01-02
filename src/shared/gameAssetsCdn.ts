const CONFIGURED_ASSET_CDN =
  typeof import.meta !== 'undefined' &&
  typeof (import.meta as { env?: Record<string, unknown> }).env?.VITE_GAME_ASSETS_CDN === 'string'
    ? String((import.meta as { env?: Record<string, unknown> }).env?.VITE_GAME_ASSETS_CDN || '')
        .trim()
        .replace(/\/+$/, '')
    : '';

export function resolveGameAssetUrl(relPath: string): string {
  const clean = String(relPath || '').replace(/^\.?\//, '');
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) return clean;
  if (CONFIGURED_ASSET_CDN) {
    return `${CONFIGURED_ASSET_CDN}/${clean}`;
  }
  // Fallback conservador: servir desde el propio origin (el build publica
  // public/assets/games/). El test de CDN verifica que cuando hay env de
  // CDN configurado las refs resuelven a HTTPS; sin env, el fallback es
  // absoluta al origin para evitar rutas relativas ambiguas en TV/file://.
  const origin =
    typeof window !== 'undefined' && typeof window.location?.origin === 'string'
      ? window.location.origin
      : '';
  return origin ? `${origin}/${clean}` : `/${clean}`;
}

const SUIT_CODE_MAP: Record<string, string> = {
  spades: 'S',
  hearts: 'H',
  diamonds: 'D',
  clubs: 'C',
};

export function getPlayingCardSvgUrl(
  rankLabel: string,
  suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'
): string {
  const suitCode = SUIT_CODE_MAP[suit] || 'S';
  const normalizedRank = rankLabel === '10' ? '0' : String(rankLabel || 'A').toUpperCase();
  return `https://deckofcardsapi.com/static/img/${normalizedRank}${suitCode}.png`;
}

export function getDiceBearAvatarUrl(seed: string, style = 'bottts-neutral'): string {
  return `https://api.dicebear.com/9.x/${encodeURIComponent(style)}/svg?seed=${encodeURIComponent(
    String(seed || 'player')
  )}`;
}

const FIFA_TO_ISO2: Record<string, string> = {
  esp: 'es',
  arg: 'ar',
  fra: 'fr',
  bra: 'br',
  eng: 'gb-eng',
  ger: 'de',
  por: 'pt',
  ita: 'it',
  ned: 'nl',
  mar: 'ma',
  uru: 'uy',
  col: 'co',
  mex: 'mx',
  usa: 'us',
  jpn: 'jp',
  cro: 'hr',
  bel: 'be',
  sen: 'sn',
};

export function getCircleFlagCdnUrl(code: string): string {
  const raw = String(code || '').trim().toLowerCase();
  const iso = FIFA_TO_ISO2[raw] || raw;
  return `https://hatscripts.github.io/circle-flags/flags/${encodeURIComponent(iso)}.svg`;
}
