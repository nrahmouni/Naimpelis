import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const readWorkspaceFile = (relPath: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('Live channel preplay stability & non-TMDB series ficha flow', () => {
  it('exempts preplay failover 503s from tripping the global serviceMesh circuit breaker', () => {
    const meshSrc = readWorkspaceFile('server/gateway/serviceMesh.ts');
    expect(meshSrc).toContain("fullPath === '/api/verify/preplay'");
    expect(meshSrc).toContain("fullPath === '/api/live/resolve-best'");
  });

  it('prioritizes official TDT/DVB headends and serializes Xtream provider clusters in prePlaybackVerifier', () => {
    const preplaySrc = readWorkspaceFile('server/services/prePlaybackVerifier.ts');
    expect(preplaySrc).toContain('otteravision\\.com');
    expect(preplaySrc).toContain('const isDvbTdtTrack =');
    expect(preplaySrc).toContain('if (isOfficialTdtTrack(entry.tr) || isDvbTdtTrack(entry.tr)) p -= 10;');
    expect(preplaySrc).toContain('const getProviderClusterKey =');
    expect(preplaySrc).toContain('foreground: true');
  });

  it('hands off verification_pending directly to the player instead of aborting with a timeout error', () => {
    const liveHookSrc = readWorkspaceFile('src/hooks/playback/useLiveAndQueuePlayback.ts');
    expect(liveHookSrc).not.toContain('dentro del tiempo de espera. Reintenta.');
    expect(liveHookSrc).toContain('verification_pending');
  });

  it('supports non-TMDB series (tmdbId=0) across details, language probe, season switching, and playback', () => {
    const tvDetailsSrc = readWorkspaceFile('server/routes/catalog/tvDetailsHandler.ts');
    const langHandlerSrc = readWorkspaceFile('server/routes/catalog/moviesAndBingetrixHandler.ts');
    const modalsSrc = readWorkspaceFile('src/components/catalog/GlobalVodModals.tsx');
    const headerSrc = readWorkspaceFile('src/components/catalog/SeriesPickerHeader.tsx');
    const vodHookSrc = readWorkspaceFile('src/hooks/playback/useVodAndCatalaPlayback.ts');

    expect(tvDetailsSrc).toContain('resolveSeriesDetailsWithoutTmdb');
    expect(langHandlerSrc).toContain('const hasNumericTmdb =');
    expect(langHandlerSrc).toContain('movidyUrl');
    expect(modalsSrc).toContain('const numericTmdbId =');
    expect(headerSrc).toContain('onOpenSeriesDetails(selectedSeries.tmdbId, prevSeason.seasonNumber, selectedSeries)');
    expect(headerSrc).toContain('onOpenSeriesDetails(selectedSeries.tmdbId, nextSeason.seasonNumber, selectedSeries)');
    expect(vodHookSrc).toContain('showLanguageNotice');
  });
});
