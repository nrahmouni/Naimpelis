// Play the real local game using Chromium; no API or external assets.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve('public/games/riffan-racing');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  const filename=path.resolve(root,'.'+(p==='/'?'/index.html':p));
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
