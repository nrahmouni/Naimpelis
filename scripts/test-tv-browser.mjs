// Real browser checks for the native TV frontend. No backend server or live provider needed.
// Fixture responses are synthetic; this suite must never be treated as production playback certification.
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const publicDir = path.resolve('public');
const movies = Array.from({length: 30}, (_, i) => ({
  id: 'movie-'+(i+1), tmdbId: i+1, mediaType: 'movie',
  title: 'Fixture Movie '+(i+1), year: '2025', overview: 'A test description.',
  poster: '/icon.svg', backdrop: '/icon.svg'
}));
const series = [{...movies[0], id:'tv-100',tmdbId:100, mediaType:'tv',title:'Fixture Series'}];
const channels = Array.from({length:18},(_,i)=>({id:'fixture-'+i,name:'Fixture Channel '+i,category:'generalistas',dial:i+1,channels:[{label:'Fixture',sourceUrl:'/fixture.m3u8',resolverType:'tdt_hls'}]}));
const track = {id:'track-1',title:'Fixture Song',artist:{name:'Fixture Artist'},album:{cover:'/icon.svg'},durationSec:180};
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2'};
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
let count=0;
try {
  for (const [width,height] of [[960,540],[1280,720],[1920,1080]]) {
    const context=await browser.newContext({viewport:{width,height},locale:'es-ES'});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.routeWebSocket('**/ws',()=>{});
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url()), p=url.pathname;
      if(url.hostname!=='tv-fixture.test') { await route.abort(); return; }
      if(p.startsWith('/api/')){
        let data={success:true,ok:true,channels:[]};
        if(p==='/api/auth/me')data={ok:true,authenticated:false,user:null};
        else if(p==='/api/tv/register')data={success:true,code:'1234'};
        else if(p==='/api/catalog/tdt')data={success:true,channels};
        else if(p==='/api/catalog/latest-releases')data={cinemaReleases:movies.slice(0,12),newSeasons:series};
        else if(p==='/api/catalog/movies')data={movies:url.searchParams.has('query')?movies.filter(m=>m.title.includes(url.searchParams.get('query'))):movies};
        else if(p==='/api/catalog/series')data={series:url.searchParams.has('query')?[]:series};
        else if(p==='/api/music/home')data={success:true,topTracks:[track]};
        else if(p==='/api/music/search')data={success:true,tracks:[track],albums:[],artists:[],playlists:[],radios:[]};
        else if(p==='/api/epg/live')data={success:true,epg:{}};
        await route.fulfill({status:200,json:data});return;
      }
      const filename=path.resolve(publicDir,p==='/tv'?'tv-receiver.html':'.'+p);
      if(!filename.startsWith(publicDir+path.sep)){await route.abort();return;}
      try {await route.fulfill({status:200,body:await fs.readFile(filename),contentType:mime[path.extname(filename)]||'application/octet-stream'});}
      catch {await route.fulfill({status:404,body:''});}
    });
    try {
      await page.goto('https://tv-fixture.test/tv?platform=tizen');
      await page.locator('#btn-hero-play').waitFor({state:'visible'});
      await page.waitForFunction(()=>window.catalogData && window.catalogData.movies.length>=30);
      const geometry=await page.locator('#hub-nav-tabs').evaluate(nav=>{
        const rail=nav.closest('#tv-side-rail'), r=rail.getBoundingClientRect();
        const stage=document.querySelector('.tv-main-stage').getBoundingClientRect();
        return {vertical:getComputedStyle(nav).flexDirection==='column',left:r.left<stage.left,
          inside:[...nav.querySelectorAll('button')].every(b=>{const x=b.getBoundingClientRect();return x.height>0&&x.top>=r.top-1&&x.bottom<=r.bottom+1;})};
      });
      assert.deepEqual(geometry,{vertical:true,left:true,inside:true},'Menu must fit at '+width+'x'+height);
      const home=page.locator('[data-tab="home"]');
      await home.focus();await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('data-tab')),'movies');
      await page.keyboard.press('Enter');
      await page.locator('#tv-cinema-movies').waitFor({state:'visible'});
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'tv-cinema-movies');
      const shelf=page.locator('.tv-paged-section').first();
      const first=await shelf.locator('.tv-card').first().getAttribute('aria-label');
      await shelf.locator('.tv-shelf-pager button').last().click();
      const second=await shelf.locator('.tv-card').first().getAttribute('aria-label');
      assert.notEqual(first,second,'Next page must change content');
      assert.equal(await shelf.locator('.tv-paged-grid').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true,'No horizontal overflow');
      await shelf.locator('.tv-card').first().click();
      await page.locator('#tv-movie-details').waitFor({state:'visible'});
      const save=page.locator('#tv-movie-details .tv-library-favorite');
      await save.click();
      assert.equal(await save.getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Escape');
      await page.locator('#tv-movie-details').waitFor({state:'detached'});
      await page.locator('[data-tab="library"]').click();
      await page.locator('.tv-paged-grid .tv-card').first().waitFor({state:'visible'});
      assert.equal(await page.locator('.tv-paged-grid .tv-card').first().getAttribute('aria-label'),second);
      await page.locator('#btn-stage-search').click();
      await page.locator('#tv-search-input').fill('Fixture Movie 20');
      await page.locator('#tv-search-form button[type=submit]').click();
      await page.locator('#tv-search-results .tv-card').first().waitFor({state:'visible'});
      assert.equal(await page.locator('#tv-search-results .tv-card').first().getAttribute('aria-label'),'Fixture Movie 20');
      await page.locator('[data-tab="music"]').click();
      await page.locator('#tv-music-result-0').waitFor({state:'visible'});
      assert.match(await page.locator('#tv-music-result-0').innerText(),/Fixture Song/);
      await page.locator('[data-tab="tdt"]').click();
      await page.locator('.tv-paged-channels .channel-card').first().waitFor({state:'visible'});
      assert.equal(errors.length,0,errors.join('\n'));
      count++;
      console.log('PASS '+width+'x'+height+': menu, D-pad, pagination, movie dialog, favorites, search, music, live catalogue');
    }catch(error){
      await fs.mkdir('test-results/tv-browser',{recursive:true});
      await page.screenshot({path:'test-results/tv-browser/'+width+'x'+height+'.png'}).catch(()=>{});
      console.error('Browser errors:',errors);
      throw error;
    }finally{await context.close();}
  }
  console.log(count+' TV resolutions passed with synthetic API responses.');
}finally{await browser.close();}
