import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_PROVIDER_SUMMARIES } from '../config/publicProviderSummaries';
import type { ProviderCatalogData } from '../types/providers';
import {
  fetchProvidersCatalogSummary,
  syncAllDefaultProvidersProgressively,
  type CatalogProvidersSummaryResponse,
  type WarmProviderServerSummary,
} from '../services/xtreamProvidersService';

export interface ProviderSlotState {
  providerId: string;
  providerName: string;
  accentColor: string;
  kind?: 'belix' | 'xtream';
  loading: boolean;
  data: ProviderCatalogData | null;
}

interface SharedCatalogState {
  orderedIds: string[];
  slots: Record<string, ProviderSlotState>;
  isSyncingAny: boolean;
}

function buildInitialState(): SharedCatalogState {
  const initial: Record<string, ProviderSlotState> = {};
  const orderedIds: string[] = [];
  for (const summary of DEFAULT_PROVIDER_SUMMARIES) {
    orderedIds.push(summary.id);
    initial[summary.id] = {
      providerId: summary.id,
      providerName: summary.name,
      accentColor: summary.accentColor,
      kind: summary.kind,
      loading: true,
      data: null,
    };
  }
  return {
    orderedIds,
    slots: initial,
    isSyncingAny: false,
  };
}

let sharedState: SharedCatalogState = buildInitialState();

const listeners = new Set<() => void>();
let activeSyncCtrl: AbortController | null = null;
let syncStartedOnce = false;

function emitSharedState() {
  for (const listener of listeners) {
    listener();
  }
}

function setSharedState(updater: (prev: SharedCatalogState) => SharedCatalogState) {
  const next = updater(sharedState);
  if (next === sharedState) return;
  sharedState = next;
  emitSharedState();
}

export function applySharedCatalogSummary(summary: CatalogProvidersSummaryResponse | null) {
  if (!summary || !Array.isArray(summary.providers) || summary.providers.length === 0) return;
  setSharedState((prev) => {
    const enabledEntries = summary.providers.filter((p) => p.enabled !== false);
    const nextOrderedIds = enabledEntries.map((p) => p.id);
    const nextSlots: Record<string, ProviderSlotState> = {};

    for (const item of enabledEntries) {
      const existing = prev.slots[item.id];
      const existingCounts = existing?.data?.counts;
      const incomingReady = item.status === 'ready';
      const keepExistingFullData = existing?.data && existing.data.status === 'ready';

      nextSlots[item.id] = {
        providerId: item.id,
        providerName: item.name || existing?.providerName || item.id,
        accentColor: item.accentColor || existing?.accentColor || '#7C3AED',
        kind: item.kind || existing?.kind,
        loading: incomingReady ? false : existing?.loading ?? item.status === 'syncing',
        data: incomingReady
          ? keepExistingFullData
            ? {
                ...existing.data!,
                providerName: item.name || existing.data!.providerName,
                syncedAt: item.syncedAt || existing.data!.syncedAt,
                counts: {
                  live: Math.max(item.counts.live, existingCounts?.live || 0),
                  movies: Math.max(item.counts.movies, existingCounts?.movies || 0),
                  series: Math.max(item.counts.series, existingCounts?.series || 0),
                },
              }
            : {
                providerId: item.id,
                providerName: item.name,
                syncedAt: item.syncedAt || Date.now(),
                status: 'ready',
                counts: {
                  live: item.counts.live,
                  movies: item.counts.movies,
                  series: item.counts.series,
                },
                liveCategories: [],
                vodCategories: [],
                seriesCategories: [],
                liveStreams: [],
                vodStreams: [],
                seriesList: [],
              }
          : existing?.data ?? null,
      };
    }

    return {
      ...prev,
      orderedIds: nextOrderedIds,
      slots: nextSlots,
    };
  });
}

export function applySharedWarmServerSummaries(summaries: WarmProviderServerSummary[]) {
  if (!Array.isArray(summaries) || summaries.length === 0) return;
  setSharedState((prev) => {
    let changed = false;
    const nextSlots = { ...prev.slots };
    const nextOrderedIds = [...prev.orderedIds];
    for (const s of summaries) {
      if (!nextOrderedIds.includes(s.providerId)) {
        nextOrderedIds.push(s.providerId);
      }
      const cur = nextSlots[s.providerId] || {
        providerId: s.providerId,
        providerName: s.providerName || s.providerId,
        accentColor: '#7C3AED',
        loading: false,
        data: null,
      };
      if (
        cur.data?.status === 'ready' &&
        cur.data.counts.live === s.counts.live &&
        cur.data.counts.movies === s.counts.movies &&
        cur.data.counts.series === s.counts.series &&
        !cur.loading
      ) {
        continue;
      }
      changed = true;
      nextSlots[s.providerId] = {
        ...cur,
        loading: false,
        data:
          cur.data?.status === 'ready'
            ? {
                ...cur.data,
                syncedAt: s.syncedAt || cur.data.syncedAt,
                counts: { ...s.counts },
              }
            : {
                providerId: s.providerId,
                providerName: s.providerName || cur.providerName,
                syncedAt: s.syncedAt || Date.now(),
                status: 'ready',
                counts: { ...s.counts },
                liveCategories: [],
                vodCategories: [],
                seriesCategories: [],
                liveStreams: [],
                vodStreams: [],
                seriesList: [],
              },
      };
    }
    return changed ? { ...prev, orderedIds: nextOrderedIds, slots: nextSlots } : prev;
  });
}

