// Real browser checks for the native TV frontend. No backend server or live provider needed.
// Fixture responses are synthetic; this suite must never be treated as production playback certification.
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';

const publicDir = path.resolve('public');
const movies = Array.from({length: 30}, (_, i) => ({
  id: 'movie-'+(i+1), tmdbId: i+1, mediaType: 'movie',
  title: 'Fixture Movie '+(i+1), year: '2025', overview: 'A test description.',
  poster: '/icon.svg', backdrop: '/icon.svg'
}));
const series = [{...movies[0], id:'tv-100',tmdbId:100, mediaType:'tv',title:'Fixture Series'}];
const channels = Array.from({length:18},(_,i)=>({id:'fixture-'+i,name:i<8?'Clan Fixture '+i:'Fixture Channel '+i,category:i<8?'kids':'generalistas',dial:i+1,channels:[{label:'Fixture',sourceUrl:'/fixture.m3u8',resolverType:'tdt_hls'}]}));
const track = {id:'track-1',title:'Fixture Song',artist:{name:'Fixture Artist'},album:{cover:'/icon.svg'},durationSec:180};
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2'};
// Use a real same-origin HTTP server so document loading, defer scripts and XHR
// run normally. Only the API responses are fixtures.
const server = http.createServer(async (req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1'), p=url.pathname;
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
    else if(p==='/api/extract/stream'){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({success:false,error:'Fixture unavailable'}));return;}
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));return;
  }
  const filename=path.resolve(publicDir,p==='/tv'?'tv-receiver.html':'.'+p);
  if(!filename.startsWith(publicDir+path.sep)){res.writeHead(403);res.end();return;}
  try{const body=await fs.readFile(filename);res.writeHead(200,{'Content-Type':mime[path.extname(filename)]||'application/octet-stream'});res.end(body);}
  catch{res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
let browser;
let count=0;
try {
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  for (const [width,height,dpr,platform] of [[720,405,2,'googletv'],[960,540,2,'googletv'],[1280,720,1.5,'googletv'],[1920,1080,1,'tizen']]) {
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,locale:'es-ES',...(platform==='googletv'?{userAgent:'Mozilla/5.0 (Linux; Android 12; Google TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'}:{})});
    const page=await context.newPage();
    const errors=[], network=[], logs=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')logs.push(message.text());});
    page.on('response',response=>{if(response.url().startsWith(origin))network.push([response.status(),new URL(response.url()).pathname]);});
    await page.routeWebSocket('**/ws',()=>{});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    try {
      const response=await page.goto(origin+'/tv?platform='+platform);
      assert.equal(response.status(),200);
      await page.waitForFunction(()=>typeof window.renderHubContent==='function' && typeof window.selectHubTabProgrammatic==='function');
      await page.locator('#btn-hero-play').waitFor({state:'visible'});
      await page.waitForFunction(()=>window.catalogData && window.catalogData.movies.length>=30);
      const geometry=await page.locator('#hub-nav-tabs').evaluate(nav=>{
        const rail=nav.closest('#tv-side-rail'), r=rail.getBoundingClientRect();
        const stage=document.querySelector('.tv-main-stage').getBoundingClientRect();
        return {vertical:getComputedStyle(nav).flexDirection==='column',left:r.left<stage.left,
          inside:[...nav.querySelectorAll('button:not([hidden])')].every(b=>{const x=b.getBoundingClientRect();return x.height>0&&x.top>=r.top-1&&x.bottom<=r.bottom+1;})};
      });
      assert.deepEqual(geometry,{vertical:true,left:true,inside:true},'Menu must fit at '+width+'x'+height);
      const density=await page.evaluate(()=>{
        const hero=document.querySelector('.tv-hero').getBoundingClientRect();
        const rail=document.querySelector('#tv-side-rail').getBoundingClientRect();
        const btn=document.querySelector('[data-tab="home"]').getBoundingClientRect();
        const first=document.querySelector('.tv-paged-grid .tv-card').getBoundingClientRect();
        const title=parseFloat(getComputedStyle(document.querySelector('.tv-hero-title')).fontSize);
        return {hero:hero.height/innerHeight,rail:rail.width/innerWidth,button:btn.height/innerHeight,card:first.width/innerWidth,title:title/innerHeight};
      });
      console.log('Density '+width+'x'+height+' DPR '+dpr+': '+JSON.stringify(density));
      assert.ok(density.hero<=0.53,'Hero occupies too much vertical space');
      assert.ok(density.rail<=0.16,'Sidebar occupies too much horizontal space');
      assert.ok(density.button<=0.075,'Menu controls are oversized');
      assert.ok(density.card<=0.20,'Poster is oversized');
      assert.ok(density.title<=0.065,'Hero title is oversized');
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
      await save.click({timeout:10000});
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
      assert.equal(await page.locator('[data-tab="music"]').isVisible(),false,'Legacy music must stay hidden');
      assert.equal(await page.locator('[data-tab="games"]').isVisible(),false,'Legacy games must stay hidden');
      await page.locator('[data-tab="series"]').click();
      await page.locator('#tv-cinema-series').waitFor({state:'visible'});
      assert.equal(await page.locator('[data-tab="series"]').getAttribute('aria-current'),'page');
      await page.locator('[data-tab="tdt"]').click();
      await page.locator('.tv-paged-channels .channel-card').first().waitFor({state:'visible'});
      await page.locator('[data-tab="kids"]').click();
      const kids=page.locator('.tv-paged-channels').first();
      await kids.locator('.channel-card').first().waitFor({state:'visible'});
      const layout=await kids.evaluate(el=>{
        const cards=[...el.querySelectorAll('.channel-card')];
        return {count:cards.length,columns:Number(el.dataset.tvColumns),rows:new Set(cards.map(c=>Math.round(c.getBoundingClientRect().top))).size,
          badgesFit:cards.every(c=>{const a=c.querySelector('.tv-channel-stage').getBoundingClientRect(),b=c.querySelector('.tv-channel-live').getBoundingClientRect();return b.right<=a.right+1&&b.left>=a.left-1;})};
      });
      assert.equal(layout.rows,1,'Kids channel shelf must have exactly one row');
      assert.ok(layout.count<=layout.columns && layout.badgesFit,'All channel badges must fit');
      assert.equal(errors.length,0,errors.join('\n'));
      count++;
      console.log('PASS '+width+'x'+height+': menu, D-pad, pagination, movie dialog, favorites, search, series, live catalogue');
    }catch(error){
      await fs.mkdir('test-results/tv-browser',{recursive:true});
      await page.screenshot({path:'test-results/tv-browser/'+width+'x'+height+'.png'}).catch(()=>{});
      console.error('Browser errors:',errors,'console:',logs,'responses:',network);
      console.error('State:',await page.evaluate(()=>({url:location.href,title:document.title,body:(document.body&&document.body.innerText||'').slice(0,1500),screen:window.activeScreen,tab:window.activeHubTab,catalog:window.catalogData&&{loaded:window.catalogData.loaded,movies:window.catalogData.movies.length,releases:window.catalogData.cinemaReleases.length,channels:window.catalogData.tdt.length}})).catch(()=>null));
      throw error;
    }finally{await context.close();}
  }
  console.log(count+' TV resolutions passed with synthetic API responses.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
