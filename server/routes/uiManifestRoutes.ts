import type { Express, Request } from 'express';
import { DEFAULT_PROVIDER_SUMMARIES } from '../../src/config/publicProviderSummaries.ts';

export type UiPerformanceTier = 'full' | 'lite';

export interface HomeManifestSection {
  id:
    | 'spotlight'
    | 'worlds'
    | 'live_match_banner'
    | 'continue_watching'
    | 'live_tv'
    | 'movies'
    | 'series'
    | 'platforms'
    | 'servers';
  titleEs: string;
  titleCa: string;
  titleEn: string;
  layout: 'hero' | 'dock' | 'rail' | 'grid';
  cardWidthPx: number;
  itemLimit: number;
}

export interface ServerHomeUiManifest {
  version: string;
  tier: UiPerformanceTier;
  deviceProfile: 'smart_tv' | 'mobile' | 'desktop';
  cardSize: 'compact' | 'standard' | 'tv-large';
  enableVideoPreview: boolean;
  enableBlur: boolean;
  enableAnimations: boolean;
  verifiedServerCount: number;
  sections: HomeManifestSection[];
}

function detectDeviceAndTier(req: Request): {
  tier: UiPerformanceTier;
  deviceProfile: 'smart_tv' | 'mobile' | 'desktop';
} {
  const explicitTier = String(req.query.tier || '').trim().toLowerCase();
  const ua = String(req.headers['user-agent'] || '').toLowerCase();
  const saveData = String(req.headers['save-data'] || '').toLowerCase() === 'on';
  const deviceMemory = Number(req.headers['device-memory'] || 0);

  const isSmartTv =
    /webos|netcast|tizen|smarttv|smart-tv|hbbtv|android tv|googletv|aft[a-z0-9]|mitv|bravia|viera|philipstv/.test(
      ua
    );
  const isMobile = !isSmartTv && /iphone|ipad|android|mobile|harmonyos/.test(ua);
  const deviceProfile: 'smart_tv' | 'mobile' | 'desktop' = isSmartTv
    ? 'smart_tv'
    : isMobile
    ? 'mobile'
    : 'desktop';

  if (explicitTier === 'lite') {
    return { tier: 'lite', deviceProfile };
  }
  if (explicitTier === 'full') {
    return { tier: 'full', deviceProfile };
  }

  // Low-power Smart TVs or constrained devices receive Lite Server-Driven UI automatically
  const isWeakHardware =
    isSmartTv || saveData || (deviceMemory > 0 && deviceMemory <= 2);
  return {
    tier: isWeakHardware ? 'lite' : 'full',
    deviceProfile,
  };
}

export function buildServerHomeUiManifest(req: Request): ServerHomeUiManifest {
  const { tier, deviceProfile } = detectDeviceAndTier(req);
  const isLite = tier === 'lite';
  const isTv = deviceProfile === 'smart_tv';

  const posterWidth = isTv ? 176 : deviceProfile === 'mobile' ? 136 : 156;
  const channelWidth = isTv ? 248 : 220;
  const continueWidth = isTv ? 236 : 208;

  return {
    version: '2026.11-tv-gpu',
    tier,
    deviceProfile,
    cardSize: isTv ? 'tv-large' : deviceProfile === 'mobile' ? 'compact' : 'standard',
    enableVideoPreview: !isLite,
    enableBlur: !isLite,
    enableAnimations: !isLite,
    verifiedServerCount: DEFAULT_PROVIDER_SUMMARIES.length,
    sections: [
      {
        id: 'spotlight',
        titleEs: 'Destacado',
        titleCa: 'Destacat',
        titleEn: 'Spotlight',
        layout: 'hero',
        cardWidthPx: 0,
        itemLimit: isLite ? 3 : 6,
      },
      {
        id: 'worlds',
        titleEs: 'Explorar',
        titleCa: 'Explorar',
        titleEn: 'Explore',
        layout: 'dock',
        cardWidthPx: 205,
        itemLimit: 8,
      },
      {
        id: 'live_match_banner',
        titleEs: 'Partidos Hoy',
        titleCa: 'Partits Avui',
        titleEn: 'Today Live',
        layout: 'hero',
        cardWidthPx: 0,
        itemLimit: 2,
      },
      {
        id: 'continue_watching',
        titleEs: 'Continuar viendo',
        titleCa: 'Continuar veient',
        titleEn: 'Continue watching',
        layout: 'rail',
        cardWidthPx: continueWidth,
        itemLimit: isLite ? 10 : 18,
      },
      {
        id: 'live_tv',
        titleEs: 'En Directo · TV',
        titleCa: 'En Directe · TV',
        titleEn: 'Live Now · TV',
        layout: 'rail',
        cardWidthPx: channelWidth,
        itemLimit: isLite ? 16 : 28,
      },
      {
        id: 'movies',
        titleEs: 'Cine destacado · 4K',
        titleCa: 'Cinema destacat · 4K',
        titleEn: 'Featured Movies · 4K',
        layout: 'rail',
        cardWidthPx: posterWidth,
        itemLimit: isLite ? 16 : 28,
      },
      {
        id: 'series',
        titleEs: 'Series del momento',
        titleCa: 'Sèries del moment',
        titleEn: 'Trending Series',
        layout: 'rail',
        cardWidthPx: posterWidth,
        itemLimit: isLite ? 16 : 28,
      },
      {
        id: 'platforms',
        titleEs: 'Canales y Plataformas',
        titleCa: 'Canals i Plataformes',
        titleEn: 'Channels & Platforms',
        layout: 'dock',
        cardWidthPx: 196,
        itemLimit: 8,
      },
      {
        id: 'servers',
        titleEs: 'Servidores Verificados',
        titleCa: 'Servidors Verificats',
        titleEn: 'Verified Servers',
        layout: 'grid',
        cardWidthPx: 210,
        itemLimit: DEFAULT_PROVIDER_SUMMARIES.length,
      },
    ],
  };
}

export function registerUiManifestRoutes(app: Express): void {
  app.get('/api/ui/home-manifest', (req, res) => {
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.json(buildServerHomeUiManifest(req));
  });
}
