import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLIPBOX_SOURCE_AUDIT, listClipboxSourceRows } from '../clipbox/clipboxSourceAudit';
import { parseClipboxInventory } from '../clipbox/clipboxParser';
import { decodeClipboxInput, probeClipboxUrl } from '../clipboxService';

describe('ClipBox inventory parser & decoder', () => {
  it('registers the actual supplied 574 rows without creating playable links',()=>{
    const rows=listClipboxSourceRows();
    expect(rows).toHaveLength(574);
    expect(new Set(rows.map(r=>r.id)).size).toBe(574);
    expect(rows.filter(r=>r.kind==='https')).toHaveLength(543);
    expect(rows.filter(r=>r.kind==='http')).toHaveLength(26);
    expect(rows.filter(r=>r.kind==='mp4_path')).toHaveLength(1);
    expect(rows.filter(r=>r.kind==='hls_reference')).toHaveLength(1);
    expect(rows.filter(r=>r.kind==='mp4_reference')).toHaveLength(3);
    expect(rows.every(r=>r.status==='unverified'&&!('url' in r))).toBe(true);
    expect(CLIPBOX_SOURCE_AUDIT.uniqueUrlRows).toBe(570);
    expect(CLIPBOX_SOURCE_AUDIT.verifiedPlayable).toBe(0);
  });

  it('does not fabricate hosts when absent and parses an operator-mounted inventory',()=>{
    const dir=mkdtempSync(join(tmpdir(),'clipbox-audit-'));
    const prev=process.env.CLIPBOX_INVENTORY_FILE;
    const prevHosts=process.env.CLIPBOX_APPROVED_PROBE_HOSTS;
    try {
      process.env.CLIPBOX_INVENTORY_FILE=join(dir,'missing.txt');
      expect(parseClipboxInventory(true)).toMatchObject({sourceStatus:'missing',actualCounts:{literalUrls:0,hosts:0,routePatterns:0}});
      const file=join(dir,'inventory.txt');
      writeFileSync(file,[
        'RESUMEN: 2 URLs literales; 1 hosts; 1 patrones',
        '1) URLS LITERALES AGRUPADAS POR HOST',
        '[media.example.com]',
        'https://media.example.com/film.m3u8',
        'https://media.example.com/info.json',
        '2) RUTAS Y ENDPOINTS',
        '/metadata',
        '3) REFERENCIAS A HLS Y VIDEO',
        '4) ORIGENES / ARCHIVOS',
      ].join('\n'));
      process.env.CLIPBOX_INVENTORY_FILE=file;
      delete process.env.CLIPBOX_APPROVED_PROBE_HOSTS;
      const inventory=parseClipboxInventory(true);
      expect(inventory.sourceStatus).toBe('mounted');
      expect(inventory.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(inventory.actualCounts).toMatchObject({literalUrls:2,hosts:1,routePatterns:1});
      expect(inventory.hosts[0].probeAllowed).toBe(false);
    } finally {
      if(prev===undefined)delete process.env.CLIPBOX_INVENTORY_FILE;else process.env.CLIPBOX_INVENTORY_FILE=prev;
      if(prevHosts===undefined)delete process.env.CLIPBOX_APPROVED_PROBE_HOSTS;else process.env.CLIPBOX_APPROVED_PROBE_HOSTS=prevHosts;
      rmSync(dir,{recursive:true,force:true});
      parseClipboxInventory(true);
    }
  });

  it('decodes arbitrary ClipBox Base64 payloads and identifies extractor families', async () => {
    const result = await decodeClipboxInput(
      'https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAsNDgwcCIsInNvcnQiOiJkZXNjIn0=',
      false
    );

    expect(result.base64Decoded?.length).toBeGreaterThan(0);
    expect(result.base64Decoded?.[0].json).toMatchObject({
      torbox: 'unset',
      qualities: '2160p,1080p,720p,480p',
    });
    expect(result.urlBreakdown?.host).toBe('hdhub.thevolecitor.qzz.io');
  });

  it('blocks loopback, metadata, private IPs, and non-ClipBox hosts in probeClipboxUrl', async () => {
    const localhostRes = await probeClipboxUrl({ url: 'http://127.0.0.1:8080/secret' });
    expect(localhostRes.ok).toBe(false);
    expect(localhostRes.status).toBe(403);

    const metadataRes = await probeClipboxUrl({
      url: 'http://169.254.169.254/latest/meta-data/',
    });
    expect(metadataRes.ok).toBe(false);
    expect(metadataRes.status).toBe(403);

    const unknownHostRes = await probeClipboxUrl({ url: 'https://example.org/test' });
    expect(unknownHostRes.ok).toBe(false);
    expect(unknownHostRes.status).toBe(403);
  });
});
