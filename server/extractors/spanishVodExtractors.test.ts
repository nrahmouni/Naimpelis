import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { extractMovidyTracksFromHtml } from './bingetrixHelpers/movidyScraper.ts';
import { getGnulaHostPriority } from './gnulaHdExtractor.ts';
import { parseGnulaPlayerPayload } from './vidhideHelpers/animeAv1AndGnulaCompat.ts';
import { parseEmbed69OrMoeTracks } from './vidhideHelpers/embed69AndSeriesKao.ts';

function b64(url: string): string {
  return Buffer.from(url, 'utf8').toString('base64');
}

describe('Spanish VOD/Series extractors', () => {
  it('isolates Movidy episodes without bleeding across <li> items and resolves named episodes by 1-based position', () => {
    const ep1Es = b64('https://nupload.my/watch/ep1-es');
    const ep1Sub = b64('https://nupload.my/watch/ep1-sub');
    const ep2Es = b64('https://nupload.my/watch/ep2-es');
    const ep3Es = b64('https://nupload.my/watch/ep3-es');

    const html = `
      <section id="eps">
        <ul>
          <div>
            <div class="eps-list" data-temp="1">
              <li><div class="ep-img"><img alt="Episodio 1"><div class="ep-players">
                <span class="open play-url" data-url="${ep1Es}">Castellano</span>
                <span class="open play-url" data-url="${ep1Sub}">Subtitulado</span>
              </div></div><h3>Episodio 1</h3></li>
              <li><div class="ep-img"><img alt="Episodio 2"><div class="ep-players">
                <span class="open play-url" data-url="${ep2Es}">Castellano</span>
              </div></div><h3>Episodio 2</h3></li>
              <li><div class="ep-img"><img alt="Einfach Obergeil."><div class="ep-players">
                <span class="open play-url" data-url="${ep3Es}">Castellano</span>
              </div></div><h3>Einfach Obergeil.</h3></li>
            </div>
          </div>
        </ul>
      </section>
    `;

    const ep1Tracks = extractMovidyTracksFromHtml(html, '12-12-12', { season: 1, episode: 1 });
    assert.deepEqual(
      ep1Tracks.map((t) => [t.lang, t.sourceUrl]),
      [
        ['ES', ep1Es],
        ['VOSE', ep1Sub],
      ]
    );

    const ep3Tracks = extractMovidyTracksFromHtml(html, '12-12-12', { season: 1, episode: 3 });
    assert.deepEqual(
      ep3Tracks.map((t) => [t.lang, t.sourceUrl]),
      [['ES', ep3Es]]
    );
  });

  it('ignores Movidy upstream data-url="Array" placeholders cleanly', () => {
    const html = `
      <section id="eps">
        <ul>
          <div class="eps-list" data-temp="1">
            <li><div class="ep-img"><img alt="Episodio 1"><div class="ep-players">
              <span class="open play-url" data-url="Array">Castellano</span>
              <span class="open play-url" data-url="Array">Subtitulado</span>
            </div></div><h3>Episodio 1</h3></li>
          </div>
        </ul>
      </section>
    `;
    const tracks = extractMovidyTracksFromHtml(html, '12-12-12', { season: 1, episode: 1 });
    assert.equal(tracks.length, 0);
  });

  it('ranks working HLS hosts (VidHide/FileLions/StreamWish/Vidara) ahead of broken Byse in GnulaHD', () => {
    assert.ok(
      getGnulaHostPriority('https://vidhidevip.com/e/abc') <
        getGnulaHostPriority('https://bysevepoin.com/e/abc')
    );
    assert.ok(
      getGnulaHostPriority('https://vidara.to/e/abc') <
        getGnulaHostPriority('https://bysevepoin.com/e/abc')
    );

    const parsed = parseGnulaPlayerPayload({
      p: {
        langs: [
          {
            label: 'Castellano',
            servers: [
              { title: 'Servidor 3', src: 'https://bysevepoin.com/e/gap6rtee2n62' },
              { title: 'Servidor 1', src: 'https://vidaraa.cc/e/wy87F11erroIG' },
              { title: 'Servidor 2', src: 'https://vidhidevip.com/e/fast123' },
            ],
          },
        ],
      },
    });
    assert.deepEqual(
      parsed.map((t) => t.sourceUrl),
      [
        'https://vidhidevip.com/e/fast123',
        'https://vidaraa.cc/e/wy87F11erroIG',
        'https://bysevepoin.com/e/gap6rtee2n62',
      ]
    );
  });

  it('demotes Byse below VidHide and Vidara in parseEmbed69OrMoeTracks', () => {
    const challenge = 'testchallenge123';
    const salt = 'testsalt456';
    const key = crypto.createHash('sha256').update(challenge + salt).digest();
    const encrypt = (plain: string) => {
      const iv = Buffer.alloc(16, 7);
      const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
      return Buffer.concat([iv, cipher.update(plain, 'utf8'), cipher.final()]).toString('base64');
    };

    const dataLink = [
      {
        video_language: 'ESP',
        sortedEmbeds: [
          { servername: 'byse', link: encrypt('https://bysevepoin.com/e/dead1') },
          { servername: 'vidara', link: encrypt('https://vidara.to/e/ok2') },
          { servername: 'vidhide', link: encrypt('https://vidhidevip.com/e/ok1') },
        ],
      },
    ];
    const html = `
      <script>
        const LINK_CHALLENGE = "${challenge}";
        const LINK_SALT = "${salt}";
        let dataLink = ${JSON.stringify(dataLink)};
      </script>
    `;

    const tracks = parseEmbed69OrMoeTracks(html, 'tt32375763-1x01');
    assert.deepEqual(
      tracks.map((t) => t.sourceUrl),
      [
        'https://vidhidevip.com/e/ok1',
        'https://vidara.to/e/ok2',
        'https://bysevepoin.com/e/dead1',
      ]
    );
  });
});
