import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../public/tv/tv-hub.js', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('var tvEpgLastUpdate'), source.indexOf('var SVG_ICON_PLAY'));
const methods = source.slice(source.indexOf('function updateTdtEpgCardsInPlace'), source.indexOf('// Instant cold-boot'));

function receiver() {
  const status = { textContent: '' };
  const now = { textContent: '' };
  const next = { textContent: '' };
  const fill = { parentNode: { style: { display: '' } }, style: { width: '' } };
  const row = {
    getAttribute: (name: string) => name === 'data-epg-channel-id' ? 'ch1' : null,
    querySelector: (selector: string) => selector.includes('timeline-track') ? null : selector.includes('fill') ? fill : selector.includes('next') ? next : now,
  };
  const requests: { url: string; done: (error: Error | null, data?: unknown) => void }[] = [];
  const ctx = {
    document: { documentElement: { lang: 'es' }, getElementById: () => status },
    catalogData: { epg: {}, loaded: true },
    hubDynamicContent: { querySelectorAll: (selector: string) => selector.includes('timeline-hours') ? [] : [row] },
    activeHubTab: 'tdt',
    xhrJson: (_method: string, url: string, _payload: unknown, done: (error: Error | null, data?: unknown) => void) => requests.push({ url, done }),
  };
  const refresh = runInNewContext(helpers + '\n' + methods + '\nloadLiveEpg;', ctx) as (force?: boolean) => void;
  return { refresh, requests, status, now, next, fill };
}

describe('native TV guide UX', () => {
  it('deduplicates requests and updates now, next and true zero progress in place', () => {
    const r = receiver();
    r.refresh();
    r.refresh();
    expect(r.requests).toHaveLength(1);
    r.requests[0].done(null, { epg: { ch1: { now: { title: 'Programa' }, next: { title: 'Siguiente', startLabel: '20:00' }, progressPct: 0 } } });
    expect(r.now.textContent).toBe('Programa');
    expect(r.next.textContent).toContain('20:00');
    expect(r.fill.style.width).toBe('0%');
    expect(r.status.textContent).toContain('Actualizada:');
  });

  it('keeps the previous snapshot on failure and supports explicit retry', () => {
    const r = receiver();
    r.refresh();
    r.requests[0].done(null, { epg: { ch1: { now: { title: 'Programa' }, progressPct: 50 } } });
    r.refresh(true);
    expect(r.requests[1].url).toBe('/api/epg/live?refresh=1');
    r.requests[1].done(new Error('offline'));
    expect(r.status.textContent).toBe('Guía desactualizada');
    expect(r.now.textContent).toBe('Programa');
    expect(r.fill.style.width).toBe('50%');
  });

  it('does not invent a programme or leave stale progress when the channel has no EPG', () => {
    const r = receiver();
    r.refresh();
    r.requests[0].done(null, { epg: { ch1: { now: { title: 'Programa' }, next: { title: 'Otro' }, progressPct: 60 } } });
    r.refresh();
    r.requests[1].done(null, { epg: {} });
    expect(r.now.textContent).toBe('Sin programación confirmada');
    expect(r.fill.parentNode.style.display).toBe('none');
    expect(r.next.textContent).toBe('');
  });
});

