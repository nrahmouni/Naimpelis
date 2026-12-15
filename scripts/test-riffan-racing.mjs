// Play the real local game using Chromium; no API or external assets.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve('public/games/riffan-racing');
const tvScript=await fs.readFile(path.resolve('public/tv/tv-games.js'),'utf8');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  if(p==='/host'){
    res.writeHead(200,{'Content-Type':'text/html'});
    res.end('<!doctype html><html><body style="margin:0"><button id="outside">Host</button><div id="tv-games-screen" style="position:fixed;inset:30px 0 0"></div><script src="/host-tv.js"></script><script>var lastHubFocusedEl=document.getElementById("outside");document.addEventListener("keydown",handleTvGameKeyDown);document.addEventListener("keyup",handleTvGameKeyUp);openTvGame("riffan-racing");</script></body></html>');return;
  }
  if(p==='/host-tv.js'){res.writeHead(200,{'Content-Type':'application/javascript'});res.end(tvScript);return;}
  const relative=p.replace(/^\/games\/riffan-racing\//,'/');
  const filename=path.resolve(root,'.'+(relative==='/'?'/index.html':relative));
  if(!filename.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  try{const b=await fs.readFile(filename);res.writeHead(200,{'Content-Type':mime[path.extname(filename)]||'text/plain'});res.end(b);}
  catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/?platform=tv');
  await page.locator('#main-menu').waitFor({state:'visible',timeout:30000});
  assert.equal(await page.locator('#riffan-engine-error').count(),0);
  await page.locator('#btn-quick-race').focus();
  await page.keyboard.press('Enter');
  await page.locator('#race-select-screen').waitFor({state:'visible'});
  assert.equal(await page.locator('.track-card').count(),9);
  await page.locator('#start-race-btn').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.Game&&window.Game.state==='racing',{},{timeout:45000});
  assert.equal(await page.evaluate(()=>window.Game.aiCars.length),4);
  await page.waitForFunction(()=>window.Game.raceTime>500,{},{timeout:30000});
  const t=await page.evaluate(()=>window.Game.raceTime);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.locator('#pause-menu').waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>window.Game.state),'paused');
  await page.locator('#pause-quit').click();
  await page.locator('#main-menu').waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>window.Game),null);
  await page.locator('#btn-time-trial').click();
  await page.locator('#start-race-btn').click();
  await page.waitForFunction(()=>window.Game&&window.Game.state==='racing',{},{timeout:45000});
  assert.equal(await page.evaluate(()=>window.Game.aiCars.length),0);
  await page.keyboard.press('Escape');
  await page.locator('#pause-quit').click();
  await page.locator('#btn-garage').click();
  await page.locator('#garage-screen').waitFor({state:'visible'});
  assert.equal(await page.locator('.car-card').count(),20);
  assert.ok(t>0);
  assert.deepEqual(errors,[]);
  console.log('PASS: actual WebGL race, AI, remote pause, return, solo time trial and garage');
  await page.close();
  const host=await browser.newPage({viewport:{width:960,height:540}});
  await host.goto(origin+'/host');
  const embedded=host.frameLocator('#tv-riffan-racing-frame');
  await embedded.locator('#main-menu').waitFor({state:'visible',timeout:30000});
  const child=host.frames().find(f=>f.url().includes('platform=tv'));
  assert.ok(child);
  async function hostKey(code,down=true){
    await host.evaluate(({code,down})=>{const e=new Event(down?'keydown':'keyup',{bubbles:true,cancelable:true});Object.defineProperty(e,'keyCode',{value:code});document.dispatchEvent(e);},{code,down});
  }
  await child.locator('#btn-quick-race').focus();
  await host.locator('#outside').focus();
  await hostKey(20);
  assert.equal(await child.evaluate(()=>document.activeElement.id),'btn-career');
  await hostKey(19);
  await hostKey(23);
  await embedded.locator('#race-select-screen').waitFor({state:'visible'});
  await child.locator('#start-race-btn').focus();
  await host.locator('#outside').focus();
  await hostKey(66);
  await child.waitForFunction(()=>window.Game&&window.Game.state==='racing',{},{timeout:45000});
  await hostKey(21);
  assert.equal(await child.evaluate(()=>InputManager.getAnalogSteer()),1);
  await hostKey(21,false);
  assert.equal(await child.evaluate(()=>InputManager.getAnalogSteer()),0);
  await hostKey(22);
  assert.equal(await child.evaluate(()=>InputManager.getAnalogSteer()),-1);
  await hostKey(22,false);
  await hostKey(23);
  assert.equal(await child.evaluate(()=>InputManager.state.nitro),true);
  await hostKey(23,false);
  await hostKey(10009);
  await host.locator('#tv-riffan-racing-frame').waitFor({state:'detached'});
  console.log('PASS: parent receiver forwards TV remote codes into embedded racing game');
  await host.close();
  const mobile=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1,userAgent:'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'});
  await mobile.goto(origin+'/');
  await mobile.locator('#main-menu').waitFor({state:'visible'});
  await mobile.locator('#btn-quick-race').click();
  await mobile.locator('#start-race-btn').click();
  await mobile.waitForFunction(()=>window.Game&&window.Game.state==='racing',{},{timeout:45000});
  assert.equal(await mobile.locator('#mobile-controls').isVisible(),true);
  console.log('PASS: mobile touch controls visible in actual race');
  await mobile.close();
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
