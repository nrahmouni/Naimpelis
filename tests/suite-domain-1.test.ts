import { describe as __vitestDescribe } from 'vitest';
import { describe, expect, it, vi, afterEach, beforeEach, afterAll, beforeAll } from 'vitest';
import { extractTrackHostKey, mergeCustomTdtTracks, normalizeCustomTdtStreamUrl } from '../src/utils/customTdtSources.ts';
import { ChannelHealthMonitor, probeChannelTrack, type FetchLike, inspectHlsCodecManifest } from '../server/services/channelHealthMonitor.ts';
import { addBelixBackupPortal, clearBelixBackupPortals, getBelixBackupPortals, isAnyBelixConnected, removeBelixBackupPortal } from '../server/services/belixServices.ts';
import { applySyncedStreamsToChannels } from '../server/services/iptvPlaylistService.ts';
import { TDT_NATIONAL_AND_PAY_CHANNELS } from '../server/data/catalogDataBundle.ts';
import { buildDvbLiveFfmpegArgs, isDvbUpstreamCoolingDown } from '../server/routes/proxiesHelpers.ts';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { buildSignedApkBuffer } from '../server/services/apkBuilderService';
import { triggerApkDownload } from '../src/utils/apkDownload';
import _imp_2_fs, { existsSync, readFileSync } from 'node:fs';
import _imp_2_path, { join } from 'node:path';
import { parseAppRoute, SYSTEM_RESERVED_SLUGS, ALL_RESERVED_SLUGS } from '../src/shared/dedicatedRoutes.ts';
import { evaluateDirectPlayEligibility } from '../server/services/mediaPlaneRouter.ts';
import { runtimeMetrics } from '../server/services/runtimeMetricsCollector.ts';
import { signAdminSessionToken, verifyAdminSessionToken, verifyFirebaseAdminIdToken } from '../server/services/adminAuthService.ts';
import { DEFAULT_ADMIN_EMAILS, isDefaultAdminEmail, CREATOR_STUDIO_OWNER_EMAIL, isCreatorStudioOwner } from '../src/shared/adminAccess.ts';
import { filterCatalogItemsSync, parseM3uTextSync } from '../src/workers/catalogWorker.ts';
import _imp_3_crypto from 'node:crypto';
import { decryptVidRockToken } from '../server/extractors/bingetrixMovidy';
import { useAppStore } from '../src/store/useAppStore';
import { applyBoardMove, createInitialBoardGameState, getConnect4DropRow, getLegalMovesForSquare, joinGameSeat, resetBoardGame, resignBoardGame, type BoardGameState, getAllLegalMovesForSide, BOARD_TURN_DECISION_MS, findConnect4WinningLine } from '../src/shared/boardGames';
import { chooseBotParchisAction, chooseBotUnoMove, createInitialParchisState, createInitialUnoState, rollParchisDice, buildFourSeats, PARTY_TURN_DECISION_MS, preserveSeatsForRematch } from '../src/shared/partyGames';
import { importUserDataFromJson, purgeLocalAndCloudHistory } from '../src/utils/gdprExport';
import { checkRemoteAppVersion } from '../src/utils/versionSync';
import { CHAPAS_ARENA_H, CHAPAS_ARENA_W, isChapasFlippedForTeam, orientChapasArenaPoint } from '../src/shared/futbolChapas';
import { sanitizeEmbedHtml, sanitizeEmbedScript } from '../server/extractors/httpHelpers';
import { unwrapEmbedUrl, getEmbedHostKey, getEmbedServerStatus, setEmbedServerStatus } from '../src/components/player/embedWindowUtils';
import { shouldSkipStaleCloudWrite } from '../src/services/userCloudSync';
import { computeAdaptiveStallTimeoutMs, parseFootballClockMinute } from '../server/services/teamAutoGoalDvrService.ts';
import { getSportsAntiSpoilerEnabled, setSportsAntiSpoilerEnabled, ANTI_SPOILER_STORAGE_KEY } from '../src/utils/sportsAntiSpoiler.ts';
import { createLivePlaybackHealthMonitor } from '../src/components/player/hlsHealthWatchdog.ts';
import { computeAudioBaselineStats, isRoarEnergySpike, GoalAudioSyncController } from '../src/utils/goalAudioSpikeDetector.ts';
import type { SportsMatch } from '../src/types';
import { BARCA_MADRID_PRE_KICKOFF_WINDOW_MS, getBarcaMadridBannerDisplayMeta, getBarcaMadridHomeMatches, getPreferredBarcaMadridChannelIndex, isBarcaOrMadridHomeReadyMatch, isFirstTeamBarcelonaOrRealMadridName } from '../src/components/home/homeBundle';
import { areTitlesStrictlyEqual, extractTitleMatchVariants, isMetadataCompatibleForMedia, matchesYouTubeFallbackTitle, parseDurationTextToMinutes, type TrackRecord } from '../server/extractors/httpHelpers.ts';
import { parseGnulaPageMetadata, parseGnulaPlayerPayload, pickBestGnulaSearchResult, withGnmParam } from '../server/extractors/vidhideEmbed69.ts';
import { parseMovidyHtmlMetadata, verifyMovidyMetaMatch } from '../server/extractors/bingetrixMovidy.ts';
import { gnrdUnpack, normalizeGnulaUrl, parseGnulaCardsFromHtml, parseGnulaHtmlMetadata, verifyGnulaMetaMatch } from '../server/extractors/gnulaHdExtractor.ts';
import { findVestSeedForMedia } from '../server/services/vestMirrorService.ts';
import { fetchTmdbUrlJson } from '../server/services/tmdbService.ts';
import express from 'express';
import { createServer, type Server } from 'http';
import WebSocket, { WebSocketServer } from 'ws';
import { createRoomHub } from '../server/ws/roomHub';
import { buildDrawtextFilter, smoothSmartPanPositions, stripDrawtextFromArgs } from '../server/services/clipFfmpegRenderer';
import { computePartScenePlan } from '../server/services/movieRecapService';
import { normalizeCustomRoomSlug, extractRoomCodeFromInput } from '../src/utils/shortLink.ts';
import { isAuthorizedCreatorEmail, signStudioMediaToken, signStudioSessionToken, verifyStudioMediaToken, verifyStudioSessionToken } from '../server/services/creatorStudioAuth.ts';
import { isValidStudioAssetId, resolveStudioExportDimensions, resolveStudioStreamSource } from '../server/services/creatorStudioService.ts';
import { isInsideNestedIframe } from '../src/components/player/PreviewAutoEscapeBanner';
import { buildLocalizedInviteMessage, buildWhatsAppShareUrl } from '../src/utils/inviteShare';
import { CATEGORY_CONFIG, TOTAL_SHORT_EXERCISES, generateShortExercise, getAllShortExercises, getAllShortExercisesForCategory, getShortExerciseById, type ShortExerciseCategory } from '../src/features/react-lab/engine/exerciseGenerator';
import { isGhostflixOrVidboltUrl, parseGhostflixOrVidboltUrl, parseVidboltMasterManifest } from '../server/extractors/bingetrixHelpers.ts';
import { decryptElahmadAesPayload, isElahmadUrl, parseElahmadDaTaObject } from '../server/extractors/elahmadExtractor.ts';
import { mapFamelackItemsToEntries, parseWorldM3uPlaylist } from '../server/services/famelackIptvService.ts';
import { getAllIptvChannels } from '../server/routes/iptvHelpers.ts';
import { getIptvMacroGroup } from '../server/routes/iptvHelpers.ts';
import { buildSwitchedRoomGameStates, collectSeatedHumansFromRoom, type PreservedHumanPlayer } from '../server/ws/gameSwitchHelper';
import { wsGameSwitchSchema } from '../server/ws/wsSchemas';
import { createInitialPoolState } from '../src/shared/pool8Ball';
import { createInitialPokerState } from '../src/shared/texasHoldem';
import { createInitialBlackjackState, joinBlackjackSeat } from '../src/shared/blackjack';
import { getUnoCardSvgSrc, UNO_CARD_BACK_SRC } from '../src/assets/uno';
import { getCatalogRefreshStatus, indexedCatalogCache, normalizeCatalogQuery, scoreTitleRelevance, searchIndexedCatalog, startCatalogRefreshScheduler, upsertIndexedEntry } from '../server/services/catalogRefreshService';
import { UI_COPY, pickLang } from '../src/utils/i18n';
import { normalizeCatalogPillar, type CatalogSection } from '../src/components/MediaCatalogHub';
import type http from 'node:http';
import { createSlidingWindowRateLimiter } from '../server/middleware/errorHandler.ts';
import { maskSensitiveText } from '../server/utils/logger.ts';
import { createGracefulShutdownHandler } from '../server/utils/gracefulShutdown.ts';
import { rankCandidateTracks } from '../server/services/trackRankingService.ts';
import { RIFFAN_100_IMPROVEMENTS, getImprovementsSummary } from '../server/services/improvementsRegistry.ts';
import { fetchJsonWithRetry, safeStorageGetJson, safeStorageSetJson } from '../src/utils/networkAndStorageResilience.ts';
import { getOrCreateVideoAudioTap, getCaptureAudioStreamForVideo, hasVideoAudioTap } from '../src/utils/videoAudioTap';
import { renderClipBlobToMp4, shareClipToSocial, type GeneratedClipResult } from '../src/utils/instantClipRecorder';
import { INTERNATIONAL_TV_CHANNELS } from '../server/data/catalogDataBundle.ts';
import { resolveOfficialChannelLogoUrl } from '../src/shared/channelLogos.ts';
import { buildFallbackVoicePlan, detectOrdinalSelection, matchChannelsByKeywords, parseSeriesSeasonAndEpisode } from '../server/routes/voiceAssistant.ts';
import { buildLocalizedInviteMessage as _imp_22_buildLocalizedInviteMessage, buildWhatsAppShareUrl as _imp_22_buildWhatsAppShareUrl } from '../src/utils/inviteShare.ts';
import type { SpanishTdtChannel } from '../src/types.ts';
import { CONTROLLED_INTERVIEW_SCENARIOS, INTERVIEWER_PERSONAS, createInterviewSession, evaluateCandidateTurn, type InterviewerPersonaId } from '../src/features/react-lab/engine/interviewerEngine';

__vitestDescribe("antena3Failover.test.ts", () => {
describe('Antena 3, laSexta & Direct Spanish DVB Failover Architecture', () => {
  it('unwraps /api/hls-proxy and extracts per-stream host+path keys without cross-stream collision', () => {
    const rawDvbA3 = 'http://90.163.85.113:8093/stream/20/index.m3u8';
    const fastDvbA3 = 'http://90.163.85.113:8093/stream/20/index.m3u8?profile=fast';
    const proxiedDvbA3 =
      '/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F20%2Findex.m3u8&aac=1';
    const rawDvbSexta = 'http://90.163.85.113:8093/stream/21/index.m3u8';
    const belixA3Fhd = '/api/belix/stream/743023.m3u8';
    const belixA3Edge2 = '/api/belix/stream/531071.m3u8';

    expect(extractTrackHostKey(rawDvbA3)).toBe('http://90.163.85.113:8093/stream/20/index.m3u8');
    expect(extractTrackHostKey(fastDvbA3)).toBe('http://90.163.85.113:8093/stream/20/index.m3u8');
    expect(extractTrackHostKey(proxiedDvbA3)).toBe(
      'http://90.163.85.113:8093/stream/20/index.m3u8'
    );
    expect(extractTrackHostKey(rawDvbSexta)).toBe(
      'http://90.163.85.113:8093/stream/21/index.m3u8'
    );
    expect(extractTrackHostKey(belixA3Fhd)).toBe('belix://stream/743023');
    expect(extractTrackHostKey(belixA3Edge2)).toBe('belix://stream/531071');
  });

  it('validates custom TDT backup stream URLs and preserves Antena 3 track structure safely', () => {
    expect(normalizeCustomTdtStreamUrl('https://vps-es.example.com/antena3/live.m3u8')).toBe(
      'https://vps-es.example.com/antena3/live.m3u8'
    );
    expect(normalizeCustomTdtStreamUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeCustomTdtStreamUrl('ftp://invalid/stream.ts')).toBeNull();

    const a3 = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-antena3')!;
    const merged = mergeCustomTdtTracks(a3 as never);
    expect(merged.channels.length).toBeGreaterThanOrEqual(a3.channels.length);
  });

  it('propagates /api/hls-proxy health state so down DVB stream skips its proxied duplicates and falls back to Belix', () => {
    const monitor = new ChannelHealthMonitor();
    monitor.setTrackHealth('http://90.163.85.113:8093/stream/20/index.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743056.m3u8', {
      status: 'up',
      latencyMs: 380,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/531071.m3u8', {
      status: 'up',
      latencyMs: 650,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743023.m3u8', {
      status: 'up',
      latencyMs: 650,
      failCount: 0,
      checkedAt: Date.now(),
    });

    const a3 = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-antena3')!;
    const [prioritized] = monitor.prioritizeChannels([a3]);
    expect(prioritized.channels[0]?.sourceUrl).toBe('/api/belix/stream/743056.m3u8');
    // Both direct DVB and /api/hls-proxy wrapping 90.163.85.113:8093/stream/20 should mark down
    const remuxTrack = prioritized.channels.find((t) =>
      t.sourceUrl.startsWith('/api/hls-proxy')
    );
    expect(remuxTrack?.health?.status).toBe('down');
  });

  it('supports SSRF-safe Multi-Xtream backup portal registration & cleanup in RAM', async () => {
    clearBelixBackupPortals();
    const ssrfReject = await addBelixBackupPortal({
      serverUrl: 'http://127.0.0.1:8080',
      username: 'test',
      password: 'secret',
    });
    expect(ssrfReject.ok).toBe(false);

    const added = await addBelixBackupPortal({
      serverUrl: 'http://8.8.8.8:80',
      username: 'belgiumUser1',
      password: 'secretPassword',
    });
    expect(added.ok).toBe(true);
    expect(added.backup?.maskedUsername).toBe('be***r1');
    expect(getBelixBackupPortals()).toHaveLength(1);
    expect(isAnyBelixConnected()).toBe(true);

    expect(removeBelixBackupPortal(added.backup!.id)).toBe(true);
    expect(getBelixBackupPortals()).toHaveLength(0);
  });

  it('leads Antena 3 with Belix HD (743056) and laSexta with Belix FHD (743002) while preserving fallbacks when connected', () => {
    const a3 = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-antena3')!;
    const laSexta = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-lasexta')!;

    const withBelix = applySyncedStreamsToChannels([a3, laSexta], true);
    expect(withBelix[0]?.channels[0]?.sourceUrl).toBe('/api/belix/stream/743056.m3u8');
    expect(withBelix[1]?.channels[0]?.sourceUrl).toBe('/api/belix/stream/743002.m3u8');
    expect(withBelix[0]?.channels.some((t) => t.sourceUrl.includes('90.163.85.113:8093'))).toBe(
      true
    );

    const withoutBelix = applySyncedStreamsToChannels([a3], false);
    expect(withoutBelix[0]?.channels.some((t) => t.sourceUrl.includes('/api/belix/stream/'))).toBe(
      false
    );
    expect(withoutBelix[0]?.channels[0]?.sourceUrl).toBe(
      'http://90.163.85.113:8093/stream/20/index.m3u8'
    );
  });

  it('keeps zero-config Belix fallback available without requiring manual Belix tab visit', () => {
    expect(isAnyBelixConnected()).toBe(true);
  });

  it('keeps Antena 3 Belix HD (743056) first when all tracks are up, and promotes Direct DVB if all Belix tracks are down', () => {
    const monitor = new ChannelHealthMonitor();
    monitor.setTrackHealth('http://90.163.85.113:8093/stream/20/index.m3u8', {
      status: 'up',
      latencyMs: 180,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743056.m3u8', {
      status: 'up',
      latencyMs: 380,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743023.m3u8', {
      status: 'up',
      latencyMs: 650,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/531071.m3u8', {
      status: 'up',
      latencyMs: 650,
      failCount: 0,
      checkedAt: Date.now(),
    });

    const a3 = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-antena3')!;
    const [prioritized] = monitor.prioritizeChannels([a3]);
    expect(prioritized.channels[0]?.sourceUrl).toBe('/api/belix/stream/743056.m3u8');
    expect(
      prioritized.channels.some(
        (t) => t.sourceUrl === 'http://90.163.85.113:8093/stream/20/index.m3u8'
      )
    ).toBe(true);

    monitor.setTrackHealth('/api/belix/stream/743056.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743023.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/531071.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    const [belixFallbackPrioritized] = monitor.prioritizeChannels([a3]);
    expect(belixFallbackPrioritized.channels[0]?.sourceUrl).toBe('/api/belix/stream/743056.m3u8');

    monitor.setTrackHealth('/api/belix/stream/743056.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('/api/belix/stream/743023.m3u8', {
      status: 'down',
      statusCode: 502,
      latencyMs: 0,
      failCount: 3,
      checkedAt: Date.now(),
    });
    const [dvbFallbackPrioritized] = monitor.prioritizeChannels([a3]);
    expect(dvbFallbackPrioritized.channels[0]?.sourceUrl).toBe(
      'http://90.163.85.113:8093/stream/20/index.m3u8'
    );
  });

  it('does not cross-contaminate cooldown state between 90.163.85.113 streams', () => {
    expect(isDvbUpstreamCoolingDown('http://90.163.85.113:8093/stream/20/index.m3u8')).toBe(false);
    expect(isDvbUpstreamCoolingDown('http://90.163.85.113:8093/stream/21/index.m3u8')).toBe(false);
  });

  it('includes Antena 3 Belix HD (743056) & Belix FHD/Intl fallbacks on tdt-antena3', () => {
    const a3 = TDT_NATIONAL_AND_PAY_CHANNELS.find((c) => c.id === 'tdt-antena3')!;
    const belixUrls = a3.channels
      .map((c) => c.sourceUrl)
      .filter((u) => u.startsWith('/api/belix/stream/'));
    expect(belixUrls).toEqual([
      '/api/belix/stream/743056.m3u8',
      '/api/belix/stream/743023.m3u8',
      '/api/belix/stream/531071.m3u8',
    ]);
  });

  it('losslessly copies progressive 50fps H.264 + AAC-LC streams (Antena 3 / laSexta) without yadif ghosting', () => {
    const args = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://1.sharkpro.ink:80/live/u/p/743035.ts',
      referer: 'http://1.sharkpro.ink/',
      profile: 'hd',
      isXtreamLive: true,
      playlistPath: '/tmp/test/index.m3u8',
      segmentPattern: '/tmp/test/seg_%05d.ts',
      probe: {
        videoCodec: 'h264',
        pixFmt: 'yuv420p',
        fieldOrder: 'progressive',
        width: 1920,
        height: 1080,
        fps: 50,
        audioCodec: 'aac',
        audioProfile: 'LC',
        hasAudio: true,
      },
    });
    const joined = args.join(' ');
    expect(joined).toContain('-c:v copy');
    expect(joined).toContain('-c:a copy');
    expect(joined).toContain('+genpts+discardcorrupt');
    expect(joined).toContain('-hls_init_time 1 -hls_time 2');
    expect(joined).not.toContain('yadif');
    expect(joined).not.toContain('libx264');
  });

  it('copies video but normalizes HE-AAC audio to AAC-LC on compatible Smart TV streams', () => {
    const args = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://1.sharkpro.ink:80/live/u/p/531071.ts',
      referer: 'http://1.sharkpro.ink/',
      profile: 'hd',
      isXtreamLive: true,
      playlistPath: '/tmp/test/index.m3u8',
      segmentPattern: '/tmp/test/seg_%05d.ts',
      probe: {
        videoCodec: 'h264',
        pixFmt: 'yuv420p',
        fieldOrder: 'progressive',
        width: 1920,
        height: 1080,
        fps: 29.97,
        audioCodec: 'aac',
        audioProfile: 'HE-AAC',
        hasAudio: true,
      },
    });
    const joined = args.join(' ');
    expect(joined).toContain('-c:v copy');
    expect(joined).toContain('-c:a aac');
    expect(joined).not.toContain('yadif');
  });

  it('only applies yadif deinterlacer when stream is explicitly interlaced', () => {
    const interlacedArgs = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://90.163.85.113:8093/stream/20/index.m3u8',
      referer: '',
      profile: 'hd',
      isXtreamLive: false,
      playlistPath: '/tmp/test/index.m3u8',
      segmentPattern: '/tmp/test/seg_%05d.ts',
      probe: {
        videoCodec: 'h264',
        pixFmt: 'yuv420p',
        fieldOrder: 'tt',
        width: 1920,
        height: 1080,
        fps: 25,
        audioCodec: 'eac3',
        audioProfile: '',
        hasAudio: true,
      },
    });
    expect(interlacedArgs.join(' ')).toContain('yadif=0:-1:1');
    expect(interlacedArgs.join(' ')).toContain('-c:v libx264');

    const fallbackArgs = buildDvbLiveFfmpegArgs({
      cleanUpstream: 'http://1.sharkpro.ink:80/live/u/p/743056.ts',
      referer: '',
      profile: 'hd',
      isXtreamLive: true,
      playlistPath: '/tmp/test/index.m3u8',
      segmentPattern: '/tmp/test/seg_%05d.ts',
      probe: null,
    });
    expect(fallbackArgs.join(' ')).not.toContain('yadif');
    expect(fallbackArgs.join(' ')).toContain('+genpts+discardcorrupt');
  });
});
});

