import { describe, expect, it } from 'vitest';
import { normalizeVodLanguage, parseAuthorizedVodFeed } from '../server/services/providers/authorizedVodFeed';
const now=1_800_000_000_000;
const hosts=new Set(['media.example.com']);
const episode={mediaType:'tv' as const,tmdbId:'123',season:2,episode:4};
const payload={...episode,expiresAt:now+600000,sources:[
  {url:'https://media.example.com/episode.m3u8',lang:'es-ES'},
  {url:'https://media.example.com/episode-fr.m3u8',lang:'fra'},
  {url:'https://media.example.com/episode-ar.mp4',lang:'ara'},
],subtitles:[{url:'https://media.example.com/fr.vtt',lang:'fr'}]};
describe('authorized cinema sources',()=>{
  it('keeps declared audio languages and subtitles',()=>{
    const result=parseAuthorizedVodFeed(payload,episode,hosts,now);
    expect(result.tracks.map(t=>t.lang)).toEqual(['ES','FR','AR']);
    expect(result.tracks.map(t=>t.resolverType)).toEqual(['direct_hls','direct_hls','direct_mp4']);
    expect(result.subtitles.map(t=>t.lang)).toEqual(['FR']);
    expect(result.expiresAt).toBe(now+480000);
  });
  it('does not confuse movies, seasons, episodes or titles',()=>{
    expect(parseAuthorizedVodFeed(payload,{...episode,episode:5},hosts,now).tracks).toEqual([]);
    expect(parseAuthorizedVodFeed(payload,{...episode,season:1},hosts,now).tracks).toEqual([]);
    expect(parseAuthorizedVodFeed(payload,{mediaType:'movie',tmdbId:'123'},hosts,now).tracks).toEqual([]);
    expect(parseAuthorizedVodFeed(payload,{...episode,tmdbId:'124'},hosts,now).tracks).toEqual([]);
  });
  it('rejects unauthorized hosts, API roots, non-HTTPS and expired data',()=>{
    const sources=[{url:'https://other.example.com/test.m3u8'},{url:'http://media.example.com/test.m3u8'},{url:'https://media.example.com/api/video'},{url:'https://media.example.com:8443/test.mp4'}];
    expect(parseAuthorizedVodFeed({...payload,sources},episode,hosts,now).tracks).toEqual([]);
    expect(parseAuthorizedVodFeed({...payload,expiresAt:now+10},episode,hosts,now).tracks).toEqual([]);
  });
  it('preserves additional language codes',()=>{
    expect(['es-419','ca','jpn','kor','pl','ru','invalid'].map(normalizeVodLanguage)).toEqual(['LAT','CAT','JA','KO','PL','RU','OTHER']);
  });
});
