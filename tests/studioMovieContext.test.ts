import {describe,it,expect,vi,afterEach} from 'vitest';
import {cleanPlotHtml,pickPlotArticle,narrativeHints,boundedImportedText,fetchMoviePlotContext} from '../server/services/studioMovieContext';
const row=(id:string)=>({item:{value:'http://www.wikidata.org/entity/'+id},es:{value:'Película de prueba'},en:{value:'Test Movie'}});
describe('Movie narrative context',()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it('rejects ambiguous film identifiers and supports language fallback',()=>{
  expect(pickPlotArticle([row('Q1'),row('Q2')],'es')).toBeNull();
  expect(pickPlotArticle([{...row('Q1'),es:undefined}],'es')).toEqual({title:'Test Movie',language:'en'});
 });
 it('cleans article markup and removes references',()=>{
  expect(cleanPlotHtml('<p>El detective descubre una pista.<sup>[1]</sup></p><p>Busca &amp; encuentra.</p>')).toContain('Busca & encuentra.');
  expect(cleanPlotHtml('<p>Una historia.<sup>[1]</sup></p>')).not.toContain('[1]');
 });
 it('uses nearby timed dialogue as hints and never invents timing',()=>{
  const text='El detective investiga el robo del diamante y encuentra al testigo. Una familia visita la playa durante las vacaciones.';
  const cues=[{startSec:45,endSec:50,text:'Detective, el diamante, el robo y el testigo.'}];
  expect(narrativeHints(text,cues,40,60)).toHaveLength(1);
  expect(narrativeHints(text,cues,80,90)).toEqual([]);
  expect(narrativeHints(text,[],40,60)).toEqual([]);
 });
 it('bounds imported files',()=>{expect(boundedImportedText('abcd',3)).toBe('');expect(boundedImportedText(' abc ',5)).toBe('abc');});
 it('retrieves a revision-specific plot and caches it by film and language',async()=>{
  const html='<p>'+('El detective investiga el misterio con ayuda de sus compañeros. '.repeat(5))+'</p>';
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({results:{bindings:[row('Q123')]}})).mockResolvedValueOnce(Response.json({parse:{revid:123,sections:[{line:'Argumento',index:'1'}]}})).mockResolvedValueOnce(Response.json({parse:{text:html}}));
  vi.stubGlobal('fetch',fetcher);
  const a=await fetchMoviePlotContext(7654321,'es');
  expect(a?.sourceUrl).toContain('oldid=123');
  expect(await fetchMoviePlotContext(7654321,'es')).toEqual(a);
  expect(fetcher).toHaveBeenCalledTimes(3);
 });
});
