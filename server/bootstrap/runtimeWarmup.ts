import { logger } from '../utils/logger.ts';
import { ENV } from '../config/env.ts';
import { hydrateChannelBenchmarksFromStore } from '../services/channelBenchmarkService.ts';
import { hydrateVodHostCircuitBreakerFromRedis } from '../services/vodHostCircuitBreaker.ts';
import { shouldRunBackgroundWorkerTasks } from '../services/backgroundLoadGuard.ts';
import {
  startSyntheticHealthMonitor,
  stopSyntheticHealthMonitor,
} from '../services/syntheticHealthMonitor.ts';
import { hydrateChannelPrioritiesFromStore } from '../services/channelPriorityStore.ts';
import { initializeTelemetryStore, pruneOldTelemetryRecords } from '../services/telemetryStore.ts';
import { onPostgresReady } from '../db/postgresClient.ts';
import { ensureSeededXtreamProviders } from '../services/providers/xtreamProvidersRepository.ts';
import { serverMetricsCollector } from '../services/serverMetricsService.ts';
import { livePushHub } from '../services/livePushHub.ts';
import { workerBridge } from '../services/workerBridge.ts';
import { roomPubSubBridge } from '../services/roomPubSubBridge.ts';
import { ensureInitialAdminUser } from '../services/localAuthService.ts';
import { initBelixFromEnv } from '../services/belix/belixXtreamClient.ts';
import { autoDiscoverLocalVpnSidecar } from '../services/spainVpnGatewayService.ts';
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
import {
  ensureSeededLiveChannels,
  getLiveChannelsFromRegistry,
} from '../services/liveChannelsRepository.ts';
import { TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS } from '../data/tdtDaznSportsChannels.ts';
import { CATALA_LIVE_CHANNELS } from '../data/catalaRegistry.ts';
import {
  getCachedSportsMatches,
  getFootballBoardMatches,
  getPermanent247SportsMatches,
  prewarmTodayFootballBoard,
} from '../routes/sports.ts';
import {
  startBarcaMadridAutoGoalVaultScheduler,
  stopBarcaMadridAutoGoalVaultScheduler,
} from '../services/matchGoalVaultService.ts';
import { prewarmTopTdtLiveChannels } from '../routes/iptv.ts';
import { getMovistarDaznHome } from '../services/movistarDaznCatalogService.ts';
import { fetchFutbolVivoCatalog } from '../services/futbolVivoService.ts';
import {
  hydrateCatalogIndexFromPersistence,
  startCatalogRefreshScheduler,
  stopCatalogRefreshScheduler,
} from '../services/catalogRefreshService.ts';
import {
  getEditorialCollections,
  getLatestCinemaAndSeasons,
} from '../services/catalogDiscoveryService.ts';
import {
  runMasterCatalogSync,
  startMasterCatalogSyncScheduler,
  stopMasterCatalogSyncScheduler,
} from '../services/masterCatalogSyncWorker.ts';
import {
  startPlaybackDiagnosticReportScheduler,
  stopPlaybackDiagnosticReportScheduler,
} from '../services/playbackDiagnosticReportsStore.ts';
import {
  startDeploySignalAuditScheduler,
  stopDeploySignalAuditScheduler,
} from '../services/deploySignalAuditService.ts';
import {
  hydrateSignalLearningFromPersistence,
  pruneOldSignalLearningEvents,
  stopSignalLearningEngine,
} from '../services/signalLearningEngine.ts';
import {
  startSelfHealingSupervisor,
  stopSelfHealingSupervisor,
} from '../services/selfHealingSupervisor.ts';

export interface WarmupSchedulerHandle {
  stop: () => void;
}