describe('native TV living-room search and navigation', () => {
  it('ignores a late result after the user searches for something else', () => {
    const search = source.slice(source.indexOf('var tvSearchSequence'), source.indexOf('function appendTvCinemaTabs'));
    const requests: { done: (error: Error | null, data?: unknown) => void }[] = [];
    const catalogData = { searchQuery: '', searchResults: [], searching: false };
    const ctx = {
      activeHubTab: 'search', activeScreen: 'hub', activeTvLang: 'es', catalogData,
      renderHubContent: () => {}, filterTdtChannels: () => [],
      xhrJson: (_m: string, _url: string, _p: unknown, done: (error: Error | null, data?: unknown) => void) => requests.push({ done }),
    };
    const run = runInNewContext(search + '\nrunTvSearch;', ctx) as (q: string) => void;
    run('old'); run('new');
    requests[2].done(null, { movies: [{ title: 'New' }] });
    requests[3].done(null, { series: [] });
    requests[0].done(null, { movies: [{ title: 'Old' }] });
    requests[1].done(null, { series: [] });
    expect(catalogData.searchResults).toEqual([{ title: 'New' }]);
    expect(catalogData.searching).toBe(false);
  });
  it('keeps cinema navigation and the living-room stylesheet on the isolated receiver', () => {
    const html = readFileSync(new URL('../public/tv-receiver.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../public/tv/tv-living-room.css', import.meta.url), 'utf8');
    expect(html).toContain('/tv/tv-living-room.css');
    expect(html.match(/data-tab="movies"/g)).toHaveLength(1);
    expect(html.match(/data-tab="series"/g)).toHaveLength(1);
    expect(source).toContain('appendTvCinemaTabs(hubDynamicContent)');
    expect(css).toContain('@media(min-width:900px)');
    expect(css).not.toContain('backdrop-filter');
  });
});

