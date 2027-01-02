import dotenv from 'dotenv';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

// Avoid leaking production `.env` secrets/hostnames into isolated Vitest runs
if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveWorkspaceRootDir(): string {
  const candidates = [
    process.cwd(),
    path.resolve(__dirname, '../..'),
    path.resolve(__dirname, '..'),
  ];
  for (const dir of candidates) {
    try {
      if (
        fs.existsSync(path.join(dir, 'package.json')) &&
        (fs.existsSync(path.join(dir, 'dist')) ||
          fs.existsSync(path.join(dir, 'public')) ||
          fs.existsSync(path.join(dir, 'server')))
      ) {
        return dir;
      }
    } catch {
      // keep probing candidates
    }
  }
  return process.cwd();
}

export const ROOT_DIR = resolveWorkspaceRootDir();

function resolvePackageVersion(): string {
  try {
    const pkgPath = path.join(ROOT_DIR, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: unknown };
      const clean = String(parsed.version || '').trim();
      if (clean) return clean;
    }
  } catch {
    // fallback below
  }
  return '1.0.0';
}

export const PACKAGE_APP_VERSION = resolvePackageVersion();

function normalizePublicBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function deriveHostFromUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    return new URL(rawUrl).host;
  } catch {
    return '';
  }
}

export interface AppEnvironmentConfig {
  port: number;
  nodeEnv: 'development' | 'production' | 'test';
  isProd: boolean;
  dataDir: string;
  jwtSecret: string;
  adminEmail: string;
  adminPassword: string;
  externalCatalogApiKey: string;
  tmdbApiKey: string;
  publicBaseUrl: string;
  publicDomain: string;
  appUrl: string;
  spotifyClientId: string;
  spotifyClientSecret: string;
  appVersionName: string;
  appVersionCodeMobile: number;
  appVersionCodeTv: number;
  appVersionCodeMusic: number;
  androidMobilePkg: string;
  androidTvPkg: string;
  androidMusicPkg: string;
  legacyAndroidPkg: string;
  androidCertSha256: string;
  belixXtreamServer: string;
  belixXtreamUser: string;
  belixXtreamPass: string;
  spainProxyUrl: string;
  spainProxyScope: 'auto_spanish' | 'all_streaming' | 'off';
  streamEgressProxyUrl: string;
  streamEgressProxyDomains: string[];
  extraIptvSourcesFile: string;
  githubToken: string;
  urbanVpnApiUser: string;
  urbanVpnApiPass: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  postgresPoolMax: number;
  pgSslMode: string;
  redisUrl: string;
  redisHost: string;
  redisPort: number;
  redisUser: string;
  redisPassword: string;
  redisKeyPrefix: string;
  redisConnectTimeoutMs: number;
  redisCommandTimeoutMs: number;
  googleClientId: string;
  googleClientSecret: string;
  googleRedirectUri: string;
  cineMaxConcurrentRenders: number;
  cineFfmpegThreads: number;
  whisperEnabled: boolean;
  whisperProvider: 'http' | 'local' | 'auto';
  whisperBaseUrl: string;
  whisperEndpoint: string;
  whisperModel: string;
  whisperLanguage: string;
  whisperTimeoutMs: number;
  whisperMaxConcurrent: number;
  whisperResponseFormat: string;
  whisperFallback: 'srt' | 'none';
  dockerSocketPath: string;
  trustProxySetting: boolean | number | string;
}

const isProdEnv = process.env.NODE_ENV === 'production';
function parsePortFromArgvOrEnv(): number {
  const portArgIdx = process.argv.indexOf('--port');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const p = Number(process.argv[portArgIdx + 1]);
    if (Number.isFinite(p) && p > 0) return p;
  }
  if (!isProdEnv) {
    return 3000;
  }
  const parsedEnvPort = Number(process.env.PORT);
  return Number.isFinite(parsedEnvPort) && parsedEnvPort > 0 ? parsedEnvPort : 3000;
}
const resolvedPort = parsePortFromArgvOrEnv();
const rawProxyScope = String(process.env.RIFFAN_SPAIN_PROXY_SCOPE || 'auto_spanish')
  .trim()
  .toLowerCase();
