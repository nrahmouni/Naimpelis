import { useMemo, useSyncExternalStore } from 'react';
import { Play, Radio, RefreshCw } from 'lucide-react';
import {
  computeMatchClock,
  type LiveChannel,
  type LiveMatchEvent,
} from '../core';
import {
  channelStabilityProber,
  liveTickerChannel,
} from '../hot-path';
import { StatusIndicator } from './StatusIndicator';

interface LiveFootballViewProps {
  readonly channels: readonly LiveChannel[];
  readonly searchQuery: string;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onSelectMatch: (match: LiveMatchEvent, fallbackChannel?: LiveChannel) => void;
  readonly onRefresh: () => void;
}

function TeamCrest({ name, shortMark, logoUrl }: { name: string; shortMark: string; logoUrl?: string }) {
  return (
    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-white/10 bg-black">
      <span className="pointer-events-none select-none font-mono-num text-[10px] font-bold text-zinc-400">
        {shortMark}
      </span>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full bg-black object-contain p-1"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : null}
    </div>
  );
}

export function LiveFootballView({
  channels,
  searchQuery,
  loading,
  error,
  onSelectMatch,
  onRefresh,
}: LiveFootballViewProps) {
  const ticker = useSyncExternalStore(
    liveTickerChannel.subscribe,
    liveTickerChannel.getSnapshot
  );
  const telemetryMap = useSyncExternalStore(
    channelStabilityProber.subscribe,
    channelStabilityProber.getSnapshot
  );

  const sportsFallbackChannel = useMemo(
    () =>
      channels.find((ch) =>
        /futbol|deporte|dazn|movistar|liga|campeones|tdp|teledeporte|gol/i.test(
          `${ch.name} ${ch.category}`
        )
      ) ?? channels[0],
    [channels]
  );

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ticker.orderedMatchIds
      .map((id) => ticker.matchesById[id])
      .filter((m): m is LiveMatchEvent => Boolean(m))
      .filter((m) => {
        if (!q) return true;
        return (
          m.homeTeam.toLowerCase().includes(q) ||
          m.awayTeam.toLowerCase().includes(q) ||
          m.leagueName.toLowerCase().includes(q)
        );
      });

    const rank = (s: LiveMatchEvent['statusState']) =>
      s === 'live' ? 0 : s === 'upcoming' ? 1 : 2;
    return list.sort((a, b) => rank(a.statusState) - rank(b.statusState) || a.kickoffUtcMs - b.kickoffUtcMs);
  }, [searchQuery, ticker.matchesById, ticker.orderedMatchIds]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6" aria-label="Fútbol en Directo">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <Radio
              className={`h-3.5 w-3.5 ${ticker.connected ? 'text-emerald-400' : 'text-zinc-500'}`}
              aria-hidden="true"
            />
            Marcador en directo
          </span>
          <span className="tabular-nums text-zinc-500">
            {matches.filter((m) => m.statusState === 'live').length} en juego · {matches.length} hoy
          </span>
        </div>

        <button
          type="button"
          data-focusable="true"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Actualizar
        </button>
      </div>

      {loading && matches.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-32 rounded-lg border border-white/10 bg-[#0a0a0a] animate-pulse" />
          ))}
        </div>
      ) : error && matches.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-6 text-center">
          <p className="text-sm text-zinc-300">{error}</p>
          <button
            type="button"
            data-focusable="true"
            onClick={onRefresh}
            className="mt-3 rounded-md bg-white px-4 py-1.5 text-xs font-semibold text-black"
          >
            Reintentar
          </button>
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-8 text-center text-sm text-zinc-400">
          No hay partidos programados para esta búsqueda.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {matches.map((match) => {
            const clock = computeMatchClock(match.kickoffUtcMs, match.statusState);
            const hasDedicatedSources = match.sources.length > 0;
            const targetSources = hasDedicatedSources
              ? match.sources
              : sportsFallbackChannel?.sources ?? [];
            const tel = telemetryMap[match.eventId] ??
              (sportsFallbackChannel ? telemetryMap[sportsFallbackChannel.id] : undefined);
            const isPlayable = targetSources.length > 0;

            return (
              <div
                key={match.eventId}
                role="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => {
                  if (isPlayable) {
                    onSelectMatch(match, hasDedicatedSources ? undefined : sportsFallbackChannel);
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && isPlayable) {
                    e.preventDefault();
                    onSelectMatch(match, hasDedicatedSources ? undefined : sportsFallbackChannel);
                  }
                }}
                onMouseEnter={() => {
                  if (hasDedicatedSources) {
                    channelStabilityProber.prewarmOnIntent(match.eventId, match.sources);
                  }
                }}
                className="oled-card group flex cursor-pointer flex-col justify-between rounded-lg p-4 text-left"
              >
                <div className="mb-3 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-zinc-400">{match.leagueName}</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono-num font-semibold ${
                      match.statusState === 'live'
                        ? 'text-rose-400'
                        : match.statusState === 'finished'
                        ? 'text-zinc-500'
                        : 'text-zinc-300'
                    }`}
                  >
                    {match.statusState === 'live' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden="true" />
                    )}
                    {match.statusState === 'live'
                      ? match.elapsedMinute
                        ? `${match.elapsedMinute}'`
                        : match.statusLabel || `${clock.elapsedSinceKickoffMin}'`
                      : match.kickoffTime || match.statusLabel}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TeamCrest
                      name={match.homeTeam}
                      shortMark={match.homeShort}
                      logoUrl={match.homeLogo}
                    />
                    <span className="truncate text-sm font-semibold text-white">
                      {match.homeTeam}
                    </span>
                  </div>

                  <div className="rounded border border-white/10 bg-black px-3 py-1 text-center font-mono-num text-base font-bold text-white">
                    {match.homeScore} : {match.awayScore}
                  </div>

                  <div className="flex min-w-0 items-center justify-end gap-2.5 text-right">
                    <span className="truncate text-sm font-semibold text-white">
                      {match.awayTeam}
                    </span>
                    <TeamCrest
                      name={match.awayTeam}
                      shortMark={match.awayShort}
                      logoUrl={match.awayLogo}
                    />
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/5 pt-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <StatusIndicator
                      status={tel?.status ?? (isPlayable ? 'STABLE' : 'OFFLINE')}
                      latencyMs={tel?.latencyMs}
                      compact
                    />
                    <span className="truncate text-zinc-500">
                      {match.lastEventText ||
                        (hasDedicatedSources
                          ? `${match.sources.length} emisiones`
                          : sportsFallbackChannel
                          ? `Vía ${sportsFallbackChannel.name}`
                          : 'Sin emisión asignada')}
                    </span>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-white group-hover:underline">
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Ver directo
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
