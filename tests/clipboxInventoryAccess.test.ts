import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
describe('ClipBox inventory access',()=>{
  it('mounts the audit panel in the actual cinema world instead of relying on a retired world route',()=>{
    const cine=read('src/components/catalog/CineWorldView.tsx');
    expect(cine).toContain('ClipBox ·');
    expect(cine).toContain('aria-expanded={inventoryOpen}');
    expect(cine).toContain('inventoryOpen&&<ClipboxSourceAuditPanel');
  });
  it('returns the mounted source state through the audit endpoint',()=>{
    expect(read('server/routes/clipboxRoutes.ts')).toContain('sourceStatus:parseClipboxInventory().sourceStatus');
  });
  it('opts out of automatic page translation that can modify React-owned DOM',()=>{
    expect(read('index.html')).toContain('translate="no"');
    expect(read('index.html')).toContain('content="notranslate"');
  });
});