const resolvedProxyScope: 'auto_spanish' | 'all_streaming' | 'off' =
  rawProxyScope === 'all_streaming' || rawProxyScope === 'off'
    ? rawProxyScope
    : 'auto_spanish';

const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
const DEFAULT_PUBLIC_DOMAIN = 'riffantv.duckdns.org';
const DEFAULT_PUBLIC_BASE_URL = `https://${DEFAULT_PUBLIC_DOMAIN}`;
const resolvedPublicBaseUrl = normalizePublicBaseUrl(
  String(
    process.env.PUBLIC_BASE_URL ||
      (isTestEnv ? '' : DEFAULT_PUBLIC_BASE_URL)
  )
);
const resolvedLegacyAppUrl = normalizePublicBaseUrl(
  String(
    process.env.APP_URL ||
      (isTestEnv ? '' : DEFAULT_PUBLIC_BASE_URL)
  )
);
const resolvedPublicDomain =
  String(process.env.PUBLIC_APP_DOMAIN || '').trim() ||
  deriveHostFromUrl(resolvedPublicBaseUrl) ||
  DEFAULT_PUBLIC_DOMAIN;

const defaultVapidHost = resolvedPublicDomain
  ? resolvedPublicDomain.replace(/:\d+$/, '')
  : 'localhost';

const rawDataDir = String(process.env.DATA_DIR || './data').trim() || './data';
const resolvedDataDir = path.isAbsolute(rawDataDir)
  ? path.resolve(rawDataDir)
  : path.resolve(ROOT_DIR, rawDataDir);

