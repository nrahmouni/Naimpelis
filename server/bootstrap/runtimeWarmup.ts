import { logger } from '../utils/logger.ts';
import { ENV } from '../config/env.ts';
import { initializeTelemetryStore, pruneOldTelemetryRecords } from '../services/telemetryStore.ts';
import { onPostgresReady } from '../db/postgresClient.ts';
import { ensureSeededXtreamProviders } from '../services/providers/xtreamProvidersRepository.ts';
import { serverMetricsCollector } from '../services/serverMetricsService.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { workerBridge } from '../services/workerBridge.ts';
import { roomPubSubBridge } from '../services/roomPubSubBridge.ts';
import { ensureInitialAdminUser } from '../services/localAuthService.ts';
import { initBelixFromEnv } from '../services/belix/belixXtreamClient.ts';
import {
  getAllWarmProviderCatalogs,
  hydrateWarmProviderCachesFromDiskAsync,
  prewarmAllDefaultProviders,
  prewarmAllLiveProviders,
  waitForWarmLiveCatalogs,
} from '../services/providers/xtreamMultiProviderService.ts';
import { resolveActiveGnulaMirrors } from '../extractors/gnulaHdExtractor.ts';
import {
  applySyncedStreamsToChannels,
  refreshLiveIptvRegistry,
} from '../services/iptvPlaylistService.ts';
import { refreshFamelackAndWorldCatalog } from '../services/famelackIptvService.ts';
import { channelHealthMonitor } from '../services/channelHealthMonitor.ts';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from '../data/tdtDaznSportsChannels.ts';
import { CATALA_LIVE_CHANNELS } from '../data/catalaRegistry.ts';
import {
  getCachedSportsMatches,
  getFootballBoardMatches,
  getPermanent247SportsMatches,
  prewarmTodayFootballBoard,
} from '../routes/sports.ts';
import { prewarmTopTdtLiveChannels } from '../routes/iptv.ts';
import { getMovistarDaznHome } from '../services/movistarDaznCatalogService.ts';
import { fetchFutbolVivoCatalog } from '../services/futbolVivoService.ts';
import { startCatalogRefreshScheduler } from '../services/catalogRefreshService.ts';
import { startTeamAutoGoalDvrService } from '../services/teamAutoGoalDvrService.ts';

export interface WarmupSchedulerHandle {
  stop: () => void;
}

