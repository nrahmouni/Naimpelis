// Tests del lote "100 cosas top" — Riffan TV:
//  · #1  Erradicación del headend muerto 90.163.85.113:8093 de todas las listas
//  · #6  Ningún canal queda listado sin señal viable
//  · #15 Reaper DVB con inactividad de 45s (antes 90s)
//  · #11 Timeouts de fuentes secundarias en la franja 2.5–3.5s
import { describe, expect, it } from 'vitest';
import { SPANISH_TDT_CHANNELS } from '../server/data/tdtChannels.ts';
import {
  isDeadHeadendUrl,
  stripDeadHeadendSignals,
  DEAD_TDT_HEADEND_MARKER,
} from '../server/data/deadHeadendSignals.ts';
import type { SpanishTdtChannelDef } from '../server/data/tdtTypes.ts';
import { DVB_SESSION_IDLE_MS } from '../server/services/dvbLiveSessionStore.ts';
import { SECONDARY_SOURCE_PROBE_TIMEOUT_MS } from '../shared/playbackRequestTiming.ts';

const DEAD_MARKER_RE = new RegExp(DEAD_TDT_HEADEND_MARKER.replace(/\./g, '\\.'));

function allSignalUrls(list: SpanishTdtChannelDef[]): string[] {
  return list.flatMap((ch) => (ch.channels || []).map((sig) => String(sig.sourceUrl || '')));
}

describe('#1 erradicación del headend muerto 90.163.85.113:8093', () => {
  it('leaves no dead-headend signal in the aggregated Spanish TDT registry', () => {
    const dead = allSignalUrls(SPANISH_TDT_CHANNELS).filter((u) => DEAD_MARKER_RE.test(u));
    expect(dead).toEqual([]);
  });

  it('#6 leaves no channel listed without at least one viable signal', () => {
    for (const ch of SPANISH_TDT_CHANNELS) {
      expect(
        Array.isArray(ch.channels) && ch.channels.length > 0,
        `Channel ${ch.id} must not be listed without signals`
      ).toBe(true);
    }
  });

  it('stripDeadHeadendSignals removes dead signals, drops emptied channels and is a no-op on clean lists', () => {
    const clean: SpanishTdtChannelDef[] = [
      {
        id: 'x-clean',
        dial: 1,
        name: 'Clean',
        shortMark: 'CLN',
        brandTone: '#000000',
        network: 'n',
        category: 'generalistas',
        quality: '1080p',
        description: 'd',
        channels: [
          { id: 's1', label: 'L', lang: 'ES', sourceUrl: '/api/belix/stream/1.m3u8', resolverType: 'direct_hls' },
        ],
      },
    ];
    expect(stripDeadHeadendSignals(clean)).toBe(clean); // misma referencia, sin alloc

    const mixed: SpanishTdtChannelDef[] = [
      {
        id: 'x-mixed',
        dial: 2,
        name: 'Mixed',
        shortMark: 'MIX',
        brandTone: '#000000',
        network: 'n',
        category: 'generalistas',
        quality: '1080p',
        description: 'd',
        channels: [
          { id: 'dead-raw', label: 'L', lang: 'ES', sourceUrl: `http://${DEAD_TDT_HEADEND_MARKER}:8093/stream/1/index.m3u8`, resolverType: 'tdt_hls' },
          { id: 'dead-prox', label: 'L', lang: 'ES', sourceUrl: `/api/hls-proxy?url=http%3A%2F%2F${DEAD_TDT_HEADEND_MARKER}%3A8093%2Fstream%2F2%2Findex.m3u8&aac=1`, resolverType: 'direct_hls' },
          { id: 'alive', label: 'L', lang: 'ES', sourceUrl: '/api/providers/live/shark-pro/1.m3u8', resolverType: 'tdt_hls' },
        ],
      },
      {
        id: 'x-dead-only',
        dial: 3,
        name: 'DeadOnly',
        shortMark: 'DO',
        brandTone: '#000000',
        network: 'n',
        category: 'generalistas',
        quality: '1080p',
        description: 'd',
        channels: [
          { id: 'dead-only', label: 'L', lang: 'ES', sourceUrl: `http://${DEAD_TDT_HEADEND_MARKER}:8093/stream/3/index.m3u8`, resolverType: 'tdt_hls' },
        ],
      },
    ];
    const stripped = stripDeadHeadendSignals(mixed);
    expect(stripped).toHaveLength(1); // el canal sin señal viable se retira (#6)
    expect(stripped[0].id).toBe('x-mixed');
    expect(stripped[0].channels.map((c) => c.id)).toEqual(['alive']);
  });

  it('isDeadHeadendUrl matches raw and hls-proxy-wrapped forms only', () => {
    expect(isDeadHeadendUrl(`http://${DEAD_TDT_HEADEND_MARKER}:8093/stream/1/index.m3u8`)).toBe(true);
    expect(
      isDeadHeadendUrl(`/api/hls-proxy?url=http%3A%2F%2F${DEAD_TDT_HEADEND_MARKER}%3A8093%2Fx.m3u8`)
    ).toBe(true);
    expect(isDeadHeadendUrl('/api/belix/stream/743056.m3u8')).toBe(false);
    expect(isDeadHeadendUrl('')).toBe(false);
    expect(isDeadHeadendUrl(undefined)).toBe(false);
  });
});

describe('#15 reaper DVB de 45s y #11 timeouts de secundarias', () => {
  it('reaps idle DVB sessions after 45s without segment requests', () => {
    expect(DVB_SESSION_IDLE_MS).toBe(45_000);
  });

  it('keeps secondary source probe timeout inside the 2.5–3.5s band', () => {
    expect(SECONDARY_SOURCE_PROBE_TIMEOUT_MS).toBeGreaterThanOrEqual(2_500);
    expect(SECONDARY_SOURCE_PROBE_TIMEOUT_MS).toBeLessThanOrEqual(3_500);
  });
});