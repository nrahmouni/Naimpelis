import {describe,it,expect} from 'vitest';
import {VOD_SERVER_SEARCH_TIMEOUT_MS,VOD_CLIENT_SEARCH_TIMEOUT_MS,isVodSearch} from '../shared/playbackRequestTiming';
import {readFileSync} from 'node:fs';
import {rememberSeriesSeason,readSeriesSeason} from '../src/utils/seriesSeasonCache';
import type {TvSeriesDetails} from '../src/types';
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
describe('mobile regressions',()=>{
  it('keeps client deadlines longer than the server deadline',()=>{
    expect(VOD_CLIENT_SEARCH_TIMEOUT_MS-VOD_SERVER_SEARCH_TIMEOUT_MS).toBeGreaterThanOrEqual(5000);
    expect(isVodSearch('tv','123','','','')).toBe(true);
    expect(isVodSearch('tv','123','','','sports_channel')).toBe(false);
  });
  it('uses a single key for the Drive menu item',()=>{
    expect(read('src/components/AvatarMenuSheet.tsx').match(/id: 'google-drive'/g)).toHaveLength(1);
  });
  it('reuses season details without mixing seasons or languages and expires old data',()=>{
    const details={tmdbId:12345,activeSeason:4,episodes:[{seasonNumber:4,episodeNumber:10}]} as TvSeriesDetails;
    rememberSeriesSeason(details,'es',1000);
    expect(readSeriesSeason(12345,4,'es',1001)).toBe(details);
    expect(readSeriesSeason(12345,3,'es',1001)).toBeNull();
    expect(readSeriesSeason(12345,4,'en',1001)).toBeNull();
    expect(readSeriesSeason(12345,4,'es',301000)).toBeNull();
  });
  it('reports an incomplete search separately from a missing title and shares the bounded request',()=>{
    const routes=read('server/routes/streamExtractRoutes.ts');
    expect(routes).toContain("code: 'SOURCE_UNCONFIRMED'");
    expect(routes).toContain("code:'SOURCE_SEARCH_TIMEOUT'");
    expect(routes).toMatch(/inFlightExtractMap\.set\(coalesceKey,\s*boundedExtraction\)/);
    expect(routes).not.toContain('No se encontró ninguna señal estable para reproducir dentro de la app.');
    expect(read('src/hooks/playback/useVodAndCatalaPlayback.ts')).toContain('timeoutMs: VOD_CLIENT_SEARCH_TIMEOUT_MS, retries: 1');
  });
});