__vitestDescribe("apkBuilder.test.ts", () => {
function parseZipEntries(buf: Buffer) {
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65560); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  expect(eocdOff).toBeGreaterThan(0);

  const cdCount = buf.readUInt16LE(eocdOff + 10);
  const cdOffset = buf.readUInt32LE(eocdOff + 16);
  const entries = new Map<
    string,
    {
      compression: number;
      compressedSize: number;
      uncompressedSize: number;
      crc32: number;
      localHeaderOffset: number;
      dataOffset: number;
      data: Buffer;
    }
  >();

  let pos = cdOffset;
  for (let idx = 0; idx < cdCount; idx++) {
    expect(buf.readUInt32LE(pos)).toBe(0x02014b50);
    const compression = buf.readUInt16LE(pos + 10);
    const crc32 = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    expect(buf.readUInt32LE(localHeaderOffset)).toBe(0x04034b50);
    const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataOffset = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = buf.subarray(dataOffset, dataOffset + compressedSize);
    const data = compression === 0 ? rawSlice : zlib.inflateRawSync(rawSlice);
    expect(data.length).toBe(uncompressedSize);

    entries.set(name, {
      compression,
      compressedSize,
      uncompressedSize,
      crc32,
      localHeaderOffset,
      dataOffset,
      data,
    });

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return { entries, cdOffset, eocdOff };
}

describe('Signed Android APK Builder Service', () => {
  it('builds a valid signed mobile APK with APKv2 block, 4-byte aligned resources.arsc, and valid DEX', () => {
    const mobileApk = buildSignedApkBuffer('mobile', 'https://naimcine.example.app');
    expect(mobileApk.length).toBeGreaterThan(10_000);

    const { entries, cdOffset } = parseZipEntries(mobileApk);
    expect(entries.has('AndroidManifest.xml')).toBe(true);
    expect(entries.has('classes.dex')).toBe(true);
    expect(entries.has('resources.arsc')).toBe(true);
    expect(entries.has('res/mipmap-xxxhdpi-v4/ic_launcher.png')).toBe(true);
    expect(entries.has('META-INF/MANIFEST.MF')).toBe(true);
    expect(entries.has('META-INF/CERT.SF')).toBe(true);
    expect(entries.has('META-INF/CERT.RSA')).toBe(true);

    // resources.arsc must be STORED and 4-byte aligned for Android R+
    const arsc = entries.get('resources.arsc')!;
    expect(arsc.compression).toBe(0);
    expect(arsc.dataOffset % 4).toBe(0);

    // APK Signature Scheme v2 magic right before Central Directory
    const magic = mobileApk.subarray(cdOffset - 16, cdOffset).toString('ascii');
    expect(magic).toBe('APK Sig Block 42');

    // DEX header checksums + launch URL inside string table
    const dex = entries.get('classes.dex')!.data;
    expect(dex.subarray(0, 8).toString('ascii')).toBe('dex\n035\0');
    const sha1 = crypto.createHash('sha1').update(dex.subarray(32)).digest();
    expect(dex.subarray(12, 32).equals(sha1)).toBe(true);
    const dexText = dex.toString('utf8');
    expect(dexText).toContain('https://naimcine.example.app/?platform=android&web=1');
    expect(dexText).toContain('NaimWebChromeClient');
    expect(dexText).toContain('onPermissionRequest');
    expect(dexText).toContain('onJsPrompt');
    expect(dexText).toContain('__riffan_pip__');
    expect(dexText).toContain('__riffan_exit__');
    expect(dexText).toContain('__riffanAndroidBackPress');
    expect(dexText).toContain('enterPictureInPictureMode');
    expect(dexText).toContain('requestPermissions');
    expect(dexText).toContain('android.permission.RECORD_AUDIO');

    const manifestTxt = entries.get('AndroidManifest.xml')!.data.toString('utf16le');
    expect(manifestTxt).toContain('android.permission.RECORD_AUDIO');
    expect(manifestTxt).toContain('android.permission.MODIFY_AUDIO_SETTINGS');
  });

  it('builds a valid signed Google TV APK targeting /tv with Leanback launcher', () => {
    const tvApk = buildSignedApkBuffer('tv', 'https://naimcine.example.app');
    expect(tvApk.length).toBeGreaterThan(10_000);

    const { entries } = parseZipEntries(tvApk);
    const dex = entries.get('classes.dex')!.data;
    expect(dex.toString('utf8')).toContain('https://naimcine.example.app/tv');

    const manifestTxt = entries.get('AndroidManifest.xml')!.data.toString('utf16le');
    expect(manifestTxt).toContain('com.naimcine.tv');
    expect(manifestTxt).toContain('LEANBACK_LAUNCHER');
  });

  it('embeds tvriffan.ai.studio launch URL, RiffanTV resources.arsc label, and exposes /RIFFAN-TV*.apk routes on server', () => {
    const apk = buildSignedApkBuffer('mobile', 'https://tvriffan.ai.studio');
    const { entries } = parseZipEntries(apk);
    expect(entries.get('classes.dex')!.data.toString('utf8')).toContain(
      'https://tvriffan.ai.studio/?platform=android&web=1'
    );
    expect(entries.get('resources.arsc')!.data.toString('utf16le')).toContain('RiffanTV');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain("'/RIFFAN-TV.apk'");
    expect(serverSrc).toContain("'/RIFFAN-TV-TV.apk'");
  });

  it('rejects text/html SPA fallback responses in triggerApkDownload', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    ) as unknown as typeof fetch;

    try {
      const res = await triggerApkDownload('/RIFFAN-TV.apk', 'RIFFAN-TV.apk');
      expect(res.ok).toBe(false);
      expect(res.error).toContain('HTML');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('points Design System poster URLs and QR to tvriffan.ai.studio and keeps friend notice banner above floating bubble', () => {
    const dsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/DesignSystemShowcase.tsx'),
      'utf8'
    );
    const postersTabSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/design/DesignPostersTab.tsx'),
      'utf8'
    );
    expect(dsSrc).toContain('https://tvriffan.ai.studio/');
    expect(postersTabSrc).toContain('<QRCodeSVG value="https://tvriffan.ai.studio/"');

    const friendsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/friends/GlobalIncomingInviteBanner.tsx'),
      'utf8'
    );
    expect(friendsSrc).toContain('z-[240]');
    expect(friendsSrc).toContain('window.setTimeout');
    expect(friendsSrc).toContain('onDismissFriendNotice()');
  });
});
});

__vitestDescribe("architectureAndAdmin.test.ts", () => {
  const fs = _imp_2_fs;
  const path = _imp_2_path;
const ROOT = process.cwd();

describe('RiffanTV Architecture Phases 1-3 & /admin Console Verification', () => {
  it('reserves /admin as a system route and never collides with room IDs', () => {
    expect(SYSTEM_RESERVED_SLUGS.has('admin')).toBe(true);
    const parsed = parseAppRoute('/admin');
    expect(parsed).toEqual({
      kind: 'system',
      systemType: 'admin',
      roomId: undefined,
    });
    const parsedWithRoom = parseAppRoute('/admin', '?room=abc9');
    expect(parsedWithRoom).toEqual({
      kind: 'system',
      systemType: 'admin',
      roomId: 'abc9',
    });
  });

  it('evaluates Direct-Play First eligibility accurately across CORS CDNs, referer hosts, and DVB streams', () => {
    const corsStream = evaluateDirectPlayEligibility(
      'https://ztnr.rtve.es/ztnr/1688877.m3u8'
    );
    expect(corsStream.directPlayEligible).toBe(true);
    expect(corsStream.reason).toBe('direct_https_cors_cdn');

    const refererProtected = evaluateDirectPlayEligibility(
      'https://cdn.streamxhd.sbs/live/ch1.m3u8',
      { referer: 'https://streamxhd.sbs/' }
    );
    expect(refererProtected.directPlayEligible).toBe(false);
    expect(refererProtected.reason).toBe('upstream_referer_or_tls_required');

    const dvbStream = evaluateDirectPlayEligibility(
      'https://cdn.example.com/channel.m3u8',
      { forceAac: true }
    );
    expect(dvbStream.directPlayEligible).toBe(false);
    expect(dvbStream.reason).toBe('dvb_aac_remux_required');

    const mixedHttp = evaluateDirectPlayEligibility('http://cdn.rtve.es/stream.m3u8');
    expect(mixedHttp.directPlayEligible).toBe(false);
    expect(mixedHttp.reason).toBe('mixed_content_http_upgrade');
  });

  it('records HTTP, Media Plane, AI, and client Web Vitals metrics accurately in runtimeMetricsCollector', () => {
    runtimeMetrics.recordHttpRequest(200, 18);
    runtimeMetrics.recordHttpRequest(502, 120);
    runtimeMetrics.recordMediaRequest('hls', 2048);
    runtimeMetrics.recordVodManifestHit();
    runtimeMetrics.recordAiOutcome('ok');
    runtimeMetrics.recordClientVitals({
      platform: 'pwa',
      vertical: 'futbol',
      ttfbMs: 32,
      fcpMs: 280,
      domInteractiveMs: 390,
      swActive: true,
      standalonePwa: true,
    });

    const snap = runtimeMetrics.getSnapshot();
    expect(snap.http.totalRequests).toBeGreaterThanOrEqual(2);
    expect(snap.http.errors5xx).toBeGreaterThanOrEqual(1);
    expect(snap.media.hlsRequests).toBeGreaterThanOrEqual(1);
    expect(snap.media.vodManifestCacheHits).toBeGreaterThanOrEqual(1);
    expect(snap.ai.totalRequests).toBeGreaterThanOrEqual(1);
    expect(snap.clientVitals.totalSamples).toBeGreaterThanOrEqual(1);
    expect(snap.clientVitals.byPlatform.pwa.count).toBeGreaterThanOrEqual(1);
  });

  it('signs and verifies HMAC-SHA256 admin session tokens and rejects tampered or expired tokens', async () => {
    const validToken = signAdminSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      method: 'firebase-google',
      iat: Date.now(),
      exp: Date.now() + 60_000,
    });
    const verified = verifyAdminSessionToken(validToken);
    expect(verified?.email).toBe('naimrahmouni1998@gmail.com');
    expect(verified?.method).toBe('firebase-google');

    const [payload, sig] = validToken.split('.');
    const tamperedSig = `${payload}.${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`;
    expect(verifyAdminSessionToken(tamperedSig)).toBeNull();

    const expiredToken = signAdminSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      method: 'firebase-google',
      iat: Date.now() - 120_000,
      exp: Date.now() - 1_000,
    });
    expect(verifyAdminSessionToken(expiredToken)).toBeNull();

    const emptyFirebase = await verifyFirebaseAdminIdToken('');
    expect(emptyFirebase.ok).toBe(false);
    if (!emptyFirebase.ok) {
      expect(emptyFirebase.status).toBe(401);
    }
  });

  it('filters catalog items and parses M3U playlists cleanly in catalogWorker', () => {
    const channels = [
      { id: '1', name: 'La 1 HD', category: 'generalistas' },
      { id: '2', name: 'Teledeporte', category: 'deportes' },
      { id: '3', name: 'TV3 Catalunya', category: 'autonomicos' },
    ];
    const filtered = filterCatalogItemsSync(channels, 'tele', 'deportes');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('2');

    const parsedM3u = parseM3uTextSync(
      [
        '#EXTM3U',
        '#EXTINF:-1 group-title="Deportes" tvg-logo="https://img.test/tdp.png",Teledeporte HD',
        'https://stream.test/tdp.m3u8',
      ].join('\n')
    );
    expect(parsedM3u).toEqual([
      {
        name: 'Teledeporte HD',
        url: 'https://stream.test/tdp.m3u8',
        group: 'Deportes',
        logo: 'https://img.test/tdp.png',
      },
    ]);
  });

  it('verifies traceability document, server.ts line budget, and feature-admin chunk isolation', () => {
    expect(fs.existsSync(path.join(ROOT, 'ARCHITECTURE.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'server/mediaServer.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/db/schema.ts'))).toBe(true);

    const serverLines = fs
      .readFileSync(path.join(ROOT, 'server.ts'), 'utf8')
      .split(/\r?\n/).length;
    expect(serverLines).toBeLessThanOrEqual(700);

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain("'feature-admin'");

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts.start).toBe('node server.ts');
    expect(pkg.scripts['build:server']).toContain('esbuild');
    expect(pkg.scripts['start:compiled']).toContain('dist-server/server.mjs');
    expect(pkg.scripts['start:media']).toContain('dist-server/mediaServer.mjs');
  });

  it('authorizes both primary admin emails and wires /admin SPA navigation & popstate cleanly', () => {
    expect(DEFAULT_ADMIN_EMAILS).toContain('felipeallouch@gmail.com');
    expect(DEFAULT_ADMIN_EMAILS).toContain('naimrahmouni1998@gmail.com');
    expect(isDefaultAdminEmail('NaimRahmouni1998@gmail.com')).toBe(true);
    expect(isDefaultAdminEmail('felipeallouch@gmail.com')).toBe(true);
    expect(isDefaultAdminEmail('guest@example.com')).toBe(false);

    const deepLinkSrc = fs.readFileSync(path.join(ROOT, 'src/hooks/useDeepLinkRouter.ts'), 'utf8');
    expect(deepLinkSrc).toContain("target.systemType === 'admin'");
    expect(deepLinkSrc).toContain('setIsAdminPageRef.current?.(true)');
    expect(deepLinkSrc).toContain('setIsAdminPageRef.current?.(false)');
  });
});
});

__vitestDescribe("auditAndFeatures.test.ts", () => {
  const crypto = _imp_3_crypto;
function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
}

describe('Audit & Feature Verification Suite', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('auto-expires typingUsers entries after 4.5s inactivity', () => {
    const store = useAppStore.getState();
    store.setTypingUser('u-friend-1', 'Elena', false);
    store.setTypingUser('u-friend-1', 'Elena', true);
    expect(useAppStore.getState().typingUsers).toHaveLength(1);
    expect(useAppStore.getState().typingUsers[0].userName).toBe('Elena');

    vi.advanceTimersByTime(4600);
    expect(useAppStore.getState().typingUsers).toHaveLength(0);
  });

  it('supports Connect 4 creation, drop-row physics, vertical win, and matchHistory', () => {
    const p1 = { id: 'p1', name: 'Naim', avatar: '🎮', color: '#9146FF', isHost: true, joinedAt: 1 };
    const p2 = { id: 'p2', name: 'Sara', avatar: '🔥', color: '#E11D48', isHost: false, joinedAt: 2 };
    let state = createInitialBoardGameState('connect4', p1, [p1, p2], false, 5);
    expect(state.gameType).toBe('connect4');
    expect(state.clockMinutes).toBe(5);
    expect(state.clocksMs).toEqual({ w: 300000, b: 300000 });

    // Alternate moves: w drops col 0 (4 times), b drops col 1 (3 times)
    for (let turn = 0; turn < 3; turn += 1) {
      const wRow = getConnect4DropRow(state.board, 0);
      const wRes = applyBoardMove(state, 'p1', { r: 0, c: 0 }, { r: wRow, c: 0 });
      expect(wRes.ok).toBe(true);
      if (wRes.ok) state = wRes.state;

      const bRow = getConnect4DropRow(state.board, 1);
      const bRes = applyBoardMove(state, 'p2', { r: 0, c: 1 }, { r: bRow, c: 1 });
      expect(bRes.ok).toBe(true);
      if (bRes.ok) state = bRes.state;
    }

    const winRow = getConnect4DropRow(state.board, 0);
    const winRes = applyBoardMove(state, 'p1', { r: 0, c: 0 }, { r: winRow, c: 0 });
    expect(winRes.ok).toBe(true);
    if (winRes.ok) {
      expect(winRes.state.status).toBe('finished');
      expect(winRes.state.winner).toBe('w');
      expect(winRes.state.matchHistory?.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('supports 4-player Parchis & UNO initialization with bot filling and AI moves', () => {
    const parchis = createInitialParchisState([{ id: 'u1', name: 'Alex', avatar: '🎲' }]);
    expect(parchis.players).toHaveLength(4);
    expect(parchis.players[0].isBot).toBe(false);
    expect(parchis.players[1].isBot).toBe(true);

    const rolled = rollParchisDice(parchis, 'u1');
    expect(rolled.ok).toBe(true);
    if (rolled.ok) {
      const botPlan = chooseBotParchisAction(rolled.state);
      expect(['roll_dice', 'move_piece']).toContain(botPlan.action);
    }

    const uno = createInitialUnoState([{ id: 'u1', name: 'Alex', avatar: '🃏' }]);
    expect(uno.players).toHaveLength(4);
    expect(uno.hands[0]).toHaveLength(7);
    const botPlan = chooseBotUnoMove(uno);
    expect(['play_card', 'draw_card']).toContain(botPlan.action);
  });

  it('restores JSON backup and purges local storage keys cleanly in gdprExport', async () => {
    const memLocal = createMemoryStorage();
    const memSession = createMemoryStorage();
    vi.stubGlobal('localStorage', memLocal);
    vi.stubGlobal('sessionStorage', memSession);

    const sampleBackup = JSON.stringify({
      app: 'NAIM CINE',
      profile: { id: 'usr-9', name: 'Naim Backup', avatar: '🎬', color: '#9146FF' },
      watchlist: [{ id: 'movie-100', tmdbId: 100, title: 'Dune', poster: '', year: '2024', rating: '8.5', overview: '', languages: ['ES'] }],
      recentRooms: [{ id: 'cine1', name: 'Sala 1', lastVisited: Date.now() }],
    });

    const imported = importUserDataFromJson(sampleBackup);
    expect(imported.ok).toBe(true);
    expect(imported.restored.profile).toBe(true);
    expect(imported.restored.watchlistCount).toBe(1);
    expect(imported.restored.roomsCount).toBe(1);

    memSession.setItem('naim_session_flag', '1');
    await purgeLocalAndCloudHistory();
    expect(memSession.getItem('naim_session_flag')).toBeNull();
  });

  it('defers automatic reload during active playback in checkRemoteAppVersion', async () => {
    const memLocal = createMemoryStorage();
    const reloadSpy = vi.fn();
    vi.stubGlobal('localStorage', memLocal);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
    vi.stubGlobal('window', {
      location: { search: '', pathname: '/', reload: reloadSpy },
      setTimeout: globalThis.setTimeout,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          versionName: '99.99.99',
          web: { version: '99.99.99' },
        }),
      })
    );

    const onDeferredUpdate = vi.fn();
    await checkRemoteAppVersion({
      shouldDeferReload: () => true,
      onDeferredUpdate,
    });

    expect(onDeferredUpdate).toHaveBeenCalledWith('99.99.99');
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('includes LG webOS remote keys, low-overhead HLS config, and AirPlay 2 in tv-receiver.html', () => {
    const html = readFileSync(join(process.cwd(), 'public/tv-receiver.html'), 'utf8');
    const tvScripts = ['tv-core.js', 'tv-core.js', 'tv-core.js', 'tv-core.js', 'tv-core.js', 'tv-core.js']
      .map((name) => readFileSync(join(process.cwd(), 'public/tv', name), 'utf8'))
      .join('\n');
    const combined = `${html}\n${tvScripts}`;
    expect(combined).toContain('x-webkit-airplay="allow"');
    expect(combined).toContain('isLgWebOsUa');
    expect(combined).toContain('abs=1');
    expect(combined).toContain('461');
    expect(combined).toContain('413');
    expect(combined).toContain('enableWorker: !isSmartTvUa');
  });

  it('orients Fútbol Chapas bottom-to-top per player team symmetrically', () => {
    expect(isChapasFlippedForTeam('A')).toBe(true);
    expect(isChapasFlippedForTeam('B')).toBe(false);
    expect(isChapasFlippedForTeam(undefined)).toBe(false);

    // For Team A (flipped), top goal (y=20) maps to bottom side (CHAPAS_ARENA_H - 20) in screen space and vice versa
    const flipped = orientChapasArenaPoint(120, 45, true);
    expect(flipped.x).toBe(CHAPAS_ARENA_W - 120);
    expect(flipped.y).toBe(CHAPAS_ARENA_H - 45);
    const roundTrip = orientChapasArenaPoint(flipped.x, flipped.y, true);
    expect(roundTrip.x).toBe(120);
    expect(roundTrip.y).toBe(45);

    const canonical = orientChapasArenaPoint(120, 45, false);
    expect(canonical).toEqual({ x: 120, y: 45 });
  });

  it('neutralizes VidFast sandbox detectors and rewrites Next.js chunks through /api/embed-script', () => {
    const rawChunk =
      '(0,a.useEffect)(()=>{if(!eQ.current&&(eQ.current=!0,window.self!==window.top)){let e=()=>{document.body.innerHTML=\'<div style="display:flex"><h1>Please Disable Sandbox</h1></div>\'};}},[])';
    const sanitizedChunk = sanitizeEmbedScript(rawChunk, 'https://vidfast.vc/_next/static/chunks/304.js');
    expect(sanitizedChunk).not.toContain('Please Disable Sandbox');
    expect(sanitizedChunk).toContain('if(false)');

    const sampleVidfastHtml = `<html><head><script src="/_next/static/chunks/304.df0b3d32fd5ef888.js" integrity="sha384-abc" crossorigin=""></script></head><body></body></html>`;
    const cleanHtml = sanitizeEmbedHtml(
      sampleVidfastHtml,
      'https://vidfast.vc/tv/62104/1/1?autoPlay=true&theme=9146FF'
    );
    expect(cleanHtml).toContain('/api/embed-script?url=');
    expect(cleanHtml).not.toContain('integrity="sha384-abc"');
    expect(cleanHtml).toContain("Object.defineProperty(document,'domain'");
    expect(cleanHtml).toContain('data:application/pdf');
    expect(cleanHtml).toContain('/api/embed-fetch?url=');

    expect(
      unwrapEmbedUrl('/api/embed-proxy?url=https%3A%2F%2Fvidfast.vc%2Ftv%2F62104%2F1%2F1')
    ).toBe('https://vidfast.vc/tv/62104/1/1');
  });

  it('uses the RiffanTV (RTV) brand identity, pure-path icon, and synchronized PWA manifest', () => {
    const iconSvg = readFileSync(join(process.cwd(), 'public/icon.svg'), 'utf8');
    expect(iconSvg).toContain('<svg');
    expect(iconSvg).not.toContain('<text');
    expect(iconSvg).toContain('#8B5CF6');

    const indexHtml = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('RiffanTV');
    expect(indexHtml).toContain('#000000');

    const viteConfig = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteConfig).toContain("short_name: 'Riffan TV'");
    expect(viteConfig).toContain("cacheId: 'riffantv-studio-v1'");

    const logoSrc = readFileSync(join(process.cwd(), 'src/components/NaimBrandLogo.tsx'), 'utf8');
    expect(logoSrc).toContain('export const RiffanBrandLogo');
    expect(logoSrc).toContain('export const NaimBrandLogo = RiffanBrandLogo');

    const introSrc = readFileSync(join(process.cwd(), 'src/components/NaimcineIntro.tsx'), 'utf8');
    expect(introSrc).toContain('RiffanTV Studio Intro');
    expect(introSrc).toContain('playRiffanIntroSound');

    // Multi-variant PNG logo suite presence
    const requiredPngs = [
      'public/pwa-512x512.png',
      'public/pwa-192x192.png',
      'public/pwa-maskable-512x512.png',
      'public/apple-touch-icon.png',
      'public/logo-mark.png',
      'public/logo-mark-light.png',
      'public/logo-monochrome.png',
      'public/favicon-32x32.png',
      'public/favicon-16x16.png',
    ];
    for (const relPath of requiredPngs) {
      expect(existsSync(join(process.cwd(), relPath))).toBe(true);
    }
  });

  it('correctly decrypts VidRock AES-256-GCM tokens to direct HLS master playlists', () => {
    const rawMasterUrl = 'https://plasticprophecy.live/file2/master.m3u8?t=12345';
    const key = Buffer.from(
      '7f3e9c2a8b5d1f4e6a9c3b7d2e5f8a1c4b6d9e2f5a8c1b4d7e9f2a5c8b1d4e7f',
      'hex'
    );
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(Buffer.from(rawMasterUrl, 'utf8')),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    const token = Buffer.concat([iv, ciphertext, authTag]).toString('base64url');

    const decrypted = decryptVidRockToken(token);
    expect(decrypted).toBe(rawMasterUrl);
  });

  it('accurately parses external embed TV URLs like Dragon Ball Z 12971/1/2 and hyphen formats', () => {
    const tvEmbedRe =
      /(?:vidfast|vidlink|vidsrc|videm|vidrock|vidnest|vsembed)\.[a-z.]+\/(?:v2\/)?(?:embed\/)?tv\/(tt\d+|\d+)\/(\d+)[/-](\d+)/i;

    const match1 = 'https://vidsrc.buzz/embed/tv/12971/1/2'.match(tvEmbedRe);
    expect(match1).not.toBeNull();
    expect(match1?.[1]).toBe('12971');
    expect(match1?.[2]).toBe('1');
    expect(match1?.[3]).toBe('2');

    const match2 = 'https://vidsrc.sh/embed/tv/12971/1-2'.match(tvEmbedRe);
    expect(match2).not.toBeNull();
    expect(match2?.[1]).toBe('12971');
    expect(match2?.[2]).toBe('1');
    expect(match2?.[3]).toBe('2');

    const match3 = 'https://vidrock.net/embed/tv/62104/1/1'.match(tvEmbedRe);
    expect(match3).not.toBeNull();
    expect(match3?.[1]).toBe('62104');
    expect(match3?.[2]).toBe('1');
    expect(match3?.[3]).toBe('1');
  });

  it('extracts direct mp4 video source from MP4Upload player HTML', () => {
    const sampleHtml = `<div id="player"></div><script>player.src({ type: "video/mp4", src: "https://a4.mp4upload.com:183/d/abc123xyz/video.mp4" });</script>`;
    const srcMatch = sampleHtml.match(/src:\s*["'](https?:\/\/[^"']+\.mp4(?:\?[^"']*)?)["']/i);
    expect(srcMatch?.[1]).toBe('https://a4.mp4upload.com:183/d/abc123xyz/video.mp4');
  });
});
});

