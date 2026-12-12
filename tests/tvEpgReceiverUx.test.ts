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
