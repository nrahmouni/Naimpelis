import { describe, expect, it } from 'vitest';
import { isSportsZapChannel } from '../src/components/player/quickZappingFilters';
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
