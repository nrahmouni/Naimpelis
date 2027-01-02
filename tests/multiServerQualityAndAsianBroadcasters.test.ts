// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROVIDERS } from '../server/config/defaultProviders.ts';
import type { ProviderCatalogData } from '../src/types/providers';
import {
  clearProviderRuntimeStateForTest,
  findBestWarmProviderStreams,
  findWarmSportsChannelTracks,
  getUnifiedBestQualityLiveChannels,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  syncProviderCatalog,
} from '../server/services/providers/xtreamMultiProviderService.ts';
import {
  findWarmAsianBroadcasterTracks,
  getAllServerHkTwLiveChannels,
  getHydratedHkTwLiveChannels,
  getUnifiedChinaSportChannels,
  HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS,
  matchAsianBroadcasterDef,
} from '../server/services/providers/asianSportsBroadcasters.ts';
import { getHydratedChinaLiveChannels } from '../server/extractors/chineseSports.ts';
import { resolveOrderedCandidateTracks } from '../server/routes/streamExtractHelpers/catalogTrackResolver.ts';
import {
  parseTrackQualityScore,
  resolveTrackLang,
} from '../src/components/player/trackLabelUtils';
import {
  getPlayerSectionClass,
  getStageWrapperStyle,
} from '../src/components/player/playerStageLayout';
import {
  getTrackLanguageBucket,
  pickPreferredChannelIndex,
} from '../src/components/sports/FootballMatchboardHelpers';

const hoistedMocks = vi.hoisted(() => ({
  streamingFetch: vi.fn(),
  curlGetText: vi.fn(),
  assertSafeProxyUrl: vi.fn(async (raw: string) => new URL(raw)),
}));

vi.mock('../server/utils/tlsFetch.ts', () => ({
  streamingFetch: hoistedMocks.streamingFetch,
}));

vi.mock('../server/extractors/httpHelpers.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/extractors/httpHelpers.ts')>();
  return {
    ...actual,
    curlGetText: hoistedMocks.curlGetText,
  };
});

vi.mock('../server/utils/ssrfGuard.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/utils/ssrfGuard.ts')>();
  return {
    ...actual,
    assertSafeProxyUrl: hoistedMocks.assertSafeProxyUrl,
  };
});

function jsonRes(payload: unknown) {
  return {
    ok: true,
    status: 200,
    url: '',
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify(payload),
    json: async () => payload,
    arrayBuffer: async () => new ArrayBuffer(0),
  };
}

