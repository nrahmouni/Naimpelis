export const PUBLISHED_RIFFAN_ORIGIN = 'https://riffantv.duckdns.org';

export type WebOsTargetTier = 'universal' | 'legacy' | 'modern';

export interface WebOsAppInfoOptions {
  appId?: string;
  version?: string;
  appName?: string;
  vendor?: string;
  mainFile?: string;
  iconFile?: string;
  largeIconFile?: string;
  targetTier?: WebOsTargetTier;
}

export interface WebOsCompatibilityRow {
  era: string;
  webOsVersions: string;
  chromiumEngine: string;
  notes: string;
}

export const WEBOS_COMPATIBILITY_MATRIX: WebOsCompatibilityRow[] = [
  {
    era: 'LG Antiguas (2016–2019)',
    webOsVersions: 'webOS 3.0 · 3.5 · 4.0 · 4.5',
    chromiumEngine: 'Chromium 38 – 53 (ES5 estricto)',
    notes:
      'Usa el lanzador universal ES5 puro con polyfills de XHR y Magic Remote. Recomendado abrir /tvlg o instalar el .ipk Universal.',
  },
  {
    era: 'LG Intermedias (2020–2021)',
    webOsVersions: 'webOS 5.0 · 6.0',
    chromiumEngine: 'Chromium 68 – 79',
    notes:
      'Totalmente compatible con HLS adaptativo, navegación por cruceta, puntero Magic Remote y botón Back nativo.',
  },
  {
    era: 'LG Modernas (2022–2025+)',
    webOsVersions: 'webOS 22 · 23 · 24+',
    chromiumEngine: 'Chromium 87 – 120+',
    notes:
      'Soporte completo para reproductor 4K/60fps, Mini View, audio envolvente y modo sala con juegos interactivos.',
  },
];

export function resolvePublishedRiffanOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    if (/^https?:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin)) {
      return origin;
    }
  }
  return PUBLISHED_RIFFAN_ORIGIN;
}

export function normalizeWebOsAppId(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 64);

  if (!cleaned || cleaned.length < 3 || !cleaned.includes('.')) {
    if (!cleaned) return 'com.riffantv.webos';
    const compact = cleaned.replace(/\./g, '').slice(0, 24) || 'riffantv';
    return `com.${compact}.webos`;
  }
  return cleaned;
}

export function normalizeWebOsVersion(raw?: string): string {
  const match = String(raw || '').trim().match(/^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,4}))?/);
  if (!match) return '1.0.0';
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3] || 0)}`;
}

export function buildWebOsAppInfoObject(options: WebOsAppInfoOptions = {}): Record<string, unknown> {
  const id = normalizeWebOsAppId(options.appId);
  const version = normalizeWebOsVersion(options.version);
  const title = (options.appName || 'RiffanTV').trim().slice(0, 48) || 'RiffanTV';
  const vendor = (options.vendor || 'RiffanTV').trim().slice(0, 48) || 'RiffanTV';
  const main = (options.mainFile || 'index.html').trim() || 'index.html';
  const icon = (options.iconFile || 'icon.png').trim() || 'icon.png';
  const largeIcon = (options.largeIconFile || 'largeIcon.png').trim() || 'largeIcon.png';
  const tier: WebOsTargetTier = options.targetTier || 'universal';

  const manifest: Record<string, unknown> = {
    id,
    version,
    vendor,
    type: 'web',
    main,
    title,
    icon,
    largeIcon,
    bgColor: '#000000',
    iconColor: '#7C3AED',
    splashBackground: icon,
    transparent: false,
    disableBackHistoryAPI: true,
    handlesRelaunch: true,
    resolution: '1920x1080',
    supportMouse: true,
    enableKeyboard: true,
    uiRevision: 2,
    requiredPermissions: ['time.query', 'activity.operation', 'application.operation'],
  };

  if (tier === 'modern') {
    manifest.allowVideoOnMiniView = true;
    manifest.supportsAudioGuidance = true;
  }

  return manifest;
}

export function generateWebOsAppInfoJson(options: WebOsAppInfoOptions = {}): string {
  return `${JSON.stringify(buildWebOsAppInfoObject(options), null, 2)}\n`;
}