async function runSharedSync(forceRefresh = false): Promise<void> {
  if (!forceRefresh && syncStartedOnce && activeSyncCtrl && !activeSyncCtrl.signal.aborted) {
    return;
  }
  if (activeSyncCtrl) {
    try {
      activeSyncCtrl.abort();
    } catch {
      // ignore
    }
  }
  const ctrl = new AbortController();
  activeSyncCtrl = ctrl;
  syncStartedOnce = true;

  setSharedState((prev) => {
    const nextSlots: Record<string, ProviderSlotState> = {};
    const seedIds = prev.orderedIds.length > 0
      ? prev.orderedIds
      : DEFAULT_PROVIDER_SUMMARIES.map((s) => s.id);
    for (const id of seedIds) {
      const fallbackMeta = DEFAULT_PROVIDER_SUMMARIES.find((s) => s.id === id);
      const existing = prev.slots[id];
      const keepReady = !forceRefresh && existing?.data?.status === 'ready';
      nextSlots[id] = {
        providerId: id,
        providerName: existing?.providerName || fallbackMeta?.name || id,
        accentColor: existing?.accentColor || fallbackMeta?.accentColor || '#7C3AED',
        kind: existing?.kind || fallbackMeta?.kind,
        loading: !keepReady,
        data: forceRefresh ? null : existing?.data ?? null,
      };
    }
    return {
      orderedIds: seedIds,
      slots: nextSlots,
      isSyncingAny: true,
    };
  });

  try {
    await syncAllDefaultProvidersProgressively({
      forceRefresh,
      signal: ctrl.signal,
      onCatalogSummary: (summary) => {
        if (!ctrl.signal.aborted) {
          applySharedCatalogSummary(summary);
        }
      },
      onWarmSummaries: (summaries) => {
        if (!ctrl.signal.aborted) {
          applySharedWarmServerSummaries(summaries);
        }
      },
      onProviderResolved: (catalog) => {
        if (ctrl.signal.aborted) return;
        setSharedState((prev) => {
          const existing = prev.slots[catalog.providerId];
          if (!forceRefresh && existing?.data?.status === 'ready' && catalog.status === 'error') {
            return {
              ...prev,
              slots: {
                ...prev.slots,
                [catalog.providerId]: {
                  ...existing,
                  loading: false,
                },
              },
            };
          }
          const nextOrderedIds = prev.orderedIds.includes(catalog.providerId)
            ? prev.orderedIds
            : [...prev.orderedIds, catalog.providerId];
          return {
            ...prev,
            orderedIds: nextOrderedIds,
            slots: {
              ...prev.slots,
              [catalog.providerId]: {
                providerId: catalog.providerId,
                providerName: catalog.providerName || existing?.providerName || catalog.providerId,
                accentColor: existing?.accentColor || '#7C3AED',
                kind: existing?.kind,
                loading: false,
                data: catalog,
              },
            },
          };
        });
      },
    });
  } finally {
    if (activeSyncCtrl === ctrl && !ctrl.signal.aborted) {
      activeSyncCtrl = null;
      setSharedState((prev) => ({ ...prev, isSyncingAny: false }));
    }
  }
}

export function ensureXtreamCatalogSyncStarted(forceRefresh = false): void {
  if (!forceRefresh && syncStartedOnce) return;
  void runSharedSync(forceRefresh);
}

export async function refreshProvidersCatalogSummaryNow(signal?: AbortSignal): Promise<void> {
  const summary = await fetchProvidersCatalogSummary(signal);
  if (summary && !signal?.aborted) {
    applySharedCatalogSummary(summary);
  }
}

export function getDynamicProviderSummaryById(providerId: string): {
  id: string;
  name: string;
  accentColor: string;
} | undefined {
  const norm = String(providerId || '').trim().toLowerCase();
  if (!norm) return undefined;
  const slot = sharedState.slots[norm];
  if (slot) {
    return {
      id: slot.providerId,
      name: slot.providerName,
      accentColor: slot.accentColor,
    };
  }
  return DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === norm);
}

export function useXtreamProvidersCatalog(enabled = true) {
  const [snapshot, setSnapshot] = useState<SharedCatalogState>(sharedState);

  useEffect(() => {
    const syncLocal = () => setSnapshot(sharedState);
    listeners.add(syncLocal);
    syncLocal();
    return () => {
      listeners.delete(syncLocal);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    ensureXtreamCatalogSyncStarted(false);
  }, [enabled]);

  const applyWarmServerSummaries = useCallback((summaries: WarmProviderServerSummary[]) => {
    applySharedWarmServerSummaries(summaries);
  }, []);

  const refreshAllProviders = useCallback(() => {
    void runSharedSync(true);
  }, []);

  const orderedSlots = useMemo(
    () => snapshot.orderedIds.map((id) => snapshot.slots[id]).filter(Boolean),
    [snapshot.orderedIds, snapshot.slots]
  );

  const totals = useMemo(() => {
    let totalLive = 0;
    let totalMovies = 0;
    let totalSeries = 0;
    let readyCount = 0;
    let loadingCount = 0;
    let errorCount = 0;

    for (const slot of orderedSlots) {
      if (slot.loading) loadingCount += 1;
      if (slot.data?.status === 'ready') {
        readyCount += 1;
        totalLive += slot.data.counts.live;
        totalMovies += slot.data.counts.movies;
        totalSeries += slot.data.counts.series;
      } else if (!slot.loading && slot.data?.status === 'error') {
        errorCount += 1;
      }
    }

    return {
      totalLive,
      totalMovies,
      totalSeries,
      readyCount,
      loadingCount,
      errorCount,
      totalProviders: orderedSlots.length,
    };
  }, [orderedSlots]);

  return {
    slots: snapshot.slots,
    orderedSlots,
    totals,
    isSyncingAny: snapshot.isSyncingAny,
    applyWarmServerSummaries,
    refreshAllProviders,
  };
}
