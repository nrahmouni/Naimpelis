import fs from 'fs';
import path from 'path';
import vm from 'vm';
import zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import { buildSignedApkBuffer } from '../server/services/apkBuilderService';
import { CLIENT_APK_VERSION_CODE, CLIENT_APP_VERSION, CLIENT_APP_CHANNEL, CLIENT_APP_NAME, compareSemver, formatAppVersionLabel, formatFooterVersionLabel, parseSemver } from '../src/utils/versionSync';
import { ENV } from '../server/config/env';
import * as acorn from 'acorn';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Previously versionSyncAndTv.test.ts
describe('versionSyncAndTv', () => {
function readDexFromApk(apkBuf: Buffer): string {
  let eocdOff = -1;
  for (let i = apkBuf.length - 22; i >= Math.max(0, apkBuf.length - 65560); i--) {
    if (apkBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff < 0) throw new Error('EOCD not found');
  const cdCount = apkBuf.readUInt16LE(eocdOff + 10);
  let pos = apkBuf.readUInt32LE(eocdOff + 16);

  for (let idx = 0; idx < cdCount; idx++) {
    const compression = apkBuf.readUInt16LE(pos + 10);
    const compressedSize = apkBuf.readUInt32LE(pos + 20);
    const nameLen = apkBuf.readUInt16LE(pos + 28);
    const extraLen = apkBuf.readUInt16LE(pos + 30);
    const commentLen = apkBuf.readUInt16LE(pos + 32);
    const localHeaderOffset = apkBuf.readUInt32LE(pos + 42);
    const name = apkBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    if (name === 'classes.dex') {
      const lNameLen = apkBuf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = apkBuf.readUInt16LE(localHeaderOffset + 28);
      const dataOffset = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const raw = apkBuf.subarray(dataOffset, dataOffset + compressedSize);
      const data = compression === 0 ? raw : zlib.inflateRawSync(raw);
      return data.toString('utf8');
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('classes.dex not found in APK');
}

describe('Cross-Platform Version Control & Google TV 10-Foot UI', () => {
  it('keeps client version synced with server ENV release metadata', () => {
    expect(CLIENT_APP_VERSION).toBe('1.0.0');
    expect(CLIENT_APP_VERSION).toBe(ENV.appVersionName);
    expect(CLIENT_APK_VERSION_CODE).toBe(ENV.appVersionCodeMobile);
    expect(ENV.appVersionCodeTv).toBeGreaterThanOrEqual(100);
  });

  it('embeds apkv query version tracking into signed Mobile & Google TV APKs', () => {
    const mobileDex = readDexFromApk(buildSignedApkBuffer('mobile', 'https://naimcine.example.app'));
    const tvDex = readDexFromApk(buildSignedApkBuffer('tv', 'https://naimcine.example.app'));

    expect(mobileDex).toContain(
      `https://naimcine.example.app/?platform=android&web=1&apkv=${ENV.appVersionCodeMobile}`
    );
    expect(tvDex).toContain(
      `https://naimcine.example.app/tv?platform=googletv&apkv=${ENV.appVersionCodeTv}`
    );
  });

  it('serves valid ES5 JavaScript in public/tv-receiver.html with D-Pad Hub + World TV merge + OTA sync', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const htmlPath = path.join(publicDir, 'tv-receiver.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    const scriptMatches = Array.from(
      html.matchAll(/<script\s+(?:defer\s+)?src="(\/tv\/[^"?]+\.js)(?:\?[^"]*)?"(?:\s+defer)?\s*><\/script>/gi)
    );
    expect(scriptMatches.length).toBeGreaterThanOrEqual(5);

    const jsSources = scriptMatches.map((m) => {
      const scriptFile = path.join(publicDir, m[1].replace(/^\//, ''));
      const code = fs.readFileSync(scriptFile, 'utf8');
      expect(() => new vm.Script(code)).not.toThrow();
      return code;
    });

    const combined = `${html}\n${jsSources.join('\n')}`;
    expect(combined).toContain('id="tv-hub-screen"');
    expect(combined).toContain('id="pairing-screen"');
    expect(combined).toContain('id="tv-series-modal"');
    expect(combined).toContain('/api/app/latest?platform=tv');
    expect(combined).toContain('/api/catalog/latest-releases');
    expect(combined).toContain('/api/catalog/world-tv');
    expect(combined).toContain('/api/catalog/tv/');
    expect(combined).toContain('moveFocusDirection');
    expect(combined).toContain('is-smart-tv');
    expect(combined).toContain('createDocumentFragment');
    expect(combined).toContain('updateTdtEpgCardsInPlace');
    expect(combined).toContain('liveSyncDurationCount: isLive ? (smartTv ? 3 : (isDvbLive ? 2 : 3)) : 3');
  });
});
});

// Previously versioningAndStableUpdate.test.ts
describe('versioningAndStableUpdate', () => {
describe('Riffan TV 1.0 (1.0.0) Semantic Versioning & Safe Update Flow', () => {
  it('aligns package.json, backend ENV, PWA manifests, client bundle, and Smart TV receiver to 1.0.0', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.version).toBe('1.0.0');
    expect(ENV.appVersionName).toBe('1.0.0');
    expect(CLIENT_APP_NAME).toBe('Riffan TV');
    expect(CLIENT_APP_VERSION).toBe('1.0.0');
    expect(CLIENT_APP_CHANNEL).toBe('stable');
    expect(CLIENT_APK_VERSION_CODE).toBe(100);
    expect(formatAppVersionLabel()).toBe('Riffan TV v1.0.0');
    expect(formatFooterVersionLabel()).toBe('Riffan TV · v1.0.0');

    const webManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8')
    );
    expect(webManifest.name).toBe('Riffan TV');
    expect(webManifest.version).toBe('1.0.0');
    expect(webManifest.theme_color).toBe('#000000');

    const musicManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/music-manifest.webmanifest'), 'utf8')
    );
    expect(musicManifest.version).toBe('1.0.0');

    const tvHtml = fs.readFileSync(path.resolve(process.cwd(), 'public/tv-receiver.html'), 'utf8');
    expect(tvHtml).toContain('Riffan TV v1.0.0');

    const tvI18n = fs.readFileSync(path.resolve(process.cwd(), 'public/tv/tv-i18n.js'), 'utf8');
    expect(tvI18n).toContain("var TV_WEB_VERSION = '1.0.0';");
  });

  it('parses and compares semantic versions (MAJOR.MINOR.PATCH) accurately', () => {
    expect(parseSemver('1.0.0')).toEqual({ major: 1, minor: 0, patch: 0 });
    expect(parseSemver('v1.2.15')).toEqual({ major: 1, minor: 2, patch: 15 });
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('1.1.0', '1.0.9')).toBe(1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
  });

  it('exposes /api/version and renders discreet OLED version badges on Home, Settings, and /admin', () => {
    const healthSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/routes/health.ts'), 'utf8');
    expect(healthSrc).toContain("app.get('/api/version'");
    expect(healthSrc).toContain("appName: 'Riffan TV'");

    const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EntryHomeScreen.tsx'), 'utf8');
    expect(homeSrc).toContain('formatAppVersionLabel');

    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/profile/ProfileAccountSettingsCard.tsx'),
      'utf8'
    );
    expect(settingsSrc).toContain('formatAppVersionLabel');
    expect(settingsSrc).toContain('checkRemoteAppVersion');

    const footerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/AppFooter.tsx'),
      'utf8'
    );
    expect(footerSrc).toContain('formatFooterVersionLabel');
    expect(footerSrc).not.toMatch(/v3\.0/i);

    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/admin/AdminConsolePage.tsx'),
      'utf8'
    );
    expect(adminSrc).toContain('formatFooterVersionLabel(snapshot?.version || CLIENT_APP_VERSION)');

    const swRouteSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'server/routes/systemMiscRoutes.ts'),
      'utf8'
    );
    expect(swRouteSrc).toContain('caches.keys()');
    expect(swRouteSrc).toContain('SW_APP_VERSION');
  });

  it('keeps public/tv/tv-state.js and public/tv/tv-i18n.js strictly ES5-compatible', () => {
    for (const file of ['tv-state.js', 'tv-i18n.js']) {
      const code = fs.readFileSync(path.resolve(process.cwd(), 'public/tv', file), 'utf8');
      expect(() => {
        acorn.parse(code, { ecmaVersion: 5, sourceType: 'script' });
      }, `ES5 parse failed for public/tv/${file}`).not.toThrow();
    }
  });
});
});

