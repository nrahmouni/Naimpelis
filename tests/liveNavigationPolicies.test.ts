import { describe, expect, it } from 'vitest';
import { countNewChatMessages, isNearChatEnd } from '../src/components/party/chatScrollPolicy';
import { isSportsZapChannel } from '../src/components/player/quickZappingFilters';
import { formatLocalDateKey, formatLocalKickoffDateLabel, formatLocalKickoffTime, formatMinutesUntilKickoff } from '../src/utils/localMatchTime';
import { getTimelineBlocks } from '../src/components/catalog/epgTimelineGeometry';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Previously chatScrollPolicy.test.ts
describe('chatScrollPolicy', () => {
  describe('room chat scroll policy',()=>{
    it('follows messages only near the end',()=>{
      expect(isNearChatEnd(900,1200,300)).toBe(true);
      expect(isNearChatEnd(820,1200,300)).toBe(true);
      expect(isNearChatEnd(400,1200,300)).toBe(false);
    });
    it('counts new messages despite trimming old history',()=>{
      expect(countNewChatMessages(['b','c','d'],'b')).toBe(2);
      expect(countNewChatMessages(['b','c'],'c')).toBe(0);
      expect(countNewChatMessages(['x'],'b')).toBe(0);
      expect(countNewChatMessages(['x'],null)).toBe(0);
    });
  });
});

// Previously quickZappingFilters.test.ts
describe('quickZappingFilters', () => {
  describe('Quick zapping sports classification', () => {
    it('recognizes actual sports categories even without sports in the title', () => {
      expect(isSportsZapChannel({category:'dazn',id:'ch-1',name:'Canal 1'})).toBe(true);
      expect(isSportsZapChannel({category:'hk_tw_sports',id:'ch-2',name:'Canal 2'})).toBe(true);
    });
    it('distinguishes Movistar sports from entertainment and generalist news', () => {
      expect(isSportsZapChannel({category:'movistar',id:'mplus-laliga',name:'Movistar LaLiga'})).toBe(true);
      expect(isSportsZapChannel({category:'movistar',id:'mplus-estrenos',name:'Movistar Estrenos'})).toBe(false);
      expect(isSportsZapChannel({category:'noticias_deportes',id:'news',name:'Canal 24 Horas'})).toBe(false);
      expect(isSportsZapChannel({category:'noticias_deportes',id:'tdp',name:'Teledeporte'})).toBe(true);
    });
  });
});

// Previously localMatchTime.test.ts
describe('localMatchTime', () => {
  describe('localMatchTime', () => {
    it('formats kickoffMs in the requested timezone without treating fallbackTime as a timezone', () => {
      // 2026-12-12T17:30:00Z is 18:30 in Europe/Madrid (CET, UTC+1)
      const kickoffMs = Date.parse('2026-12-12T17:30:00Z');
      expect(formatLocalKickoffTime(kickoffMs, '17:30', 'Europe/Madrid')).toBe('18:30');
      expect(formatLocalKickoffTime('2026-12-12T17:30:00Z', '18:30', 'Europe/Madrid')).toBe('18:30');
      expect(formatLocalKickoffTime(kickoffMs, '18:30', 'Atlantic/Canary')).toBe('17:30');
    });
  
    it('uses fallbackTime when kickoffSource is missing or invalid', () => {
      expect(formatLocalKickoffTime(undefined, '18:30', 'Europe/Madrid')).toBe('18:30');
      expect(formatLocalKickoffTime('', '21:00', 'Europe/Madrid')).toBe('21:00');
      expect(formatLocalKickoffTime(null, '', 'Europe/Madrid')).toBe('--:--');
    });
  
    it('formats YYYYMMDD date keys in local timezone', () => {
      expect(formatLocalDateKey('2026-12-12T23:30:00Z', 'Europe/Madrid')).toBe('20261213');
      expect(formatLocalDateKey('2026-12-12T17:30:00Z', 'Europe/Madrid')).toBe('20261212');
    });
  
    it('formats kickoff date label with fallback, nowMs, and timezone', () => {
      const nowMs = Date.parse('2026-12-12T15:09:00Z');
      const todayMatchMs = Date.parse('2026-12-12T17:30:00Z');
      const tomorrowMatchMs = Date.parse('2026-12-13T20:00:00Z');
      expect(formatLocalKickoffDateLabel(todayMatchMs, '12 dic', nowMs, 'Europe/Madrid')).toBe('Hoy');
      expect(formatLocalKickoffDateLabel(tomorrowMatchMs, '13 dic', nowMs, 'Europe/Madrid')).toBe('Mañana');
      expect(formatLocalKickoffDateLabel(undefined, 'Mar, 15/12', nowMs, 'Europe/Madrid')).toBe('Mar, 15/12');
    });
  
    it('computes countdown from Unix ms timestamp and hides countdown for past matches', () => {
      const nowMs = Date.parse('2026-12-12T15:10:00Z');
      const kickoffMs = Date.parse('2026-12-12T17:30:00Z'); // 2h 20m ahead
      expect(formatMinutesUntilKickoff(kickoffMs, nowMs)).toBe('En 2h 20m');
      expect(formatMinutesUntilKickoff(nowMs - 60_000, nowMs)).toBe('');
    });
  });
});

// Previously broadcastTimeline.test.ts
describe('broadcastTimeline', () => {
  const native = readFileSync(new URL('../public/tv/tv-hub.js', import.meta.url), 'utf8');
  const geometry = native.slice(native.indexOf('function tvTimelineBlocks('), native.indexOf('function tvTimelineTrackHtml('));
  const getNativeBlocks = runInNewContext(geometry + '\ntvTimelineBlocks;') as (epg: object, start: number, end: number, now: number) => {left: number; width: number; live: boolean}[];
  const item = (title: string, startMs: number, stopMs: number) => ({ title, startMs, stopMs });
  describe('broadcast timeline', () => {
    it('clips real times, keeps gaps, deduplicates entries and marks live programmes', () => {
      const first = item('First', -20, 20);
      const second = item('Second', 40, 100);
      const programmes = [first, second, first, item('Invalid', 30, 20)];
      const blocks = getTimelineBlocks(programmes, 0, 100, 10);
      expect(blocks.map(({leftPct,widthPct,live}) => ({leftPct,widthPct,live}))).toEqual([
        {leftPct:0,widthPct:20,live:true},{leftPct:40,widthPct:60,live:false}
      ]);
      const tv = getNativeBlocks({now:first,next:second,upcoming:programmes},0,100,10);
      expect(tv.map(({left,width,live}) => ({left,width,live}))).toEqual([{left:0,width:20,live:true},{left:40,width:60,live:false}]);
    });
    it('does not fabricate missing programmes or display intervals outside the window', () => {
      expect(getTimelineBlocks([null,item('Outside',200,300)],0,100,50)).toEqual([]);
      expect(getNativeBlocks({upcoming:[item('Outside',200,300)]},0,100,50)).toEqual([]);
      expect(getTimelineBlocks([item('Bad',20,10)],0,100,50)).toEqual([]);
    });
    it('clips overlapping programmes so their visual blocks never overlap', () => {
      const programs = [item('One',0,60),item('Two',50,110)];
      expect(getTimelineBlocks(programs,0,100,70).map(b=>[b.leftPct,b.widthPct])).toEqual([[0,60],[60,40]]);
    });
  });
});
