import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  isUndefinedTableError,
  POSTGRES_MIGRATIONS,
  resolvePostgresConfig,
} from '../server/db/postgresClient.ts';
import {
  redisAcquireLock,
  redisDel,
  redisExtendLock,
  redisGetJson,
  redisIncrWindow,
  redisLrangeJson,
  redisReleaseLock,
  redisRpushTrim,
  redisSetJson,
  resetRedisForTest,
  resolveRedisConfig,
} from '../server/db/redisClient.ts';
import {
  classifyProjectServiceTag,
  demuxDockerLogPayload,
  queryDokployAndContainerLogs,
} from '../server/services/dokployLogsService.ts';
import {
  createSignedOAuthState,
  verifySignedOAuthState,
} from '../server/services/googleAuthService.ts';
import { redactSensitiveText } from '../server/services/observabilityService.ts';
import { serverMetricsCollector } from '../server/services/serverMetricsService.ts';
import { buildDvbLiveFfmpegArgs } from '../server/routes/proxies/dvbCodecProbe.ts';
import {
  sanitizeRedirectHeaders,
  shouldUseDirectIpv4Http,
  streamingFetch,
} from '../server/utils/tlsFetch.ts';
import {
  extractLiveProviderGroup,
  pickBestCleanSatelliteTrackIndex,
} from '../src/components/player/hlsHealthWatchdog.ts';
import type { StreamTrack } from '../src/typesMediaAndSports.ts';