export const ENV: AppEnvironmentConfig = {
  port: resolvedPort,
  nodeEnv:
    isProdEnv
      ? 'production'
      : process.env.NODE_ENV === 'test'
        ? 'test'
        : 'development',
  isProd: isProdEnv,
  dataDir: resolvedDataDir,
  jwtSecret: String(process.env.JWT_SECRET || '').trim(),
  adminEmail: String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: String(process.env.ADMIN_PASSWORD || '').trim(),
  externalCatalogApiKey: String(process.env.EXTERNAL_CATALOG_API_KEY || '').trim(),
  tmdbApiKey: (process.env.TMDB_API_KEY || '').trim(),
  publicBaseUrl: resolvedPublicBaseUrl,
  publicDomain: resolvedPublicDomain,
  appUrl: resolvedPublicBaseUrl || resolvedLegacyAppUrl,
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || '').trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || '').trim(),
  appVersionName: process.env.NAIM_APP_VERSION || PACKAGE_APP_VERSION,
  appVersionCodeMobile: Math.max(101, Number(process.env.NAIM_MOBILE_VERSION_CODE) || 101),
  appVersionCodeTv: Number(process.env.NAIM_TV_VERSION_CODE) || 100,
  appVersionCodeMusic: Number(process.env.NAIM_MUSIC_VERSION_CODE) || 100,
  androidMobilePkg: process.env.ANDROID_MOBILE_PKG || 'com.naimcine.mobile',
  androidTvPkg: process.env.ANDROID_TV_PKG || 'com.naimcine.tv',
  androidMusicPkg: process.env.ANDROID_MUSIC_PKG || 'com.riffan.music',
  legacyAndroidPkg: 'studio.ai.naimcine.app',
  androidCertSha256:
    process.env.ANDROID_SHA256_FINGERPRINT ||
    '70:B5:CB:FA:3D:E2:D3:D3:84:DD:04:93:15:5F:33:39:48:FC:47:B6:AB:E1:DD:13:B9:A8:75:58:29:23:96:30',
  belixXtreamServer: process.env.BELIX_XTREAM_SERVER || '',
  belixXtreamUser: process.env.BELIX_XTREAM_USER || '',
  belixXtreamPass: process.env.BELIX_XTREAM_PASS || '',
  spainProxyUrl: (
    process.env.RIFFAN_SPAIN_PROXY_URL ||
    process.env.SPAIN_VPN_PROXY_URL ||
    ''
  ).trim(),
  spainProxyScope: resolvedProxyScope,
  streamEgressProxyUrl: String(process.env.STREAM_EGRESS_PROXY_URL || '').trim(),
  streamEgressProxyDomains: Array.from(
    new Set(
      String(process.env.STREAM_EGRESS_PROXY_DOMAINS || '')
        .split(/[,\s]+/)
        .map((d) => d.trim().toLowerCase().replace(/^\*\./, '').replace(/^\./, ''))
        .filter((d) => Boolean(d) && d !== '*' && !d.includes('*'))
    )
  ),
  extraIptvSourcesFile: String(process.env.EXTRA_IPTV_SOURCES_FILE || '').trim(),
  githubToken: String(process.env.GITHUB_TOKEN || '').trim(),
  urbanVpnApiUser: String(process.env.URBAN_VPN_API_USER || '').trim(),
  urbanVpnApiPass: String(process.env.URBAN_VPN_API_PASS || '').trim(),
  vapidPublicKey: String(process.env.VAPID_PUBLIC_KEY || '').trim(),
  vapidPrivateKey: String(process.env.VAPID_PRIVATE_KEY || '').trim(),
  vapidSubject: String(process.env.VAPID_SUBJECT || `mailto:admin@${defaultVapidHost}`).trim(),
  postgresPoolMax: Math.max(4, Math.min(32, Number(process.env.PG_POOL_MAX) || 20)),
  pgSslMode: String(process.env.PGSSLMODE || 'disable').trim().toLowerCase() || 'disable',
  redisUrl: String(process.env.REDIS_URL || '').trim(),
  redisHost: String(process.env.REDIS_HOST || '').trim(),
  redisPort: Math.max(1, Math.min(65535, Number(process.env.REDIS_PORT) || 6379)),
  redisUser: String(process.env.REDIS_USER || 'default').trim() || 'default',
  redisPassword: String(process.env.REDIS_PASSWORD || '').trim(),
  redisKeyPrefix: String(process.env.REDIS_KEY_PREFIX || 'riffan').trim() || 'riffan',
  redisConnectTimeoutMs: Math.max(800, Math.min(15_000, Number(process.env.REDIS_CONNECT_TIMEOUT_MS) || 5_000)),
  redisCommandTimeoutMs: Math.max(500, Math.min(12_000, Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 4_000)),
  googleClientId: String(process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: String(
    process.env.GOOGLE_REDIRECT_URI ||
      (resolvedPublicBaseUrl ? `${resolvedPublicBaseUrl}/api/auth/google/callback` : '')
  ).trim(),
  cineMaxConcurrentRenders: Math.max(1, Math.min(4, Number(process.env.CINE_MAX_CONCURRENT_RENDERS) || 1)),
  cineFfmpegThreads: Math.max(
    1,
    Math.min(8, Number(process.env.CINE_FFMPEG_THREADS) || Math.min(2, Math.max(1, Math.floor((os.cpus().length || 4) / 2))))
  ),
  whisperEnabled: ['1', 'true', 'yes', 'on'].includes(
    String(process.env.WHISPER_ENABLED || 'false').trim().toLowerCase()
  ),
  whisperProvider: (() => {
    const raw = String(process.env.WHISPER_PROVIDER || 'http').trim().toLowerCase();
    if (raw === 'local' || raw === 'auto') return raw;
    return 'http';
  })(),
  whisperBaseUrl: String(process.env.WHISPER_BASE_URL || '').trim().replace(/\/+$/, ''),
  whisperEndpoint: (() => {
    const raw = String(process.env.WHISPER_ENDPOINT || '/inference').trim();
    return raw.startsWith('/') ? raw : `/${raw}`;
  })(),
  whisperModel: String(process.env.WHISPER_MODEL || 'small').trim() || 'small',
  whisperLanguage: String(process.env.WHISPER_LANGUAGE || 'es').trim().toLowerCase() || 'es',
  whisperTimeoutMs: Math.max(5_000, Math.min(600_000, Number(process.env.WHISPER_TIMEOUT_MS) || 300_000)),
  whisperMaxConcurrent: Math.max(1, Math.min(4, Number(process.env.WHISPER_MAX_CONCURRENT) || 1)),
  whisperResponseFormat: String(process.env.WHISPER_RESPONSE_FORMAT || 'verbose_json').trim() || 'verbose_json',
  whisperFallback: String(process.env.WHISPER_FALLBACK || 'srt').trim().toLowerCase() === 'none' ? 'none' : 'srt',
  dockerSocketPath: String(process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock').trim() || '/var/run/docker.sock',
  trustProxySetting: (() => {
    const raw = String(process.env.TRUST_PROXY || '').trim();
    if (!raw) return 1;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 0 && num <= 10) return num;
    return raw;
  })(),
};