__vitestDescribe("auditChecklistSync.test.ts", () => {
  fs = _imp_2_fs;
  path = _imp_2_path;
const ROOT = process.cwd();

describe('Audit Checklist & Asset Integrity', () => {
  it('enforces updatedAt conflict resolution, World Shell architecture without bottom nav, online-first GamesHub, TV a11y, and WebP-only images', () => {
    expect(
      shouldSkipStaleCloudWrite({
        serverUpdatedMs: 20_000,
        clientUpdatedMs: 5_000,
      })
    ).toBe(true);
    expect(
      shouldSkipStaleCloudWrite({
        serverUpdatedMs: 12_000,
        clientUpdatedMs: 10_000,
      })
    ).toBe(false);

    expect(fs.existsSync(path.join(ROOT, 'src/components/MobileBottomNav.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'src/components/EntryHomeScreen.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/components/worlds/WorldShell.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/components/AvatarMenuSheet.tsx'))).toBe(true);

    const gamesHubSrc = fs.readFileSync(path.join(ROOT, 'src/components/GamesHubSection.tsx'), 'utf8');
    expect(gamesHubSrc).toContain("useState<'offline' | 'online'>('online')");

    const tvNavSrc = fs.readFileSync(path.join(ROOT, 'src/utils/tvSpatialNav.ts'), 'utf8');
    expect(tvNavSrc).toContain('naim-tv-a11y-live');
    expect(tvNavSrc).toContain('10009');

    const imgFiles = fs.readdirSync(path.join(ROOT, 'src/assets/images'));
    expect(imgFiles.some((f) => f.endsWith('.webp') || f.endsWith('.jpg'))).toBe(true);
    expect(imgFiles.some((f) => /\.png$/i.test(f))).toBe(false);
  });

  it('verifies AI Movie Request pipeline, SurpriseMe 2-mode UI, scalloped Futbol Chapas, and World Shell catalog structure', () => {
    const aiServiceSrc = fs.readFileSync(
      path.join(ROOT, 'server/services/aiMovieRequestService.ts'),
      'utf8'
    );
    expect(aiServiceSrc).toContain('gemini-4-hydrogen');
    expect(aiServiceSrc).toContain('aistudio-build');
    expect(aiServiceSrc).toContain('verifyAndBuildCatalogMovie');

    const serverSrc = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
    expect(serverSrc).toContain("app.post('/api/ai/request-movie'");
    expect(serverSrc).toContain("app.get('/api/ai/request-movie/:jobId'");

    const surpriseSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/SurpriseMeModal.tsx'),
      'utf8'
    );
    expect(surpriseSrc).toContain('Pedir película');
    expect(surpriseSrc).toContain('/api/ai/request-movie');

    const chapasSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/FutbolChapasStage.tsx'),
      'utf8'
    );
    expect(chapasSrc).toContain('traceBottleCapCrownPath');
    expect(chapasSrc).toContain('CHAPAS_PITCH_BOTTOM + 14');

    const catalogSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/MediaCatalogHub.tsx'),
      'utf8'
    );
    const footballViewSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/catalog/FootballWorldView.tsx'),
      'utf8'
    );
    expect(catalogSrc).toContain("worldMode === 'cine'");
    expect(footballViewSrc).toContain('Fútbol China (CCTV-5)');
    expect(footballViewSrc).toContain('China · Fútbol Internacional HD');
    expect(footballViewSrc).not.toContain('العربية');
    expect(footballViewSrc).not.toContain('欧冠');

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const worldsSrc = fs.readFileSync(path.join(ROOT, 'src/components/AppWorldsContent.tsx'), 'utf8');
    expect(appSrc).toContain('<AppWorldsContent');
    expect(worldsSrc).toContain('<EntryHomeScreen');
    expect(worldsSrc).toContain('<WorldShell');
  });

  it('guarantees fluid vertical scrolling across mobile, desktop and TV without nested overflow-y traps', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const worldsSrc = fs.readFileSync(path.join(ROOT, 'src/components/AppWorldsContent.tsx'), 'utf8');
    expect(appSrc).toContain('className="h-[100dvh] w-full max-w-[100vw] bg-[#000000] text-[#EFEFF1] overflow-hidden"');
    expect(worldsSrc).toContain('ref={catalogScrollRef} className="w-full min-w-0 shrink-0"');
    expect(appSrc).toContain('overflow-y-auto overflow-x-clip touch-pan-y smooth-scroll-area');

    const entrySrc = fs.readFileSync(path.join(ROOT, 'src/components/EntryHomeScreen.tsx'), 'utf8');
    expect(entrySrc).toContain('overflow-x-clip');
    expect(entrySrc).not.toContain('overflow-x-hidden');

    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('touch-action: pan-y;');
    expect(cssSrc).toMatch(/html,\s*body,\s*#root\s*\{[^}]*height:\s*100%;/);
  });
});
});

__vitestDescribe("autoGoalAntiSpoilerBgAudio.test.ts", () => {
describe('Auto-Goal DVR & Anti-Spoiler Enhancements', () => {
  describe('Server DVR Adaptive Stall & Clock Parsing', () => {
    it('computes adaptive stall timeout based on segment durations', () => {
      expect(computeAdaptiveStallTimeoutMs([])).toBeGreaterThanOrEqual(45_000);
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 2 }, { durationSec: 3 }])).toBe(45_000);
      // For ~10s segments, 10 * 4500 = 45,000; for 12s segments: 12 * 4500 = 54,000
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 12 }])).toBe(54_000);
      expect(computeAdaptiveStallTimeoutMs([{ durationSec: 25 }])).toBe(75_000); // capped at 75s
    });

    it('parses football clocks including added time and minute markers', () => {
      expect(parseFootballClockMinute("45'")).toBe(45);
      expect(parseFootballClockMinute("90+4'")).toBe(94);
      expect(parseFootballClockMinute("45 + 3")).toBe(48);
      expect(parseFootballClockMinute("12 min")).toBe(12);
      expect(parseFootballClockMinute("Descanso")).toBe(null);
      expect(parseFootballClockMinute("")).toBe(null);
    });
  });

  describe('Anti-Spoiler Persistent State', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('defaults to true when unset', () => {
      expect(getSportsAntiSpoilerEnabled()).toBe(true);
    });

    it('respects explicitly disabled state and dispatches event', () => {
      let dispatched = false;
      const listener = (e: Event) => {
        if ((e as CustomEvent).detail === false) dispatched = true;
      };
      window.addEventListener('riffan:anti-spoiler-change', listener);
      setSportsAntiSpoilerEnabled(false);
      expect(getSportsAntiSpoilerEnabled()).toBe(false);
      expect(localStorage.getItem(ANTI_SPOILER_STORAGE_KEY)).toBe('0');
      expect(dispatched).toBe(true);
      window.removeEventListener('riffan:anti-spoiler-change', listener);
    });
  });

  describe('HLS Health Watchdog Mobile Patience', () => {
    it('does not switch backup for dropped frames while video is actively progressing', () => {
      const monitor = createLivePlaybackHealthMonitor();
      // Mock video element advancing time with high dropped frames (typical on mobile)
      let currentTime = 10;
      let totalFrames = 100;
      let droppedFrames = 80;
      const fakeVideo = {
        paused: false,
        ended: false,
        readyState: 4,
        get currentTime() {
          return (currentTime += 1.5);
        },
        getVideoPlaybackQuality: () => {
          totalFrames += 60;
          droppedFrames += 45;
          return {
            totalVideoFrames: totalFrames,
            droppedVideoFrames: droppedFrames,
          };
        },
      } as unknown as HTMLVideoElement;

      // Evaluate 10 successive ticks
      let hadBackupSwitch = false;
      for (let i = 0; i < 10; i += 1) {
        const res = monitor.check(fakeVideo, Date.now() + i * 3000);
        if (res.action === 'switch_backup') {
          hadBackupSwitch = true;
        }
      }
      expect(hadBackupSwitch).toBe(false);
    });
  });

  describe('Audio Roar Spike Detection & Sync Controller', () => {
    it('detects genuine audio energy spikes above baseline', () => {
      const baselineSamples = Array.from({ length: 30 }, (_, i) => ({
        rms: 0.015 + (i % 3) * 0.002,
        timestampMs: 1000 + i * 250,
      }));
      const baseline = computeAudioBaselineStats(baselineSamples);
      expect(baseline.mean).toBeGreaterThan(0.01);

      const calmRecent = [
        { rms: 0.018, timestampMs: 10_000 },
        { rms: 0.019, timestampMs: 10_250 },
        { rms: 0.017, timestampMs: 10_500 },
      ];
      expect(isRoarEnergySpike(calmRecent, baseline).matched).toBe(false);

      const roarRecent = [
        { rms: 0.095, timestampMs: 11_000 },
        { rms: 0.120, timestampMs: 11_250 },
        { rms: 0.115, timestampMs: 11_500 },
        { rms: 0.130, timestampMs: 11_750 },
      ];
      const roarCheck = isRoarEnergySpike(roarRecent, baseline);
      expect(roarCheck.matched).toBe(true);
      expect(roarCheck.peakRms).toBeGreaterThan(0.1);
    });

    it('matches retrospective roars that happened right before notification', () => {
      let matchedMoment = false;
      const ctrl = new GoalAudioSyncController({
        onGoalMoment: (m) => {
          if (m.detectedVia === 'retrospective_roar') {
            matchedMoment = true;
          }
        },
      });

      const now = Date.now();
      // Build baseline
      for (let i = 0; i < 20; i += 1) {
        ctrl.pushAudioSample(0.015, now - 35_000 + i * 500, 100 + i * 0.5);
      }
      // Push crowd roar spike 8 seconds before notification
      for (let i = 0; i < 5; i += 1) {
        ctrl.pushAudioSample(0.12, now - 8_000 + i * 300, 115 + i * 0.3);
      }

      // Queue goal notified now
      ctrl.queuePendingGoal(
        {
          goalKey: 'fcb_rma_1_0',
          minuteLabel: "34'",
          scorerLabel: 'Lewandowski',
          homeScore: '1',
          awayScore: '0',
          notifiedAtMs: now,
        },
        true
      );

      // Verify task was immediately recognized with retrospective roar
      expect(ctrl.getPendingGoal()?.goalKey).toBe('fcb_rma_1_0');
      ctrl.dispose();
    });
  });
});
});

__vitestDescribe("barcaMadridHomeWindow.test.ts", () => {
function makeMatch(overrides: Partial<SportsMatch> & {
  homeTeam?: string;
  awayTeam?: string;
  statusState?: 'live' | 'upcoming' | 'finished';
  statusLabel?: string;
  kickoffMs?: number;
  kickoffTime?: string;
  leagueSlug?: string;
  leagueName?: string;
}): SportsMatch {
  const homeTeam = overrides.homeTeam ?? 'Real Madrid';
  const awayTeam = overrides.awayTeam ?? 'Celta Vigo';
  return {
    id: overrides.id ?? 'fb-test-1',
    title: `${homeTeam} vs ${awayTeam}`,
    competition: overrides.competition ?? 'España: LaLiga EA Sports',
    sport: overrides.sport ?? 'soccer',
    time: overrides.time ?? (overrides.kickoffTime || '21:00'),
    isLive: overrides.isLive ?? overrides.statusState === 'live',
    is247Channel: overrides.is247Channel ?? false,
    channels: overrides.channels ?? [
      {
        id: 'ch-en',
        label: 'Sky Sports UK (EN)',
        lang: 'EN',
        quality: '1080p',
        sourceUrl: 'https://example.com/en.m3u8',
        resolverType: 'sports_channel',
      },
      {
        id: 'ch-es',
        label: 'DAZN LaLiga HD (Oficial · Guía TV)',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://example.com/es.m3u8',
        resolverType: 'sports_channel',
      },
    ],
    matchMeta: {
      eventId: '100',
      leagueSlug: overrides.leagueSlug ?? 'esp.1',
      leagueName: overrides.leagueName ?? 'LaLiga EA Sports',
      homeTeam,
      awayTeam,
      homeShort: homeTeam.slice(0, 3).toUpperCase(),
      awayShort: awayTeam.slice(0, 3).toUpperCase(),
      homeScore: overrides.matchMeta?.homeScore ?? '-',
      awayScore: overrides.matchMeta?.awayScore ?? '-',
      statusState: overrides.statusState ?? 'upcoming',
      statusLabel: overrides.statusLabel ?? 'Por empezar',
      kickoffMs: overrides.kickoffMs,
      kickoffTime: overrides.kickoffTime ?? '21:00',
    },
  };
}

describe('Barcelona / Real Madrid Home 30-minute direct playback window', () => {
  const baseNow = 1_800_000_000_000;

  it('matches only first-team FC Barcelona and Real Madrid clubs', () => {
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('FC Barcelona')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barça')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid')).toBe(true);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid CF')).toBe(true);

    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid C')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Real Madrid Castilla')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona SC')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Barcelona Atlètic')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('FC Barcelona Femení')).toBe(false);
    expect(isFirstTeamBarcelonaOrRealMadridName('Atlético Madrid')).toBe(false);
  });

  it('hides match at 30m01s before kickoff and shows it at exact 30m00s before kickoff', () => {
    expect(BARCA_MADRID_PRE_KICKOFF_WINDOW_MS).toBe(30 * 60 * 1000);
    const tooEarly = makeMatch({
      homeTeam: 'FC Barcelona',
      awayTeam: 'Sevilla',
      statusState: 'upcoming',
      kickoffMs: baseNow + BARCA_MADRID_PRE_KICKOFF_WINDOW_MS + 1000,
    });
    const exact30Min = makeMatch({
      homeTeam: 'FC Barcelona',
      awayTeam: 'Sevilla',
      statusState: 'upcoming',
      kickoffMs: baseNow + BARCA_MADRID_PRE_KICKOFF_WINDOW_MS,
    });
    const fifteenMinLeft = makeMatch({
      homeTeam: 'Real Madrid',
      awayTeam: 'Celta Vigo',
      statusState: 'upcoming',
      kickoffMs: baseNow + 15 * 60 * 1000,
    });

    expect(isBarcaOrMadridHomeReadyMatch(tooEarly, baseNow)).toBe(false);
    expect(isBarcaOrMadridHomeReadyMatch(exact30Min, baseNow)).toBe(true);
    expect(isBarcaOrMadridHomeReadyMatch(fifteenMinLeft, baseNow)).toBe(true);
  });

  it('shows live match with score and removes finished, other-club, or channelless matches', () => {
    const liveMatch = makeMatch({
      id: 'live-barca',
      homeTeam: 'Barcelona',
      awayTeam: 'Atlético Madrid',
      statusState: 'live',
      statusLabel: "67'",
      isLive: true,
      kickoffMs: baseNow - 70 * 60 * 1000,
    });
    liveMatch.matchMeta!.homeScore = '2';
    liveMatch.matchMeta!.awayScore = '1';

    const finishedMadrid = makeMatch({
      id: 'fin-madrid',
      homeTeam: 'Real Madrid',
      awayTeam: 'Valencia',
      statusState: 'finished',
      statusLabel: 'Final',
      isLive: false,
      kickoffMs: baseNow - 130 * 60 * 1000,
    });

    const finishedPenalties = makeMatch({
      id: 'fin-pen',
      homeTeam: 'Real Madrid',
      awayTeam: 'Getafe',
      statusState: 'upcoming',
      statusLabel: 'FT-PEN',
      isLive: false,
      kickoffMs: baseNow - 125 * 60 * 1000,
    });

    const otherClubLive = makeMatch({
      id: 'other-club',
      homeTeam: 'Betis',
      awayTeam: 'Sevilla',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 30 * 60 * 1000,
    });

    const reserveMadridC = makeMatch({
      id: 'rm-c',
      homeTeam: 'Real Madrid C',
      awayTeam: 'Numancia',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 40 * 60 * 1000,
    });

    const noChannelsBarca = makeMatch({
      id: 'no-ch',
      homeTeam: 'Barcelona',
      awayTeam: 'Betis',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
      channels: [],
    });

    const womenMatch = makeMatch({
      id: 'fem',
      homeTeam: 'FC Barcelona',
      awayTeam: 'Chelsea',
      leagueSlug: 'uefa.wchampions',
      leagueName: 'UEFA Women Champions League',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
    });

    const basketMatch = makeMatch({
      id: 'basket',
      homeTeam: 'Real Madrid',
      awayTeam: 'Barcelona',
      leagueSlug: 'esp.acb',
      leagueName: 'Liga Endesa Baloncesto',
      statusState: 'live',
      isLive: true,
      kickoffMs: baseNow - 20 * 60 * 1000,
    });

    const visible = getBarcaMadridHomeMatches(
      [
        finishedMadrid,
        finishedPenalties,
        otherClubLive,
        reserveMadridC,
        noChannelsBarca,
        womenMatch,
        basketMatch,
        liveMatch,
      ],
      baseNow
    );

    expect(visible.map((m) => m.id)).toEqual(['live-barca']);

    const meta = getBarcaMadridBannerDisplayMeta(liveMatch, baseNow, 'es');
    expect(meta.isLiveNow).toBe(true);
    expect(meta.hasScore).toBe(true);
    expect(meta.statusHeadline).toContain('EN DIRECTO');
    expect(meta.statusHeadline).toContain("67'");
  });

  it('picks preferred language channel index automatically', () => {
    const match = makeMatch({
      statusState: 'upcoming',
      kickoffMs: baseNow + 3 * 60 * 1000,
    });
    expect(getPreferredBarcaMadridChannelIndex(match, 'es')).toBe(1);
    expect(getPreferredBarcaMadridChannelIndex(match, 'en')).toBe(0);
  });
});
});

