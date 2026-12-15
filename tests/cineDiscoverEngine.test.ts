import {describe,it,expect} from 'vitest';
import {emptyTaste,unique,keyOf,rank,buildRows,facets,themes} from '../src/components/catalog/cineDiscoverEngine';
import type {CatalogMovie} from '../src/types';
const item=(id:number,genre='Acción'):CatalogMovie=>({id:'m'+id,tmdbId:id,mediaType:'movie',title:'Title '+id,year:'2000',rating:'8',poster:'/poster.jpg',backdrop:'',overview:'aventura',languages:[],genres:[genre]});
describe('cinema discovery',()=>{
 it('has more than 100 explicit thematic rules',()=>expect(Object.keys(themes).length).toBeGreaterThanOrEqual(100));
 it('deduplicates across providers and preserves original playback objects',()=>{const a=item(1),b={...a,id:'other'};expect(unique([a,b],'movie')).toEqual([a]);expect(unique([a,b],'movie')[0]).toBe(a);expect(unique([{...a,poster:''}],'movie')).toHaveLength(1);});
 it('is deterministic and respects explicit negative feedback',()=>{const items=Array.from({length:30},(_,i)=>item(i+1));const taste=emptyTaste();taste.feedback[keyOf(items[0])]='hide';const a=rank(items,'movie',taste,[],[],{},'day');expect(a).toEqual(rank(items,'movie',taste,[],[],{},'day'));expect(a).not.toContain(items[0]);});
 it('never repeats cards between editorial rows',()=>{const rows=buildRows(Array.from({length:50},(_,i)=>item(i+1)),'movie',{},'day');const keys=rows.flatMap(r=>r.items.map(i=>keyOf(i)));expect(new Set(keys).size).toBe(keys.length);expect(rows.length).toBeLessThanOrEqual(3);});
 it('ignores history and preferences when personalization is disabled',()=>{const items=Array.from({length:15},(_,i)=>item(i+1));const taste=emptyTaste();taste.enabled=false;taste.feedback[keyOf(items[0])]='hide';expect(rank(items,'movie',taste,[],[],{},'day')).toContain(items[0]);});
 it('groups known creators without guessing metadata',()=>{const a=item(1),b=item(2);expect(facets([a,b],'movie',{[keyOf(a)]:{directors:['Director A']}},'directors')).toEqual([['Director A',[a]]]);});
});
