// Real browser smoke test of the imported games through the TV receiver's key bridge.
import {chromium} from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {QRCodeSVG} from 'qrcode.react';
const root=path.resolve('public');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.wav':'audio/wav','.wasm':'application/wasm'};
const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  if(p==='/host'){
    res.writeHead(200,{'Content-Type':'text/html'});
    res.end('<!doctype html><body style="margin:0"><button id="outside">Host</button><div id="catalog"></div><div id="tv-games-screen" style="position:fixed;inset:30px 0 0;display:none"></div><script src="/tv/tv-games.js"></script><script>var lastHubFocusedEl=document.getElementById("outside");document.addEventListener("keydown",handleTvGameKeyDown);document.addEventListener("keyup",handleTvGameKeyUp);renderTvGamesCatalogInto(document.getElementById("catalog"));</script></body>');return;
  }
  const f=path.resolve(root,'.'+p);
  if(!f.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  try{
    const headers={'Content-Type':mime[path.extname(f)]||'application/octet-stream'};
    if(p==='/games/kids/arcade-microRacer/index.html')
      headers['Content-Security-Policy']="script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'";
    const b=await fs.readFile(f);res.writeHead(200,headers);res.end(b);
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const origin='http://127.0.0.1:'+server.address().port;
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/host');
  const requiredIds=['snakeclassic','soccerfive','padishooter','pitchduel','starfall','prismbreak',
    'moonrunner','vaultshift','iceclash','riffan-racing','orbit','orbit2','dragon','serpentine',
    'floodlight','glasswake','arcade-microRacer','arcade-skyhop','arcade-moonbuggy',
    'arcade-miniGolf','arcade-froggit','arcade-bobblePop'];
  for(const id of requiredIds)
    assert.equal(await page.locator('#catalog [data-game="'+id+'"]').count(),1,id);
  async function key(code,down=true){
    await page.evaluate(({code,down})=>{const e=new Event(down?'keydown':'keyup',{bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{value:code});document.dispatchEvent(e);},{code,down});
  }
  async function launch(id){
    await page.locator('#catalog [data-game="'+id+'"]').click();
    const frame=page.frameLocator('#tv-riffan-racing-frame');
    await frame.locator('body').waitFor({state:'attached'});
    return frame;
  }
  const raceCard=page.locator('#catalog [data-game="arcade-microRacer"]');
  const racer=await launch('arcade-microRacer');
  try {
    await racer.locator('body[data-game-ready=true]').waitFor({state:'attached',timeout:45000});
  } catch(error) {
    throw new Error('Micro Racer boot failed: '+(errors.join('; ')||'no browser exception'),{cause:error});
  }
  const racerChild=page.frames().find(f=>f.url().includes('/arcade-microRacer/'));
  await page.waitForFunction(()=>document.activeElement?.id==='tv-games-screen');
  await key(23);await key(23,false);
  await racerChild.waitForFunction(()=>isPlaying()&&raceStarted,undefined,{timeout:15000});
  const startPosition=await racerChild.evaluate(()=>({x:player.pos.x,y:player.pos.y}));
  await key(19);
  await racerChild.waitForFunction(p=>tvRemoteKeys.has('ArrowUp')&&Math.hypot(player.pos.x-p.x,player.pos.y-p.y)>0.25,startPosition);
  await key(19,false);
  await racerChild.waitForFunction(()=>!tvRemoteKeys.has('ArrowUp'));
  await key(22);
  await racerChild.waitForFunction(()=>tvRemoteKeys.has('ArrowRight')&&player.steerInput>0.6);
  await key(22,false);
  await racerChild.waitForFunction(()=>!tvRemoteKeys.has('ArrowRight')&&player.steerInput<0.15);
  await key(10009,false);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-game')==='arcade-microRacer');
  await raceCard.click();
  await racer.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>window.__riffanAndroidBackPress()),true);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-game')==='arcade-microRacer');
  assert.deepEqual(errors,[]);
  console.log('PASS Micro Racer: no external resources, remote OK, accel/steer press and release, hardware Back and focus return');
  if(!process.argv.includes('--micro-racer-only')){
  const snake=await launch('serpentine');
  await snake.locator('#level-select-screen').waitFor({state:'visible',timeout:45000});
  const child=page.frames().find(f=>f.url().includes('/serpentine/'));
  await child.waitForFunction(()=>typeof window.riffanRacingRemote==='function' && document.body.dataset.gameReady==='true');
  await snake.locator('#diff-play-btn').focus();await page.locator('#outside').focus();await key(23);
  await snake.locator('#start-screen').waitFor({state:'visible'});
  await snake.locator('#start-btn').focus();await page.locator('#outside').focus();await key(23);
  await snake.locator('#start-screen').waitFor({state:'hidden'});
  await key(21);await key(21,false);
  await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Serpentine: real game start, parent remote and exit');
  const orbit=await launch('orbit');
  await orbit.locator('#boot').waitFor({state:'hidden',timeout:90000});
  await orbit.locator('[data-action="play"]').waitFor({state:'visible',timeout:90000});
  await orbit.locator('[data-action="play"]').focus();await page.locator('#outside').focus();await key(23);
  await orbit.locator('#game-hud').waitFor({state:'visible',timeout:90000});
  await orbit.locator('#boot').waitFor({state:'hidden',timeout:90000});
  await key(19);await key(19,false);await key(23);await key(23,false);
  const orbitChild=page.frames().find(f=>f.url().includes('/orbit/'));
  await orbitChild.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'BrowserBack',bubbles:true,cancelable:true})));

  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS ORBIT: WebGL start, parent remote jump/move and child Back exit');
  const football=await launch('floodlight');
  await football.locator('[data-go]').waitFor({state:'visible',timeout:90000});
  await football.locator('[data-go]').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
  await football.locator('[data-go]').waitFor({state:'detached',timeout:90000});
  await key(22);await key(22,false);await key(23);await key(23,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Floodlight Derby: match start, remote and Back exit');
  const action=await launch('glasswake');
  await action.locator('body[data-game-ready=true]').waitFor({state:'attached',timeout:90000});
  await action.locator('#title-prompt').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
  await action.locator('#screen-title.is-open').waitFor({state:'detached',timeout:90000});
  await key(21);await key(21,false);await key(23);await key(23,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Glasswake: run start, remote and Back exit');
  const orbit2=await launch('orbit2');
  await orbit2.locator('#boot').waitFor({state:'hidden',timeout:90000});
  await orbit2.locator('[data-action="play"]').waitFor({state:'visible',timeout:90000});
  await orbit2.locator('[data-action="play"]').focus();await page.locator('#outside').focus();await key(23);
  await orbit2.locator('#game-hud').waitFor({state:'visible',timeout:90000});
  await orbit2.locator('#boot').waitFor({state:'hidden',timeout:90000});
  await key(19);await key(19,false);await key(23);await key(23,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS ORBIT 2: real level start and remote Back exit');
  const dragon=await launch('dragon');
  await dragon.locator('body[data-game-ready=true]').waitFor({state:'attached',timeout:120000});
  await key(19);await key(19,false);await key(23);await key(23,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Dragon’s Reach: generated realm and remote exit');
  for (const id of ["starfall","prismbreak","moonrunner","vaultshift","iceclash"]) {
    const arcade=await launch(id);
    await arcade.locator('body[data-game-ready=true]').waitFor({state:'attached'});
    await arcade.locator('#play').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
    await arcade.locator('#panel').waitFor({state:'hidden'});
    await key(22);await key(22,false);await key(23);await key(23,false);
    await key(10009);await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
    console.log('PASS '+id+': arcade start, remote and Back exit');
  }
  const pitch=await launch('pitchduel');
  await pitch.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  await pitch.locator('#playBtn').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
  await pitch.locator('#menu').waitFor({state:'hidden'});
  await key(22);await key(22,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  const padi=await launch('padishooter');
  await padi.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  await padi.locator('#btn-1p').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
  await padi.locator('#screen-setup').waitFor({state:'visible'});
  await key(10009);await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  const soccer=await launch('soccerfive');
  await soccer.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  await soccer.locator('#quickMatchBtn').focus();await page.locator('#outside').focus();await key(23);await key(23,false);
  await soccer.locator('#homeScreen').waitFor({state:'hidden'});
  await key(22);await key(22,false);await key(23);await key(23,false);await key(10009);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  const race=await launch('riffan-racing');
  await race.locator('body').waitFor({state:'attached'});
  await page.waitForFunction(()=>document.activeElement && document.activeElement.id==='tv-games-screen');
  await key(10009,false);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  await page.locator('#tv-games-screen').waitFor({state:'hidden'});
  const raceAgain=await launch('riffan-racing');
  await raceAgain.locator('body').waitFor({state:'attached'});
  await page.evaluate(()=>{const event=new Event('tizenhwkey',{bubbles:true,cancelable:true});Object.defineProperty(event,'keyName',{value:'back'});document.dispatchEvent(event);});
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Velocity Rush: receiver focus, keyup-only Back and Tizen hardware Back');
  const classic=await launch('snakeclassic');
  await classic.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  assert.equal(await classic.locator('[data-skin]').count(),6);
  assert.ok(await classic.locator('#country-button').isVisible());
  assert.ok(await classic.locator('#selfie-button').isVisible());
  await classic.locator('body[data-music-playing=true]').waitFor({state:'attached',timeout:15000});
  assert.ok(await classic.locator('#party-music').evaluate(a=>a.loop&&!a.paused&&a.duration>10));
  // Exercise the real encoder output through the TV's canvas renderer (including old SVG-only payloads).
  const qrUrl=origin+'/games/snakeclassic/selfie.html#'+'b'.repeat(48);
  const qrSvg=renderToStaticMarkup(React.createElement(QRCodeSVG,{value:qrUrl,size:256,level:'M',marginSize:4}));
  await page.route('**/api/games/snake-selfie/*',async r=>{
    const action=r.request().url().split('/').pop();
    await r.fulfill({json:action==='create'?{read:'a'.repeat(48),qr:'data:image/svg+xml;base64,'+Buffer.from(qrSvg).toString('base64'),expires:Date.now()+300000}:action==='poll'?{pending:true}:{ok:true}});
  });
  for(let i=0;i<4;i++){await key(20);await key(20,false);}
  await key(23);await key(23,false);
  await classic.locator('#selfie-qr[data-ready="true"]').waitFor({state:'visible'});
  assert.ok(await classic.locator('#selfie-qr').evaluate(c=>{
    const g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let black=0,white=0;
    for(let i=0;i<d.length;i+=4){if(d[i]===0&&d[i+1]===0&&d[i+2]===0)black++;if(d[i]===255&&d[i+1]===255&&d[i+2]===255)white++;}
    return c.width===c.height&&c.width>=200&&d[0]===255&&black>c.width*c.height*.15&&white>c.width*c.height*.3;
  }));
  await key(23);await key(23,false);
  await classic.locator('#selfie-panel').waitFor({state:'hidden'});
  for(let i=0;i<2;i++){await key(20);await key(20,false);}
  console.log('PASS Snake Party: QR rendered in canvas with readable black and white modules');
  const before=await classic.locator('[data-skin][aria-pressed="true"]').getAttribute('data-skin');
  await key(22);await key(22,false);
  await classic.locator('[data-skin="'+((Number(before)+1)%6)+'"][aria-pressed="true"]').waitFor({state:'visible'});
  assert.ok((await classic.locator('#world-name').textContent()).length>0);
  assert.ok(await classic.locator('#board').evaluate(c=>c.width>c.height&&c.height===11*48));
  const grid=await classic.locator('body').getAttribute('data-board-cols');assert.ok(Number(grid)<=27);
  await key(23);await key(23,false);
  await classic.locator('#start-overlay').waitFor({state:'hidden'});
  await key(19);await key(19,false);await key(21);await key(21,false);
  await key(10009);await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS Snake Classic: remote start, turn and exit');
  // Match the exact call made by Google TV's native Android Activity.
  const nativeGame=await launch('snakeclassic');
  await nativeGame.locator('body[data-game-ready=true]').waitFor({state:'attached'});
  await page.waitForFunction(()=>document.activeElement && document.activeElement.id==='tv-games-screen');
  await page.keyboard.press('Enter');
  await nativeGame.locator('#start-overlay').waitFor({state:'hidden'});
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>window.__riffanAndroidBackPress()),true);
  await page.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  await page.locator('#tv-games-screen').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.isTvGameActive()),false);
  console.log('PASS Google TV native onBackPressed: closes active game and restores receiver');
  assert.deepEqual(errors,[]);
  }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