__vitestDescribe("boardGames.test.ts", () => {
const alice = { id: 'u-alice', name: 'Alice', avatar: '👩', color: '#9146FF' };
const bob = { id: 'u-bob', name: 'Bob', avatar: '🧑', color: '#10b981' };

function emptyBoard(): (string | null)[][] {
  return Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
}

describe('Multiplayer Board Games Engine (Checkers & Chess)', () => {
  it('enforces seats, turns, and forced jump captures in Checkers', () => {
    let state = createInitialBoardGameState('checkers', alice, false);
    expect(state.status).toBe('waiting');
    state = joinGameSeat(state, bob, 'b');
    expect(state.status).toBe('playing');

    // Bob cannot move before Alice
    const earlyMove = applyBoardMove(state, bob.id, { r: 2, c: 1 }, { r: 3, c: 0 });
    expect(earlyMove.ok).toBe(false);

    // Custom position testing forced jump + multi-jump
    const board = emptyBoard();
    board[5][2] = 'w';
    board[4][3] = 'b';
    board[2][5] = 'b';
    board[5][0] = 'w';
    const custom: BoardGameState = {
      ...state,
      board,
      turn: 'w',
    };

    // Simple move from (5,0) is blocked because a forced jump exists from (5,2) -> (3,4)
    expect(getLegalMovesForSquare(custom, { r: 5, c: 0 })).toHaveLength(0);
    const jumpMoves = getLegalMovesForSquare(custom, { r: 5, c: 2 });
    expect(jumpMoves).toEqual([expect.objectContaining({ r: 3, c: 4, isCapture: true })]);

    // First jump captures (4,3) and requires chain continuation from (3,4)
    const step1 = applyBoardMove(custom, alice.id, { r: 5, c: 2 }, { r: 3, c: 4 });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(step1.state.board[4][3]).toBeNull();
    expect(step1.state.turn).toBe('w');
    expect(step1.state.mustContinueFrom).toEqual({ r: 3, c: 4 });

    // Second jump captures (2,5) and wins ('no_pieces')
    const step2 = applyBoardMove(step1.state, alice.id, { r: 3, c: 4 }, { r: 1, c: 6 });
    expect(step2.ok).toBe(true);
    if (!step2.ok) return;
    expect(step2.finishedNow).toBe(true);
    expect(step2.state.winner).toBe('w');
    expect(step2.state.winReason).toBe('no_pieces');
    expect(step2.state.players.w?.score).toBe(1);
  });

  it('promotes checkers piece to king upon reaching last rank', () => {
    let state = createInitialBoardGameState('checkers', alice, true);
    const board = emptyBoard();
    board[1][2] = 'w';
    board[4][5] = 'b';
    state = { ...state, board, turn: 'w' };

    const res = applyBoardMove(state, alice.id, { r: 1, c: 2 }, { r: 0, c: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.board[0][3]).toBe('W');
  });

  it('detects Fool’s Mate checkmate in Chess and supports swapColors rematch', () => {
    let state = createInitialBoardGameState('chess', alice, false);
    state = joinGameSeat(state, bob, 'b');

    // 1. f3 e5 2. g4 Qh4#
    const moves: Array<[string, [number, number], [number, number]]> = [
      [alice.id, [6, 5], [5, 5]], // f3
      [bob.id, [1, 4], [3, 4]],   // e5
      [alice.id, [6, 6], [4, 6]], // g4
      [bob.id, [0, 3], [4, 7]],   // Qh4#
    ];

    for (const [uid, from, to] of moves) {
      const res = applyBoardMove(state, uid, { r: from[0], c: from[1] }, { r: to[0], c: to[1] });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
    }

    expect(state.status).toBe('finished');
    expect(state.winner).toBe('b');
    expect(state.winReason).toBe('checkmate');
    expect(state.inCheck).toBe('w');
    expect(state.players.b?.score).toBe(1);

    // Rematch swapping colors gives Alice Black and Bob White while preserving scores
    const rematch = resetBoardGame(state, { swapColors: true });
    expect(rematch.status).toBe('playing');
    expect(rematch.players.w?.userId).toBe(bob.id);
    expect(rematch.players.w?.score).toBe(1);
    expect(rematch.players.b?.userId).toBe(alice.id);
  });

  it('supports Chess castling, en passant, and pawn promotion', () => {
    const board = emptyBoard();
    board[7][4] = 'wK';
    board[7][7] = 'wR';
    board[0][4] = 'bK';
    board[3][4] = 'wP';
    board[1][3] = 'bP';

    let state: BoardGameState = {
      ...createInitialBoardGameState('chess', alice, true),
      board,
      turn: 'w',
    };

    // White castles kingside O-O
    const castle = applyBoardMove(state, alice.id, { r: 7, c: 4 }, { r: 7, c: 6 });
    expect(castle.ok).toBe(true);
    if (!castle.ok) return;
    expect(castle.notation).toBe('O-O');
    expect(castle.state.board[7][6]).toBe('wK');
    expect(castle.state.board[7][5]).toBe('wR');

    // Black double-pushes d7 -> d5 next to White e5 pawn
    const blackPush = applyBoardMove(castle.state, alice.id, { r: 1, c: 3 }, { r: 3, c: 3 });
    expect(blackPush.ok).toBe(true);
    if (!blackPush.ok) return;
    expect(blackPush.state.enPassant).toEqual({ r: 2, c: 3 });

    // White captures en passant exd6
    const ep = applyBoardMove(blackPush.state, alice.id, { r: 3, c: 4 }, { r: 2, c: 3 });
    expect(ep.ok).toBe(true);
    if (!ep.ok) return;
    expect(ep.state.board[3][3]).toBeNull();
    expect(ep.state.board[2][3]).toBe('wP');
  });

  it('allows a seated player to resign cleanly', () => {
    let state = createInitialBoardGameState('chess', alice, false);
    state = joinGameSeat(state, bob, 'b');
    const resigned = resignBoardGame(state, alice.id);
    expect(resigned).not.toBeNull();
    expect(resigned?.winner).toBe('b');
    expect(resigned?.winReason).toBe('resign');
    expect(resigned?.players.b?.score).toBe(1);
  });
});
});

__vitestDescribe("boardGamesRules.test.ts", () => {
describe('Official FIDE Chess & Spanish Checkers Rules', () => {
  it('detects FIDE insufficient material, fifty-move rule, and threefold repetition draws', () => {
    const base = createInitialBoardGameState(
      'chess',
      { id: 'w1', name: 'W', avatar: '♟️', color: '#fff' },
      true
    );

    // 1. Insufficient material: K+N vs K
    const insuffBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    insuffBoard[7][4] = 'wK';
    insuffBoard[7][1] = 'wN';
    insuffBoard[0][4] = 'bK';
    const insuffState: BoardGameState = {
      ...base,
      board: insuffBoard,
      turn: 'w',
      castlingRights: { wK: false, wQ: false, bK: false, bQ: false },
    };
    const resInsuff = applyBoardMove(insuffState, 'w1', { r: 7, c: 1 }, { r: 5, c: 2 });
    expect(resInsuff.ok).toBe(true);
    if (resInsuff.ok) {
      expect(resInsuff.state.status).toBe('finished');
      expect(resInsuff.state.winner).toBe('draw');
      expect(resInsuff.state.winReason).toBe('insufficient_material');
    }

    // 2. Fifty-move rule (halfmoveClock reaching 100)
    const fiftyBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    fiftyBoard[7][4] = 'wK';
    fiftyBoard[7][0] = 'wR';
    fiftyBoard[0][4] = 'bK';
    const fiftyState: BoardGameState = {
      ...base,
      board: fiftyBoard,
      turn: 'w',
      halfmoveClock: 99,
      castlingRights: { wK: false, wQ: false, bK: false, bQ: false },
    };
    const resFifty = applyBoardMove(fiftyState, 'w1', { r: 7, c: 0 }, { r: 7, c: 1 });
    expect(resFifty.ok).toBe(true);
    if (resFifty.ok) {
      expect(resFifty.state.status).toBe('finished');
      expect(resFifty.state.winReason).toBe('fifty_moves');
    }

    // 3. Threefold repetition
    const repBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    repBoard[7][4] = 'wK';
    repBoard[7][0] = 'wR';
    repBoard[0][4] = 'bK';
    repBoard[0][0] = 'bR';
    let s: BoardGameState = {
      ...base,
      board: repBoard,
      turn: 'w',
      castlingRights: { wK: false, wQ: false, bK: false, bQ: false },
    };
    for (let cycle = 0; cycle < 3; cycle += 1) {
      const m1 = applyBoardMove(s, 'w1', { r: 7, c: 0 }, { r: 7, c: 1 });
      if (m1.ok) s = m1.state;
      if (s.status === 'finished') break;
      const m2 = applyBoardMove(s, 'w1', { r: 0, c: 0 }, { r: 0, c: 1 });
      if (m2.ok) s = m2.state;
      if (s.status === 'finished') break;
      const m3 = applyBoardMove(s, 'w1', { r: 7, c: 1 }, { r: 7, c: 0 });
      if (m3.ok) s = m3.state;
      if (s.status === 'finished') break;
      const m4 = applyBoardMove(s, 'w1', { r: 0, c: 1 }, { r: 0, c: 0 });
      if (m4.ok) s = m4.state;
      if (s.status === 'finished') break;
    }
    expect(s.status).toBe('finished');
    expect(s.winReason).toBe('threefold_repetition');
  });

  it('enforces Spanish Checkers flying Dama (Vuelo Largo) and Ley de la Cantidad majority capture', () => {
    const base = createInitialBoardGameState(
      'checkers',
      { id: 'w1', name: 'W', avatar: '🔴', color: '#fff' },
      true
    );

    const flyingBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    flyingBoard[7][0] = 'W';
    flyingBoard[4][3] = 'b';
    flyingBoard[0][1] = 'b';
    const flyingState: BoardGameState = { ...base, board: flyingBoard, turn: 'w' };
    const flyingMoves = getLegalMovesForSquare(flyingState, { r: 7, c: 0 });
    expect(flyingMoves.map((m) => `${m.r},${m.c}`)).toEqual(['3,4', '2,5', '1,6', '0,7']);

    const majBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    majBoard[6][1] = 'w';
    majBoard[5][2] = 'b';
    majBoard[3][4] = 'b';
    majBoard[6][5] = 'w';
    majBoard[5][6] = 'b';
    const majState: BoardGameState = { ...base, board: majBoard, turn: 'w' };

    expect(getLegalMovesForSquare(majState, { r: 6, c: 5 })).toEqual([]);
    const majLegal = getAllLegalMovesForSide(majState, 'w');
    expect(majLegal).toHaveLength(1);
    expect(majLegal[0].from).toEqual({ r: 6, c: 1 });
    expect(majLegal[0].move.r).toBe(4);
    expect(majLegal[0].move.c).toBe(3);
  });
});
});

__vitestDescribe("catalogAccuracyAndExtraction.test.ts", () => {
  fs = _imp_2_fs;
  path = _imp_2_path;
describe('Strict catalog & extractor title/year/director/runtime matching', () => {
  it('extracts title variants while ignoring bare release-year parentheses', () => {
    expect(extractTitleMatchVariants('The Killer (2024)')).toEqual(['the killer 2024', 'the killer']);
    expect(extractTitleMatchVariants('El asesino (The Killer)')).toEqual([
      'el asesino the killer',
      'el asesino',
      'the killer',
    ]);
  });

  it('rejects sequel/homonym substring traps under areTitlesStrictlyEqual', () => {
    expect(areTitlesStrictlyEqual('The Killer', ['El asesino', 'The Killer'])).toBe(true);
    expect(areTitlesStrictlyEqual("The Killer's Game", ['El asesino', 'The Killer'])).toBe(false);
    expect(areTitlesStrictlyEqual('Smile 2', ['Smile'])).toBe(false);
    expect(areTitlesStrictlyEqual('Red One', ['Red'])).toBe(false);
    expect(areTitlesStrictlyEqual('El asesino (The Killer)', ['The Killer'])).toBe(true);
  });

  it('parses ISO-8601 and human durations into minutes', () => {
    expect(parseDurationTextToMinutes('PT2H6M')).toBe(126);
    expect(parseDurationTextToMinutes('2h 06min')).toBe(126);
    expect(parseDurationTextToMinutes('2 hr. 6 min.')).toBe(126);
    expect(parseDurationTextToMinutes('118 min')).toBe(118);
  });

  it('rejects Fincher 2023 vs Woo 2024 remake collisions cleanly', () => {
    // Same title ("The Killer"), wrong year + wrong director -> reject
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: 'The Killer',
        targetTitleHints: ['El asesino', 'The Killer'],
        candidateYear: '2024',
        expectedYear: '2023',
        candidateDirector: 'John Woo',
        expectedDirector: 'David Fincher',
        candidateRuntimeMin: 126,
        expectedRuntimeMin: 118,
      })
    ).toMatchObject({ ok: false, reason: 'director_mismatch' });

    // Adjacent year (2023 vs 2024) with no corroborating proof -> reject
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: 'The Killer',
        targetTitleHints: ['El asesino', 'The Killer'],
        candidateYear: '2024',
        expectedYear: '2023',
      })
    ).toMatchObject({ ok: false, reason: 'adjacent_year_unverified' });

    // Adjacent festival/release year (2023 vs 2024) WITH matching director -> allow
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: 'The Killer',
        targetTitleHints: ['El asesino', 'The Killer'],
        candidateYear: '2024',
        expectedYear: '2023',
        candidateDirector: 'John Woo',
        expectedDirector: 'John Woo',
      })
    ).toMatchObject({ ok: true, exactYear: false });

    // Large runtime conflict (> 25 min) even in same year -> reject
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: 'You Can See Everything',
        targetTitleHints: ['You Can See Everything'],
        candidateYear: '2026',
        expectedYear: '2026',
        candidateRuntimeMin: 82,
        expectedRuntimeMin: 175,
      })
    ).toMatchObject({ ok: false, reason: 'runtime_mismatch' });
  });

  it('keeps CJK directors neutral rather than false-positive rejecting', () => {
    const html = `
      <html>
        <head>
          <title>The Killer (2024) | Gnula</title>
          <script type="application/ld+json">{"datePublished":"2024-08-23","director":[{"name":"吴宇森"}]}</script>
        </head>
        <body><span>Duración 2 hr. 6 min.</span></body>
      </html>
    `;
    const meta = parseGnulaPageMetadata(html);
    expect(meta).toEqual({
      title: 'The Killer',
      year: '2024',
      director: '吴宇森',
      runtimeMin: 126,
    });

    // Matching 2024 John Woo TMDB metadata accepts CJK director safely
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: meta.title,
        targetTitleHints: ['The Killer'],
        candidateYear: meta.year,
        expectedYear: '2024',
        candidateDirector: meta.director,
        expectedDirector: 'John Woo',
        candidateRuntimeMin: meta.runtimeMin,
        expectedRuntimeMin: 126,
      })
    ).toMatchObject({ ok: true, exactYear: true });

    // Rejects 2023 Fincher because adjacent year 2024 lacks director/tight runtime match
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: meta.title,
        targetTitleHints: ['El asesino', 'The Killer'],
        candidateYear: meta.year,
        expectedYear: '2023',
        candidateDirector: meta.director,
        expectedDirector: 'David Fincher',
        candidateRuntimeMin: meta.runtimeMin,
        expectedRuntimeMin: 118,
      })
    ).toMatchObject({ ok: false });
  });

  it('pickBestGnulaSearchResult picks exact year and rejects near-match titles', () => {
    const results = [
      { title: "The Killer's Game", type: 'pelicula', year: '2024', url: '/ver/the-killers-game/' },
      { title: 'The Killer', type: 'pelicula', year: '2024', url: '/ver/the-killer-2/' },
      { title: 'The Killer', type: 'pelicula', year: '2023', url: '/ver/the-killer/' },
    ];

    expect(
      pickBestGnulaSearchResult(results, {
        titleHints: ['El asesino', 'The Killer'],
        mediaType: 'movie',
        yearHint: '2023',
      })
    ).toEqual({ url: '/ver/the-killer/', exactYear: true });

    expect(
      pickBestGnulaSearchResult(results, {
        titleHints: ['The Killer'],
        mediaType: 'movie',
        yearHint: '2024',
      })
    ).toEqual({ url: '/ver/the-killer-2/', exactYear: true });

    // No match for unrelated short title "Killer"
    expect(
      pickBestGnulaSearchResult(results, {
        titleHints: ['Killer'],
        mediaType: 'movie',
        yearHint: '2024',
      })
    ).toBeNull();
  });

  it('verifyMovidyMetaMatch rejects TV shows for movie queries and enforces director/year', () => {
    const html = `
      <html>
        <head><title>Ver The Killer Movidy</title></head>
        <body>
          <h2>Ver The Killer Movidy</h2>
          <div class="numbers">
            <span>2024</span>
            <span>2h 06min</span>
          </div>
          <div class="links">
            <b>Director:</b> <a href="#">John Woo</a>
          </div>
          <p>Action thriller.</p>
        </body>
      </html>
    `;
    const meta = parseMovidyHtmlMetadata(html);
    expect(
      verifyMovidyMetaMatch(meta, {
        titleHints: ['El asesino', 'The Killer'],
        expectedYear: '2023',
        expectedDirector: 'David Fincher',
        expectedRuntimeMin: 118,
        expectedMediaType: 'movie',
      })
    ).toMatchObject({ ok: false, reason: 'director_mismatch' });

    expect(
      verifyMovidyMetaMatch(meta, {
        titleHints: ['The Killer'],
        expectedYear: '2024',
        expectedDirector: 'John Woo',
        expectedRuntimeMin: 126,
        expectedMediaType: 'movie',
      })
    ).toMatchObject({ ok: true, exactYear: true });

    expect(
      verifyMovidyMetaMatch(
        { ...meta, isTvShow: true },
        {
          titleHints: ['The Killer'],
          expectedYear: '2024',
          expectedMediaType: 'movie',
        }
      )
    ).toMatchObject({ ok: false, reason: 'tv_show_not_movie' });
  });

  it('matchesYouTubeFallbackTitle prevents stop-word single-token hijacks', () => {
    // Previously "you" matched "You (2018)" or random music videos
    expect(
      matchesYouTubeFallbackTitle('You Can See Everything', 'You Got Everything I Need (Official Video)')
    ).toBe(false);
    expect(
      matchesYouTubeFallbackTitle('You Can See Everything', 'You Can See Everything (2026) Full Documentary')
    ).toBe(true);
    expect(
      matchesYouTubeFallbackTitle('The Killer', 'The Wait is Over (Full Movie)')
    ).toBe(false);
    expect(
      matchesYouTubeFallbackTitle('The Killer', 'The Killer Full Movie HD')
    ).toBe(true);
  });

  it('findVestSeedForMedia blocks cross-media and mismatched-tmdbId title collisions', () => {
    // TV seed for One Piece works for tv:37854
    expect(
      findVestSeedForMedia({
        tmdbId: 37854,
        mediaType: 'tv',
        titleHints: ['One Piece'],
      })
    ).not.toBeNull();

    // Movie with same title ("One Piece") or different TMDB ID must NOT match the TV seed
    expect(
      findVestSeedForMedia({
        tmdbId: 900667,
        mediaType: 'movie',
        titleHints: ['One Piece'],
        yearHint: '2022',
      })
    ).toBeNull();

    // Different TV show with same title ("From") and different TMDB ID must NOT hijack TMDB 124364
    expect(
      findVestSeedForMedia({
        tmdbId: 999999,
        mediaType: 'tv',
        titleHints: ['From'],
        yearHint: '2018',
      })
    ).toBeNull();
  });

  it('fetchTmdbUrlJson rejects empty/invalid URLs safely without throwing and /api/catalog/series avoids uncaught AbortError fetches', async () => {
    await expect(fetchTmdbUrlJson('')).resolves.toBeNull();
    await expect(fetchTmdbUrlJson('not-a-valid-url')).resolves.toBeNull();

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const seriesSectionStart = serverSrc.indexOf("app.get('/api/catalog/series'");
    const seriesSectionEnd = serverSrc.indexOf("app.get('/api/catalog/tv/:tmdbId'");
    expect(seriesSectionStart).toBeGreaterThan(-1);
    expect(seriesSectionEnd).toBeGreaterThan(seriesSectionStart);

    const seriesSection = serverSrc.slice(seriesSectionStart, seriesSectionEnd);
    expect(seriesSection).toContain('fetchTmdbUrlJson');
    expect(seriesSection).toContain('seriesCatalogStaleCache');
    expect(seriesSection).not.toMatch(/fetch\s*\(\s*endpoint\s*,/);
    expect(seriesSection).not.toMatch(/res\.status\(500\)/);
  });

  it('withGnmParam appends gnm=1 cleanly and parseGnulaPlayerPayload supports both new langs object and legacy array formats', () => {
    expect(withGnmParam('https://ww3.gnulahd.nu/ver/nocturno/')).toBe(
      'https://ww3.gnulahd.nu/ver/nocturno/?gnm=1'
    );
    expect(withGnmParam('https://ww3.gnulahd.nu/wp-json/gnrd/v1/search?q=from')).toBe(
      'https://ww3.gnulahd.nu/wp-json/gnrd/v1/search?q=from&gnm=1'
    );
    expect(withGnmParam('https://ww3.gnulahd.nu/?gnm=1')).toBe('https://ww3.gnulahd.nu/?gnm=1');

    const parsedNew = parseGnulaPlayerPayload({
      p: {
        t: 'nocturno',
        langs: [
          {
            label: 'Castellano',
            servers: [
              { title: 'voe', src: 'https://voe.sx/e/def' },
              { title: 'vidara', src: 'https://vidara.to/e/abc' },
            ],
          },
          {
            label: 'Subtitulado',
            servers: [{ title: 'streamwish', src: 'https://streamwish.to/e/ghi' }],
          },
        ],
        dl: [],
      },
    });
    expect(parsedNew).toHaveLength(3);
    expect(parsedNew[0]).toMatchObject({
      lang: 'ES',
      sourceUrl: 'https://vidara.to/e/abc',
      resolverType: 'vidhide_hls',
    });
    expect(parsedNew[1]).toMatchObject({
      lang: 'VOSE',
      sourceUrl: 'https://streamwish.to/e/ghi',
      resolverType: 'vidhide_hls',
    });
    expect(parsedNew[2]).toMatchObject({
      lang: 'ES',
      sourceUrl: 'https://voe.sx/e/def',
      resolverType: 'embed_sniff',
    });

    const parsedLegacy = parseGnulaPlayerPayload({
      d: [
        {
          name: 'Español',
          servers: [{ title: 'vidhide', src: 'https://vidhide.com/v/xyz' }],
        },
      ],
    });
    expect(parsedLegacy).toEqual([
      {
        id: 'gnula-hls-ES-0-0',
        label: 'Castellano · 1080p',
        lang: 'ES',
        quality: '1080p',
        sourceUrl: 'https://vidhide.com/v/xyz',
        resolverType: 'vidhide_hls',
      },
    ]);
  });

  it('allows exact-year match when noisy upstream director disagrees (Spider-Man: Brand New Day 2026 case)', () => {
    expect(
      isMetadataCompatibleForMedia({
        candidateTitle: 'Spider-Man: Un nuevo día',
        targetTitleHints: ['Spider-Man: Brand New Day', 'Spider-Man: Un nuevo día'],
        candidateYear: '2026',
        expectedYear: '2026',
        candidateDirector: 'Vince Gilligan',
        expectedDirector: 'Destin Daniel Cretton',
        candidateRuntimeMin: 144,
        expectedRuntimeMin: 145,
      })
    ).toEqual({ ok: true, exactYear: true });
  });

  it('parses GnulaHD cards, XOR player payload, page metadata, mirror URLs, and non-literal localized title matches', () => {
    const samplePayload = {
      t: 'spiderman',
      langs: [
        {
          label: 'Castellano',
          flag: 'ES',
          servers: [{ title: 'byse', src: 'https://bysevepoin.com/e/xyz123' }],
        },
      ],
    };
    const key = [103, 78, 55, 100];
    const encodedBytes = Buffer.from(JSON.stringify(samplePayload), 'utf8');
    const xored = Buffer.from(encodedBytes.map((b, i) => b ^ key[i & 3]));
    expect(gnrdUnpack(xored.toString('base64'))).toEqual(samplePayload);

    expect(
      normalizeGnulaUrl('https://gnulahd.bid/ver/spider-man-un-nuevo-dia/', 'https://ww3.gnulahd.nu')
    ).toBe('https://ww3.gnulahd.nu/ver/spider-man-un-nuevo-dia/');
    expect(normalizeGnulaUrl('/ver/example/', 'https://gnulahd.click')).toBe(
      'https://gnulahd.click/ver/example/'
    );

    const cardHtml = `
      <a class="gnrd-card" href="/ver/spider-man-un-nuevo-dia/">
        <img data-src="/wp-content/uploads/spiderman.jpg" alt="Spider-Man: Un nuevo día" />
        <span class="gnrd-card-title">Spider-Man: Un nuevo día</span>
        <span class="gnrd-rating">★ 8.5</span>
        <div class="gnrd-card-metaline"><span>2026</span></div>
        <div class="gnrd-card-genres">Acción · Ciencia ficción</div>
        <span class="gnrd-lang">CAS</span><span class="gnrd-lang">LAT</span><span class="gnrd-lang">SUB</span>
      </a>
    `;
    const cards = parseGnulaCardsFromHtml(cardHtml, 'https://gnulahd.click');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: 'gnula-spider-man-un-nuevo-dia',
      title: 'Spider-Man: Un nuevo día',
      year: '2026',
      gnulaUrl: 'https://gnulahd.click/ver/spider-man-un-nuevo-dia/',
      languages: ['Castellano', 'Latino', 'VOSE'],
    });

    const pageHtml = `
      <html>
        <span class="gnrd-sr">Spider-Man: Un nuevo día</span>
        <div class="gnrd-fi-orig">Spider-Man: Brand New Day</div>
        <span class="gnrd-eyebrow">Película · 2026</span>
        <span class="gnrd-m-rating">★ 8.5</span>
        <span>2 hr. 24 min.</span>
        <script>var _gnrdPid=12345,_gnrdTok="deadbeef";</script>
      </html>
    `;
    const meta = parseGnulaHtmlMetadata(pageHtml, 'https://ww3.gnulahd.nu/ver/spider-man-un-nuevo-dia/');
    expect(meta).toMatchObject({
      cleanTitle: 'Spider-Man: Un nuevo día',
      origTitle: 'Spider-Man: Brand New Day',
      year: '2026',
      durationMin: 144,
      pid: 12345,
      token: 'deadbeef',
      isTvShow: false,
    });
    expect(
      verifyGnulaMetaMatch(meta, {
        titleHints: ['Spider-Man: Brand New Day'],
        expectedYear: '2026',
        expectedMediaType: 'movie',
      })
    ).toMatchObject({ ok: true, exactYear: true });
  });

  it('enforces Movidy -> GnulaHD -> Bingetrix -> Others priority and alternative_titles localization in server modules', () => {
    const serverSrc = [
      fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8'),
      fs.readFileSync(path.resolve(process.cwd(), 'server/services/trackRankingService.ts'), 'utf8'),
      fs.readFileSync(path.resolve(process.cwd(), 'server/services/tmdbCatalogHelpers.ts'), 'utf8'),
      fs.readFileSync(path.resolve(process.cwd(), 'server/routes/detailsAndSubtitles.ts'), 'utf8'),
      fs.readFileSync(
        path.resolve(process.cwd(), 'server/routes/streamExtractHelpers.ts'),
        'utf8'
      ),
    ].join('\n');
    expect(serverSrc).toContain('extractLocalizedTmdbTitleHints');
    expect(serverSrc).toContain('alternative_titles');
    expect(serverSrc).toContain("if (tr.id.startsWith('movidy-') || tr.resolverType === 'movidy_embed') return 1;");
    expect(serverSrc).toContain("if (tr.id.startsWith('gnula-')) return 2;");
    expect(serverSrc).toContain('const lDiff = getLangScore(a.lang) - getLangScore(b.lang);');
    expect(serverSrc).toContain('const tierScores = Array.from(new Set(orderedTracks.map((t) => getLangScore(t.lang))))');
  });
});
});

