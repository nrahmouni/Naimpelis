import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ProviderCatalogData } from '../types/providers';
import {
  fetchWarmProviderSummaries,
  type WarmProviderServerSummary,
} from '../services/xtreamProvidersService';

export interface ProviderSlotState {
  providerId: string;
  providerName: string;
  accentColor: string;
  kind?: string;
  status: 'idle' | 'syncing' | 'ready' | 'error' | 'partial';
  isSyncing: boolean;
  data: ProviderCatalogData | null;
  error: string | null;
}

export interface DynamicProviderSummary {
  id: string;
  name: string;
  accentColor: string;
  kind?: string;
}

interface CatalogStoreSnapshot {
  slots: Record<string, ProviderSlotState>;
  order: string[];
  isSyncingAny: boolean;
}

const DEFAULT_ACCENTS = ['#7C3AED', '#22D3EE', '#F59E0B', '#10B981', '#EC4899', '#6366F1'];

let storeSnapshot: CatalogStoreSnapshot = {
  slots: {},
  order: [],
  isSyncingAny: false,
};

let hasStartedSync = false;
let inFlightPromise: Promise<WarmProviderServerSummary[]> | null = null;
const listeners = new Set<() => void>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CatalogStoreSnapshot {
  return storeSnapshot;
}

function buildCatalogDataFromSummary(
  summary: WarmProviderServerSummary,
  prev: ProviderCatalogData | null
): ProviderCatalogData {
  const counts = summary.counts ?? { live: 0, movies: 0, series: 0 };
  return {
    providerId: summary.providerId,
    providerName: summary.providerName || prev?.providerName || summary.providerId,
    status: summary.status || (counts.live + counts.movies + counts.series > 0 ? 'ready' : 'idle'),
    syncedAt: summary.syncedAt ?? prev?.syncedAt ?? Date.now(),
    liveCategories: prev?.liveCategories ?? [],
    vodCategories: prev?.vodCategories ?? [],
    seriesCategories: prev?.seriesCategories ?? [],
    liveStreams: prev?.liveStreams ?? [],
    vodStreams: prev?.vodStreams ?? [],
    seriesList: prev?.seriesList ?? [],
    counts,
  };
}

function applySummariesToStore(list: WarmProviderServerSummary[]): void {
  if (!Array.isArray(list) || list.length === 0) return;

  const nextSlots: Record<string, ProviderSlotState> = { ...storeSnapshot.slots };
  const nextOrder = [...storeSnapshot.order];

  list.forEach((item, idx) => {
    const id = String(item?.providerId || '').trim();
    if (!id) return;
    if (!nextOrder.includes(id)) nextOrder.push(id);
    const prevSlot = nextSlots[id];
    const data = buildCatalogDataFromSummary(item, prevSlot?.data ?? null);
    const status =
      item.status === 'syncing' || item.status === 'error' || item.status === 'partial'
        ? item.status
        : item.counts.live + item.counts.movies + item.counts.series > 0
        ? 'ready'
        : prevSlot?.status || 'idle';

    nextSlots[id] = {
      providerId: id,
      providerName: item.providerName || prevSlot?.providerName || id,
      accentColor:
        item.accentColor ||
        prevSlot?.accentColor ||
        DEFAULT_ACCENTS[idx % DEFAULT_ACCENTS.length],
      kind: item.kind ?? prevSlot?.kind,
      status,
      isSyncing: status === 'syncing',
      data,
      error: status === 'error' ? 'Error al sincronizar servidor' : null,
    };
  });

  storeSnapshot = {
    slots: nextSlots,
    order: nextOrder,
    isSyncingAny: Object.values(nextSlots).some((s) => s.isSyncing),
  };
  emitChange();
}

export async function refreshProvidersCatalogSummaryNow(
  signal?: AbortSignal
): Promise<WarmProviderServerSummary[]> {
  if (inFlightPromise && !signal) return inFlightPromise;

  storeSnapshot = { ...storeSnapshot, isSyncingAny: true };
  emitChange();

  const req = fetchWarmProviderSummaries(signal)
    .then((summaries) => {
      if (summaries.length > 0) {
        applySummariesToStore(summaries);
      }
      return summaries;
    })
    .finally(() => {
      if (inFlightPromise === req) inFlightPromise = null;
      storeSnapshot = {
        ...storeSnapshot,
        isSyncingAny: Object.values(storeSnapshot.slots).some((s) => s.isSyncing),
      };
      emitChange();
    });

  if (!signal) {
    inFlightPromise = req;
  }
  return req;
}

export function ensureXtreamCatalogSyncStarted(force = false): void {
  if (hasStartedSync && !force) return;
  hasStartedSync = true;
  void refreshProvidersCatalogSummaryNow();
}

export function getDynamicProviderSummaryById(
  providerId: string
): DynamicProviderSummary | null {
  const slot = storeSnapshot.slots[providerId];
  if (!slot) return null;
  return {
    id: slot.providerId,
    name: slot.providerName,
    accentColor: slot.accentColor,
    kind: slot.kind,
  };
}

export function useXtreamProvidersCatalog(autoSync = false) {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (autoSync) {
      ensureXtreamCatalogSyncStarted(false);
    }
  }, [autoSync]);

  const orderedSlots = useMemo(
    () =>
      snap.order
        .map((id) => snap.slots[id])
        .filter((slot): slot is ProviderSlotState => Boolean(slot)),
    [snap.order, snap.slots]
  );

  const totals = useMemo(() => {
    let live = 0;
    let movies = 0;
    let series = 0;
    let readyCount = 0;
    for (const slot of orderedSlots) {
      const c = slot.data?.counts;
      if (c) {
        live += c.live || 0;
        movies += c.movies || 0;
        series += c.series || 0;
      }
      if (slot.status === 'ready') readyCount += 1;
    }
    return {
      live,
      movies,
      series,
      total: live + movies + series,
      readyCount,
      providersCount: orderedSlots.length,
    };
  }, [orderedSlots]);

  const applyWarmServerSummaries = useCallback((list: WarmProviderServerSummary[]) => {
    applySummariesToStore(list);
  }, []);

  const refreshAllProviders = useCallback(async (force = true) => {
    if (force) {
      try {
        await fetch('/api/providers/refresh', { method: 'POST' });
      } catch {
        // Fallback to summary refresh
      }
    }
    await refreshProvidersCatalogSummaryNow();
  }, []);

  return {
    slots: snap.slots,
    orderedSlots,
    totals,
    isSyncingAny: snap.isSyncingAny,
    applyWarmServerSummaries,
    refreshAllProviders,
  };
}
