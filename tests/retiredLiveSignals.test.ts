import { describe, expect, it } from 'vitest';
import { isRetiredMovistarLaLigaOctopusSignal as retired } from '../shared/retiredLiveSignals';
import { rankTdtTracksForTv } from '../src/utils/tvTrackPreferences';
import { getPermanent247SportsMatches } from '../server/routes/sportsHelpers/sportsChannels247';
const sourceUrl='/api/providers/live/octopus-tv/729724.m3u8';
describe('permanent Movistar LaLiga signal removal',()=>{
  it('rejects original and renamed copies in cached channel data',()=>{
    expect(retired({id:'mlaliga-octopus'})).toBe(true);
    expect(retired({id:'game-es-mlaliga-octopus'})).toBe(true);
    expect(retired({label:'Señal 2 M+ LaLiga FHD · Octopus TV'})).toBe(true);
    expect(retired({sourceUrl:sourceUrl+'?cached=1'},'mplus-laliga')).toBe(true);
    expect(retired({sourceUrl,label:'Hypermotion FHD · Octopus TV'},'mplus-hypermotion')).toBe(false);
  });
  it('does not expose the retired source in permanent sports lists or cached TV selection',()=>{
    expect(getPermanent247SportsMatches().flatMap(m=>m.channels).some(t=>retired(t))).toBe(false);
    const tracks=[{id:'mlaliga-octopus',sourceUrl},{id:'other',sourceUrl:'/example.m3u8'}];
    expect(rankTdtTracksForTv('mplus-laliga',tracks,{storage:null,preferredIndex:0}).map(t=>t.origIdx)).toEqual([1]);
  });
});
