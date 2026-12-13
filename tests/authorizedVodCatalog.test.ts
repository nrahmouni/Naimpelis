import { describe, expect, it } from 'vitest';
import { parseAuthorizedVodCatalog, mergeAuthorizedVodCatalog } from '../server/services/providers/authorizedVodCatalog';
const request={mediaType:'movie' as const,query:'',category:'trending',sort:'',page:1,language:'es-ES'};
const item={tmdbId:123,mediaType:'movie',title:'Example',year:'2025',rating:7.5,languages:['es-ES','es-419','ara','fra'],poster:'/poster.jpg',adult:false};
describe('configured VOD catalog',()=>{
  it('accepts only matching title types and pages and strips external playback URLs',()=>{
    const result=parseAuthorizedVodCatalog({mediaType:'movie',page:1,hasMore:true,items:[{...item,streamUrl:'https://example.com/media.m3u8'},item,{...item,tmdbId:124,mediaType:'tv'},{...item,tmdbId:125,adult:true}]},request);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].languages).toEqual(['ES','LAT','AR','FR']);
    expect(result.items[0].poster).toBe('https://image.tmdb.org/t/p/w500/poster.jpg');
    expect(result.items[0]).not.toHaveProperty('streamUrl');
    expect(result.hasMore).toBe(true);
    expect(parseAuthorizedVodCatalog({mediaType:'movie',page:2,items:[item]},request).items).toEqual([]);
  });
  it('merges by TMDB identity, preserving existing card data',()=>{
    const incoming=parseAuthorizedVodCatalog({mediaType:'movie',page:1,items:[item,{...item,tmdbId:999,title:'Second film'}]},request).items;
    const existing=[{tmdbId:123,id:'original',languages:['CAT'],directPlaybackUrl:'/api/example'}];
    const result=mergeAuthorizedVodCatalog(existing,incoming);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({id:'original',directPlaybackUrl:'/api/example',languages:['CAT','ES','LAT','AR','FR']});
    expect(existing[0].languages).toEqual(['CAT']);
  });
});