// Previously tvPlaybackTransitions.test.ts
describe('tvPlaybackTransitions', () => {
const source=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
const loader=source.slice(source.indexOf('var ytApiCallbacksQueue'),source.indexOf('var tvNativeHlsAttemptActive'));
function fixture(){
  const loads:string[]=[], errors:string[]=[],timers=new Map<number,()=>void>();let next=0, playerOptions:any, script:any;
  const player={loadVideoById:(v:{videoId:string})=>loads.push(v.videoId),pauseVideo(){},stopVideo(){},setVolume(){}};
  const context:any={window:{},document:{getElementById:()=>script,createElement:()=>({}),head:{appendChild:(tag:any)=>{script=tag;tag.parentNode={removeChild(){script=null;}};}}},setTimeout:(fn:()=>void)=>{timers.set(++next,fn);return next;},clearTimeout:(id:number)=>timers.delete(id),currentMode:'youtube',currentUrl:'A',currentVolume:1,ytPlayer:null,ytReady:false,standbyOverlay:{style:{}},hudTitle:{textContent:'Title'},tvT:(x:string)=>x,showStandbyError:()=>errors.push('standby'),triggerPlaybackFailover:()=>errors.push('failover')};
  runInNewContext(loader,context);
  const apiReady=()=>{context.window.YT={Player:function(_id:string,options:any){playerOptions=options;return player;}};context.window.onYouTubeIframeAPIReady();};
  return {context,loads,errors,timers,apiReady,ready:()=>playerOptions.events.onReady({target:player})};
}
describe('TV asynchronous playback transitions',()=>{
  it('only loads the latest request when the API becomes ready',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);
    f.context.currentUrl='B';f.context.loadYouTubeVideo('B',20,true);f.apiReady();f.ready();
    expect(f.loads).toEqual(['B']);expect(f.errors).toEqual([]);
  });
  it('does not start a pending YouTube player after switching to direct playback',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);f.context.currentMode='direct';f.apiReady();
    expect(f.loads).toEqual([]);expect(f.errors).toEqual([]);
  });
  it('reports an API timeout only for the current video',()=>{
    const f=fixture();f.context.loadYouTubeVideo('A',0,true);
    const cb=[...f.timers.values()][0];cb();
    expect(f.errors).toEqual(['standby']);
  });
});
});
