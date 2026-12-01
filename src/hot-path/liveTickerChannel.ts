import type { LiveMatchEvent } from '../core';

export interface LiveTickerSnapshot {
  readonly connected: boolean;
  readonly orderedMatchIds: readonly string[];
  readonly matchesById: Readonly<Record<string, LiveMatchEvent>>;
}

class LiveTickerChannel {
  private snapshot: LiveTickerSnapshot = {
    connected: false,
    orderedMatchIds: [],
    matchesById: {},
  };
  private readonly listeners = new Set<() => void>();
  private eventSource: EventSource | null = null;

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): LiveTickerSnapshot => this.snapshot;

  private emit(): void {
    for (const l of this.listeners) {
      l();
    }
  }

  public ingestMatches(matches: readonly LiveMatchEvent[]): void {
    const orderedMatchIds: string[] = [];
    const matchesById: Record<string, LiveMatchEvent> = {};
    for (const m of matches) {
      if (!m.eventId) continue;
      orderedMatchIds.push(m.eventId);
      matchesById[m.eventId] = m;
    }
    this.snapshot = {
      ...this.snapshot,
      orderedMatchIds,
      matchesById,
    };
    this.emit();
  }

  public applyScorePatch(patch: {
    eventId: string;
    homeScore?: number;
    awayScore?: number;
    statusState?: 'live' | 'upcoming' | 'finished';
    statusLabel?: string;
    elapsedMinute?: number;
    lastEventText?: string;
  }): void {
    const existing = this.snapshot.matchesById[patch.eventId];
    if (!existing) return;
    this.snapshot = {
      ...this.snapshot,
      matchesById: {
        ...this.snapshot.matchesById,
        [patch.eventId]: {
          ...existing,
          homeScore: patch.homeScore ?? existing.homeScore,
          awayScore: patch.awayScore ?? existing.awayScore,
          statusState: patch.statusState ?? existing.statusState,
          statusLabel: patch.statusLabel ?? existing.statusLabel,
          elapsedMinute: patch.elapsedMinute ?? existing.elapsedMinute,
          lastEventText: patch.lastEventText ?? existing.lastEventText,
        },
      },
    };
    this.emit();
  }

  public connect(): void {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined' || this.eventSource) {
      return;
    }
    try {
      const es = new EventSource('/api/live-push/stream');
      this.eventSource = es;

      es.addEventListener('open', () => {
        this.snapshot = { ...this.snapshot, connected: true };
        this.emit();
      });

      es.addEventListener('error', () => {
        this.snapshot = { ...this.snapshot, connected: false };
        this.emit();
      });

      es.addEventListener('sports:score', (evt: MessageEvent<string>) => {
        try {
          const data = JSON.parse(evt.data) as Parameters<LiveTickerChannel['applyScorePatch']>[0];
          if (data?.eventId) {
            this.applyScorePatch(data);
          }
        } catch {
          // ignore malformed ticker push
        }
      });
    } catch {
      this.snapshot = { ...this.snapshot, connected: false };
    }
  }

  public disconnect(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    if (this.snapshot.connected) {
      this.snapshot = { ...this.snapshot, connected: false };
      this.emit();
    }
  }
}

export const liveTickerChannel = new LiveTickerChannel();