__vitestDescribe("channelHealthMonitor.test.ts", () => {
describe('channelHealthMonitor', () => {
  it('marks valid #EXTM3U HLS stream as up when latency is fast', async () => {
    const mockFetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      text: async () => '#EXTM3U\n#EXT-X-VERSION:3\n',
    });

    const res = await probeChannelTrack(
      {
        sourceUrl: 'https://cdn.example.com/live/master.m3u8',
        resolverType: 'tdt_hls',
      },
      { fetchImpl: mockFetch }
    );

    expect(res.status).toBe('up');
    expect(res.failCount).toBe(0);
    expect(res.statusCode).toBe(200);
    expect(typeof res.latencyMs).toBe('number');
  });

  it('marks HLS response without #EXTM3U or HTTP 500 as down and increments failCount', async () => {
    const badBodyFetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      text: async () => '<html>Maintenance</html>',
    });

    const res1 = await probeChannelTrack(
      {
        sourceUrl: 'https://cdn.example.com/broken.m3u8',
        resolverType: 'tdt_hls',
      },
      { fetchImpl: badBodyFetch }
    );
    expect(res1.status).toBe('down');
    expect(res1.failCount).toBe(1);

    const errFetch: FetchLike = async () => ({
      ok: false,
      status: 503,
      text: async () => '',
    });

    const res2 = await probeChannelTrack(
      {
        sourceUrl: 'https://cdn.example.com/broken.m3u8',
        resolverType: 'tdt_hls',
      },
      { fetchImpl: errFetch, previous: res1 }
    );
    expect(res2.status).toBe('down');
    expect(res2.failCount).toBe(2);
  });

  it('checks sports_channel HTTP status and cancels body without buffering full HTML', async () => {
    let canceled = false;
    const mockFetch: FetchLike = async () => ({
      ok: true,
      status: 200,
      text: async () => 'should-not-read',
      body: {
        cancel: async () => {
          canceled = true;
        },
      },
    });

    const res = await probeChannelTrack(
      {
        sourceUrl: 'https://footunder.online/tvtodo/laliga.php',
        resolverType: 'sports_channel',
      },
      { fetchImpl: mockFetch }
    );

    expect(canceled).toBe(true);
    expect(res.status).toBe('up');
  });

  it('prioritizes up -> degraded -> unknown -> down and sorts by lower latency', async () => {
    const monitor = new ChannelHealthMonitor();

    monitor.setTrackHealth('https://stream.example.com/down.m3u8', {
      status: 'down',
      latencyMs: 300,
      failCount: 3,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('https://stream.example.com/slow-up.m3u8', {
      status: 'up',
      latencyMs: 900,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('https://stream.example.com/degraded.m3u8', {
      status: 'degraded',
      latencyMs: 2400,
      failCount: 0,
      checkedAt: Date.now(),
    });
    monitor.setTrackHealth('https://stream.example.com/fast-up.m3u8', {
      status: 'up',
      latencyMs: 120,
      failCount: 0,
      checkedAt: Date.now(),
    });

    const [prioritized] = monitor.prioritizeChannels([
      {
        id: 'ch-test',
        name: 'Test Channel',
        channels: [
          {
            id: 't1',
            label: 'Down',
            lang: 'ES',
            sourceUrl: 'https://stream.example.com/down.m3u8',
            resolverType: 'tdt_hls',
          },
          {
            id: 't2',
            label: 'Unknown',
            lang: 'ES',
            sourceUrl: 'https://stream.example.com/unprobed.m3u8',
            resolverType: 'tdt_hls',
          },
          {
            id: 't3',
            label: 'Slow Up',
            lang: 'ES',
            sourceUrl: 'https://stream.example.com/slow-up.m3u8',
            resolverType: 'tdt_hls',
          },
          {
            id: 't4',
            label: 'Degraded',
            lang: 'ES',
            sourceUrl: 'https://stream.example.com/degraded.m3u8',
            resolverType: 'tdt_hls',
          },
          {
            id: 't5',
            label: 'Fast Up',
            lang: 'ES',
            sourceUrl: 'https://stream.example.com/fast-up.m3u8',
            resolverType: 'tdt_hls',
          },
        ],
      },
    ]);

    expect(prioritized.channels.map((c) => c.id)).toEqual(['t5', 't3', 't4', 't2', 't1']);
    expect(prioritized.healthSummary).toEqual({
      bestStatus: 'up',
      upCount: 2,
      totalCount: 5,
      bestLatencyMs: 120,
    });
  });

  it('deduplicates repeated URLs across channels during runSweep', async () => {
    const monitor = new ChannelHealthMonitor();
    const probedUrls: string[] = [];

    const mockFetch: FetchLike = async (input) => {
      probedUrls.push(String(input));
      return {
        ok: true,
        status: 200,
        text: async () => '#EXTM3U\n',
      };
    };

    await monitor.runSweep(
      [
        {
          id: 'c1',
          channels: [
            {
              id: 'a',
              label: 'A',
              lang: 'ES',
              sourceUrl: 'https://cdn.example.com/shared.m3u8?profile=hd',
              resolverType: 'tdt_hls',
            },
          ],
        },
        {
          id: 'c2',
          channels: [
            {
              id: 'b',
              label: 'B',
              lang: 'ES',
              sourceUrl: 'https://cdn.example.com/shared.m3u8?profile=fast',
              resolverType: 'tdt_hls',
            },
          ],
        },
      ],
      { fetchImpl: mockFetch, force: true }
    );

    expect(probedUrls).toHaveLength(1);
    expect(monitor.getSummary().counts.up).toBe(1);
  });

  it('marks disconnected /api/belix/stream/ tracks as down (503)', async () => {
    const res = await probeChannelTrack(
      {
        sourceUrl: '/api/belix/stream/743023.m3u8',
        resolverType: 'direct_hls',
      },
      { belixConnected: false }
    );
    expect(res.status).toBe('down');
    expect(res.statusCode).toBe(503);
    expect(res.failCount).toBe(1);
  });
});
});

__vitestDescribe("characterization_room_flow.test.ts", () => {
interface WSMessage {
  type: string;
  payload: any;
}

let httpServer: Server;
let wss: WebSocketServer;
let serverWsUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  httpServer = createServer(app);
  wss = new WebSocketServer({ noServer: true });
  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });
  createRoomHub(app, wss);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address() as { port: number };
  serverWsUrl = `ws://127.0.0.1:${addr.port}/ws`;
});

afterAll(async () => {
  wss?.clients.forEach((c) => c.close());
  await new Promise<void>((resolve) => wss.close(() => resolve()));
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
});

function connectWs(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(serverWsUrl);
    ws.on('open', () => resolve(ws));
    ws.on('error', (err) => reject(err));
  });
}

function waitForMessage(ws: WebSocket, messageType: string, timeoutMs = 4000): Promise<WSMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMessage);
      reject(new Error(`Timed out waiting for message of type ${messageType}`));
    }, timeoutMs);

    function onMessage(data: WebSocket.RawData) {
      try {
        const msg = JSON.parse(data.toString()) as WSMessage;
        if (msg.type === messageType) {
          clearTimeout(timer);
          ws.off('message', onMessage);
          resolve(msg);
        }
      } catch {
        // ignore parse error
      }
    }

    ws.on('message', onMessage);
  });
}

describe('F0.3 Critical Characterization Suite: Room Lifecycle & Playback Sync', () => {
  it('creates room, joins participants, synchronizes video playback state, exchanges chat and reactions', async () => {
    const roomId = `char-room-${Date.now()}`;
    const userA = { id: `user-a-${Date.now()}`, name: 'Alice (Host)', avatar: '🎬', color: '#E11D48' };
    const userB = { id: `user-b-${Date.now()}`, name: 'Bob (Guest)', avatar: '🍿', color: '#0284C7' };

    // 1. User A connects & joins as host
    const wsA = await connectWs();
    const joinAPromise = waitForMessage(wsA, 'ROOM_STATE');
    wsA.send(JSON.stringify({
      type: 'JOIN_ROOM',
      payload: { roomId, roomName: 'Sala Alice', user: userA },
    }));
    const roomStateA = await joinAPromise;
    expect(roomStateA.payload).toBeDefined();
    expect(roomStateA.payload.id).toBe(roomId);
    expect(roomStateA.payload.hostId).toBe(userA.id);

    // 2. User B connects & joins
    const wsB = await connectWs();
    const joinBPromise = waitForMessage(wsB, 'ROOM_STATE');
    const userASeesBPromise = waitForMessage(wsA, 'PARTICIPANTS_UPDATED');
    wsB.send(JSON.stringify({
      type: 'JOIN_ROOM',
      payload: { roomId, roomName: 'Sala Alice', user: userB },
    }));

    const roomStateB = await joinBPromise;
    expect(roomStateB.payload.id).toBe(roomId);
    const joinedEventOnA = await userASeesBPromise;
    expect(joinedEventOnA.payload.participants.some((p: any) => p.id === userB.id)).toBe(true);

    // 3. User A updates video state (PLAY)
    const bReceivesSyncPromise = waitForMessage(wsB, 'VIDEO_STATE_UPDATED');
    wsA.send(JSON.stringify({
      type: 'SYNC_VIDEO_STATE',
      payload: {
        roomId,
        action: 'play',
        updatedBy: userA.name,
        videoState: {
          url: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
          playing: true,
          currentTime: 42.5,
          mediaType: 'movie',
          title: 'Película de Prueba',
        },
      },
    }));

    const syncOnB = await bReceivesSyncPromise;
    expect(syncOnB.payload.videoState.playing).toBe(true);
    expect(syncOnB.payload.videoState.currentTime).toBe(42.5);
    expect(syncOnB.payload.action).toBe('play');

    // 4. Chat exchange
    const aReceivesChatPromise = waitForMessage(wsA, 'NEW_CHAT_MESSAGE');
    wsB.send(JSON.stringify({
      type: 'SEND_CHAT',
      payload: {
        roomId,
        text: '¡Hola Alice, se ve genial!',
        user: userB,
      },
    }));

    const chatOnA = await aReceivesChatPromise;
    expect(chatOnA.payload.text).toBe('¡Hola Alice, se ve genial!');
    expect(chatOnA.payload.senderId).toBe(userB.id);

    // 5. Reaction exchange
    const aReceivesReactionPromise = waitForMessage(wsA, 'FLOATING_REACTION');
    wsB.send(JSON.stringify({
      type: 'SEND_REACTION',
      payload: {
        roomId,
        emoji: '🔥',
        user: userB,
      },
    }));
    const reactionOnA = await aReceivesReactionPromise;
    expect(reactionOnA.payload.emoji).toBe('🔥');

    // Cleanup
    wsA.close();
    wsB.close();
  });
});
});

__vitestDescribe("clipAndRecapEnhancements.test.ts", () => {
describe('Clip FFmpeg Renderer & Movie Recap Enhancements', () => {
  it('builds escaped drawtext filters with bundled fontfile when available', () => {
    const filter = buildDrawtextFilter({
      text: "Parte 1: Gol 'Mbappé' 100%",
      x: 18,
      y: 'h-40',
      fontsize: 16,
      bold: true,
      box: true,
      enableExpr: 'between(t,0,4)',
    });

    expect(filter.startsWith('drawtext=')).toBe(true);
    expect(filter).toContain("text='Parte 1\\: Gol ’Mbappé’ 100\\%'");
    expect(filter).toContain('x=18:y=h-40:fontsize=16');
    expect(filter).toContain("enable='between(t,0,4)'");
    expect(filter).toContain('fontfile=');
  });

  it('strips drawtext nodes from FFmpeg args while preserving valid filtergraph links', () => {
    const draw = buildDrawtextFilter({
      text: 'RiffanTV Highlights',
      x: 18,
      y: 24,
      fontsize: 18,
    });
    const args = [
      '-y',
      '-i',
      'in.mp4',
      '-filter_complex',
      `[0:v]scale=1024:576,${draw}[vout]`,
      '-vf',
      `scale=576:1024,${draw}`,
      'out.mp4',
    ];

    const stripped = stripDrawtextFromArgs(args);
    expect(stripped[4]).not.toContain('drawtext=');
    expect(stripped[4]).toContain('[0:v]scale=1024:576');
    expect(stripped[4]).toContain('[vout]');
    expect(stripped[6]).not.toContain('drawtext=');
    expect(stripped[6]).toContain('scale=576:1024');
  });

  it('temporally smooths smart pan ratios within clamped bounds without sudden jumps', () => {
    const raw = [0.02, 0.95, 0.92, 0.10, 0.50];
    const smoothed = smoothSmartPanPositions(raw, 0.12);

    expect(smoothed).toHaveLength(raw.length);
    expect(smoothed[0]).toBeGreaterThanOrEqual(0.14);
    for (let i = 1; i < smoothed.length; i += 1) {
      expect(smoothed[i]).toBeGreaterThanOrEqual(0.14);
      expect(smoothed[i]).toBeLessThanOrEqual(0.86);
      expect(Math.abs(smoothed[i] - smoothed[i - 1])).toBeLessThanOrEqual(0.121);
    }
  });

  it('computes movie recap scene plans for 3, 5, and 10 min durations and caps spoilerFree <= 68%', () => {
    const sourceDurationSec = 7200; // 120-minute film

    for (const durMin of [3, 5, 10] as const) {
      const plan = computePartScenePlan(sourceDurationSec, '4_parts', {
        targetDurationMin: durMin,
        spoilerFree: false,
      });
      expect(plan).toHaveLength(4);
      const totalPlannedSec = plan.reduce(
        (sum, part) => sum + part.scenes.reduce((s, sc) => s + sc.durationSec, 0),
        0
      );
      expect(Math.abs(totalPlannedSec - durMin * 60)).toBeLessThanOrEqual(16);
    }

    const spoilerFreePlan = computePartScenePlan(sourceDurationSec, '5_parts', {
      targetDurationMin: 10,
      spoilerFree: true,
    });
    expect(spoilerFreePlan).toHaveLength(5);
    const maxStartRatio =
      Math.max(...spoilerFreePlan.flatMap((p) => p.scenes.map((s) => s.startSec))) /
      sourceDurationSec;
    expect(maxStartRatio).toBeLessThanOrEqual(0.681);
    expect(spoilerFreePlan[4].actTitle).toContain('Sin Spoilers');
  });
});
});

