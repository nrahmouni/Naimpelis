import { DEFAULT_PROVIDERS } from '../src/config/defaultProviders.ts';
import { resolveProviderLiveManifest, syncProviderCatalog } from '../server/services/providers/xtreamMultiProviderService.ts';

async function testWorkingServers() {
  const targetProviders = ['shark-pro', 'vod-4k', '24tv', 'octopus-tv', 'ultra-vip', 'sult-vo'];

  for (const pid of targetProviders) {
    console.log(`\n========================================`);
    console.log(`TESTING PROVIDER: ${pid}`);
    console.log(`========================================`);
    const pStart = Date.now();
    const cat = await syncProviderCatalog(pid, false);
    console.log(`Catalog sync in ${Date.now() - pStart}ms: status=${cat?.status}, liveStreams=${cat?.liveStreams?.length || 0}`);

    if (cat && cat.liveStreams.length > 0) {
      // Pick 2 channels: one Spanish if possible, one random
      const spanish = cat.liveStreams.find(s => /es|esp|spain|antena|telecinco|la 1/i.test(s.name));
      const testCandidates = [spanish || cat.liveStreams[0], cat.liveStreams[Math.min(5, cat.liveStreams.length - 1)]];

      for (const item of testCandidates) {
        console.log(`\nTesting Stream: "${item.name}" (ID: ${item.streamId})`);
        const mStart = Date.now();
        try {
          const manifest = await resolveProviderLiveManifest(pid, item.streamId);
          const dur = Date.now() - mStart;
          if (manifest) {
            const lines = manifest.split('\n').filter(Boolean);
            console.log(`  -> SUCCESS in ${dur}ms! Manifest lines: ${lines.length}. First 3 lines:`);
            console.log(lines.slice(0, 3).map(l => '     ' + l).join('\n'));
          } else {
            console.log(`  -> FAILED (null manifest) in ${dur}ms`);
          }
        } catch (e: any) {
          console.log(`  -> ERROR in ${Date.now() - mStart}ms:`, e.message);
        }
      }
    }
  }
}

testWorkingServers().catch(console.error);
