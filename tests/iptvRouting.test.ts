import { afterEach, describe, expect, it } from 'vitest';
import {
  buildEpgXmlUrl,
  buildM3uPlaylistUrl,
  buildShortInviteUrl,
  buildTvPairingUrl,
  extractRoomCodeFromInput,
  getDisplayAppHost,
  parseRoomFromWindow,
  PUBLIC_PRODUCTION_DOMAIN,
} from '../src/utils/shortLink';
import { buildCanonicalShareUrl } from '../src/shared/dedicatedRoutes';
import { lookupRifTranslation, RIF_DICTIONARY } from '../src/utils/rifTranslations';

const FORBIDDEN_TAMAZIGHT_NEOLOGISMS =
  /\b(isura|imazraren|tiliẓri|tiliẓriyin|adras|amsawal|amiḍan|iɣewwaren)\b/i;

function mockWindowLocation(pathname: string, search = '', hostname = 'ais-dev-preview.run.app') {
  (globalThis as unknown as { window: Record<string, unknown> }).window = {
    location: {
      pathname,
      search,
      hostname,
      host: hostname,
      origin: `https://${hostname}`,
    },
  };
}

describe('IPTV M3U/EPG Routing & Riffian Dictionary Integrity', () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it('recognizes /tv and reserved routes rather than room codes', () => {
    mockWindowLocation('/tv');
    expect(parseRoomFromWindow()).toMatchObject({
      roomId: '',
      isTvPairLobby: true,
    });

    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/')).toBe('');
    expect(extractRoomCodeFromInput('riffantv.duckdns.org')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/tv')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/directo')).toBe('');
    expect(extractRoomCodeFromInput('https://riffantv.duckdns.org/room/k8x4')).toBe('k8x4');
    expect(extractRoomCodeFromInput('riffantv.duckdns.org/room/k8x4')).toBe('k8x4');
  });

  it('generates clean riffantv.duckdns.org public URLs for /tv, /riffantv.m3u and /epg.xml', () => {
    mockWindowLocation('/tv', '', 'ais-dev-demo-test.run.app');
    expect(PUBLIC_PRODUCTION_DOMAIN).toBe('riffantv.duckdns.org');
    expect(getDisplayAppHost()).toBe('riffantv.duckdns.org');
    expect(buildTvPairingUrl()).toBe('https://riffantv.duckdns.org/tv');
    expect(buildM3uPlaylistUrl(false)).toBe('https://riffantv.duckdns.org/riffantv.m3u');
    expect(buildM3uPlaylistUrl(true)).toBe('https://riffantv.duckdns.org/riffantv.m3u?download=1');
    expect(buildEpgXmlUrl(false)).toBe('https://riffantv.duckdns.org/epg.xml');
    expect(buildEpgXmlUrl(true)).toBe('https://riffantv.duckdns.org/epg.xml?download=1');
  });

  it('builds clean https://riffantv.duckdns.org/... canonical share URLs even from preview or localhost hosts', () => {
    for (const host of ['ais-pre-demo.run.app', 'localhost', 'riffantv.duckdns.org']) {
      mockWindowLocation('/cine', '', host);
      expect(getDisplayAppHost()).toBe('riffantv.duckdns.org');
      expect(buildShortInviteUrl('')).toBe('https://riffantv.duckdns.org/');
      expect(buildShortInviteUrl('k8x4')).toBe('https://riffantv.duckdns.org/room/k8x4');
      expect(buildCanonicalShareUrl({ kind: 'home' })).toBe('https://riffantv.duckdns.org/');
      expect(
        buildCanonicalShareUrl({ kind: 'movie', tmdbId: 550, title: 'Fight Club' })
      ).toBe('https://riffantv.duckdns.org/pelicula/550-fight-club');
      expect(
        buildCanonicalShareUrl({
          kind: 'series',
          tmdbId: 1399,
          title: 'Game of Thrones',
          season: 1,
          episode: 3,
        })
      ).toBe('https://riffantv.duckdns.org/serie/1399-game-of-thrones/t1/e3');
      expect(
        buildCanonicalShareUrl({ kind: 'channel', id: 'la-1', name: 'La 1' })
      ).toBe('https://riffantv.duckdns.org/la-1');
      expect(buildCanonicalShareUrl({ kind: 'pack', packSlug: 'dazn' })).toBe(
        'https://riffantv.duckdns.org/dazn'
      );
      expect(
        buildCanonicalShareUrl({
          kind: 'match',
          homeTeam: 'FC Barcelona',
          awayTeam: 'Real Madrid',
        })
      ).toBe('https://riffantv.duckdns.org/partido/fc-barcelona-vs-real-madrid');
      expect(buildCanonicalShareUrl({ kind: 'game', gameId: 'pool' })).toBe(
        'https://riffantv.duckdns.org/juegos/billar'
      );
      expect(buildCanonicalShareUrl({ kind: 'world', world: 'music' })).toBe(
        'https://riffantv.duckdns.org/musica'
      );
    }
  });

  it('preserves authentic Tarifit UI copy without artificial Tamazight neologisms', () => {
    expect(lookupRifTranslation('M3U List & EPG XML')).not.toMatch(FORBIDDEN_TAMAZIGHT_NEOLOGISMS);
    for (const val of Object.values(RIF_DICTIONARY)) {
      expect(val).not.toMatch(FORBIDDEN_TAMAZIGHT_NEOLOGISMS);
    }
  });
});