// MEJORA 33 — ENV fail-fast en producción: si faltan variables críticas el
// proceso no arranca (exit 1 listando SOLO nombres de variables, nunca valores).
// En dev/test solo se avisa por consola. Sin logger para evitar el ciclo
// env → observabilityService → env.
(() => {
  const env = process.env;
  const isProd = env.NODE_ENV === 'production';
  const isTest = env.NODE_ENV === 'test' || Boolean(env.VITEST);

  const hasPg =
    Boolean(String(env.DATABASE_URL || '').trim()) ||
    (Boolean(String(env.PGHOST || '').trim()) &&
      Boolean(String(env.PGDATABASE || '').trim()) &&
      Boolean(String(env.PGUSER || '').trim()));

  // MEJORA 33 (corrección post-rollback 6c3ccba4): TMDB_API_KEY NO es
  // bloqueante — todos los consumidores hacen `if (!ENV.tmdbApiKey) return
  // null` y la producción ha funcionado siempre sin ella. Bloquear el
  // arranque por ella tiró un despliegue real. Solo DATABASE_URL/PG* impiden
  // arrancar (la app no sin base de datos).
  const missingCritical: string[] = [];
  if (!hasPg) missingCritical.push('DATABASE_URL (o PGHOST+PGDATABASE+PGUSER)');

  const warnOptional: string[] = [];
  if (!String(env.TMDB_API_KEY || '').trim()) warnOptional.push('TMDB_API_KEY');

  // Secrets con fallback autogenerado + persistencia: solo aviso, no bloqueante
  // (no romper el arranque actual de Dokploy).
  const warnSecrets: string[] = [];
  if (!String(env.JWT_SECRET || '').trim()) warnSecrets.push('JWT_SECRET');
  if (!String(env.ADMIN_SESSION_SECRET || '').trim()) warnSecrets.push('ADMIN_SESSION_SECRET');

  if (missingCritical.length > 0) {
    const lines = missingCritical.map((name) => `  - ${name}`).join('\n');
    if (isProd && !isTest) {
      console.error(
        `❌ ENV fail-fast: faltan variables críticas de entorno en producción:\n${lines}\n` +
          'Corrige la configuración (Dokploy/env) y reinicia. No se imprimirán valores.'
      );
      process.exit(1);
    }
    console.warn(`⚠️ Faltan variables de entorno críticas:\n${lines}`);
  }
  if (warnOptional.length > 0) {
    console.warn(
      `⚠️ Variables opcionales sin configurar (features degradadas, no bloqueante): ${warnOptional.join(', ')}`
    );
  }
  if (warnSecrets.length > 0) {
    console.warn(
      `⚠️ Secrets con fallback autogenerado (considera fijarlos en producción): ${warnSecrets.join(', ')}`
    );
  }
})();
