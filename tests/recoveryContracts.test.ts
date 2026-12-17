import { expect, it, vi } from 'vitest';
import { parseAppRoute, buildCanonicalRoute } from '../src/shared/dedicatedRoutes';
import { classifyCatalogAvailability } from '../src/shared/universalSearch';
import { fetchTvSeriesDetailsPayload } from '../server/routes/catalog/tvDetailsHandler';

const tmdb = vi.hoisted(() => vi.fn());
vi.mock('../server/services/tmdbService', () => ({ fetchTmdbJson: tmdb }));
vi.mock('../server/services/vodSourceMapService', () => ({ loadPersistedVodOptionTree: async () => null }));

it('keeps explicit live navigation independent of stale pairing parameters', () => {
  expect(buildCanonicalRoute({kind:'world',world:'tv'})).toBe('/television');
  for (const path of ['/television','/television/','/en/television']) {
    expect(parseAppRoute(path,'?tvpair=1')).toMatchObject({kind:'world',world:'tv'});
  }
  for (const path of ['/tv','/tv/','/receptor-tv','/tvlg','/lgtv']) {
    expect(parseAppRoute(path)).toMatchObject({kind:'system',systemType:'tv'});
  }
});

it('does not advertise metadata as a stream', () => {
  expect(classifyCatalogAvailability({tmdbId:123,catalogSources:['authorized-vod']}).availabilityStatus).toBe('resolvable');
});

it('retains metadata after season timeouts and retries without invented episodes', async () => {
  const request = () => fetchTvSeriesDetailsPayload({ cleanId:'777777', season:2, lang:'es' });
  let retry = false;
  tmdb.mockImplementation(async (path:string, {language}) => {
    if (!path.includes('/season/')) return {name:'Nocturno',seasons:[{season_number:2,episode_count:3}]};
    if (!retry || language !== 'en-US') throw Error('timeout');
    return {episodes:[{episode_number:2,name:'Fixture'}]};
  });
  expect(await request()).toMatchObject({title:'Nocturno',episodes:[],episodeLoadFailed:true});
  retry = true;
  expect(await request()).toMatchObject({activeSeason:2,episodes:[{episodeNumber:2,title:'Fixture'}]});
});

it('rejects provider IDs instead of concatenating their digits', async () => {
  expect(await fetchTvSeriesDetailsPayload({cleanId:'prov-tv-4k-123',season:1,lang:'es'})).toBeNull();
});

it('keeps distinct identities and merges provider references and languages', async () => {
  const { mergeAndRankUniversalItems } = await import('../src/shared/universalSearch');
  const item = {id:'a',tmdbId:123,mediaType:'tv' as const,title:'Nocturno',year:'2026',
    languages:['ES'],rating:'',overview:'',poster:'',backdrop:''};
  const items = mergeAndRankUniversalItems([
    {...item,gnulaUrl:'https://example.org/a'},
    {...item,id:'b',languages:['LAT'],seriesMetroUrl:'https://example.org/b'},
    {...item,id:'c',tmdbId:456},
  ], [], 'Nocturno');
  expect(items).toHaveLength(2);
  expect(items.find(i=>i.tmdbId===123)).toMatchObject({
    gnulaUrl:'https://example.org/a',seriesMetroUrl:'https://example.org/b',
    languages:expect.arrayContaining(['ES','LAT']),availabilityStatus:'resolvable',
  });
});

it('recovers only listed episodes when TMDB is unavailable', async () => {
  const {indexedCatalogCache} = await import('../server/services/catalogRefreshHelpers/catalogIndexAndScoring');
  const gnula = await import('../server/extractors/gnulaHelpers/gnulaMirrorsAndParser');
  const spy = vi.spyOn(gnula,'fetchGnulaPageMetadata').mockResolvedValue(
    {...gnula.parseGnulaHtmlMetadata(''),cleanTitle:'Nocturno',year:'2026',isTvShow:true,
     episodeUrls:{'1x3':'/nocturno-1x03/','1x1':'/nocturno-1x01/','2x2':'/nocturno-2x02/'}});
  tmdb.mockResolvedValue(null);
  indexedCatalogCache.set('tv:292741',{id:'demo',tmdbId:292741,title:'Nocturno',originalTitle:'Nocturno',
    year:'2026',mediaType:'tv',languages:[],sources:['gnula'],rating:'',poster:'',backdrop:'',
    overview:'',popularity:0,indexedAt:Date.now(),gnulaUrl:'https://ww3.gnulahd.nu/ver/nocturno/'});
  try {
    expect(await fetchTvSeriesDetailsPayload({cleanId:'292741',season:1,force:true})).toMatchObject({
      seasons:[{episodeCount:2},{episodeCount:1}],episodes:[{episodeNumber:1},{episodeNumber:3}],
    });
  } finally { spy.mockRestore(); indexedCatalogCache.delete('tv:292741'); }
});