export function startRuntimeWarmupAndSchedulers(): WarmupSchedulerHandle {
  let stopped = false;
  let topTdtWarmupTimer: ReturnType<typeof setTimeout> | null = null;
  let pgPruneInterval: ReturnType<typeof setInterval> | null = null;
  const bootTimers = new Set<ReturnType<typeof setTimeout>>();

  const scheduleOnce = (delayMs: number, fn: () => void): void => {
    if (stopped) return;
    const handle = setTimeout(() => {
      bootTimers.delete(handle);
      if (stopped) return;
      fn();
    }, delayMs);
    handle.unref?.();
    bootTimers.add(handle);
  };

  const scheduleNextTopTdtWarmup = (baseDelayMs: number, jitterMs: number): void => {
    if (stopped) return;
    const offset = jitterMs > 0 ? Math.round((Math.random() * 2 - 1) * jitterMs) : 0;
    const delayMs = Math.max(10_000, baseDelayMs + offset);
    topTdtWarmupTimer = setTimeout(() => {
      topTdtWarmupTimer = null;
      if (stopped) return;
      void prewarmTopTdtLiveChannels()
        .catch((err) => logger.warn({ err }, 'prewarm_top_tdt_interval_failed'))
        .finally(() => {
          scheduleNextTopTdtWarmup(3 * 60 * 1000, 20_000);
        });
    }, delayMs);
    topTdtWarmupTimer.unref?.();
  };

  if (ENV.nodeEnv !== 'test') {
    // Phase 0 (200ms): DB schema, single seed pass, disk/Redis cache hydration, realtime hubs
    scheduleOnce(200, () => {
      try {
        void ensureInitialAdminUser().catch((err) =>
          logger.warn({ err }, 'initial_admin_seed_failed')
        );
        void autoDiscoverLocalVpnSidecar().catch((err) =>
          logger.warn({ err }, 'spain_vpn_sidecar_autodiscover_failed')
        );
        void hydrateCatalogIndexFromPersistence()
          .then((hydratedEntries) => {
            if (hydratedEntries > 0) {
              logger.info({ hydratedEntries }, 'catalog_index_hydrated_from_persistence');
            }
          })
          .catch((err) => logger.warn({ err }, 'catalog_index_hydrate_failed'));

        void initializeTelemetryStore()
          .then(async () => {
            await ensureSeededXtreamProviders().catch((err) =>
              logger.warn({ err }, 'xtream_providers_boot_seed_failed')
            );
            await ensureSeededLiveChannels().catch((err) =>
              logger.warn({ err }, 'live_channels_boot_seed_failed')
            );
            const hydratedProviders = await hydrateWarmProviderCachesFromDiskAsync().catch((err) => {
              logger.warn({ err }, 'xtream_disk_cache_hydrate_failed');
              return 0;
            });
            if (hydratedProviders > 0) {
              logger.info({ hydratedProviders }, 'xtream_disk_cache_hydrated');
            }
            await hydrateChannelPrioritiesFromStore().catch(() => {});
            await hydrateChannelBenchmarksFromStore().catch(() => {});
            await hydrateVodHostCircuitBreakerFromRedis().catch(() => {});
            await hydrateSignalLearningFromPersistence().catch(() => {});
            await pruneOldTelemetryRecords(14).catch(() => {});
            await pruneOldSignalLearningEvents(14).catch(() => {});
            scheduleOnce(15_000, () => {
              void runMasterCatalogSync('all').catch((err) =>
                logger.warn({ err }, 'master_catalog_boot_sync_failed')
              );
            });
            startMasterCatalogSyncScheduler(10 * 60 * 1000);
          })
          .catch(() => {})
          .finally(() => {
            if (stopped) return;
            serverMetricsCollector.start();
            pgPruneInterval = setInterval(() => {
              void pruneOldTelemetryRecords(14).catch(() => {});
              void pruneOldSignalLearningEvents(14).catch(() => {});
            }, 6 * 60 * 60 * 1000);
            pgPruneInterval.unref?.();
          });

        onPostgresReady(() => {
          void ensureSeededXtreamProviders()
            .then(() => ensureSeededLiveChannels())
            .then(() => initBelixFromEnv())
            .catch((err) => logger.warn({ err }, 'xtream_providers_reconnect_seed_failed'));
        });

        livePushHub.start();
        workerBridge.start();
        roomPubSubBridge.startSyncLoop();
        startSyntheticHealthMonitor();

        // Phase 1 (1.0s): Fast live registries (Belix, IPTV playlists, FutbolVivo) & Cinema discovery prewarm
        scheduleOnce(1_000, () => {
          void initBelixFromEnv().catch((err) => logger.warn({ err }, 'prewarm_belix_failed'));
          void refreshLiveIptvRegistry(false).catch((err) =>
            logger.warn({ err }, 'prewarm_iptv_failed')
          );
          void fetchFutbolVivoCatalog().catch((err) =>
            logger.warn({ err }, 'prewarm_futbolvivo_failed')
          );
          void getLatestCinemaAndSeasons('es').catch((err) =>
            logger.warn({ err }, 'prewarm_cinema_latest_failed')
          );
        });

        // Phase 2 (2.8s): Sports board, Movistar/DAZN home & editorial collections
        scheduleOnce(2_800, () => {
          void waitForWarmLiveCatalogs(2_000)
            .catch(() => [])
            .finally(() => {
              if (stopped) return;
              void prewarmTodayFootballBoard().catch((err) =>
                logger.warn({ err }, 'prewarm_football_failed')
              );
            });
          void getMovistarDaznHome().catch((err) => logger.warn({ err }, 'prewarm_dazn_failed'));
          void getEditorialCollections('es').catch((err) =>
            logger.warn({ err }, 'prewarm_cinema_editorial_failed')
          );
        });

        // Phase 3 (12s / 22s / 32s / 45s): Heavy network catalogs staggered so Event Loop stays responsive
        scheduleOnce(12_000, () => {
          if (getAllWarmProviderCatalogs().length < 6) {
            void prewarmAllLiveProviders().catch((err) =>
              logger.warn({ err }, 'prewarm_xtream_live_failed')
            );
          }
        });
        scheduleOnce(22_000, () => {
          void refreshFamelackAndWorldCatalog(false).catch((err) =>
            logger.warn({ err }, 'prewarm_world_failed')
          );
        });
        scheduleOnce(32_000, () => {
          void resolveActiveGnulaMirrors().catch((err) =>
            logger.warn({ err }, 'prewarm_gnula_failed')
          );
        });
        scheduleOnce(45_000, () => {
          void prewarmAllDefaultProviders().catch((err) =>
            logger.warn({ err }, 'prewarm_xtream_providers_failed')
          );
        });

        // Phase 4 (12s-115s): Flagship live signals, Self-Healing Supervisor, VOD catalog refresh, health sweeps.
        scheduleOnce(12_000, () => {
          void channelHealthMonitor
            .prewarmFlagshipSignals(
              [
                ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
                ...applySyncedStreamsToChannels(getLiveChannelsFromRegistry()),
              ],
              30
            )
            .catch((err) => logger.warn({ err }, 'prewarm_flagship_signals_failed'));
        });

        scheduleNextTopTdtWarmup(25_000, 3_000);

        scheduleOnce(6_000, () => {
          if (!shouldRunBackgroundWorkerTasks()) return;
          startSelfHealingSupervisor();
        });

        scheduleOnce(8_000, () => {
          if (!shouldRunBackgroundWorkerTasks()) return;
          startCatalogRefreshScheduler(15 * 60 * 1000, 2_000);
        });

        scheduleOnce(18_000, () => {
          if (!shouldRunBackgroundWorkerTasks()) return;
          startBarcaMadridAutoGoalVaultScheduler(() => getFootballBoardMatches(), 45_000);
        });

        scheduleOnce(115_000, () => {
          if (!shouldRunBackgroundWorkerTasks()) return;
          channelHealthMonitor.startScheduler(
            () => [
              ...applySyncedStreamsToChannels(getLiveChannelsFromRegistry()),
              ...CATALA_LIVE_CHANNELS,
              ...getPermanent247SportsMatches(),
              ...getCachedSportsMatches(),
            ],
            4 * 60 * 1000,
            20_000
          );
          startPlaybackDiagnosticReportScheduler(60 * 60 * 1000, 15 * 60 * 1000);
          startDeploySignalAuditScheduler({
            bootDelayMs: 25_000,
            periodicIntervalMs: 3 * 60 * 60 * 1000,
          });
        });
      } catch (err) {
        logger.error({ err }, 'background_scheduler_init_error');
      }
    });
  }

  return {
    stop: () => {
      stopped = true;
      for (const handle of bootTimers) {
        clearTimeout(handle);
      }
      bootTimers.clear();
      if (topTdtWarmupTimer) {
        clearTimeout(topTdtWarmupTimer);
        topTdtWarmupTimer = null;
      }
      if (pgPruneInterval) {
        clearInterval(pgPruneInterval);
        pgPruneInterval = null;
      }
      stopSelfHealingSupervisor();
      stopMasterCatalogSyncScheduler();
      stopSyntheticHealthMonitor();
      stopPlaybackDiagnosticReportScheduler();
      stopDeploySignalAuditScheduler();
      stopSignalLearningEngine();
      stopBarcaMadridAutoGoalVaultScheduler();
      stopCatalogRefreshScheduler();
      serverMetricsCollector.stop();
      channelHealthMonitor.stopScheduler();
      livePushHub.stop();
      workerBridge.stop();
      roomPubSubBridge.stopSyncLoop();
    },
  };
}