describe('native TV shares mobile catalogue and movie requests', () => {
  it('merges all four live buckets with base precedence and keeps the original tracks', () => {
    const merge = source.slice(source.indexOf('function mergeTvLiveCatalog'), source.indexOf('function channelMatchesCategoryFilter'));
    const base = { id: 'a', channels: [{ sourceUrl: '/stream' }] };
    const catalogData = { tdtBase: [base], rbtvChannels: [{ id: 'a' }, { id: 'b' }], belixChannels: [{ id: 'c' }], worldTv: [{ id: 'd' }], tdt: [] };
    runInNewContext(merge + '\nmergeTvLiveCatalog();', { catalogData, getChannelPriorityRank: () => 0 });
    expect(catalogData.tdt).toEqual([base, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
  });
  it('uses the same movie extraction fields as mobile', () => {
    const player = readFileSync(new URL('../public/tv/tv-player-modes.js', import.meta.url), 'utf8');
    const helper = player.slice(player.indexOf('function buildTvMovieRequest'), player.indexOf('function playMovieOnTv'));
    const build = runInNewContext(helper + '\nbuildTvMovieRequest;', {}) as (movie: object, lang: string) => string;
    const params = new URLSearchParams(build({ title: 'Example', tmdbId: 42, originalTitle: 'Original', year: '2025', directPlaybackUrl: '/direct', gnulaUrl: '/source' }, 'LAT'));
    expect(Object.fromEntries(params)).toMatchObject({ mediaType: 'movie', tmdbId: '42', url: '/source', directUrl: '/direct', gnulaUrl: '/source', preferLang: 'LAT', origTitle: 'Original', year: '2025' });
  });
});

describe('native TV music uses shared mobile contracts', () => {
  const script = readFileSync(new URL('../public/tv/tv-living-features.js', import.meta.url), 'utf8');
  it('passes track resolution metadata to the shared music endpoint', () => {
    const build = runInNewContext(script + '\ntvMusicTrackParams;', {}) as (track: object) => string;
    expect(Object.fromEntries(new URLSearchParams(build({ id: '42', title: 'Track', artist: { name: 'Artist' }, durationSec: 123, youtubeVideoId: 'vid', isrc: 'id' })))).toMatchObject({ trackId: '42', title: 'Track', artist: 'Artist', duration: '123', preferAudio: '1', ytId: 'vid', isrc: 'id' });
  });
  it('prefers full audio and labels a preview rather than passing a YouTube video as audio', () => {
    const resolve = runInNewContext(script + '\ntvMusicSource;', {}) as (data: object, track: object) => unknown;
    expect(resolve({ sourceType: 'youtube', alternatives: [{ sourceType: 'audio-mp3', fullLength: true, proxiedUrl: '/api/music/stream-proxy?url=audio' }] }, {})).toMatchObject({ preview: false, hls: false });
    expect(resolve({ sourceType: 'youtube' }, { previewUrl: 'https://example.com/preview.mp3' })).toMatchObject({ preview: true });
    expect(resolve({ sourceType: 'youtube' }, {})).toBeNull();
  });
});

describe('native TV page layout and library identity', () => {
  it('uses the mobile canonical ID format for movie, episode and favorite records', () => {
    const script = readFileSync(new URL('../public/tv/tv-library.js', import.meta.url), 'utf8');
    const helpers = runInNewContext(script + '\n({key:tvLibraryKey,resume:tvHistoryResume});', {}) as { key: (item: object, history: boolean) => string; resume: (sec: number, duration: number) => number };
    expect(helpers.key({tmdbId:42,mediaType:'movie'},true)).toBe('movie-42');
    expect(helpers.key({tmdbId:42,mediaType:'tv',season:2,episode:3},true)).toBe('tv-42-2-3');
    expect(helpers.key({tmdbId:42,mediaType:'tv'},false)).toBe('series-42');
    expect(helpers.resume(970,1000)).toBe(0);
    expect(helpers.resume(350,1000)).toBe(350);
  });
  it('uses bounded pages instead of unbounded horizontal rails', () => {
    const helper = source.slice(source.indexOf('function tvShelfPageSize'), source.indexOf('function appendSection'));
    const size = runInNewContext(helper + '\ntvShelfPageSize;', {}) as (kind: string, full: boolean, width: number) => number;
    expect(size('media',false,1200)).toBe(9);
    expect(size('tdt',true,1200)).toBe(12);
    expect(size('media',false,0)).toBe(1);
    expect(source).toContain('tv-paged-grid');
  });
});

describe('native TV VOD retry', () => {
  it('replays the original request rather than trying an unrelated live source', () => {
    const script = readFileSync(new URL('../public/tv/tv-player-modes.js', import.meta.url), 'utf8');
    const helper = script.slice(script.indexOf('function retryTvVodRequest'),script.indexOf('function playLocalStream'));
    const calls: unknown[][] = [];
    const ctx = {tvLastVodRequest:{title:'Movie',subtitle:'ES',query:'mediaType=movie',history:{id:'movie-1'},resume:90},isLocalPlayback:true,activeLiveChannel:null,playLocalStream:(...args:unknown[])=>calls.push(args)};
    const retry = runInNewContext(helper+'\nretryTvVodRequest;',ctx) as ()=>boolean;
    expect(retry()).toBe(true);
    expect(calls[0]).toEqual(['Movie','ES','mediaType=movie',{id:'movie-1'},90]);
    expect(runInNewContext(helper+'\nretryTvVodRequest();',{...ctx,activeLiveChannel:{id:'live'}})).toBe(false);
  });
});

describe('Google TV live buffering recovery', () => {
  it('allows extra time for the live buffer and avoids premature reloads', () => {
    const core=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
    const helper=core.slice(core.indexOf('function tvLiveRecoveryStage'),core.indexOf('function startLiveStallMonitor'));
    const stage=runInNewContext(helper+'\ntvLiveRecoveryStage;',{}) as (elapsed:number,attempted:boolean,google:boolean)=>number;
    expect(stage(6000,false,true)).toBe(0);
    expect(stage(9000,false,true)).toBe(1);
    expect(stage(14000,true,true)).toBe(0);
    expect(stage(20000,true,true)).toBe(2);
    expect(stage(6000,false,false)).toBe(1);
  });
});

describe('Android TV gap recovery and GPU processing', () => {
  it('only skips tiny gaps into already downloaded media', () => {
    const core=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
    const helper=core.slice(core.indexOf('function tvNextBufferedGap'),core.indexOf('function startLiveStallMonitor'));
    const jump=runInNewContext(helper+'\ntvNextBufferedGap;',{}) as (r:object,t:number)=>number|null;
    const ranges={length:2,start:(i:number)=>[0,10.3][i],end:(i:number)=>[10,20][i]};
    expect(jump(ranges,10)).toBeCloseTo(10.33);
    expect(jump(ranges,8)).toBeNull();
    expect(jump(ranges,20)).toBeNull();
    expect(jump(ranges,9)).toBeNull();
  });
  it('does not automatically enable video filters for Android TV sport', () => {
    const state=readFileSync(new URL('../public/tv/tv-state.js',import.meta.url),'utf8');
    const helper=state.slice(state.indexOf('function resolveTvEffectiveHdrPreset'),state.indexOf('function applyTvHdrEnhancerPreset'));
    const ctx={isGoogleTvDevice:true,savedTvHdrPreset:'auto',tvHdrManualOverride:false,isSportsChannelOrTitle:()=>true,normalizeTvHdrPreset:(x:string)=>x};
    expect(runInNewContext(helper+'\nresolveTvEffectiveHdrPreset("Sport","",null);',ctx)).toBe('off');
    expect(runInNewContext(helper+'\nresolveTvEffectiveHdrPreset("Sport","",null);',{...ctx,savedTvHdrPreset:'cine',tvHdrManualOverride:true})).toBe('cine');
  });
});

describe('Android TV playback path and health', () => {
  const script=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
  const helper=script.slice(script.indexOf('function tvShouldForceAac'),script.indexOf('function markVideoFrameActive'));
  it('does not request blanket AAC conversion for Android TV', () => {
    const force=runInNewContext(helper+'\ntvShouldForceAac;',{}) as (url:string,smart:boolean,google:boolean)=>boolean;
    expect(force('/api/hls-proxy/stream.m3u8?abs=1',true,true)).toBe(false);
    expect(force('/api/hls-proxy/stream.m3u8?abs=1',true,false)).toBe(true);
    expect(force('/api/hls-proxy/stream.m3u8?aac=1',true,false)).toBe(false);
    expect(force('/api/dvb-live/test',true,true)).toBe(false);
  });
  it('measures only buffered time contiguous with current playback', () => {
    const ahead=runInNewContext(helper+'\ntvBufferedAhead;',{}) as (video:object)=>number;
    const buffered={length:2,start:(i:number)=>[0,20][i],end:(i:number)=>[10,30][i]};
    expect(ahead({currentTime:7,buffered})).toBe(3);
    expect(ahead({currentTime:15,buffered})).toBe(0);
    expect(ahead({currentTime:29,buffered})).toBe(1);
  });
});

describe('bounded TV live resynchronisation', () => {
  const script=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
  const helper=script.slice(script.indexOf('function tvCanAutoResync'),script.indexOf('function startLiveStallMonitor'));
  it('limits automatic retunes across decoder reloads, resets for another channel', () => {
    const allow=runInNewContext(helper+'\ntvCanAutoResync;',{}) as (s:object,k:string,n:number)=>boolean;
    const s={key:'',attempts:[],last:0};
    expect(allow(s,'boing',100000)).toBe(true);
    expect(allow(s,'boing',105000)).toBe(false);
    expect(allow(s,'boing',120000)).toBe(true);
    expect(allow(s,'boing',140000)).toBe(true);
    expect(allow(s,'boing',160000)).toBe(false);
    expect(allow(s,'clan',160000)).toBe(true);
  });
  it('resolves the selected channel again without touching paired playback', () => {
    const calls: unknown[][]=[];
    const ch={id:'boing',name:'Boing'};
    const ctx={activeScreen:'player',currentIsLive:true,isLocalPlayback:true,isPaired:false,activeLiveChannel:ch,autoFailoverLock:false,activeLiveTrackIdx:2,currentUrl:'/live',tvAutoResyncState:{key:'',attempts:[],last:0},clearTvChannelBadTracks:()=>{},playTdtChannelOnTv:(...args:unknown[])=>calls.push(args)};
    expect(runInNewContext(helper+'\ntryTvAutoResync();',ctx)).toBe(true);
    expect(calls[0]).toEqual([ch,2,true]);
    expect(runInNewContext(helper+'\ntryTvAutoResync();',{...ctx,isPaired:true})).toBe(false);
  });
});


describe('Riffan Lounge TV navigation', () => {
  it('moves only among visible rail entries and stops at boundaries', () => {
    const nav = readFileSync(new URL('../public/tv/tv-nav-voice.js', import.meta.url), 'utf8');
    const helper = nav.slice(nav.indexOf('function tvNextMenuEntry'), nav.indexOf('var tvLastContentFocus'));
    const next = runInNewContext(helper + '\ntvNextMenuEntry;', {}) as (items: object[], active: object, dir: string) => object | null;
    const items = [{ id: 'home' }, { id: 'movies' }, { id: 'series' }, { id: 'tdt' }];
    expect(next(items, items[1], 'down')).toBe(items[2]);
    expect(next(items, items[0], 'up')).toBeNull();
    expect(next(items, items[3], 'down')).toBeNull();
    expect(next(items, items[2], 'up')).toBe(items[1]);
  });
  it('uses the existing native receiver and keeps legacy navigation out of the D-pad path', () => {
    const html = readFileSync(new URL('../public/tv-receiver.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../public/tv/tv-density.css', import.meta.url), 'utf8');
    expect(html).toContain('data-tab="series" tabindex="0"');
    expect(html).toContain('data-tab="games" tabindex="-1" hidden');
    expect(html).toContain('data-tab="music" tabindex="-1" hidden');
    expect(html).toContain('tv-lounge-topbar');
    expect(css).toContain('.tv-legacy-nav {display:none!important;}');
    expect(source).toContain('btn-hero-details');
    expect(source).not.toContain('btn-hero-surprise');
    expect(source).toContain('list.tvMovePage');
  });
});


describe('Samsung decoder freeze recovery', () => {
  const script=readFileSync(new URL('../public/tv/tv-player-core.js', import.meta.url),'utf8');
  const helper=script.slice(script.indexOf('function tvReadFrameCount'),script.indexOf('function tvSetUserPlaybackIntent'));
  it('detects frozen frame counters even when audio keeps advancing', () => {
    const freeze=runInNewContext(helper+'\ntvFrameFreezeMs;',{}) as (s:object,count:number|null,now:number)=>number;
    const state={count:null,since:0};
    expect(freeze(state,120,1000)).toBe(0);
    expect(freeze(state,120,7000)).toBe(6000);
    expect(freeze(state,121,8500)).toBe(0);
    expect(freeze(state,null,15000)).toBe(0);
    expect(freeze(state,0,18000)).toBe(0);
  });
  it('supports standard and older Samsung frame counters', () => {
    const frames=runInNewContext(helper+'\ntvReadFrameCount;',{}) as (v:object)=>number|null;
    expect(frames({getVideoPlaybackQuality:()=>({totalVideoFrames:50,droppedVideoFrames:3})})).toBe(47);
    expect(frames({webkitDecodedFrameCount:40,webkitDroppedFrameCount:2})).toBe(38);
    expect(frames({webkitDecodedFrameCount:0})).toBeNull();
    expect(frames({})).toBeNull();
  });
  it('preserves explicit remote pauses and excludes paired sessions from Samsung-specific recovery', () => {
    const nav=readFileSync(new URL('../public/tv/tv-nav-voice.js', import.meta.url),'utf8');
    expect(nav).toContain('tvSetUserPlaybackIntent(false); videoEl.pause();');
    expect(script).toContain('!tvLivePlayRequested ||');
    expect(script).toContain('samsung && isLocalPlayback && !isPaired');
    expect(script).toContain('if (freezeMs >= 6000)');
    expect(script).toContain('Do not count audio-only clock progress as a healthy video streak.');
  });
});