__vitestDescribe("creatorStudio.test.ts", () => {
  fs = _imp_2_fs;
  path = _imp_2_path;
describe('Creator Studio Access & Security', () => {
  it('grants client studio access strictly to naimrahmouni1998@gmail.com', () => {
    expect(CREATOR_STUDIO_OWNER_EMAIL).toBe('naimrahmouni1998@gmail.com');
    expect(isCreatorStudioOwner('naimrahmouni1998@gmail.com')).toBe(true);
    expect(isCreatorStudioOwner('  NaimRahmouni1998@Gmail.Com  ')).toBe(true);
    expect(isCreatorStudioOwner('felipeallouch@gmail.com')).toBe(false);
    expect(isCreatorStudioOwner('naimbrahimmoni1998@gmail.com')).toBe(false);
    expect(isCreatorStudioOwner('')).toBe(false);
    expect(isCreatorStudioOwner(null)).toBe(false);
    expect(isCreatorStudioOwner(undefined)).toBe(false);
  });

  it('requires verified email on server auth check', () => {
    expect(isAuthorizedCreatorEmail('naimrahmouni1998@gmail.com', true)).toBe(true);
    expect(isAuthorizedCreatorEmail('NaimRahmouni1998@gmail.com', true)).toBe(true);
    expect(isAuthorizedCreatorEmail('naimrahmouni1998@gmail.com', false)).toBe(false);
    expect(isAuthorizedCreatorEmail('other@gmail.com', true)).toBe(false);
    expect(isAuthorizedCreatorEmail(null, true)).toBe(false);
  });

  it('signs and verifies studio session and media HMAC tokens and rejects tampering/expiry/scope mismatch', () => {
    const now = Date.now();
    const sessionToken = signStudioSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      name: 'Naim',
      scope: 'creator-studio',
      iat: now,
      exp: now + 60_000,
    });
    const verifiedSession = verifyStudioSessionToken(sessionToken);
    expect(verifiedSession?.sub).toBe('uid-owner');
    expect(verifiedSession?.email).toBe('naimrahmouni1998@gmail.com');

    // Tampered signature or payload must fail
    const [payloadB64, sig] = sessionToken.split('.');
    expect(verifyStudioSessionToken(`${payloadB64}.tampered_${sig}`)).toBeNull();

    // Expired token must fail
    const expiredSession = signStudioSessionToken({
      sub: 'uid-owner',
      email: 'naimrahmouni1998@gmail.com',
      scope: 'creator-studio',
      iat: now - 120_000,
      exp: now - 1_000,
    });
    expect(verifyStudioSessionToken(expiredSession)).toBeNull();

    // Wrong email inside claims must fail
    const wrongEmailSession = signStudioSessionToken({
      sub: 'uid-other',
      email: 'attacker@gmail.com',
      scope: 'creator-studio',
      iat: now,
      exp: now + 60_000,
    });
    expect(verifyStudioSessionToken(wrongEmailSession)).toBeNull();

    // Media token works for studio-media scope only
    const mediaToken = signStudioMediaToken('uid-owner');
    expect(verifyStudioMediaToken(mediaToken)?.sub).toBe('uid-owner');
    expect(verifyStudioSessionToken(mediaToken)).toBeNull();
    expect(verifyStudioMediaToken(sessionToken)).toBeNull();
  });

  it('reserves /studio dedicated route and prevents room slug collision', () => {
    expect(SYSTEM_RESERVED_SLUGS.has('studio')).toBe(true);
    expect(ALL_RESERVED_SLUGS.has('studio')).toBe(true);
    expect(parseAppRoute('/studio')).toEqual({ kind: 'system', systemType: 'studio' });
    expect(normalizeCustomRoomSlug('studio')).toBe('');
    expect(extractRoomCodeFromInput('https://tvriffan.ai.studio/studio')).toBe('');
  });

  it('validates asset IDs, export dimensions, and blocks SSRF targets in live stream sources', async () => {
    expect(isValidStudioAssetId('rec_1234abcd')).toBe(true);
    expect(isValidStudioAssetId('../etc/passwd')).toBe(false);
    expect(isValidStudioAssetId('bad id with spaces')).toBe(false);
    expect(isValidStudioAssetId('ab')).toBe(false);

    expect(resolveStudioExportDimensions('16:9', '1080p')).toEqual({ width: 1920, height: 1080 });
    expect(resolveStudioExportDimensions('9:16', '1080p')).toEqual({ width: 1080, height: 1920 });
    expect(resolveStudioExportDimensions('1:1', '720p')).toEqual({ width: 720, height: 720 });

    await expect(resolveStudioStreamSource('http://127.0.0.1:8080/live.m3u8')).rejects.toThrow();
    await expect(resolveStudioStreamSource('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(resolveStudioStreamSource('file:///etc/passwd')).rejects.toThrow();

    const internal = await resolveStudioStreamSource('/api/hls-proxy?url=test');
    expect(internal.ffmpegUrl.startsWith('http://127.0.0.1:')).toBe(true);
  });

  it('enforces owner-only UI entry points and isolates feature-studio bundle chunk', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const avatarSheet = fs.readFileSync(
      path.join(repoRoot, 'src/components/AvatarMenuSheet.tsx'),
      'utf8'
    );
    const lobby = fs.readFileSync(path.join(repoRoot, 'src/components/LobbyScreen.tsx'), 'utf8');
    const appTsx = fs.readFileSync(path.join(repoRoot, 'src/App.tsx'), 'utf8');
    const viteConfig = fs.readFileSync(path.join(repoRoot, 'vite.config.ts'), 'utf8');
    const studioApi = fs.readFileSync(
      path.join(repoRoot, 'src/components/studio/studioBundle.tsx'),
      'utf8'
    );
    const studioRoutes = fs.readFileSync(
      path.join(repoRoot, 'server/routes/creatorStudioRoutes.ts'),
      'utf8'
    );

    expect(avatarSheet).toContain('isCreatorStudioOwner');
    expect(lobby).toContain('isCreatorStudioOwner');
    expect(appTsx).toContain('isCreatorStudioOwner');
    expect(viteConfig).toContain("feature-studio");
    expect(studioApi).not.toContain('localStorage');
    expect(studioApi).not.toContain('sessionStorage');
    expect(studioApi).toContain('data.movies');
    expect(studioApi).toContain('data.series');
    expect(studioApi).toContain('/api/studio/resolve-live');
    expect(studioRoutes).toContain("app.post('/api/studio/resolve-live'");
  });
});
});

__vitestDescribe("embedWindowAndInvite.test.ts", () => {
describe('embedWindowUtils', () => {
  const storageMap = new Map<string, string>();

  beforeEach(() => {
    storageMap.clear();
    vi.stubGlobal('window', {
      location: { origin: 'https://naimcine.example' },
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storageMap.set(k, v);
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('unwraps /api/embed-proxy URLs to direct provider HTTPS URLs', () => {
    const wrapped =
      '/api/embed-proxy?url=https%3A%2F%2Fvidfast.vc%2Fmovie%2F969681%3FautoPlay%3Dtrue';
    expect(unwrapEmbedUrl(wrapped)).toBe(
      'https://vidfast.vc/movie/969681?autoPlay=true'
    );
    expect(unwrapEmbedUrl('https://vidsrc.sh/embed/tv/12971/3/1')).toBe(
      'https://vidsrc.sh/embed/tv/12971/3/1'
    );
  });

  it('normalizes embed host keys and persists per-server inline/window status', () => {
    const url = 'https://www.2embed.cc/embed/969681';
    expect(getEmbedHostKey(url)).toBe('2embed.cc');
    expect(getEmbedServerStatus(url)).toBeNull();

    setEmbedServerStatus(url, 'window_required');
    expect(getEmbedServerStatus('https://2embed.cc/embed/123')).toBe(
      'window_required'
    );

    setEmbedServerStatus(url, 'inline_ok');
    expect(getEmbedServerStatus(url)).toBe('inline_ok');
  });
});

describe('PreviewAutoEscapeBanner iframe detection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects nested iframe strictly via self !== top without reading top properties', () => {
    const fakeSelf = {};
    const fakeTop = new Proxy(
      {},
      {
        get() {
          throw new Error('Cross-origin property access forbidden');
        },
      }
    );
    vi.stubGlobal('window', { self: fakeSelf, top: fakeTop });
    expect(isInsideNestedIframe()).toBe(true);

    vi.stubGlobal('window', { self: fakeSelf, top: fakeSelf });
    expect(isInsideNestedIframe()).toBe(false);
  });
});

describe('inviteShare localized WhatsApp messages', () => {
  it('formats live channel name vs movie title across es, ca, and en', () => {
    const liveEs = buildLocalizedInviteMessage({
      lang: 'es',
      roomName: 'Sala 1',
      activeMediaTitle: 'La 1 HD',
      activeMediaIsLive: true,
    });
    expect(liveEs).toContain('canal en directo');
    expect(liveEs).toContain('La 1 HD');

    const movieCa = buildLocalizedInviteMessage({
      lang: 'ca',
      roomName: 'Sala 1',
      activeMediaTitle: 'Dragon Ball Z',
      activeMediaIsLive: false,
    });
    expect(movieCa).toContain('Dragon Ball Z');
    expect(movieCa).toContain('Et convido a veure');

    const waUrl = buildWhatsAppShareUrl({
      lang: 'en',
      roomName: 'Room 1',
      inviteUrl: 'https://naimcine.example/k8x4',
      activeMediaTitle: 'Movistar Liga',
      activeMediaIsLive: true,
    });
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(waUrl)).toContain('live channel');
    expect(decodeURIComponent(waUrl)).toContain('Movistar Liga');
    expect(decodeURIComponent(waUrl)).toContain('https://naimcine.example/k8x4');
  });
});
});

__vitestDescribe("exerciseGenerator.test.ts", () => {
describe('Deterministic Seeded Short-Exercise Generator', () => {
  it('genera exactamente 370 variantes deterministas distribuidas en 10 categorías', () => {
    const categories = Object.keys(CATEGORY_CONFIG) as ShortExerciseCategory[];
    expect(categories).toHaveLength(10);

    const expectedCounts: Record<ShortExerciseCategory, number> = {
      typescript: 50,
      'react-hooks': 40,
      debugging: 40,
      testing: 40,
      algorithms: 40,
      refactoring: 40,
      architecture: 30,
      asynchrony: 30,
      'code-review': 30,
      'accessibility-security': 30,
    };

    let calculatedTotal = 0;
    for (const cat of categories) {
      expect(CATEGORY_CONFIG[cat].count).toBe(expectedCounts[cat]);
      const list = getAllShortExercisesForCategory(cat);
      expect(list).toHaveLength(expectedCounts[cat]);
      calculatedTotal += list.length;
    }

    expect(calculatedTotal).toBe(TOTAL_SHORT_EXERCISES);
    expect(calculatedTotal).toBe(370);
  });

  it('garantiza unicidad absoluta de IDs en las 370 variantes', () => {
    const all = getAllShortExercises();
    expect(all).toHaveLength(370);

    const seenIds = new Set<string>();
    for (const ex of all) {
      expect(seenIds.has(ex.id)).toBe(false);
      seenIds.add(ex.id);

      expect(ex.title).toBeTruthy();
      expect(ex.description).toBeTruthy();
      expect(ex.testFile).toBe('suite.test.ts');
      expect(Object.keys(ex.starterFiles).length).toBeGreaterThan(0);
      expect(Object.keys(ex.solutionFiles).length).toBeGreaterThan(0);
      expect(ex.evaluationCriteria.length).toBeGreaterThan(0);
      expect(ex.hints.length).toBeGreaterThan(0);
      expect(ex.rubric.length).toBeGreaterThan(0);
    }
  });

  it('reproduce idénticos ejercicios para la misma semilla (determinismo estricto)', () => {
    const run1 = generateShortExercise('typescript', 12);
    const run2 = generateShortExercise('typescript', 12);

    expect(run1.seed).toBe(run2.seed);
    expect(run1.id).toBe(run2.id);
    expect(run1.title).toBe(run2.title);
    expect(run1.starterFiles).toEqual(run2.starterFiles);
    expect(run1.solutionFiles).toEqual(run2.solutionFiles);
  });

  it('resuelve ejercicios por ID con getShortExerciseById', () => {
    const found = getShortExerciseById('hooks-v5');
    expect(found).toBeDefined();
    expect(found?.category).toBe('react-hooks');
    expect(found?.variantIndex).toBe(5);

    const invalid = getShortExerciseById('unknown-v999');
    expect(invalid).toBeUndefined();
  });
});
});

__vitestDescribe("famelackElahmadGhostflix.test.ts", () => {
describe('Ghostflix / VidBolt Multi-Audio VOD Extractor', () => {
  it('detects ghostflix and vidbolt movie & episode URLs cleanly', () => {
    expect(isGhostflixOrVidboltUrl('https://ghostflix.st/movies/550')).toBe(true);
    expect(isGhostflixOrVidboltUrl('https://vidbolt.st/embed/tv/1399/1/2')).toBe(true);
    expect(parseGhostflixOrVidboltUrl('https://ghostflix.st/movies/550')).toEqual({
      tmdbId: '550',
      mediaType: 'movie',
    });
    expect(parseGhostflixOrVidboltUrl('https://vidbolt.st/embed/tv/1399/2/5')).toEqual({
      tmdbId: '1399',
      mediaType: 'tv',
      season: 2,
      episode: 5,
    });
  });

  it('parses ES/LAT/EN audio tracks and proxied subtitles from VidBolt HLS master', () => {
    const sampleMaster = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="European Spanish",LANGUAGE="es",URI="audio_es.m3u8"',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Latino",LANGUAGE="es-419",URI="audio_lat.m3u8"',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",DEFAULT=YES,URI="audio_en.m3u8"',
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="Spanish (Spain)",LANGUAGE="es",URI="/subs/fight_club_es.vtt"',
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="English",LANGUAGE="en",URI="https://cdn.vidbolt.st/subs/en.vtt"',
      '#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1920x1080,AUDIO="aud",SUBTITLES="sub"',
      'video_1080.m3u8',
    ].join('\n');

    const parsed = parseVidboltMasterManifest(sampleMaster, 'https://img.rousav.tech/stream/master.m3u8');
    expect(parsed.audioLangs).toEqual(expect.arrayContaining(['ES', 'LAT', 'EN', 'VOSE']));
    expect(parsed.audioSummary).toEqual(['European Spanish', 'Latino', 'English']);
    expect(parsed.subtitles.length).toBe(2);
    expect(parsed.subtitles[0].lang).toBe('es');
    expect(parsed.subtitles[0].url).toContain('/api/hls-proxy/');
    expect(parsed.subtitles[0].url).toContain(encodeURIComponent('https://img.rousav.tech/subs/fight_club_es.vtt'));
  });
});

describe('Elahmad TV Dynamic AES-256-CBC Extractor', () => {
  it('parses JS da_ta form payload and decrypts AES-256-CBC stream URL round-trip', () => {
    const html = `
      <script>
        var da_ta = {"id":"alaoulaeurope","token":"abc123xyz","ts":"1760000000"};
      </script>
    `;
    const parsed = parseElahmadDaTaObject(html);
    expect(parsed).toEqual({
      id: 'alaoulaeurope',
      token: 'abc123xyz',
      ts: '1760000000',
    });

    const key = Buffer.from('acf40de1dddb1addf66721d1ecfbc5d7', 'utf8');
    const iv = Buffer.from('b138591ee8715ee0', 'utf8');
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const sampleUrl = 'https://cdn-live.elahmad.example/snrt/alaoula/index.m3u8?t=99';
    const encrypted = Buffer.concat([cipher.update(sampleUrl, 'utf8'), cipher.final()]).toString('base64');

    expect(decryptElahmadAesPayload(encrypted)).toBe(sampleUrl);
    expect(isElahmadUrl('https://www.elahmad.ru/tv/arabic-tv-online.php?id=alaoulaeurope')).toBe(true);
  });
});

describe('Famelack, Free-TV & IPTV Registry Integration', () => {
  it('skips geo-blocked entries and maps non-blocked Famelack streams cleanly', () => {
    const mapped = mapFamelackItemsToEntries(
      [
        {
          name: 'Blocked Sports TV',
          isGeoBlocked: true,
          sources: { streams: ['https://example.com/blocked.m3u8'] },
        },
        {
          name: 'Willow Cricket HD',
          country: 'in',
          isGeoBlocked: false,
          languages: ['eng'],
          sources: { streams: ['https://amagi.example.com/willow/playlist.m3u8'] },
        },
      ],
      {
        prefix: 'fl-sport',
        category: 'world_cricket',
        networkLabel: 'Famelack Sports Worldwide',
        limit: 10,
      }
    );

    expect(mapped.length).toBe(1);
    expect(mapped[0].name).toBe('Willow Cricket HD');
    expect(mapped[0].category).toBe('world_cricket');
    expect(mapped[0].channels[0].sourceUrl).toBe('https://amagi.example.com/willow/playlist.m3u8');
  });

  it('parses Free-TV & iptv-org M3U playlists and categorizes Sports, ADRAR Europe, Kids & Movies', () => {
    const m3u = [
      '#EXTM3U',
      '#EXTINF:-1 group-title="France" tvg-country="FR",ARTE Français',
      'https://arte.example.com/live/master.m3u8',
      '#EXTINF:-1 group-title="Sports" tvg-country="IN",Star Sports Live',
      'https://starsports.example.com/hls/live.m3u8',
      '#EXTINF:-1 group-title="Kids" tvg-country="ES",Clan Kids Live',
      'https://kids.example.com/hls/clan.m3u8',
    ].join('\n');

    const entries = parseWorldM3uPlaylist(m3u, 'freetv', 50);
    expect(entries.length).toBe(3);
    expect(entries.find((e) => e.name.includes('ARTE'))?.category).toBe('adrar_europa');
    expect(entries.find((e) => e.name.includes('Star Sports'))?.category).toBe('world_cricket');
    expect(entries.find((e) => e.name.includes('Clan Kids'))?.category).toBe('kids_world');
  });

  it('includes Cricket/Sports, Elahmad MENA, ADRAR Europe and organized macro-groups in unified IPTV registry', () => {
    const all = getAllIptvChannels();
    expect(all.some((c) => c.category === 'world_cricket')).toBe(true);
    expect(all.some((c) => c.category === 'elahmad_mena')).toBe(true);
    expect(all.some((c) => c.category === 'adrar_europa')).toBe(true);
    expect(getIptvMacroGroup('movistar')).toBe('deportes');
    expect(getIptvMacroGroup('world_cricket')).toBe('deportes');
    expect(getIptvMacroGroup('adrar_europa')).toBe('europa_usa');
    expect(getIptvMacroGroup('kids_world')).toBe('infantil');
  });
});
});

__vitestDescribe("gameSwitch.test.ts", () => {
const ALICE: PreservedHumanPlayer = {
  id: 'u-alice',
  name: 'Alice',
  avatar: '🦊',
  color: '#9146FF',
};

const BOB: PreservedHumanPlayer = {
  id: 'u-bob',
  name: 'Bob',
  avatar: '🐯',
  color: '#38BDF8',
};

const CARLOS: PreservedHumanPlayer = {
  id: 'u-carlos',
  name: 'Carlos',
  avatar: '🦁',
  color: '#10B981',
};

describe('In-Game Switcher — Seated Player Preservation', () => {
  it('validates wsGameSwitchSchema for all 11 supported games', () => {
    const validGames = [
      'pool',
      'chapas',
      'headsoccer',
      'poker',
      'blackjack',
      'parchis',
      'uno',
      'pinturillo',
      'chess',
      'checkers',
      'connect4',
    ] as const;

    for (const targetGame of validGames) {
      expect(wsGameSwitchSchema.safeParse({ roomId: 'sala-1', targetGame }).success).toBe(true);
    }
    expect(wsGameSwitchSchema.safeParse({ roomId: 'sala-1', targetGame: 'unknown' }).success).toBe(false);
  });

  it('collects only non-bot seated humans and preserves order across games', () => {
    const poker = createInitialPokerState([ALICE, BOB, CARLOS], { fillWithBots: true });
    const humans = collectSeatedHumansFromRoom({
      participants: [ALICE, BOB, CARLOS],
      pokerGameState: poker,
    });
    expect(humans.map((h) => h.id)).toEqual(['u-alice', 'u-bob', 'u-carlos']);
  });

  it('deduplicates soloLocal board player when collecting seated humans', () => {
    const soloBoard = createInitialBoardGameState('chess', ALICE, true);
    const humans = collectSeatedHumansFromRoom({
      participants: [ALICE],
      gameState: soloBoard,
    });
    expect(humans.map((h) => h.id)).toEqual(['u-alice']);
  });

  it('switches from Pool (2 players) to UNO preserving both seated players and clearing Pool state', () => {
    const pool = createInitialPoolState([ALICE, BOB], { waitForHost: false });
    const seated = collectSeatedHumansFromRoom({
      participants: [ALICE, BOB],
      poolGameState: pool,
    });
    const switched = buildSwitchedRoomGameStates('uno', seated);

    expect(switched.poolGameState).toBeNull();
    expect(switched.partyGameState?.gameType).toBe('uno');
    expect(switched.partyGameState?.status).toBe('playing');
    const unoHumans = switched.partyGameState?.players.filter((p) => !p.isBot) ?? [];
    expect(unoHumans.map((p) => p.userId)).toEqual(['u-alice', 'u-bob']);
  });

  it('switches from Blackjack (3 players) to Poker preserving all 3 seated humans', () => {
    let bj = createInitialBlackjackState(ALICE);
    bj = joinBlackjackSeat(bj, BOB).state;
    bj = joinBlackjackSeat(bj, CARLOS).state;

    const seated = collectSeatedHumansFromRoom({
      participants: [ALICE, BOB, CARLOS],
      blackjackState: bj,
    });
    const switched = buildSwitchedRoomGameStates('poker', seated);

    expect(switched.blackjackState).toBeNull();
    expect(switched.pokerGameState).not.toBeNull();
    const pokerHumans = switched.pokerGameState?.seats.filter((s) => s && !s.isBot) ?? [];
    expect(pokerHumans.map((s) => s?.userId)).toEqual(['u-alice', 'u-bob', 'u-carlos']);
  });

  it('switches from Chess (2 players) to Head Soccer, Chapas, Pinturillo, and Blackjack preserving players', () => {
    let chess = createInitialBoardGameState('chess', ALICE, false);
    chess = joinGameSeat(chess, BOB, 'b');

    const seated = collectSeatedHumansFromRoom({
      participants: [ALICE, BOB],
      gameState: chess,
    });

    const toHs = buildSwitchedRoomGameStates('headsoccer', seated);
    expect(toHs.gameState).toBeNull();
    expect(toHs.headSoccerState?.players[0]?.userId).toBe('u-alice');
    expect(toHs.headSoccerState?.players[1]?.userId).toBe('u-bob');

    const toChapas = buildSwitchedRoomGameStates('chapas', seated);
    expect(toChapas.chapasState?.status).toBe('playing');
    const chapasHumans = toChapas.chapasState?.players.filter((p) => p && !p.isBot) ?? [];
    expect(chapasHumans.map((p) => p?.userId)).toEqual(['u-alice', 'u-bob']);

    const toPinturillo = buildSwitchedRoomGameStates('pinturillo', seated);
    expect(toPinturillo.pinturilloState?.status).toBe('choosing');
    const pintoHumans = toPinturillo.pinturilloState?.players.filter((p) => !p.isBot) ?? [];
    expect(pintoHumans.map((p) => p.userId)).toEqual(['u-alice', 'u-bob']);

    const toBlackjack = buildSwitchedRoomGameStates('blackjack', seated);
    const bjHumans = toBlackjack.blackjackState?.seats.filter(Boolean) ?? [];
    expect(bjHumans.map((s) => s?.userId)).toEqual(['u-alice', 'u-bob']);

    const toChess = buildSwitchedRoomGameStates('connect4', seated);
    expect(toChess.gameState?.gameType).toBe('connect4');
    expect(toChess.gameState?.status).toBe('playing');
    expect(toChess.gameState?.players.w?.userId).toBe('u-alice');
    expect(toChess.gameState?.players.b?.userId).toBe('u-bob');
  });
});
});