describe('PostgreSQL 18 + Redis 8 + Admin Telemetry + Dokploy Logs', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'DATABASE_URL',
    'PGHOST',
    'PGPORT',
    'PGDATABASE',
    'PGUSER',
    'PGPASSWORD',
    'REDIS_URL',
    'REDIS_HOST',
    'REDIS_PORT',
    'REDIS_USER',
    'REDIS_PASSWORD',
    'REDIS_KEY_PREFIX',
  ];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    resetRedisForTest();
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetRedisForTest();
  });

  it('resolves PostgreSQL config from DATABASE_URL and PG* variables', () => {
    process.env.DATABASE_URL = 'postgres://testuser:synthetic_pg_pass@pg-internal:5432/testdb';
    const fromUrl = resolvePostgresConfig();
    expect(fromUrl.configured).toBe(true);
    expect(fromUrl.host).toBe('pg-internal');
    expect(fromUrl.port).toBe(5432);
    expect(fromUrl.database).toBe('testdb');

    delete process.env.DATABASE_URL;
    process.env.PGHOST = 'pg-alt-host';
    process.env.PGPORT = '5433';
    process.env.PGDATABASE = 'riffan_test';
    process.env.PGUSER = 'tester';
    process.env.PGPASSWORD = 'synthetic_alt_password';
    const fromPgVars = resolvePostgresConfig();
    expect(fromPgVars.configured).toBe(true);
    expect(fromPgVars.host).toBe('pg-alt-host');
    expect(fromPgVars.port).toBe(5433);
    expect(fromPgVars.database).toBe('riffan_test');
  });

  it('resolves Redis config from REDIS_URL and REDIS_* variables', () => {
    process.env.REDIS_URL = 'redis://default:synthetic_redis_pass@redis-internal:6379/2';
    process.env.REDIS_KEY_PREFIX = 'riffan:';
    const fromUrl = resolveRedisConfig();
    expect(fromUrl.configured).toBe(true);
    expect(fromUrl.host).toBe('redis-internal');
    expect(fromUrl.port).toBe(6379);
    expect(fromUrl.db).toBe(2);
    expect(fromUrl.keyPrefix).toBe('riffan');
    expect(fromUrl.connectionOptions?.password).toBe('synthetic_redis_pass');

    delete process.env.REDIS_URL;
    process.env.REDIS_HOST = 'redis-alt';
    process.env.REDIS_PORT = '6380';
    process.env.REDIS_USER = 'default';
    process.env.REDIS_PASSWORD = 'synthetic_alt_redis_pass';
    const fromVars = resolveRedisConfig();
    expect(fromVars.configured).toBe(true);
    expect(fromVars.host).toBe('redis-alt');
    expect(fromVars.port).toBe(6380);
    expect(fromVars.connectionOptions?.password).toBe('synthetic_alt_redis_pass');
  });

  it('provides safe in-memory fallback for Redis JSON cache, lists, locks, and sliding windows', async () => {
    const stored = await redisSetJson('test:item', { ok: true, score: 42 }, 60);
    expect(stored).toBe(true);
    expect(await redisGetJson<{ ok: boolean; score: number }>('test:item')).toEqual({
      ok: true,
      score: 42,
    });
    await redisDel('test:item');
    expect(await redisGetJson('test:item')).toBeNull();

    await redisRpushTrim('test:list', { n: 1 }, 2, 60);
    await redisRpushTrim('test:list', { n: 2 }, 2, 60);
    await redisRpushTrim('test:list', { n: 3 }, 2, 60);
    const list = await redisLrangeJson<{ n: number }>('test:list', 0, -1);
    expect(list).toEqual([{ n: 2 }, { n: 3 }]);

    const lock1 = await redisAcquireLock('lock:test:cinepro', 5000);
    expect(lock1.acquired).toBe(true);
    expect(lock1.backend).toBe('memory');

    const lock2 = await redisAcquireLock('lock:test:cinepro', 5000);
    expect(lock2.acquired).toBe(false);

    expect(await redisExtendLock(lock1, 10_000)).toBe(true);
    expect(await redisReleaseLock(lock1)).toBe(true);

    const lock3 = await redisAcquireLock('lock:test:cinepro', 5000);
    expect(lock3.acquired).toBe(true);
    await redisReleaseLock(lock3);

    const w1 = await redisIncrWindow('ratelimit:test', 10_000);
    const w2 = await redisIncrWindow('ratelimit:test', 10_000);
    expect(w1.count).toBe(1);
    expect(w2.count).toBe(2);
  });

  it('redacts PostgreSQL/Redis URLs, OAuth client secrets, and Bearer tokens', () => {
    const raw =
      'pg=postgres://admin:SuperSecret123@pg-host:5432/db redis=redis://default:RedisSecret456@redis-host:6379 oauth=GOCSPX-fakeSyntheticSecret999 auth=Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig';
    const safe = redactSensitiveText(raw);
    expect(safe).not.toContain('SuperSecret123');
    expect(safe).not.toContain('RedisSecret456');
    expect(safe).not.toContain('GOCSPX-fakeSyntheticSecret999');
    expect(safe).not.toContain('eyJhbGciOiJIUzI1NiJ9');
  });

  it('verifies Google OAuth signed CSRF state and rejects tampered tokens', () => {
    const state = createSignedOAuthState('/cine');
    expect(verifySignedOAuthState(state)).toEqual({ valid: true, returnTo: '/cine' });
    expect(verifySignedOAuthState(`${state}tampered`)).toEqual({ valid: false, returnTo: '/' });
  });

  it('demuxes Docker frames, classifies services, and falls back gracefully when docker.sock is absent', async () => {
    expect(classifyProjectServiceTag('riffan-riffan-9yhkmb', 'postgres:18')).toBe('postgres');
    expect(classifyProjectServiceTag('riffan-riffanredis-zh9hfm', 'redis:8')).toBe('redis');
    expect(classifyProjectServiceTag('riffan-ollama-gmmovx', 'ollama/ollama')).toBe('ollama');
    expect(classifyProjectServiceTag('riffantv-engine', 'node:22')).toBe('riffantv');

    const msg = Buffer.from('2026-12-10T10:00:00.000Z ERROR synthetic test\n', 'utf8');
    const frame = Buffer.alloc(8 + msg.length);
    frame[0] = 2;
    frame.writeUInt32BE(msg.length, 4);
    msg.copy(frame, 8);
    expect(demuxDockerLogPayload(frame)).toEqual(['2026-12-10T10:00:00.000Z ERROR synthetic test']);

    const logsRes = await queryDokployAndContainerLogs({
      socketPathOverride: '/nonexistent/path/docker.sock',
      level: 'all',
      limit: 20,
    });
    expect(logsRes.ok).toBe(true);
    expect(logsRes.dockerSocketAvailable).toBe(false);
    expect(logsRes.setupInstructions.length).toBeGreaterThan(0);
  });

  it('produces server metrics snapshot with CinePro concurrency capped at 1', async () => {
    const snap = await serverMetricsCollector.getMetricsSnapshot(15);
    expect(snap.ok).toBe(true);
    expect(snap.current.cineStudio.maxConcurrentRenders).toBe(1);
    expect(snap.history.length).toBeGreaterThanOrEqual(1);
    expect(typeof snap.current.memory.rssMb).toBe('number');
  });

  it('enables PostgreSQL TCP keepAlive and widened timeouts plus Redis auto-pipelining defaults', () => {
    process.env.DATABASE_URL = 'postgres://testuser:synthetic_pg_pass@pg-internal:5432/testdb';
    const pgCfg = resolvePostgresConfig();
    expect(pgCfg.connectionTimeoutMs).toBeGreaterThanOrEqual(8000);
    expect(pgCfg.idleTimeoutMs).toBeGreaterThanOrEqual(30000);
    expect(pgCfg.poolConfig?.keepAlive).toBe(true);

    process.env.REDIS_URL = 'redis://default:synthetic_redis_pass@redis-internal:6379/0';
    const redisCfg = resolveRedisConfig();
    expect(redisCfg.connectTimeoutMs).toBeGreaterThanOrEqual(5000);
    expect(redisCfg.commandTimeoutMs).toBeGreaterThanOrEqual(4000);
    expect(redisCfg.connectionOptions?.enableAutoPipelining).toBe(true);
  });

  it('omits -re and uses fast probe on live pipe:0 FFmpeg inputs while capping Xtream software encode', () => {
    const args = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://1.sharkpro.ink:8080/live/user/pass/743023.ts',
      inputUrl: 'pipe:0',
      referer: '',
      profile: 'iptv',
      isXtreamLive: true,
      playlistPath: '/tmp/dvb-test/index.m3u8',
      segmentPattern: '/tmp/dvb-test/seg_%05d.ts',
      probe: {
        videoCodec: 'hevc',
        pixFmt: 'yuv420p',
        fieldOrder: 'progressive',
        width: 1920,
        height: 1080,
        fps: 50,
        audioCodec: 'aac',
        audioProfile: 'LC',
        hasAudio: true,
        audioChannels: 2,
        audioSampleRate: 48000,
        audioStreamIndex: 0,
      },
    });
    expect(args).not.toContain('-re');
    expect(args).toContain('500000');
    expect(args).toContain('524288');
    const vfIdx = args.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    expect(args[vfIdx + 1]).toContain("scale='min(1280,iw)':-2");
  });

  it('prioritizes healthy live tracks and switches to an alternate provider group on failover', () => {
    const tracks: StreamTrack[] = [
      {
        id: 't0',
        label: 'DAZN LaLiga Belix 1',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/belix/stream/743023.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'down', latencyMs: 12000 },
      },
      {
        id: 't1',
        label: 'DAZN LaLiga Belix 2',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/belix/stream/743024.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'unknown' },
      },
      {
        id: 't2',
        label: 'DAZN LaLiga Octopus',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/octopus-tv/742789.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'up', latencyMs: 420 },
      },
      {
        id: 't3',
        label: 'DAZN LaLiga Ultra VIP',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: '/api/providers/live/ultra-vip/743023.m3u8',
        resolverType: 'tdt_hls',
        health: { status: 'down', latencyMs: 9000 },
      },
    ];

    const failedUrls = new Set<string>(['/api/belix/stream/743023.m3u8']);
    const failedGroups = new Set<string>([extractLiveProviderGroup('/api/belix/stream/743023.m3u8')]);
    const picked = pickBestCleanSatelliteTrackIndex(tracks, 0, failedUrls, failedGroups);
    expect(picked).toBe(2);
  });

  it('routes plain HTTP and raw IPv4 IPTV origins through direct IPv4 sockets while keeping strict TLS APIs separate', () => {
    expect(shouldUseDirectIpv4Http('90.163.85.113', 'http:')).toBe(true);
    expect(shouldUseDirectIpv4Http('185.217.39.251', 'https:')).toBe(true);
    expect(shouldUseDirectIpv4Http('1.sharkpro.ink', 'http:')).toBe(true);
    expect(shouldUseDirectIpv4Http('octopustv.xyz', 'http:')).toBe(true);
    expect(shouldUseDirectIpv4Http('api.themoviedb.org', 'https:')).toBe(false);
    expect(shouldUseDirectIpv4Http('oauth2.googleapis.com', 'https:')).toBe(false);
  });

  it('sanitizes cross-origin redirect headers to prevent edge WAF 403 blocks on raw-IP IPTV nodes', () => {
    const initialHeaders: Record<string, string> = {
      'User-Agent': 'IPTVSmartersPlayer',
      Host: '1.sharkpro.ink',
      Origin: 'http://1.sharkpro.ink',
      Referer: 'http://1.sharkpro.ink/',
      Authorization: 'Bearer test-token',
      Cookie: 'session=abc',
      Accept: '*/*',
    };

    const crossToRawIp = sanitizeRedirectHeaders(
      initialHeaders,
      new URL('http://1.sharkpro.ink/live/u/p/743023.m3u8'),
      new URL('http://185.217.39.251:8080/hls/token123/743023_1.ts'),
    );
    expect(crossToRawIp.Host).toBeUndefined();
    expect(crossToRawIp.Origin).toBeUndefined();
    expect(crossToRawIp.Authorization).toBeUndefined();
    expect(crossToRawIp.Cookie).toBeUndefined();
    expect(crossToRawIp.Referer).toBeUndefined();
    expect(crossToRawIp['User-Agent']).toBe('IPTVSmartersPlayer');

    const sameOrigin = sanitizeRedirectHeaders(
      initialHeaders,
      new URL('https://directo.atresplayer.com/master.m3u8'),
      new URL('https://directo.atresplayer.com/1080p/index.m3u8'),
    );
    expect(sameOrigin.Referer).toBe('http://1.sharkpro.ink/');
    expect(sameOrigin.Origin).toBe('http://1.sharkpro.ink');
  });

  it('enforces SSRF protection on 302 redirect hops in streamingFetch and sanitizes cross-domain redirects', async () => {
    const httpMod = await import('node:http');
    const portalServer = httpMod.createServer((_req, res) => {
      res.writeHead(302, {
        Location: 'http://127.0.0.1:65530/hls/token99/743023.m3u8',
      });
      res.end();
    });
    await new Promise<void>((resolve) => portalServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = portalServer.address();
    const portalPort = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      await expect(
        streamingFetch(`http://127.0.0.1:${portalPort}/live/user/pass/743023.m3u8`, {
          headers: { 'User-Agent': 'IPTVSmartersPlayer' },
          timeoutMs: 1500,
        }),
      ).rejects.toThrow(/Forbidden private or local host/);
    } finally {
      await new Promise<void>((resolve) => portalServer.close(() => resolve()));
    }

    const crossDomain = sanitizeRedirectHeaders(
      {
        'User-Agent': 'IPTVSmartersPlayer',
        Host: 'portal.vod4k.cc',
        Origin: 'http://portal.vod4k.cc',
        Referer: 'http://portal.vod4k.cc/',
        Authorization: 'Bearer secret',
        Cookie: 'sid=123',
      },
      new URL('http://portal.vod4k.cc/live/u/p/743023.m3u8'),
      new URL('http://edge2.octopustv.xyz:8080/hls/token99/743023.m3u8'),
    );
    expect(crossDomain.Host).toBeUndefined();
    expect(crossDomain.Origin).toBeUndefined();
    expect(crossDomain.Authorization).toBeUndefined();
    expect(crossDomain.Cookie).toBeUndefined();
    expect(crossDomain.Referer).toBe('http://portal.vod4k.cc/');
  });

  it('covers every Drizzle schema table in POSTGRES_MIGRATIONS and detects 42P01 undefined-table errors', () => {
    const combinedSql = POSTGRES_MIGRATIONS.map((m) => m.sql).join('\n');
    const requiredTables = [
      'app_users',
      'user_sync_state',
      'cine_studio_projects',
      'app_kv_state',
      'server_metrics_samples',
      'stream_interruptions',
      'xtream_providers',
      'xtream_catalog_cache',
      'qoe_metrics',
      'channel_health_snapshots',
      'catalog_index_entries',
      'admin_audit_events',
    ];
    for (const table of requiredTables) {
      expect(combinedSql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }

    expect(isUndefinedTableError({ code: '42P01', message: 'relation "qoe_metrics" does not exist' })).toBe(true);
    expect(isUndefinedTableError({ cause: { code: '42P01' }, message: 'Failed query' })).toBe(true);
    expect(isUndefinedTableError({ message: 'relation "admin_audit_events" does not exist' })).toBe(true);
    expect(isUndefinedTableError({ code: '57P01', message: 'terminating connection' })).toBe(false);
  });
});