export function startRuntimeWarmupAndSchedulers(): WarmupSchedulerHandle {
  let topTdtWarmupTimer: ReturnType<typeof setTimeout> | null = null;
  let topTdtWarmupInterval: ReturnType<typeof setInterval> | null = null;
  let pgPruneInterval: ReturnType<typeof setInterval> | null = null;

  if (ENV.nodeEnv !== 'test') {
    setTimeout(() => {
      try {
        void ensureInitialAdminUser().catch((err) => logger.warn({ err }, 'initial_admin_seed_failed'));
        void initializeTelemetryStore()
          .then(async () => {
            await ensureSeededXtreamProviders().catch((err) =>
              logger.warn({ err }, 'xtream_providers_boot_seed_failed')
            );
            await pruneOldTelemetryRecords(14).catch(() => {});
          })
          .catch(() => {});
        onPostgresReady(() => {
          void ensureSeededXtreamProviders()
            .then(() => initBelixFromEnv())
            .catch((err) => logger.warn({ err }, 'xtream_providers_reconnect_seed_failed'));
        });
        serverMetricsCollector.start();
        pgPruneInterval = setInterval(() => {
          void pruneOldTelemetryRecords(14).catch(() => {});
        }, 6 * 60 * 60 * 1000);
        pgPruneInterval.unref?.();
        livePushHub.start();
        workerBridge.start();
        roomPubSubBridge.startSyncLoop();
        void ensureSeededXtreamProviders()
          .catch((err) => logger.warn({ err }, 'xtream_providers_seed_pre_hydrate_failed'))
          .then(() => {
            void initBelixFromEnv().catch((err) => logger.warn({ err }, 'prewarm_belix_failed'));
            setTimeout(() => {
              void hydrateWarmProviderCachesFromDiskAsync()
                .then((hydratedProviders) => {
                  if (hydratedProviders > 0) {
                    logger.info({ hydratedProviders }, 'xtream_disk_cache_hydrated');
                  }
                })
                .catch((err) => logger.warn({ err }, 'xtream_disk_cache_hydrate_failed'));
            }, 800).unref?.();
          });

        // Stagger cold-start prewarm jobs cleanly to prevent V8 heap spikes and event-loop stalls
        setTimeout(() => {
          void resolveActiveGnulaMirrors().catch((err) => logger.warn({ err }, 'prewarm_gnula_failed'));
        }, 1_200).unref?.();
        setTimeout(() => {
          void refreshLiveIptvRegistry(false)
            .then(() =>
              channelHealthMonitor.prewarmFlagshipSignals(
                [
                  ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
                  ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
                ],
                36
              )
            )
            .catch((err) => logger.warn({ err }, 'prewarm_iptv_failed'));
        }, 2_200).unref?.();
        setTimeout(() => {
          if (getAllWarmProviderCatalogs().length < 7) {
            void prewarmAllLiveProviders().catch((err) =>
              logger.warn({ err }, 'prewarm_xtream_live_failed')
            );
          }
        }, 4_000).unref?.();
        setTimeout(() => {
          void waitForWarmLiveCatalogs(2800)
            .catch(() => [])
            .finally(() => {
              void prewarmTodayFootballBoard().catch((err) =>
                logger.warn({ err }, 'prewarm_football_failed')
              );
            });
          startTeamAutoGoalDvrService(() => getFootballBoardMatches({ lang: 'ES' }));
        }, 6_500).unref?.();
        setTimeout(() => {
          void getMovistarDaznHome().catch((err) => logger.warn({ err }, 'prewarm_dazn_failed'));
          void fetchFutbolVivoCatalog().catch((err) => logger.warn({ err }, 'prewarm_futbolvivo_failed'));
          void prewarmTopTdtLiveChannels().catch((err) =>
            logger.warn({ err }, 'prewarm_top_tdt_failed')
          );
        }, 9_500).unref?.();
        setTimeout(() => {
          void refreshFamelackAndWorldCatalog(false).catch((err) => logger.warn({ err }, 'prewarm_world_failed'));
        }, 16_000).unref?.();
        setTimeout(() => {
          void prewarmAllDefaultProviders().catch((err) =>
            logger.warn({ err }, 'prewarm_xtream_providers_failed')
          );
        }, 20_000).unref?.();
        topTdtWarmupTimer = setTimeout(() => {
          channelHealthMonitor.startScheduler(
            () => [
              ...applySyncedStreamsToChannels(SPANISH_TDT_CHANNELS),
              ...CATALA_LIVE_CHANNELS,
              ...getPermanent247SportsMatches(),
              ...getCachedSportsMatches(),
            ],
            5 * 60 * 1000,
            22_000
          );
        }, 28_000);
        topTdtWarmupTimer.unref?.();
        topTdtWarmupInterval = setInterval(() => {
          void prewarmTopTdtLiveChannels().catch((err) =>
            logger.warn({ err }, 'prewarm_top_tdt_interval_failed')
          );
        }, 4 * 60 * 1000);
        topTdtWarmupInterval.unref?.();
        startCatalogRefreshScheduler(15 * 60 * 1000);
      } catch (err) {
        logger.error({ err }, 'background_scheduler_init_error');
      }
    }, 200).unref?.();
  }

  return {
    stop: () => {
      if (topTdtWarmupTimer) {
        clearTimeout(topTdtWarmupTimer);
        topTdtWarmupTimer = null;
      }
      if (topTdtWarmupInterval) {
        clearInterval(topTdtWarmupInterval);
        topTdtWarmupInterval = null;
      }
      if (pgPruneInterval) {
        clearInterval(pgPruneInterval);
        pgPruneInterval = null;
      }
    },
  };
}
