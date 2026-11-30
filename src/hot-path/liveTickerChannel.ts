import { nowUtcMs, type LiveMatchEvent } from '../core';

type TickerListener = () => void;

export interface LiveTickerSnapshot {
  readonly matchesById: Readonly<Record<string, LiveMatchEvent>>;
  readonly orderedMatchIds: readonly string[];
  readonly connected: boolean;
  readonly lastEventUtcMs: number;
}

/**
 * Decoupled live football telemetry store.
 * Consumers subscribe independently via useSyncExternalStore so live score/minute
 * ticks never re-render the <video> player tree or cause frame drops.
 */
class LiveTickerChannelStore {
  private matches = new Map<string, LiveMatchEvent>();
  private snapshot: LiveTickerSnapshot = {
    matchesById: {},
    orderedMatchIds: [],
    connected: false,
    lastEventUtcMs: 0,
  };
  private listeners = new Set<TickerListener>();
  private eventSource: EventSource | null = null;
  private fullTimeCallback: ((eventId: string) => void) | null = null;

  public subscribe = (listener: TickerListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): LiveTickerSnapshot => this.snapshot;

  public onMatchFullTime(cb: ((eventId: string) => void) | null): void {
    this.fullTimeCallback = cb;
  }

  public ingestMatchEvent(event: LiveMatchEvent): void {
    const prev = this.matches.get(event.eventId);
    const merged: LiveMatchEvent = {
      ...event,
      updatedUtcMs: event.updatedUtcMs || nowUtcMs(),
    };
    this.matches.set(event.eventId, merged);
    this.rebuildSnapshot(true);

    if (prev && prev.statusState !== 'finished' && merged.statusState === 'finished') {
      this.fullTimeCallback?.(merged.eventId);
    }
  }

  public ingestBatch(events: readonly LiveMatchEvent[]): void {
    let anyFullTime: string | null = null;
    for (const ev of events) {
      const prev = this.matches.get(ev.eventId);
      const next: LiveMatchEvent = {
        ...ev,
        updatedUtcMs: ev.updatedUtcMs || nowUtcMs(),
      };
      this.matches.set(ev.eventId, next);
      if (prev && prev.statusState !== 'finished' && next.statusState === 'finished') {
        anyFullTime = next.eventId;
      }
    }
    this.rebuildSnapshot(this.snapshot.connected);
    if (anyFullTime) {
      this.fullTimeCallback?.(anyFullTime);
    }
  }

  public connectSse(endpoint = '/api/events/live'): () => void {
    this.disconnectSse();
    if (typeof EventSource === 'undefined') return () => {};
    try {
      const es = new EventSource(endpoint);
      this.eventSource = es;
      es.onopen = () => {
        this.rebuildSnapshot(true);
      };
      es.addEventListener('sports_score_tick', (msg) => {
        try {
          const parsed = JSON.parse((msg as MessageEvent).data) as
            | LiveMatchEvent
            | { events?: LiveMatchEvent[] };
          if ('events' in parsed && Array.isArray(parsed.events)) {
            this.ingestBatch(parsed.events);
          } else if ('eventId' in parsed && parsed.eventId) {
            this.ingestMatchEvent(parsed);
          }
        } catch {
          // ignore malformed SSE tick
        }
      });
      es.onerror = () => {
        this.rebuildSnapshot(false);
      };
    } catch {
      this.rebuildSnapshot(false);
    }
    return () => this.disconnectSse();
  }

  public disconnectSse(): void {
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // ignore close error
      }
      this.eventSource = null;
    }
    if (this.snapshot.connected) {
      this.rebuildSnapshot(false);
    }
  }

  private rebuildSnapshot(connected: boolean): void {
    const record: Record<string, LiveMatchEvent> = {};
    const ids: string[] = [];
    this.matches.forEach((value, key) => {
      record[key] = value;
      ids.push(key);
    });
    this.snapshot = {
      matchesById: record,
      orderedMatchIds: ids,
      connected,
      lastEventUtcMs: nowUtcMs(),
    };
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // isolate subscriber error
      }
    });
  }
}

export const liveTickerChannel = new LiveTickerChannelStore();