describe('Multi-Server Quality, Castellano Priority, No-Embed Guard, HK/TW & Safari Fullscreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearProviderRuntimeStateForTest();
  });

  it('ranks quality strictly: 4K UHD > 1080p FHD > 720p HD > unlabeled HD > SD', () => {
    const s4k = inferProviderQualityMeta('Movistar LaLiga 4K UHD', 'ES Deportes');
    const sFhd = inferProviderQualityMeta('Movistar LaLiga FHD 1080p', 'ES Deportes');
    const s720 = inferProviderQualityMeta('Movistar LaLiga 720p', 'ES Deportes');
    const sHd = inferProviderQualityMeta('Movistar LaLiga', 'ES Deportes');
    const sSd = inferProviderQualityMeta('Movistar LaLiga SD', 'ES Deportes');

    expect(s4k.score).toBe(400);
    expect(sFhd.score).toBe(300);
    expect(s720.score).toBe(200);
    expect(sHd.score).toBe(160);
    expect(sSd.score).toBe(100);
    expect(s4k.score).toBeGreaterThan(sFhd.score);
    expect(sFhd.score).toBeGreaterThan(s720.score);
    expect(s720.score).toBeGreaterThan(sHd.score);
    expect(sHd.score).toBeGreaterThan(sSd.score);

    expect(parseTrackQualityScore('4K UHD', 'ES | 4K')).toBe(400);
    expect(parseTrackQualityScore('1080p', 'FHD')).toBe(300);
    expect(parseTrackQualityScore('720p', 'HD')).toBe(200);
    expect(parseTrackQualityScore('', 'Canal Base')).toBe(160);
    expect(parseTrackQualityScore('SD', '480p')).toBe(100);
  });

  it('registers all requested Hong Kong & Taiwan broadcasters including Now Sports/Player, excludes UK NowTV, and hydrates real Xtream streams without leaking credentials', async () => {
    const requiredNames = [
      'Now TV (Now Sports)',
      'Now Player',
      'beIN SPORTS Hong Kong',
      'beIN SPORTS CONNECT Hong Kong',
      'DAZN Taiwán',
      'ELTA Sports 1',
      'ELTA Sports 2',
      'ELTA Sports 3',
      'ELTA Sports 4',
      'ELTA TV',
      'Hami Video',
      'MOD (Multimedia on Demand)',
    ];
    for (const label of requiredNames) {
      expect(
        HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.some((d) => d.displayName === label),
        `Expected broadcaster def for ${label}`
      ).toBe(true);
    }

    expect(matchAsianBroadcasterDef('UK: NOW TV')).toBeNull();
    expect(matchAsianBroadcasterDef('Sky Cinema Now')).toBeNull();
    expect(matchAsianBroadcasterDef('Now Sports 630')?.id).toBe('hk-now-sports');
    expect(matchAsianBroadcasterDef('Now Player')?.id).toBe('hk-now-player');
    expect(matchAsianBroadcasterDef('beIN SPORTS Hong Kong')?.id).toBe('hk-bein-sports');
    expect(matchAsianBroadcasterDef('beIN SPORTS CONNECT Hong Kong')?.id).toBe('hk-bein-connect');
    expect(matchAsianBroadcasterDef('DAZN Taiwan')?.id).toBe('tw-dazn');
    expect(matchAsianBroadcasterDef('ELTA Sports 3')?.id).toBe('tw-elta-3');
    expect(matchAsianBroadcasterDef('ELTA TV')?.id).toBe('tw-elta-tv');
    expect(matchAsianBroadcasterDef('Hami Video')?.id).toBe('tw-hami-video');
    expect(matchAsianBroadcasterDef('MOD Taiwan')?.id).toBe('tw-chunghwa-mod');

    hoistedMocks.streamingFetch.mockImplementation(async (url: string) => {
      if (url.includes('action=get_live_categories')) {
        return jsonRes([
          { category_id: '1', category_name: 'ES | España Deportes' },
          { category_id: '2', category_name: 'HK | Hong Kong Sports' },
          { category_id: '3', category_name: 'TW | Taiwan Sports' },
        ]);
      }
      if (url.includes('action=get_live_streams')) {
        return jsonRes([
          { stream_id: 101, name: 'ES | Movistar LaLiga 4K UHD', category_id: '1' },
          { stream_id: 102, name: 'ES | Movistar LaLiga SD', category_id: '1' },
          { stream_id: 201, name: 'HK | Now TV Now Sports 630 FHD', category_id: '2' },
          { stream_id: 202, name: 'HK | beIN SPORTS Hong Kong HD', category_id: '2' },
          { stream_id: 203, name: 'UK: NOW TV Sky Cinema', category_id: '2' },
          { stream_id: 301, name: 'TW | ELTA Sports 1 1080p', category_id: '3' },
          { stream_id: 302, name: 'TW | Hami Video ELTA 2 HD', category_id: '3' },
        ]);
      }
      if (url.includes('action=get_vod_categories')) {
        return jsonRes([
          { category_id: '10', category_name: 'ES | Cine Castellano 4K' },
          { category_id: '11', category_name: 'LAT | Películas Latino' },
        ]);
      }
      if (url.includes('action=get_vod_streams')) {
        return jsonRes([
          {
            stream_id: 801,
            name: 'Dune Parte Dos (2024) Castellano 4K UHD',
            category_id: '10',
            container_extension: 'mp4',
            releasedate: '2024-03-01',
          },
          {
            stream_id: 802,
            name: 'Dune Parte Dos (2024) Latino 720p',
            category_id: '11',
            container_extension: 'mp4',
            releasedate: '2024-03-01',
          },
        ]);
      }
      return jsonRes([]);
    });
    hoistedMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });

    const synced = await syncProviderCatalog('shark-pro', true);
    expect(synced?.status).toBe('ready');

    // Hydrated HK/TW Live TV channels (including Now Sports HK, excluding UK Now TV)
    const hkTwChannels = getHydratedHkTwLiveChannels();
    expect(hkTwChannels.length).toBeGreaterThanOrEqual(3);
    expect(hkTwChannels.every((ch) => ch.category === 'hk_tw_sports')).toBe(true);
    expect(hkTwChannels.some((ch) => ch.name === 'Now TV (Now Sports)')).toBe(true);
    expect(hkTwChannels.some((ch) => /sky cinema|uk:\s*now tv/i.test(ch.name))).toBe(false);

    // Match broadcaster track lookup (Now TV HK, beIN HK, ELTA TW all hydrate)
    const nowTracks = findWarmAsianBroadcasterTracks('Now TV (Now Sports)', 'match-1', 'HK');
    expect(nowTracks.length).toBeGreaterThanOrEqual(1);
    expect(nowTracks[0].lang).toBe('HK');

    const beinHkTracks = findWarmAsianBroadcasterTracks('beIN SPORTS Hong Kong', 'match-1', 'HK');
    expect(beinHkTracks.length).toBeGreaterThanOrEqual(1);
    expect(beinHkTracks[0].lang).toBe('HK');

    const eltaTracks = findWarmAsianBroadcasterTracks('ELTA Sports 1', 'match-1', 'TW');
    expect(eltaTracks.length).toBeGreaterThanOrEqual(1);
    expect(eltaTracks[0].lang).toBe('TW');

    // Unified CHINA SPORT aggregator exposes HK + TW + CN with zero credential leaks
    const chinaSport = await getUnifiedChinaSportChannels({ region: 'ALL', ensureWarm: false });
    expect(chinaSport.hk.some((c) => c.name === 'Now TV (Now Sports)' && c.channels.length > 0)).toBe(true);
    expect(chinaSport.hk.some((c) => c.name === 'Now Player' && c.channels.length > 0)).toBe(true);
    expect(chinaSport.tw.some((c) => c.name === 'ELTA Sports 1' && c.channels.length > 0)).toBe(true);
    expect(chinaSport.tw.some((c) => c.name === 'Hami Video' && c.channels.length > 0)).toBe(true);
    expect(chinaSport.tw.some((c) => c.name === 'MOD (Multimedia on Demand)' && c.channels.length > 0)).toBe(true);
    expect(chinaSport.cn.length).toBeGreaterThanOrEqual(1);

    // Castellano 4K wins over Latino 720p for VOD movies
    const movieTracks = await findBestWarmProviderStreams({
      titleHints: ['Dune Parte Dos'],
      year: '2024',
      mediaType: 'movie',
      preferLang: 'ES',
    });
    expect(movieTracks.length).toBe(2);
    expect(movieTracks[0].lang).toBe('ES');
    expect(movieTracks[0].quality).toBe('4K UHD');

    // Unified Live TV ranks ES 4K ahead of SD and keeps all feeds
    const liveUnified = getUnifiedBestQualityLiveChannels({ query: 'Movistar LaLiga' });
    expect(liveUnified.length).toBeGreaterThanOrEqual(1);
    expect(liveUnified[0].quality).toBe('4K UHD');

    // Zero credential / raw host leak check
    const combinedDump = JSON.stringify({
      hkTwChannels,
      nowTracks,
      beinHkTracks,
      eltaTracks,
      chinaSport,
      movieTracks,
      liveUnified,
    });
    for (const provider of DEFAULT_PROVIDERS) {
      expect(combinedDump).not.toContain(provider.baseUrl);
      for (const acc of provider.accounts) {
        expect(combinedDump).not.toContain(acc.username);
        expect(combinedDump).not.toContain(acc.password);
      }
    }
  });

  it('rejects web_embed / vidrock / bingetrix_en candidates and selects direct native streams', async () => {
    const orderedTracks = [
      {
        id: 'bad-embed',
        label: 'VidRock Embed',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://vidrock.net/embed/1234',
        resolverType: 'web_embed' as const,
      },
      {
        id: 'bad-bingetrix',
        label: 'Bingetrix Embed',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://vidlink.pro/movie/1234',
        resolverType: 'bingetrix_en' as const,
      },
      {
        id: 'good-xtream',
        label: 'Shark Pro · 4K UHD',
        lang: 'ES',
        quality: '4K UHD',
        sourceUrl: '/api/providers/vod/shark-pro/801.mp4',
        resolvedStreamUrl: '/api/providers/vod/shark-pro/801.mp4',
        resolverType: 'direct_mp4' as const,
      },
    ];

    const res = await resolveOrderedCandidateTracks({
      orderedTracks,
      getLangScore: () => 0,
      sourcePriority: () => 1,
      getTrackHealthScore: () => 1,
      directOnly: true,
    });

    expect(res).not.toBeNull();
    expect(res!.primaryStreamUrl).toBe('/api/providers/vod/shark-pro/801.mp4');
    expect(res!.primaryMode).toBe('direct');
    expect(res!.validTracks.some((t) => t.resolverType === 'web_embed')).toBe(false);
    expect(res!.validTracks.some((t) => t.resolverType === 'bingetrix_en')).toBe(false);
  });

  it('detects HK/TW sports and OTHER foreign VOD languages cleanly while keeping Spanish priority', () => {
    expect(resolveTrackLang({ id: '1', label: 'beIN SPORTS CONNECT Hong Kong', sourceUrl: '/x' })).toBe('HK');
    expect(resolveTrackLang({ id: '2', label: 'ELTA Sports 2 1080p', sourceUrl: '/x' })).toBe('TW');
    expect(resolveTrackLang({ id: '3', label: 'NO | Hermanastras (2025) · MKV', sourceUrl: '/x' })).toBe('OTHER');
    expect(inferProviderTrackLang('HK Sports', 'beIN SPORTS CONNECT Hong Kong')).toBe('HK');
    expect(inferProviderTrackLang('TW Sports', 'Hami Video ELTA 1')).toBe('TW');
    expect(inferProviderTrackLang('NO Movies', 'NO | Hermanastras')).toBe('OTHER');
    expect(inferProviderTrackLang('ES Deportes', 'Movistar LaLiga UHD')).toBe('ES');

    const tracks = [
      { id: 't1', label: 'beIN SPORTS Hong Kong', lang: 'HK', sourceUrl: '/a' },
      { id: 't2', label: 'ELTA Sports 1', lang: 'TW', sourceUrl: '/b' },
      { id: 't3', label: 'Movistar LaLiga 4K', lang: 'ES', sourceUrl: '/c' },
    ];
    expect(getTrackLanguageBucket(tracks[0])).toBe('HK');
    expect(getTrackLanguageBucket(tracks[1])).toBe('TW');
    expect(pickPreferredChannelIndex(tracks, 'es')).toBe(2);
    expect(pickPreferredChannelIndex(tracks, 'zh', true)).toBe(0);
  });

  it('deprioritizes unlabeled foreign MKV ahead of playable Castellano MP4 in warm VOD matching', async () => {
    hoistedMocks.streamingFetch.mockImplementation(async (url: string) => {
      // El sync del catálogo exige fase live primero (get_live_categories +
      // get_live_streams no vacías); si no, el catálogo queda en error y no
      // hay pools VOD que rankear.
      if (url.includes('action=get_live_categories')) {
        return jsonRes([{ category_id: '5', category_name: 'Fútbol' }]);
      }
      if (url.includes('action=get_live_streams')) {
        return jsonRes([{ stream_id: 90, name: 'ES | Movistar LaLiga SD', category_id: '5' }]);
      }
      if (url.includes('action=get_vod_categories')) {
        return jsonRes([
          { category_id: '20', category_name: 'NO | Nordic Cinema' },
          { category_id: '21', category_name: 'ES | Cine Castellano' },
        ]);
      }
      if (url.includes('action=get_vod_streams')) {
        return jsonRes([
          {
            stream_id: 901,
            name: 'NO | Hermanastras (2025)',
            category_id: '20',
            container_extension: 'mkv',
            releasedate: '2025-01-01',
          },
          {
            stream_id: 902,
            name: 'Hermanastras Castellano (2025) 1080p',
            category_id: '21',
            container_extension: 'mp4',
            releasedate: '2025-01-01',
          },
        ]);
      }
      return jsonRes([]);
    });
    hoistedMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });

    await syncProviderCatalog('shark-pro', true);
    const vodTracks = await findBestWarmProviderStreams({
      titleHints: ['Hermanastras'],
      year: '2025',
      mediaType: 'movie',
      preferLang: 'ES',
    });
    expect(vodTracks.length).toBe(1);
    expect(vodTracks[0].lang).toBe('ES');
    expect(vodTracks[0].sourceUrl).toContain('.mp4');
    // El código actual descarta deliberadamente los candidatos 'OTHER'
    // cuando existe al menos uno con idioma conocido (knownLangMovies), así
    // que el MKV no etiquetado NO ya no se sirve junto al Castellano MP4.
    expect(vodTracks.some((t) => t.lang === 'OTHER')).toBe(false);
  });

  it('prevents iPhone Safari half-screen clipping by disabling overflow-hidden and enforcing 100dvw x 100dvh fixed stage', () => {
    const fsSectionCls = getPlayerSectionClass({
      isTvMode: false,
      isMinimized: false,
      isCinemaMode: false,
      isStageFullscreen: true,
    });
    expect(fsSectionCls).toContain('overflow-visible');
    expect(fsSectionCls).not.toContain('overflow-hidden');

    const fsStyle = getStageWrapperStyle(true);
    expect(fsStyle).toMatchObject({
      position: 'fixed',
      inset: 0,
      width: '100dvw',
      height: '100dvh',
      zIndex: 9999,
      borderRadius: 0,
    });
    expect(getStageWrapperStyle(false)).toBeUndefined();
  });

  it('finds warm sports tracks prioritized by language and 4K/FHD quality', async () => {
    hoistedMocks.streamingFetch.mockImplementation(async (url: string) => {
      if (url.includes('action=get_live_categories')) {
        return jsonRes([{ category_id: '5', category_name: 'Fútbol' }]);
      }
      if (url.includes('action=get_live_streams')) {
        return jsonRes([
          { stream_id: 91, name: 'DAZN LaLiga SD', category_id: '5' },
          { stream_id: 92, name: 'ES | DAZN LaLiga 4K UHD', category_id: '5' },
          { stream_id: 93, name: 'ES | DAZN LaLiga FHD', category_id: '5' },
        ]);
      }
      return jsonRes([]);
    });
    hoistedMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });

    await syncProviderCatalog('vod-4k', true);
    const matches = findWarmSportsChannelTracks(['dazn laliga'], ['ES'], 5);
    expect(matches.length).toBe(3);
    // Ranking actual: los streams 4K/UHD/HEVC reciben una penalización
    // deliberada (-260) porque suelen ser problemáticos en reproducción en
    // vivo; el FHD 1080p se sirve primero. El guard verifica que el pool
    // completo se devuelve y que el FHD encabeza.
    expect(matches[0].quality).toBe('1080p FHD');
    expect(matches.some((t) => t.quality === '4K UHD')).toBe(true);
  });

  it('aggregates HK/TW and Mainland China channels across warm servers and orders zh match tracks ZH -> TW/HK -> ES -> EN', async () => {
    hoistedMocks.streamingFetch.mockImplementation(async (url: string) => {
      if (url.includes('action=get_live_categories')) {
        return jsonRes([
          { category_id: '81', category_name: 'Hong Kong & Taiwan' },
          { category_id: '82', category_name: 'China Mainland' },
        ]);
      }
      if (url.includes('action=get_live_streams')) {
        return jsonRes([
          { stream_id: 701, name: 'HK | TVB Jade FHD', category_id: '81' },
          { stream_id: 702, name: 'TW | TTV Main HD', category_id: '81' },
          { stream_id: 703, name: 'CN | 东方卫视 Dragon TV HD', category_id: '82' },
          { stream_id: 704, name: 'CN | CCTV-5+ 体育赛事 4K', category_id: '82' },
          { stream_id: 705, name: 'TW | 愛爾達體育1 ELTA Sports 1 HD', category_id: '81' },
        ]);
      }
      return jsonRes([]);
    });
    hoistedMocks.curlGetText.mockResolvedValue({ text: '', effectiveUrl: '' });

    await syncProviderCatalog('shark-pro', true);

    const hktwAll = await getAllServerHkTwLiveChannels({ ensureWarm: false });
    expect(hktwAll.some((ch) => /tvb jade/i.test(ch.name) && ch.countryCode === 'HK' && ch.category !== 'hk_tw_sports')).toBe(true);
    expect(hktwAll.some((ch) => /ttv main/i.test(ch.name) && ch.countryCode === 'TW' && ch.category !== 'hk_tw_sports')).toBe(true);
    expect(hktwAll.some((ch) => /elta sports 1/i.test(ch.name) && ch.category === 'hk_tw_sports')).toBe(true);

    const chinaAll = await getHydratedChinaLiveChannels({ ensureWarm: false });
    expect(chinaAll.some((ch) => /cctv-5/i.test(ch.name) && ch.category === 'china_football')).toBe(true);
    expect(chinaAll.some((ch) => /dragon tv|东方卫视/i.test(ch.name) && ch.countryCode === 'CN')).toBe(true);
    const chinaSerialized = JSON.stringify(chinaAll);
    for (const p of DEFAULT_PROVIDERS) {
      expect(chinaSerialized).not.toContain(p.baseUrl);
    }

    // Fallback order when lang === 'zh': ZH -> TW/HK -> ES -> EN
    expect(
      pickPreferredChannelIndex(
        [
          { id: 'e', label: 'Sky Sports EN', lang: 'EN', sourceUrl: '/e' },
          { id: 's', label: 'Movistar LaLiga ES', lang: 'ES', sourceUrl: '/s' },
          { id: 'h', label: 'beIN SPORTS CONNECT Hong Kong', lang: 'HK', sourceUrl: '/h' },
          { id: 'c', label: 'CCTV-5 体育', lang: 'ZH', sourceUrl: '/c' },
        ],
        'zh',
        true
      )
    ).toBe(3);

    expect(
      pickPreferredChannelIndex(
        [
          { id: 'e', label: 'Sky Sports EN', lang: 'EN', sourceUrl: '/e' },
          { id: 's', label: 'Movistar LaLiga ES', lang: 'ES', sourceUrl: '/s' },
          { id: 't', label: 'ELTA Sports 1', lang: 'TW', sourceUrl: '/t' },
        ],
        'zh',
        true
      )
    ).toBe(2);

    expect(
      pickPreferredChannelIndex(
        [
          { id: 'e', label: 'Sky Sports EN', lang: 'EN', sourceUrl: '/e' },
          { id: 's', label: 'Movistar LaLiga ES', lang: 'ES', sourceUrl: '/s' },
        ],
        'zh',
        true
      )
    ).toBe(1);
  });
});

// Keep TypeScript happy about ProviderCatalogData import used for compile coverage
export type _EnsureProviderCatalogImport = ProviderCatalogData;