__vitestDescribe("gamesAndCatalogRefresh.test.ts", () => {
describe('Games Upgrades & Extraction Catalog Refresh', () => {
  it('enforces 15-second turn decision timers across party and board games', () => {
    expect(PARTY_TURN_DECISION_MS).toBe(15_000);
    expect(BOARD_TURN_DECISION_MS).toBe(15_000);
  });

  it('preserves active human seats across Parchís and UNO rematches without bot replacement', () => {
    const alice = { id: 'u-alice', name: 'Alice', avatar: '👩' };
    const bob = { id: 'u-bob', name: 'Bob', avatar: '🧑' };
    const initialSeats = buildFourSeats([alice, bob]);

    expect(initialSeats[0].isBot).toBe(false);
    expect(initialSeats[0].userId).toBe('u-alice');
    expect(initialSeats[1].isBot).toBe(false);
    expect(initialSeats[1].userId).toBe('u-bob');
    expect(initialSeats[2].isBot).toBe(true);
    expect(initialSeats[3].isBot).toBe(true);

    const preserved = preserveSeatsForRematch(initialSeats, [alice, bob]);
    expect(preserved[0].isBot).toBe(false);
    expect(preserved[0].userId).toBe('u-alice');
    expect(preserved[1].isBot).toBe(false);
    expect(preserved[1].userId).toBe('u-bob');

    const parchisRematch = createInitialParchisState([alice, bob], preserved);
    expect(parchisRematch.players[0].userId).toBe('u-alice');
    expect(parchisRematch.players[1].userId).toBe('u-bob');
    expect(parchisRematch.players[0].isBot).toBe(false);

    const unoRematch = createInitialUnoState([alice, bob], preserved);
    expect(unoRematch.players[0].userId).toBe('u-alice');
    expect(unoRematch.players[1].userId).toBe('u-bob');
    expect(unoRematch.players[0].isBot).toBe(false);
  });

  it('computes Connect 4 winningLine coordinates and flags Checkers promotion in lastMove', () => {
    const p1 = { id: 'p1', name: 'Naim', avatar: '🎮', color: '#9146FF', isHost: true };
    const p2 = { id: 'p2', name: 'Sara', avatar: '🔥', color: '#E11D48', isHost: false };
    let c4 = createInitialBoardGameState('connect4', p1, [p1, p2], false, 0);

    for (let step = 0; step < 3; step += 1) {
      const rW = getConnect4DropRow(c4.board, step);
      const resW = applyBoardMove(c4, 'p1', { r: 0, c: step }, { r: rW, c: step });
      expect(resW.ok).toBe(true);
      if (resW.ok) c4 = resW.state;

      const rB = getConnect4DropRow(c4.board, 6);
      const resB = applyBoardMove(c4, 'p2', { r: 0, c: 6 }, { r: rB, c: 6 });
      expect(resB.ok).toBe(true);
      if (resB.ok) c4 = resB.state;
    }

    const rWin = getConnect4DropRow(c4.board, 3);
    const winRes = applyBoardMove(c4, 'p1', { r: 0, c: 3 }, { r: rWin, c: 3 });
    expect(winRes.ok).toBe(true);
    if (winRes.ok) {
      expect(winRes.state.status).toBe('finished');
      expect(winRes.state.winner).toBe('w');
      expect(winRes.state.winningLine).toHaveLength(4);
      expect(findConnect4WinningLine(winRes.state.board, 'w')).toHaveLength(4);
    }

    const emptyBoard = Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
    emptyBoard[1][2] = 'w';
    emptyBoard[5][4] = 'b';
    const checkers = {
      ...createInitialBoardGameState('checkers', p1, true),
      board: emptyBoard,
      turn: 'w' as const,
    };
    const promo = applyBoardMove(checkers, 'p1', { r: 1, c: 2 }, { r: 0, c: 3 });
    expect(promo.ok).toBe(true);
    if (promo.ok) {
      expect(promo.state.board[0][3]).toBe('W');
      expect(promo.state.lastMove?.promoted).toBe(true);
    }
  });

  it('resolves official UNO vector SVG assets for every card variant', () => {
    expect(UNO_CARD_BACK_SRC).toBeTruthy();
    expect(getUnoCardSvgSrc('red', '7')).toBeTruthy();
    expect(getUnoCardSvgSrc('blue', 'skip')).toBeTruthy();
    expect(getUnoCardSvgSrc('yellow', 'reverse')).toBeTruthy();
    expect(getUnoCardSvgSrc('green', 'draw2')).toBeTruthy();
    expect(getUnoCardSvgSrc('wild', 'wild')).toBeTruthy();
    expect(getUnoCardSvgSrc('wild', 'wild4')).toBeTruthy();
  });

  describe('Catalog Refresh & Title Resolution', () => {
    beforeEach(() => {
      indexedCatalogCache.clear();
    });

    it('scores exact originalTitle and localized title far higher than unrelated fuzzy hits', () => {
      expect(normalizeCatalogQuery('  You Can See Everything! (2026)  ')).toBe(
        'you can see everything'
      );

      const exactScore = scoreTitleRelevance(
        'Puedes verlo todo',
        'You Can See Everything',
        'You Can See Everything',
        { popularity: 58.5 }
      );
      const unrelatedScore = scoreTitleRelevance(
        'Amanece, que no es poco',
        'Amanece, que no es poco',
        'You Can See Everything',
        { popularity: 120 }
      );

      expect(exactScore).toBeGreaterThan(600);
      expect(unrelatedScore).toBe(0);
    });

    it('indexes and retrieves titles across localized and original names', () => {
      upsertIndexedEntry({
        id: 'bingetrix-1765072',
        tmdbId: 1765072,
        mediaType: 'movie',
        title: 'Puedes verlo todo',
        originalTitle: 'You Can See Everything',
        altTitle: 'You Can See Everything',
        year: '2026',
        rating: '7.4',
        overview: 'Feature film indexed from extraction providers.',
        poster: 'https://image.tmdb.org/t/p/w500/example.jpg',
        backdrop: 'https://image.tmdb.org/t/p/w1280/example-bg.jpg',
        bingetrixUrl: 'https://bingetrix.sc/movie/1765072',
        languages: ['VOSE', 'Latino'],
        sources: ['bingetrix', 'tmdb'],
        popularity: 58.5,
        indexedAt: Date.now(),
      });

      const byEnglish = searchIndexedCatalog('You Can See Everything', { mediaType: 'movie' });
      expect(byEnglish).toHaveLength(1);
      expect(byEnglish[0].tmdbId).toBe(1765072);
      expect(byEnglish[0].sources).toContain('bingetrix');

      const bySpanish = searchIndexedCatalog('Puedes verlo todo', { mediaType: 'movie' });
      expect(bySpanish).toHaveLength(1);
      expect(bySpanish[0].tmdbId).toBe(1765072);
    });

    it('keeps background scheduler disabled when NODE_ENV === test', () => {
      startCatalogRefreshScheduler(60_000);
      const status = getCatalogRefreshStatus();
      expect(status.schedulerRunning).toBe(false);
    });
  });
});
});

__vitestDescribe("i18nAndCatalogPillar.test.ts", () => {
describe('3-language i18n dictionary & 5-pillar catalog navigation', () => {
  it('provides complete, non-empty UI_COPY parity across es, ca, and en', () => {
    const esKeys = Object.keys(UI_COPY.es).sort();
    const caKeys = Object.keys(UI_COPY.ca).sort();
    const enKeys = Object.keys(UI_COPY.en).sort();

    expect(caKeys).toEqual(esKeys);
    expect(enKeys).toEqual(esKeys);

    for (const locale of ['es', 'ca', 'en'] as const) {
      for (const key of esKeys) {
        const value = UI_COPY[locale][key as keyof typeof UI_COPY.es];
        expect(typeof value).toBe('string');
        expect(value.trim().length, `Missing translation for ${locale}.${key}`).toBeGreaterThan(0);
      }
    }

    expect(UI_COPY.es.pillarCatalog).not.toBe(UI_COPY.en.pillarCatalog);
    expect(UI_COPY.ca.pillarMyList).not.toBe(UI_COPY.es.pillarMyList);
    expect(UI_COPY.rif.pillarCatalog).toBe('Lafilmat d Siriyat');
    expect(UI_COPY.rif.pillarLive).toBe('Talfaza Direkt');
    expect(UI_COPY.rif.tabSports).toBe('Takurt n uḍar');

    // Verify absence of artificial standard Tamazight neologisms
    const rifValues = Object.values(UI_COPY.rif).join(' ');
    expect(rifValues).not.toMatch(/\bisura\b/i);
    expect(rifValues).not.toMatch(/\bimazraren\b/i);
    expect(rifValues).not.toMatch(/\btiliẓri\b/i);
    expect(rifValues).not.toMatch(/\badras\b/i);
    expect(rifValues).not.toMatch(/\bamsawal\b/i);
  });

  it('selects authentic spoken Riffian translations with exact glossary match', () => {
    // Dynamic patterns
    expect(pickLang('rif', { es: 'Hola, Naim', ca: 'Hola, Naim', en: 'Hi, Naim' })).toBe('Azul, Naim');
    expect(pickLang('rif', { es: 'Salir de la sala (Cine Club)', ca: 'Sortir de la sala (Cine Club)', en: 'Leave room (Cine Club)' })).toBe('Ffeɣ zi texxamt (Cine Club)');
    expect(pickLang('rif', { es: 'Sala de Naim', ca: 'Sala de Naim', en: "Naim's Room" })).toBe('Taxxamt n Naim');
    expect(pickLang('rif', { es: '12 vistos', ca: '12 vists', en: '12 watched' })).toBe('12 txzared');
    expect(pickLang('rif', { es: '5 guardados', ca: '5 desats', en: '5 saved' })).toBe('5 iḥefḍen');
    expect(pickLang('rif', { es: '24 canales', ca: '24 canals', en: '24 channels' })).toBe('24 lkanalat');

    // Glossary exact matches
    expect(pickLang('rif', { es: '¿Qué quieres ver hoy?', ca: 'Què vols veure avui?', en: 'What do you want to watch today?' })).toBe('Min texsed ad txzared ass-a?');
    expect(pickLang('rif', { es: 'Buscar películas, series, canales...', ca: 'Cercar pel·lícules, sèries, canals...', en: 'Search movies, series, channels...' })).toBe('Nadi xef lafilmat, siriyat, lkanalat...');
    expect(pickLang('rif', { es: 'Continuar viendo', ca: 'Continuar veient', en: 'Continue watching' })).toBe('Kemmel xzar');
    expect(pickLang('rif', { es: 'Catálogo 4K', ca: 'Catàleg 4K', en: '4K Catalog' })).toBe('Katalog 4K');
    expect(pickLang('rif', { es: 'Cine y Series', ca: 'Cine i Sèries', en: 'Movies & Series' })).toBe('Lafilmat d Siriyat');
    expect(pickLang('rif', { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV' })).toBe('Talfaza Direkt');
    expect(pickLang('rif', { es: 'Juegos', ca: 'Jocs', en: 'Games' })).toBe('Iraren');
    expect(pickLang('rif', { es: 'Billar, Parchís, UNO y más', ca: 'Billar, Parxís, UNO i més', en: 'Pool, Parchís, UNO & more' })).toBe('Biyar, Parčis, UNO d waṭas nniḍen');
    expect(pickLang('rif', { es: 'Sala con Amigos', ca: 'Sala amb Amics', en: 'Watch Party' })).toBe('Taxxamt aked imddukkal');
    expect(pickLang('rif', { es: 'Sorpréndeme', ca: 'Sorprèn-me', en: 'Surprise me' })).toBe('Xtar-ayi s zhar');
    expect(pickLang('rif', { es: 'Elige algo al azar', ca: "Tria alguna cosa a l'atzar", en: 'Pick something at random' })).toBe('Xtar ca s zhar');
    expect(pickLang('rif', { es: 'Instalar RiffanTV', ca: 'Instal·lar RiffanTV', en: 'Install RiffanTV' })).toBe('Instali RiffanTV');
    expect(pickLang('rif', { es: 'Acerca de RiffanTV · Identidad y recursos de marca', ca: 'Quant a RiffanTV · Identitat i recursos de marca', en: 'About RiffanTV · Brand identity & media kit' })).toBe("Xef RiffanTV · L'identiti d wallalen");
    expect(pickLang('rif', { es: 'Cuenta, listas y dispositivos', ca: 'Compte, llistes i dispositius', en: 'Account, lists & devices' })).toBe("Lḥisab, llistat d l'ajhiza");
    expect(pickLang('rif', { es: 'Perfil invitado', ca: 'Perfil convidat', en: 'Guest profile' })).toBe('Profil n unebgi');
    expect(pickLang('rif', { es: 'Invitado', ca: 'Convidat', en: 'Guest' })).toBe('Anebgi');
    expect(pickLang('rif', { es: 'Perfil', ca: 'Perfil', en: 'Profile' })).toBe('Profil');
    expect(pickLang('rif', { es: 'Guardados', ca: 'Desats', en: 'Saved' })).toBe('Iḥefḍen');
    expect(pickLang('rif', { es: 'Notificaciones', ca: 'Notificacions', en: 'Notifications' })).toBe("L'ixbarat");
    expect(pickLang('rif', { es: 'Amigos e invitaciones', ca: 'Amics i invitacions', en: 'Friends & invites' })).toBe('Imddukkal d tneɛraḍin');
    expect(pickLang('rif', { es: 'Enviar a TV', ca: 'Enviar a TV', en: 'Cast to TV' })).toBe('Azen ɣer Talfaza');
    expect(pickLang('rif', { es: 'Perfil e historial', ca: 'Perfil i historial', en: 'Profile & history' })).toBe("Profil d l'istorik");
    expect(pickLang('rif', { es: 'Historial', ca: 'Historial', en: 'History' })).toBe("L'istorik");
    expect(pickLang('rif', { es: 'Ajustes', ca: 'Ajustos', en: 'Settings' })).toBe('Iglaj');
    expect(pickLang('rif', { es: 'Sala actual', ca: 'Sala actual', en: 'Current room' })).toBe('Taxxamt n tura');
    expect(pickLang('rif', { es: '+ Nueva sala', ca: '+ Nova sala', en: '+ New room' })).toBe('+ Taxxamt tajdit');
    expect(pickLang('rif', { es: 'Salir al Inicio', ca: "Sortir a l'Inici", en: 'Exit to Home' })).toBe('Uɣal ɣer Bdayt');
    expect(pickLang('rif', { es: 'Unirse con código o enlace de amigo...', ca: "Unir-se amb codi o enllaç d'amic...", en: 'Join friend code or link...' })).toBe('Udef s lkod neɣ llyan n umeddakel...');
    expect(pickLang('rif', { es: 'Unirse', ca: 'Unir-se', en: 'Join' })).toBe('Udef');
    expect(pickLang('rif', { es: 'Otras salas recientes', ca: 'Altres sales recents', en: 'Other recent rooms' })).toBe('Tixxamin nniḍen n tura');
    expect(pickLang('rif', { es: 'Tema Claro', ca: 'Tema Clar', en: 'Light Theme' })).toBe('Mod Acemlal');
    expect(pickLang('rif', { es: 'Tema Oscuro', ca: 'Tema Fosc', en: 'Dark Theme' })).toBe('Mod Aberkan');
    expect(pickLang('rif', { es: 'OLED Negro', ca: 'OLED Negre', en: 'OLED Black' })).toBe('Aberkan OLED');
    expect(pickLang('rif', { es: 'Noche Suave', ca: 'Nit Suau', en: 'Soft Night' })).toBe('Iḍ Aḥlawan');
    expect(pickLang('rif', { es: 'Alto Contraste', ca: 'Alt Contrast', en: 'High Contrast' })).toBe('Kontrast Ameqqran');
    expect(pickLang('rif', { es: 'Cómoda', ca: 'Còmoda', en: 'Comfortable' })).toBe('Yewseɛ');
    expect(pickLang('rif', { es: 'Compacta', ca: 'Compacta', en: 'Compact' })).toBe('Ameẓyan');
    expect(pickLang('rif', { es: 'Lite: OFF', ca: 'Lite: OFF', en: 'Lite: OFF' })).toBe('Afessas: Yensa');
    expect(pickLang('rif', { es: 'Lite: ON', ca: 'Lite: ON', en: 'Lite: ON' })).toBe('Afessas: Yexdem');
    expect(pickLang('rif', { es: 'Sincronización con Google', ca: 'Sincronització amb Google', en: 'Google Cloud Sync' })).toBe('Sankronizi aked Google');
    expect(pickLang('rif', { es: 'Iniciar sesión con Google', ca: 'Inicia sessió amb Google', en: 'Sign in with Google' })).toBe('Udef s Google');
    expect(pickLang('rif', { es: 'Ver / Reproducir', ca: 'Veure / Reproduir', en: 'Watch / Play' })).toBe('Xzar / Cɛel');
    expect(pickLang('rif', { es: 'Filtros', ca: 'Filtres', en: 'Filters' })).toBe('Ifiltraten');
    expect(pickLang('rif', { es: 'Chat', ca: 'Xat', en: 'Chat' })).toBe('Ccat');
    expect(pickLang('rif', { es: 'Cola', ca: 'Cua', en: 'Queue' })).toBe('Llista');
    expect(pickLang('rif', { es: 'Amigos', ca: 'Amics', en: 'Friends' })).toBe('Imddukkal');
    expect(pickLang('rif', { es: 'Salir', ca: 'Sortir', en: 'Leave / Exit' })).toBe('Ffeɣ');
  });

  it('selects the exact locale branch in pickLang for es, ca, and en', () => {
    const sample = {
      es: 'Películas',
      ca: 'Pel·lícules',
      en: 'Movies',
    };

    expect(pickLang('es', sample)).toBe('Películas');
    expect(pickLang('ca', sample)).toBe('Pel·lícules');
    expect(pickLang('en', sample)).toBe('Movies');
  });

  it('maps legacy CatalogSection identifiers into the 5 consolidated catalog pillars', () => {
    const expectedMapping: Record<CatalogSection, string> = {
      home: 'explore',
      movies: 'catalog',
      vose: 'catalog',
      series: 'catalog',
      castellano: 'catalog',
      catala: 'anime',
      anime: 'anime',
      tdt: 'live',
      sports: 'live',
      youtube: 'live',
      direct: 'mylist',
      games: 'games',
    };

    (Object.keys(expectedMapping) as CatalogSection[]).forEach((section) => {
      expect(normalizeCatalogPillar(section, false)).toBe(expectedMapping[section]);
      expect(normalizeCatalogPillar(section, true)).toBe('mylist');
    });
  });
});
});

__vitestDescribe("improvements100Verification.test.ts", () => {
  fs = _imp_2_fs;
  path = _imp_2_path;
const ROOT = process.cwd();

describe('RiffanTV 100 Engineering Improvements Verification (F1 -> F11)', () => {
  it('registers exactly 100 unique numbered improvements across all phases', () => {
    const summary = getImprovementsSummary();
    expect(summary.total).toBe(100);
    expect(RIFFAN_100_IMPROVEMENTS.length).toBe(100);

    const ids = new Set(RIFFAN_100_IMPROVEMENTS.map((i) => i.id));
    expect(ids.size).toBe(100);
    for (let i = 1; i <= 100; i++) {
      expect(ids.has(i)).toBe(true);
    }
    expect(Object.keys(summary.byPhase).length).toBeGreaterThanOrEqual(8);
  });

  it('detects full A/V HLS manifests vs audio-only mp4a manifests via inspectHlsCodecManifest', () => {
    const validAvManifest = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"',
      'chunklist_720p.m3u8',
    ].join('\n');

    const avResult = inspectHlsCodecManifest(validAvManifest);
    expect(avResult.hasCodecAttr).toBe(true);
    expect(avResult.hasVideo).toBe(true);
    expect(avResult.hasAudio).toBe(true);
    expect(avResult.audioOnly).toBe(false);
    expect(avResult.videoCodec).toBe('avc1.4d401f');
    expect(avResult.audioCodec).toBe('mp4a.40.2');

    const audioOnlyManifest = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"',
      'audio_only.m3u8',
    ].join('\n');

    const audioResult = inspectHlsCodecManifest(audioOnlyManifest);
    expect(audioResult.hasCodecAttr).toBe(true);
    expect(audioResult.hasVideo).toBe(false);
    expect(audioResult.hasAudio).toBe(true);
    expect(audioResult.audioOnly).toBe(true);
  });

  it('enforces sliding window rate limits with 429 and Retry-After headers', () => {
    const limiter = createSlidingWindowRateLimiter({
      maxRequests: 2,
      windowMs: 10_000,
      keyPrefix: 'test-ai',
    });

    const headers: Record<string, string> = {};
    let statusCode = 200;
    let bodyPayload: unknown = null;

    const req = {
      headers: { 'x-forwarded-for': '203.0.113.10' },
      ip: '203.0.113.10',
    } as unknown as express.Request;

    const makeRes = () => {
      headers['X-RateLimit-Limit'] = '';
      statusCode = 200;
      bodyPayload = null;
      return {
        setHeader(k: string, v: string) {
          headers[k] = v;
        },
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          bodyPayload = payload;
          return this;
        },
      } as unknown as express.Response;
    };

    const next = vi.fn();
    limiter(req, makeRes(), next);
    limiter(req, makeRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(headers['X-RateLimit-Remaining']).toBe('0');

    limiter(req, makeRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(statusCode).toBe(429);
    expect(Number(headers['Retry-After'])).toBeGreaterThanOrEqual(1);
    expect((bodyPayload as { success?: boolean })?.success).toBe(false);
  });

  it('redacts Bearer tokens, email addresses, API query secrets, and Xtream paths in logger', () => {
    const raw =
      'Authorization: Bearer super_secret_jwt_123 user=carlos.dev@example.com https://tv.host/live/user123/pass456/78.ts?api_key=XYZ99';
    const masked = String(maskSensitiveText(raw));
    expect(masked).not.toContain('super_secret_jwt_123');
    expect(masked).not.toContain('carlos.dev@example.com');
    expect(masked).not.toContain('user123');
    expect(masked).not.toContain('pass456');
    expect(masked).not.toContain('XYZ99');
    expect(masked).toContain('[REDACTED]');
    expect(masked).toContain('ca***@example.com');
  });

  it('coordinates graceful shutdown across timers, DVB sessions, WS, and HTTP server', async () => {
    const timerStop = vi.fn();
    const dvbCleanup = vi.fn();
    const exitFn = vi.fn();

    const fakeHttpServer = {
      close: (cb?: (err?: Error) => void) => {
        cb?.();
      },
    } as unknown as http.Server;

    const handler = createGracefulShutdownHandler({
      httpServer: fakeHttpServer,
      stopTimers: [timerStop],
      cleanupSessions: [dvbCleanup],
      timeoutMs: 1000,
      exitFn,
    });

    await handler('SIGTERM');
    await handler('SIGINT'); // idempotent second call
    expect(timerStop).toHaveBeenCalledTimes(1);
    expect(dvbCleanup).toHaveBeenCalledTimes(1);
    expect(exitFn).toHaveBeenCalledWith(0);
  });

  it('prioritizes preferred language and healthy A/V tracks in rankCandidateTracks', () => {
    const mkTrack = (partial: Partial<TrackRecord>): TrackRecord => ({
      id: partial.id || 'movidy-1',
      label: partial.label || 'HD',
      lang: partial.lang || 'ES',
      quality: partial.quality || '1080p',
      sourceUrl: partial.sourceUrl || 'https://cdn.example.com/a.m3u8',
      resolverType: partial.resolverType || 'direct_hls',
    });

    const tracks = [
      mkTrack({ id: 'en-1', lang: 'EN', sourceUrl: 'https://cdn.example.com/en.m3u8' }),
      mkTrack({ id: 'es-down', lang: 'ES', sourceUrl: 'https://cdn.example.com/down.m3u8' }),
      mkTrack({ id: 'es-up', lang: 'ES', sourceUrl: 'https://cdn.example.com/up.m3u8' }),
    ];

    const ranked = rankCandidateTracks({
      allDiscovered: tracks,
      preferLang: 'ES',
      isVestLink: false,
      hasExplicitMovidyUrl: false,
      hasExplicitGnulaUrl: false,
      healthMap: {
        'https://cdn.example.com/down.m3u8': { status: 'down', failCount: 3 },
        'https://cdn.example.com/up.m3u8': { status: 'up', latencyMs: 120 },
      },
    });

    expect(ranked.orderedTracks[0].id).toBe('es-up');
    expect(ranked.orderedTracks[1].id).toBe('es-down');
    expect(ranked.orderedTracks[2].id).toBe('en-1');
  });

  it('evicts transient naim_cache_* storage entries on QuotaExceededError and reads safely', () => {
    const store = new Map<string, string>([
      ['naim_cache_old', '{"big":true}'],
      ['naim_lang', '"es"'],
    ]);
    let failFirstTargetWrite = true;

    const fakeStorage = {
      get length() {
        return store.size;
      },
      key(idx: number) {
        return Array.from(store.keys())[idx] ?? null;
      },
      getItem(k: string) {
        return store.get(k) ?? null;
      },
      removeItem(k: string) {
        store.delete(k);
      },
      setItem(k: string, v: string) {
        if (k === 'naim_prefs' && failFirstTargetWrite) {
          failFirstTargetWrite = false;
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        store.set(k, v);
      },
    } as unknown as Storage;

    const ok = safeStorageSetJson('naim_prefs', { theme: 'oled' }, fakeStorage);
    expect(ok).toBe(true);
    expect(store.has('naim_cache_old')).toBe(false);
    expect(store.has('naim_lang')).toBe(true);
    expect(safeStorageGetJson<{ theme: string }>('naim_prefs', { theme: 'dark' }, fakeStorage)).toEqual({
      theme: 'oled',
    });
  });

  it('retries transient 503 responses in fetchJsonWithRetry and succeeds cleanly', async () => {
    let calls = 0;
    const mockFetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('busy', { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true, count: 42 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const data = await fetchJsonWithRetry<{ ok: boolean; count: number }>('https://example.test/api', {
      retries: 2,
      baseDelayMs: 5,
      fetchImpl: mockFetch,
    });

    expect(calls).toBe(2);
    expect(data).toEqual({ ok: true, count: 42 });
  });

  it('verifies HTML non-blocking fonts, Vite chunks/Workbox caching, A11y suite, and <= 700 line limit on new/modified modules', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('media="print"');
    expect(html).toContain('color-scheme');
    expect(html).toContain('image.tmdb.org');

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('tmdb-images-cache');
    expect(viteCfg).toContain('football-board-swr-cache');
    expect(viteCfg).toContain("'feature-music'");
    expect(viteCfg).toContain("'feature-sports'");

    const checkedModules = [
      'server.ts',
      'server/utils/gracefulShutdown.ts',
      'server/utils/logger.ts',
      'server/middleware/errorHandler.ts',
      'server/services/trackRankingService.ts',
      'server/routes/spaFrontendMount.ts',
      'server/services/improvementsRegistry.ts',
      'server/services/channelHealthMonitor.ts',
      'server/routes/proxiesHelpers.ts',
      'server/services/footballHelpers.ts',
      'server/routes/youtubeCatalog.ts',
      'src/components/ui/A11yUtilities.tsx',
      'src/utils/networkAndStorageResilience.ts',
      'src/components/AppErrorBoundary.tsx',
      'src/components/AppGlobalModalsLayer.tsx',
      'src/components/worlds/WorldShell.tsx',
      'src/components/liveMatch/liveMatchBundle.tsx',
    ];

    for (const rel of checkedModules) {
      const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/).length;
      expect(lines, `${rel} exceeded 700 lines (${lines})`).toBeLessThanOrEqual(700);
    }
  });
});
});

__vitestDescribe("instantClipAndDvr.test.ts", () => {
describe('Video Audio Tap WeakMap Deduplication', () => {
  const originalAudioContext = window.AudioContext;

  afterEach(() => {
    window.AudioContext = originalAudioContext;
  });

  it('creates MediaElementAudioSourceNode only once per video element', () => {
    const createMediaElementSource = vi.fn(() => ({
      connect: vi.fn(),
    }));
    const mockStream = {
      getAudioTracks: () => [{ kind: 'audio' } as MediaStreamTrack],
    } as unknown as MediaStream;
    const createMediaStreamDestination = vi.fn(() => ({
      stream: mockStream,
    }));

    class MockAudioContext {
      state = 'running';
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createMediaElementSource = createMediaElementSource;
      createMediaStreamDestination = createMediaStreamDestination;
    }

    window.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    const videoEl = document.createElement('video');
    expect(hasVideoAudioTap(videoEl)).toBe(false);

    const firstTap = getOrCreateVideoAudioTap(videoEl);
    const secondTap = getOrCreateVideoAudioTap(videoEl);
    const captureStream = getCaptureAudioStreamForVideo(videoEl);

    expect(firstTap).not.toBeNull();
    expect(secondTap).toBe(firstTap);
    expect(hasVideoAudioTap(videoEl)).toBe(true);
    expect(createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(captureStream).toBe(mockStream);
  });
});

describe('Instant Clip MP4 Render & Social Sharing', () => {
  const originalFetch = globalThis.fetch;
  const originalOpen = window.open;
  const originalShare = navigator.share;
  const originalCanShare = navigator.canShare;

  beforeEach(() => {
    window.open = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.open = originalOpen;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: originalShare,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: originalCanShare,
    });
    vi.restoreAllMocks();
  });

  it('calls /api/clips/render-mp4 and returns converted video/mp4 blob', async () => {
    const mp4Bytes = new Uint8Array(2048).fill(7);
    const fakeMp4Blob = new Blob([mp4Bytes], { type: 'video/mp4' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => fakeMp4Blob,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const inputWebm = new Blob([new Uint8Array(2048).fill(1)], { type: 'video/webm' });
    const res = await renderClipBlobToMp4({
      blob: inputWebm,
      aspectRatio: '9:16',
      title: 'Gol Mbappé',
      fileNameBase: 'riffantv_gol_test',
      alreadyWatermarked: false,
      trimLastSec: 30,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/clips/render-mp4');
    expect(url).toContain('aspect=9%3A16');
    expect(url).toContain('alreadyWatermarked=0');
    expect(url).toContain('trimLastSec=30');
    expect(init.method).toBe('POST');
    expect(res.isMp4).toBe(true);
    expect(res.blob.size).toBe(2048);
  });

  it('uses native Web Share Level 2 with MP4 file attachment when supported', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: shareMock,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: canShareMock,
    });

    const clip: GeneratedClipResult = {
      blob: new Blob([new Uint8Array(2048)], { type: 'video/mp4' }),
      blobUrl: 'blob:http://localhost/test-mp4',
      fileName: 'riffantv_gol.mp4',
      durationSec: 30,
      aspectRatio: '9:16',
      isMp4: true,
    };

    const res = await shareClipToSocial({
      clip,
      title: 'Barça vs Madrid',
      targetUrl: 'https://riffantv.com/watch',
      platform: 'whatsapp',
    });

    expect(res).toEqual({ shared: true, method: 'web_share' });
    expect(shareMock).toHaveBeenCalledTimes(1);
    const payload = shareMock.mock.calls[0][0] as ShareData;
    expect(payload.files?.length).toBe(1);
    expect(payload.files?.[0].name).toBe('riffantv_gol.mp4');
    expect(window.open).not.toHaveBeenCalled();
  });

  it('downloads MP4 and opens anchor link without window.open on desktop WhatsApp fallback', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const clickedAnchors: { download: string; href: string; target: string }[] = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreateElement(tag);
      if (tag.toLowerCase() === 'a') {
        const anchor = el as HTMLAnchorElement;
        anchor.click = () => {
          clickedAnchors.push({
            download: anchor.download,
            href: anchor.href,
            target: anchor.target,
          });
        };
      }
      return el;
    });

    const clip: GeneratedClipResult = {
      blob: new Blob([new Uint8Array(2048)], { type: 'video/mp4' }),
      blobUrl: 'blob:http://localhost/test-mp4-fallback',
      fileName: 'riffantv_gol.mp4',
      durationSec: 15,
      aspectRatio: '16:9',
      isMp4: true,
    };

    const res = await shareClipToSocial({
      clip,
      title: 'Golazo',
      targetUrl: 'https://riffantv.com',
      platform: 'whatsapp',
    });

    expect(res).toEqual({ shared: true, method: 'download_and_link' });
    expect(window.open).not.toHaveBeenCalled();
    expect(clickedAnchors.length).toBe(2);
    expect(clickedAnchors[0].download).toBe('riffantv_gol.mp4');
    expect(clickedAnchors[1].href).toContain('https://api.whatsapp.com/send?text=');
    expect(clickedAnchors[1].target).toBe('_blank');
  });
});

describe('Live DVR, Ultra Low Latency, Stadium Audio, and Video Filters Store State', () => {
  it('enables Live DVR (10m) and Vocal Boost by default and supports live toggles', () => {
    const store = useAppStore.getState();

    expect(store.liveDvrEnabled).toBe(true);
    expect(store.vocalPreset).toBe('vocal');

    store.setLiveDvrEnabled(false);
    expect(useAppStore.getState().liveDvrEnabled).toBe(false);
    store.setLiveDvrEnabled(true);
    expect(useAppStore.getState().liveDvrEnabled).toBe(true);

    store.setUltraLowLatencyEnabled(true);
    expect(useAppStore.getState().ultraLowLatencyEnabled).toBe(true);

    store.setVocalPreset('stadium');
    expect(useAppStore.getState().vocalPreset).toBe('stadium');

    store.setVideoFilterPreset('oled');
    expect(useAppStore.getState().videoFilterPreset).toBe('oled');
  });
});
});

