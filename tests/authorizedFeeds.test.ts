import { describe, expect, it } from 'vitest';
import { parseAuthorizedSportsFeed, attachAuthorizedSportsSignals } from '../server/services/rbtv/authorizedSportsFeed';
import { parseAuthorizedVodCatalog, mergeAuthorizedVodCatalog } from '../server/services/providers/authorizedVodCatalog';
import { normalizeVodLanguage, parseAuthorizedVodFeed } from '../server/services/providers/authorizedVodFeed';

// Previously authorizedSportsFeed.test.ts
describe('authorizedSportsFeed', () => {
  const now = 1_800_000_000_000;
  const allowed = new Set(['video.example.com']);
  const entry = { id:'source-1',matchId:'match-1',kickoffMs:now-60000,expiresAt:now+120000,streamUrl:'https://video.example.com/live/game.m3u8',lang:'ES',label:'HD' };
  const parse = (signals:unknown[]) => parseAuthorizedSportsFeed({signals},allowed,now);
  describe('authorized RBTV live signal routing',()=>{
    it('only accepts configured, direct HTTPS HLS URLs',()=>{
      expect(parse([entry,{...entry,streamUrl:'https://video.example.com/api/stream/detail'},{...entry,streamUrl:'https://other.example.com/live.m3u8'},{...entry,streamUrl:'https://video.example.com:8443/live.m3u8'},{...entry,streamUrl:'http://video.example.com/live.m3u8'},{...entry,streamUrl:'https://user:pass@video.example.com/live.m3u8'}])).toHaveLength(1);
      expect(parse([entry,entry])[0].track.resolverType).toBe('direct_hls');
    });
    it('rejects expired links and rejects incorrect or finished fixtures',()=>{
      expect(parse([{...entry,expiresAt:now}])).toEqual([]);
      const signals=parse([entry]);
      const match={id:'match-1',statusState:'live',kickoffMs:entry.kickoffMs,channels:[]};
      expect(attachAuthorizedSportsSignals(match,signals,now)).toHaveLength(1);
      expect(attachAuthorizedSportsSignals({...match,id:'match-2'},signals,now)).toEqual([]);
      expect(attachAuthorizedSportsSignals({...match,kickoffMs:now+180000},signals,now)).toEqual([]);
      expect(attachAuthorizedSportsSignals({...match,statusState:'finished'},signals,now)).toEqual([]);
      expect(attachAuthorizedSportsSignals({...match,statusState:'upcoming'},signals,now)).toEqual([]);
      expect(attachAuthorizedSportsSignals(match,signals,entry.expiresAt)).toEqual([]);
    });
    it('keeps existing signals without duplication and removes expired provider entries',()=>{
      const [signal]=parse([entry]);
      const old={...signal.track,id:'existing'};
      const match={id:'match-1',statusState:'live',kickoffMs:entry.kickoffMs,channels:[old,signal.track]};
      expect(attachAuthorizedSportsSignals(match,[signal],now)).toEqual([old]);
      expect(attachAuthorizedSportsSignals({...match,channels:[signal.track]},[],now)).toEqual([]);
    });
  });
});

// Previously authorizedVodCatalog.test.ts
describe('authorizedVodCatalog', () => {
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
});

// Previously authorizedVodFeed.test.ts
describe('authorizedVodFeed', () => {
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
});
