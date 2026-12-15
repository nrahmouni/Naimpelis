import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as acorn from 'acorn';
import { POSTGRES_MIGRATIONS } from '../server/db/postgresClient.ts';
import {
  buildCanonicalSlug,
  buildDedupeHash,
  isDial54ProtectedChannel,
  isDial54ProtectedSource,
  normalizeTextForDedupe,
} from '../server/db/masterCatalogRepository.ts';
import {
  computeDynamicStreamTtlSec,
  getOrRevalidateV1,
  invalidateRedisCatalogDomain,
  REDIS_V1_KEYS,
  REDIS_V1_TTL_SECONDS,
} from '../server/services/redisCatalogCache.ts';
import {
  computeDeviceCompatibilityMap,
  computeSignalScore,
  normalizeSignalDeviceProfile,
  selectBestSignalWithBackups,
} from '../server/services/signalScoringEngine.ts';
import {
  cleanTitleDeterministic,
  matchSportsEventToChannels,
  normalizeCompetitionDeterministic,
} from '../server/services/catalogMetadataEnricher.ts';
import {
  MOVISTAR_LALIGA_CHANNEL_ID,
  MOVISTAR_LALIGA_DIAL,
  MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
} from '../server/services/streamWarmupService.ts';

describe('Master Catalog PostgreSQL Migrations & Normalization', () => {
  it('defines idempotent migration 010 with all required master tables and composite indexes', () => {
    const mig = POSTGRES_MIGRATIONS.find((m) => m.id === '010_master_catalog_and_intelligence');
    expect(mig).toBeDefined();
    const sql = mig!.sql;
    for (const table of [
      'movies',
      'series',
      'seasons',
      'episodes',
      'channels',
      'stream_sources',
      'stream_health',
      'providers',
      'sports_events',
      'event_channels',
      'epg_programs',
      'playback_history',
      'user_favorites',
      'playback_metrics',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(sql).toContain('idx_epg_programs_channel_window');
    expect(sql).toContain('uq_stream_sources_entity_hash');
  });

  it('normalizes noisy VOD titles consistently for deduplication', () => {
    const a = normalizeTextForDedupe('Dune: Parte Dos [1080p Castellano HDRip] (2024)');
    const b = normalizeTextForDedupe('Dune Parte Dos 4K UHD Dual 2024');
    expect(a).toBe('dune parte dos');
    expect(b).toBe('dune parte dos 2024');
    expect(cleanTitleDeterministic('Interstellar.1080p.Castellano.x264.(2014)').title).toBe('Interstellar');
    expect(buildCanonicalSlug('El Padrino', 1972)).toBe('el-padrino-1972');
    expect(buildDedupeHash(['El Padrino', 1972])).toHaveLength(20);
  });

  it('strictly protects Movistar LaLiga TV / DIAL 54 as Priority #1', () => {
    expect(isDial54ProtectedChannel(MOVISTAR_LALIGA_CHANNEL_ID, 54)).toBe(true);
    expect(isDial54ProtectedChannel('other', MOVISTAR_LALIGA_DIAL)).toBe(true);
    expect(
      isDial54ProtectedSource(MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_PRIMARY_TRACK_URL, 'mlaliga-vod4k')
    ).toBe(true);
    expect(isDial54ProtectedChannel('tdt-la1', 1)).toBe(false);
  });
});

describe('Redis v1 Speed Cache (riffantv:v1:...) & Dynamic Stream TTLs', () => {
  it('uses exact riffantv:v1:* namespace keys and required TTLs', () => {
    expect(REDIS_V1_KEYS.home('u1')).toBe('riffantv:v1:home:u1');
    expect(REDIS_V1_KEYS.moviesCatalog('popular')).toBe('riffantv:v1:catalog:movies:popular');
    expect(REDIS_V1_KEYS.seriesCatalog('top')).toBe('riffantv:v1:catalog:series:top');
    expect(REDIS_V1_KEYS.channelsOrdered('tv-es5')).toBe('riffantv:v1:channels:ordered:tv-es5');
    expect(REDIS_V1_KEYS.sportsSignals('web')).toBe('riffantv:v1:sports:signals:web');
    expect(REDIS_V1_KEYS.providersStatus()).toBe('riffantv:v1:providers:status');
    expect(REDIS_V1_KEYS.sportsLive('today')).toBe('riffantv:v1:sports:live:today');
    expect(REDIS_V1_KEYS.epgActive('all')).toBe('riffantv:v1:epg:active:all');

    expect(REDIS_V1_TTL_SECONDS.homePersonalized).toBe(300);
    expect(REDIS_V1_TTL_SECONDS.moviesCatalog).toBe(1800);
    expect(REDIS_V1_TTL_SECONDS.seriesAndEpisodes).toBe(1800);
    expect(REDIS_V1_TTL_SECONDS.channelsOrdered).toBe(120);
    expect(REDIS_V1_TTL_SECONDS.sportsSignals).toBe(15);
    expect(REDIS_V1_TTL_SECONDS.providersStatus).toBe(30);
    expect(REDIS_V1_TTL_SECONDS.sportsLiveMatches).toBe(15);
    expect(REDIS_V1_TTL_SECONDS.epgActive).toBe(600);
  });

  it('calculates dynamic TTL respecting token expiry with safety margin', () => {
    const expSec = Math.floor(Date.now() / 1000) + 90;
    const ttl = computeDynamicStreamTtlSec({
      sourceUrl: `https://cdn.example.com/live/master.m3u8?expires=${expSec}`,
      safetyMarginSec: 10,
    });
    expect(ttl).toBeGreaterThanOrEqual(75);
    expect(ttl).toBeLessThanOrEqual(82);

    // Near-expired token clamps cleanly to minTtlSec
    const expiredTtl = computeDynamicStreamTtlSec({
      sourceUrl: `https://cdn.example.com/live/master.m3u8?expires=${Math.floor(Date.now() / 1000) + 3}`,
      safetyMarginSec: 10,
      minTtlSec: 5,
    });
    expect(expiredTtl).toBe(5);
  });

  it('serves SWR cache hits fast (<20ms) and supports selective domain invalidation', async () => {
    let calls = 0;
    const key = REDIS_V1_KEYS.moviesCatalog('vitest-swr');
    const first = await getOrRevalidateV1({
      key,
      ttlSeconds: 60,
      fetcher: async () => {
        calls += 1;
        return { items: ['A', 'B'] };
      },
    });
    expect(first.cacheStatus).toBe('miss');
    expect(calls).toBe(1);

    const second = await getOrRevalidateV1({
      key,
      ttlSeconds: 60,
      fetcher: async () => {
        calls += 1;
        return { items: ['C'] };
      },
    });
    expect(second.cacheStatus).toBe('hit-fresh');
    expect(second.latencyMs).toBeLessThan(20);
    expect(second.data.items).toEqual(['A', 'B']);
    expect(calls).toBe(1);

    await invalidateRedisCatalogDomain('movies');
    const third = await getOrRevalidateV1({
      key,
      ttlSeconds: 60,
      fetcher: async () => {
        calls += 1;
        return { items: ['D'] };
      },
    });
    expect(third.cacheStatus).toBe('miss');
    expect(third.data.items).toEqual(['D']);
  });
});

describe('Intelligent Signal Scoring Engine (< 50 ms) & Device Compatibility', () => {
  it('scores H.264/AAC HLS higher than HEVC/AC3 on tv-es5/tizen/lg and keeps DIAL 54 locked at 100', () => {
    const h264Tv = computeSignalScore({
      sourceId: 's1',
      channelId: 'tdt-la1',
      label: 'La 1 FHD H264',
      sourceUrl: '/api/providers/live/vod-4k/397609.m3u8',
      protocol: 'hls',
      quality: '1080p',
      videoCodec: 'h264',
      audioCodec: 'aac',
      status: 'up',
      ttffMs: 320,
      device: 'tizen',
    });
    const hevcAc3Tv = computeSignalScore({
      sourceId: 's2',
      channelId: 'tdt-la1',
      label: 'La 1 4K HEVC AC3',
      sourceUrl: '/api/providers/live/vod-4k/423829.m3u8',
      protocol: 'hls',
      quality: '4K HEVC',
      videoCodec: 'hevc',
      audioCodec: 'eac3',
      status: 'up',
      ttffMs: 320,
      device: 'tizen',
    });
    expect(h264Tv.compatible).toBe(true);
    expect(hevcAc3Tv.compatible).toBe(false);
    expect(h264Tv.score).toBeGreaterThan(hevcAc3Tv.score + 20);

    const dial54 = computeSignalScore({
      sourceId: 'mlaliga-vod4k',
      channelId: MOVISTAR_LALIGA_CHANNEL_ID,
      label: 'Señal 2 M+ LaLiga FHD · VOD 4K',
      sourceUrl: MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
      protocol: 'hls',
      quality: '1080p FHD',
      status: 'up',
      ttffMs: 400,
      device: 'tv-es5',
    });
    expect(dial54.priorityLocked).toBe(true);
    expect(dial54.score).toBe(100);

    const compat = computeDeviceCompatibilityMap({ protocol: 'hls', videoCodec: 'hevc', audioCodec: 'aac' });
    expect(compat.apk).toBe(true);
    expect(compat.tizen).toBe(false);
    expect(normalizeSignalDeviceProfile('', 'Mozilla/5.0 (SMART-TV; Tizen 6.0)')).toBe('tizen');
  });

  it('selects best signal + backup queue in < 50 ms with DIAL 54 pinned first', async () => {
    const sel = await selectBestSignalWithBackups(MOVISTAR_LALIGA_CHANNEL_ID, 'web');
    expect(sel.best).not.toBeNull();
    expect(sel.priorityLocked).toBe(true);
    expect(sel.best?.sourceUrl).toContain('/api/providers/live/vod-4k/397519');
    expect(sel.selectionLatencyMs).toBeLessThan(50);
  });
});

describe('Deterministic Catalog Metadata Enricher & Smart TV ES5 Guard', () => {
  it('normalizes competitions and pairs LaLiga matches to DIAL 54 #1', async () => {
    const comp = await normalizeCompetitionDeterministic('Spain Primera Division LaLiga', 'football');
    expect(comp.canonicalCompetition).toBe('LaLiga EA Sports');

    const recs = await matchSportsEventToChannels({
      title: 'Real Madrid vs FC Barcelona',
      competition: 'LaLiga EA Sports',
      homeTeam: 'Real Madrid',
      awayTeam: 'FC Barcelona',
      availableChannels: [
        { id: 'mplus-laliga', name: 'Movistar LaLiga TV', dial: 54 },
        { id: 'dazn-laliga', name: 'DAZN LaLiga', dial: 55 },
        { id: 'mplus-champions', name: 'M+ Liga de Campeones', dial: 60 },
      ],
    });
    expect(recs[0]?.channelId).toBe(MOVISTAR_LALIGA_CHANNEL_ID);
    expect(recs[0]?.priorityRank).toBe(1);
  });

  it('defines compat migration 013 for schema_migrations and playback_metrics sample_id index', () => {
    const mig = POSTGRES_MIGRATIONS.find((m) => m.id === '013_compat_schema_migrations_and_metrics_indexes');
    expect(mig).toBeDefined();
    expect(mig?.sql).toContain('CREATE TABLE IF NOT EXISTS schema_migrations');
    expect(mig?.sql).toContain('idx_playback_metrics_sample_id');
  });

  it('verifies all public/tv/*.js files remain strict ES5 syntax', () => {
    const tvDir = path.resolve(process.cwd(), 'public/tv');
    const jsFiles = fs.readdirSync(tvDir).filter((f) => f.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(0);
    for (const file of jsFiles) {
      const src = fs.readFileSync(path.join(tvDir, file), 'utf8');
      expect(() => acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' })).not.toThrow();
    }
  });
});