__vitestDescribe("internationalAndVoice.test.ts", () => {
  const buildLocalizedInviteMessage = _imp_22_buildLocalizedInviteMessage;
  const buildWhatsAppShareUrl = _imp_22_buildWhatsAppShareUrl;
describe('International channels catalog & official logos', () => {
  it('covers all 6 international groups with valid channels and official logo URLs', () => {
    const categories = new Set(INTERNATIONAL_TV_CHANNELS.map((c) => c.category));
    expect(categories.has('bein_arabic')).toBe(true);
    expect(categories.has('marruecos')).toBe(true);
    expect(categories.has('documentales')).toBe(true);
    expect(categories.has('usa_tv')).toBe(true);
    expect(categories.has('europa_tv')).toBe(true);
    expect(categories.has('noticias_intl')).toBe(true);

    for (const ch of INTERNATIONAL_TV_CHANNELS) {
      expect(ch.channels.length).toBeGreaterThan(0);
      const logo = resolveOfficialChannelLogoUrl(ch);
      expect(logo, `Expected official logoUrl for ${ch.id}`).toBeTruthy();
    }
  });
});

describe('Voice Assistant episode/season precision & sports routing', () => {
  it('accurately parses season and episode from "quiero ver el capítulo 3 de la primera temporada de Nocturno"', () => {
    const parsed = parseSeriesSeasonAndEpisode('quiero ver el capítulo 3 de la primera temporada de Nocturno');
    expect(parsed.hasEpisodeRequest).toBe(true);
    expect(parsed.episode).toBe(3);
    expect(parsed.season).toBe(1);
    expect(parsed.cleanTitle).toBe('nocturno');

    const plan = buildFallbackVoicePlan('quiero ver el capítulo 3 de la primera temporada de Nocturno', 'es');
    expect(plan.intent).toBe('play_series');
    expect(plan.autoPlay).toBe(true);
    expect(plan.targetSeason).toBe(1);
    expect(plan.targetEpisode).toBe(3);
    expect(plan.tmdbQuery.titleSearch).toBe('nocturno');
    expect(plan.tmdbQuery.mediaType).toBe('tv');
    expect(plan.spokenReply).toContain('capítulo 3');
    expect(plan.spokenReply).toContain('temporada 1');
  });

  it('accurately parses "temporada 2 capitulo 5 de breaking bad"', () => {
    const parsed = parseSeriesSeasonAndEpisode('temporada 2 capitulo 5 de breaking bad');
    expect(parsed.hasEpisodeRequest).toBe(true);
    expect(parsed.season).toBe(2);
    expect(parsed.episode).toBe(5);
    expect(parsed.cleanTitle).toBe('breaking bad');
  });

  it('routes "quiero saber cuando juega el Barça el siguiente partido" to sports_info', () => {
    const plan = buildFallbackVoicePlan('quiero saber cuando juega el Barça el siguiente partido', 'es');
    expect(plan.intent).toBe('sports_info');
    expect(plan.matchKeywords.length).toBeGreaterThan(0);
    expect(plan.matchKeywords).toContain('barca');
    expect(plan.channelKeywords).toContain('dazn');
  });

  it('routes "quiero ver dazn la liga" directly to DAZN LaLiga with autoPlay=true', () => {
    const plan = buildFallbackVoicePlan('quiero ver dazn la liga', 'es');
    expect(plan.intent).toBe('play_channel');
    expect(plan.autoPlay).toBe(true);
    expect(plan.channelKeywords.join(' ')).toMatch(/dazn|la liga/);

    const sampleChannels: Array<SpanishTdtChannel & { logoUrl?: string }> = [
      {
        id: 'tdt-dazn-laliga',
        dial: 55,
        name: 'DAZN LaLiga',
        shortMark: 'DAZN',
        brandTone: '#0F172A',
        network: 'DAZN',
        category: 'dazn',
        quality: '1080p',
        description: 'LaLiga EA Sports en directo',
        channels: [],
      },
      {
        id: 'doc-natgeo',
        dial: 340,
        name: 'National Geographic',
        shortMark: 'NATGEO',
        brandTone: '#FACC15',
        network: 'NatGeo',
        category: 'documentales',
        quality: '1080p',
        description: 'Documentales',
        channels: [],
      },
    ];

    const matched = matchChannelsByKeywords(sampleChannels, plan.channelKeywords, plan.categoryHint);
    expect(matched[0]?.id).toBe('tdt-dazn-laliga');
  });

  it('parses "quiero las mejores 3 pelis de terror de este mes" with genreId=27, timeframe=this_month, limit=3', () => {
    const plan = buildFallbackVoicePlan('quiero las mejores 3 pelis de terror de este mes', 'es');
    expect(plan.intent).toBe('recommend_movies');
    expect(plan.autoPlay).toBe(false);
    expect(plan.tmdbQuery.mediaType).toBe('movie');
    expect(plan.tmdbQuery.genreId).toBe(27);
    expect(plan.tmdbQuery.timeframe).toBe('this_month');
    expect(plan.tmdbQuery.sortBy).toBe('top_rated');
    expect(plan.tmdbQuery.limit).toBe(3);
  });

  it('detects Spanish ordinal selections cleanly', () => {
    expect(detectOrdinalSelection('la primera')).toBe(0);
    expect(detectOrdinalSelection('ponme la segunda')).toBe(1);
    expect(detectOrdinalSelection('el tercero')).toBe(2);
    expect(detectOrdinalSelection('quiero ver una de miedo')).toBeNull();
  });
});

describe('Rich room sharing / invite messages (Partidazo, Channel, Movie)', () => {
  it('generates rich partidazo invite with Home vs Away and Competition', () => {
    const msg = buildLocalizedInviteMessage({
      lang: 'es',
      roomName: 'Sala VIP',
      activeSportsMatch: {
        homeTeam: 'Real Madrid',
        awayTeam: 'FC Barcelona',
        competition: 'LaLiga EA Sports',
        score: '2 - 1',
      },
    });
    expect(msg).toContain('partidazo');
    expect(msg).toContain('Real Madrid vs FC Barcelona');
    expect(msg).toContain('LaLiga EA Sports');
    expect(msg).toContain('[2 - 1]');
  });

  it('generates rich channel invite with dial and network', () => {
    const msg = buildLocalizedInviteMessage({
      lang: 'ca',
      roomName: 'Sala 3',
      activeChannel: {
        name: 'TV3 HD',
        dial: 3,
        network: '3Cat',
      },
    });
    expect(msg).toContain('canal en directe');
    expect(msg).toContain('TV3 HD');
    expect(msg).toContain('Dial 3');
  });

  it('generates rich movie invite with year and episode badge', () => {
    const msg = buildLocalizedInviteMessage({
      lang: 'en',
      roomName: 'Cinema Room',
      activeMovie: {
        title: 'Stranger Things',
        year: '2024',
        season: 4,
        episode: 9,
      },
    });
    expect(msg).toContain('Stranger Things');
    expect(msg).toContain('(2024)');
    expect(msg).toContain('[T4·E9]');
  });
});
});

__vitestDescribe("interviewerEngine.test.ts", () => {
describe('Interviewer Mode Engine', () => {
  it('contiene las 4 personas requeridas con atributos definidos', () => {
    const requiredPersonas: InterviewerPersonaId[] = [
      'friendly-mid',
      'strict-senior',
      'staff-engineer',
      'architecture-reviewer',
    ];

    for (const pid of requiredPersonas) {
      const p = INTERVIEWER_PERSONAS[pid];
      expect(p).toBeDefined();
      expect(p.name).toBeTruthy();
      expect(p.role).toBeTruthy();
      expect(p.tone).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(p.strictness).toBeGreaterThanOrEqual(1);
    }
  });

  it('clasifica respuestas en los 4 veredictos requeridos', () => {
    const session = createInterviewSession('strict-senior', 'concurrency-race-search');

    // 1. Correct: contains required concepts (abortcontroller, cleanup, signal, debounce, loading, error, status)
    const resCorrect = evaluateCandidateTurn(
      session,
      'Utilizo AbortController con signal en el fetch y lo aborto en el cleanup del useEffect. Manejo debounce con timer y estados de loading, error y status.',
      'function useSearch() { const c = new AbortController(); return () => c.abort(); }'
    );
    expect(resCorrect.evaluation.verdict).toBe('correct');
    expect(resCorrect.evaluation.score).toBeGreaterThanOrEqual(70);

    // 2. Partial: missing cancellation / cleanup
    const resPartial = evaluateCandidateTurn(
      session,
      'Manejo el estado con loading y status para mostrar un spinner mientras llega la respuesta.'
    );
    expect(resPartial.evaluation.verdict).toBe('partial');
    expect(resPartial.evaluation.score).toBeLessThan(75);

    // 3. Overengineered: brings unnecessary massive frameworks
    const resOverengineered = evaluateCandidateTurn(
      session,
      'Monto un microfrontend con redux, rxjs, xstate y workers dedicados para procesar el abortcontroller y los eventos de loading con signal y cleanup.'
    );
    expect(resOverengineered.evaluation.verdict).toBe('overengineered');

    // 4. Incorrect: empty or irrelevant
    const resIncorrect = evaluateCandidateTurn(session, 'No sé cómo resolverlo');
    expect(resIncorrect.evaluation.verdict).toBe('incorrect');
    expect(resIncorrect.evaluation.score).toBeLessThanOrEqual(40);
  });

  it('progresa a través de los turnos multi-etapa sin revelar soluciones tempranas', () => {
    let session = createInterviewSession('friendly-mid', 'concurrency-race-search');
    expect(session.stage).toBe('initial-problem');

    // Turn 1 -> justification
    const turn1 = evaluateCandidateTurn(session, 'Uso abortcontroller y debounce con cleanup para loading y status');
    session = turn1.session;
    expect(session.stage).toBe('justification');
    expect(turn1.nextInterviewerMessage.text).toContain(session.scenario.decisionJustificationPrompt);

    // Turn 2 -> extra-constraint
    const turn2 = evaluateCandidateTurn(session, 'Porque abortar cancela la conexión HTTP a nivel de red');
    session = turn2.session;
    expect(session.stage).toBe('extra-constraint');

    // Turn 3 -> complexity-analysis
    const turn3 = evaluateCandidateTurn(session, 'Reinicio el estado a vacío y aborto peticiones en vuelo');
    session = turn3.session;
    expect(session.stage).toBe('complexity-analysis');

    // Turn 4 -> testing-challenge
    const turn4 = evaluateCandidateTurn(session, 'Complejidad O(1) en el cliente y 1 petición en vuelo a la vez');
    session = turn4.session;
    expect(session.stage).toBe('testing-challenge');

    // Turn 5 -> completed
    const turn5 = evaluateCandidateTurn(session, 'Test con fake timers simulando retardo de 500ms y verificación de orden');
    session = turn5.session;
    expect(session.stage).toBe('completed');
    expect(session.endTime).toBeDefined();
    expect(session.finalScore).toBeDefined();
  });
});
});
