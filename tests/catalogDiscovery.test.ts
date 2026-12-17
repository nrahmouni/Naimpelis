import { beforeEach, describe, expect, it } from 'vitest';
import { emptyTaste, unique, keyOf, rank, buildRows, facets, themes, becauseYouWatched, followsTitle, sagaProgress, completion } from '../src/components/catalog/cineDiscoverEngine';
import type { CatalogMovie, WatchHistoryItem } from '../src/types';
import { getCatalogRefreshStatus, indexedCatalogCache, normalizeCatalogQuery, scoreTitleRelevance, searchIndexedCatalog, startCatalogRefreshScheduler, upsertIndexedEntry } from '../server/services/catalogRefreshService';

// Previously cineDiscoverEngine.test.ts
describe('cineDiscoverEngine', () => {
  const item=(id:number,genre='Acción'):CatalogMovie=>({id:'m'+id,tmdbId:id,mediaType:'movie',title:'Title '+id,year:'2000',rating:'8',poster:'/poster.jpg',backdrop:'',overview:'aventura',languages:[],genres:[genre]});
  describe('cinema discovery',()=>{
   it('explains recommendations only with actual watched history and matching genres',()=>{const a=item(1),b=item(2),c=item(3),d=item(4),e=item(5,'Romance');const h={...a,watchedAt:1,preferLang:'ES',durationSec:100,resumeTimeSec:80} as WatchHistoryItem;expect(becauseYouWatched([a,b,c,d,e],[h],'movie',{})?.items).toEqual([b,c,d]);expect(becauseYouWatched([a,b,c,d,e],[],'movie',{})).toBeNull();});
   it('matches followed microgenres using their actual keywords',()=>{const a={...item(1),overview:'Un atraco imposible'};expect(followsTitle(a,undefined,'Atracos y golpes maestros')).toBe(true);expect(followsTitle(a,undefined,'Viajes en el tiempo')).toBe(false);});
   it('orders saga by release and recommends first unseen available movie',()=>{const a={...item(1),year:'2010'},b={...item(2),year:'2000'},c={...item(3),year:'2020'};const taste=emptyTaste();taste.feedback[keyOf(b)]='seen';const r=sagaProgress([c,a,b],[],taste,{});expect(r.ordered).toEqual([b,a,c]);expect(r.seen).toBe(1);expect(r.next).toBe(a);});
   it('recognizes followed creators only from matching metadata',()=>{const a=item(1);expect(followsTitle(a,{directors:['Pedro Almodóvar']},'Pedro Almodovar')).toBe(true);expect(followsTitle(a,undefined,'Pedro Almodovar')).toBe(false);});
   it('does not infer completed series from completed single episode',()=>{const a={...item(1),mediaType:'tv' as const};const h={...a,preferLang:'ES',watchedAt:1,resumeTimeSec:100,durationSec:100} as WatchHistoryItem;expect(completion(a,[h],emptyTaste(),'tv')).toBe('started');});
   it('has more than 100 explicit thematic rules',()=>expect(Object.keys(themes).length).toBeGreaterThanOrEqual(100));
   it('deduplicates across providers and preserves original playback objects',()=>{const a=item(1),b={...a,id:'other'};expect(unique([a,b],'movie')).toEqual([a]);expect(unique([a,b],'movie')[0]).toBe(a);expect(unique([{...a,poster:''}],'movie')).toHaveLength(1);});
   it('is deterministic and respects explicit negative feedback',()=>{const items=Array.from({length:30},(_,i)=>item(i+1));const taste=emptyTaste();taste.feedback[keyOf(items[0])]='hide';const a=rank(items,'movie',taste,[],[],{},'day');expect(a).toEqual(rank(items,'movie',taste,[],[],{},'day'));expect(a).not.toContain(items[0]);});
   it('never repeats cards between editorial rows',()=>{const rows=buildRows(Array.from({length:50},(_,i)=>item(i+1)),'movie',{},'day');const keys=rows.flatMap(r=>r.items.map(i=>keyOf(i)));expect(new Set(keys).size).toBe(keys.length);expect(rows.length).toBeLessThanOrEqual(3);});
   it('ignores history and preferences when personalization is disabled',()=>{const items=Array.from({length:15},(_,i)=>item(i+1));const taste=emptyTaste();taste.enabled=false;taste.feedback[keyOf(items[0])]='hide';expect(rank(items,'movie',taste,[],[],{},'day')).toContain(items[0]);});
   it('groups known creators without guessing metadata',()=>{const a=item(1),b=item(2);expect(facets([a,b],'movie',{[keyOf(a)]:{directors:['Director A']}},'directors')).toEqual([['Director A',[a]]]);});
  });
});

// Previously catalogRefresh.test.ts
describe('catalogRefresh', () => {
  describe('Catalog Refresh & Title Resolution', () => {
    beforeEach(() => {
      indexedCatalogCache.clear();
    });
  
    it('scores exact originalTitle and localized title far higher than unrelated fuzzy hits', () => {
      expect(normalizeCatalogQuery('  You Can See Everything! (2026)  ')).toBe(
        'you can see everything'
      );
  
      const exactScore = scoreTitleRelevance(
        'Puedes verlo todo',
        'You Can See Everything',
        'You Can See Everything',
        { popularity: 58.5 }
      );
      const unrelatedScore = scoreTitleRelevance(
        'Amanece, que no es poco',
        'Amanece, que no es poco',
        'You Can See Everything',
        { popularity: 120 }
      );
  
      expect(exactScore).toBeGreaterThan(600);
      expect(unrelatedScore).toBe(0);
    });
  
    it('indexes and retrieves titles across localized and original names', () => {
      upsertIndexedEntry({
        id: 'bingetrix-1765072',
        tmdbId: 1765072,
        mediaType: 'movie',
        title: 'Puedes verlo todo',
        originalTitle: 'You Can See Everything',
        altTitle: 'You Can See Everything',
        year: '2026',
        rating: '7.4',
        overview: 'Feature film indexed from extraction providers.',
        poster: 'https://image.tmdb.org/t/p/w500/example.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/example-bg.jpg',
        bingetrixUrl: 'https://bingetrix.sc/movie/1765072',
        languages: ['VOSE', 'Latino'],
        sources: ['bingetrix', 'tmdb'],
        popularity: 58.5,
        indexedAt: Date.now(),
      });
  
      const byEnglish = searchIndexedCatalog('You Can See Everything', { mediaType: 'movie' });
      expect(byEnglish).toHaveLength(1);
      expect(byEnglish[0].tmdbId).toBe(1765072);
      expect(byEnglish[0].sources).toContain('bingetrix');
  
      const bySpanish = searchIndexedCatalog('Puedes verlo todo', { mediaType: 'movie' });
      expect(bySpanish).toHaveLength(1);
      expect(bySpanish[0].tmdbId).toBe(1765072);
    });
  
    it('keeps background scheduler disabled when NODE_ENV === test', () => {
      startCatalogRefreshScheduler(60_000);
      const status = getCatalogRefreshStatus();
      expect(status.schedulerRunning).toBe(false);
    });
  });
});
