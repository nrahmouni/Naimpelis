import React, { useMemo } from 'react';
import type { MatchLiveStats } from '../../../server/services/matchStatsService';
import {
  buildMomentumCurveSvgPath,
  type MomentumDataPoint,
} from '../../../shared/motionGraphicsEngine';

interface BroadcastMotionTelemetryProps {
  stats: MatchLiveStats;
  homeTeam: string;
  awayTeam: string;
  antiSpoilerEnabled?: boolean;
}

/**
 * Derive real deterministic momentum samples from actual match stats & timeline events
 * without fabricating ungrounded score outcomes when anti-spoiler is active.
 */
export function deriveMatchMomentumPoints(
  stats: MatchLiveStats,
  homeTeam: string,
  antiSpoilerEnabled = false
): MomentumDataPoint[] {
  const basePossessionBias = Math.max(-55, Math.min(55, (stats.possession.home - 50) * 1.8));
  const xgDiff = (stats.xG.home - stats.xG.away) * 24;
  const shotsDiff = (stats.shotsOnTarget.home - stats.shotsOnTarget.away) * 7;
  const baseline = Math.max(-72, Math.min(72, basePossessionBias * 0.55 + xgDiff * 0.3 + shotsDiff * 0.15));

  const timeline = Array.isArray(stats.timeline) ? stats.timeline : [];
  const homeLower = homeTeam.toLowerCase();

  const points: MomentumDataPoint[] = [
    { minute: 0, delta: Math.round(baseline * 0.2) },
    { minute: 15, delta: Math.round(baseline * 0.65) },
    { minute: 30, delta: Math.round(baseline * 0.85) },
    { minute: 45, delta: Math.round(baseline * 0.72) },
    { minute: 60, delta: Math.round(baseline * 0.92) },
    { minute: 75, delta: Math.round(baseline * 0.8) },
    { minute: 90, delta: Math.round(baseline) },
  ];

  if (!antiSpoilerEnabled) {
    for (const ev of timeline) {
      const minute = Math.max(1, Math.min(95, Number(ev.minute) || 1));
      const teamStr = String(ev.team || '').toLowerCase();
      const isHome = teamStr === 'home' || (homeLower.length > 2 && teamStr.includes(homeLower));
      const sign = isHome ? 1 : -1;
      const magnitude = ev.type === 'goal' ? 88 : ev.type === 'red_card' ? -58 : 42;
      const eventKind: MomentumDataPoint['eventKind'] =
        ev.type === 'goal'
          ? isHome
            ? 'goal_home'
            : 'goal_away'
          : 'card';
      points.push({
        minute,
        delta: Math.max(-96, Math.min(96, Math.round(baseline * 0.3 + sign * magnitude * 0.7))),
        eventKind,
      });
    }
  }

  return points.sort((a, b) => a.minute - b.minute);
}

export const BroadcastMotionTelemetry: React.FC<BroadcastMotionTelemetryProps> = ({
  stats,
  homeTeam,
  awayTeam,
  antiSpoilerEnabled = false,
}) => {
  const geometry = useMemo(() => {
    const pts = deriveMatchMomentumPoints(stats, homeTeam, antiSpoilerEnabled);
    return buildMomentumCurveSvgPath(pts, 360, 112);
  }, [stats, homeTeam, antiSpoilerEnabled]);

  const totalXg = Math.max(0.01, stats.xG.home + stats.xG.away);
  const homeXgPct = Math.round((stats.xG.home / totalXg) * 100);
  const awayXgPct = 100 - homeXgPct;

  return (
    <div
      className="rounded-xl bg-[#07080F] border border-white/[0.08] p-3 space-y-2.5"
      aria-label="Telemetría de dominio e intensidad del partido"
    >
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-bold text-emerald-400 truncate max-w-[38%]">{homeTeam}</span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          Curva de Dominio
        </span>
        <span className="font-bold text-sky-400 truncate max-w-[38%] text-right">{awayTeam}</span>
      </div>

      <svg
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        className="w-full h-28 overflow-visible"
        role="img"
        aria-label={`Gráfico de dominio entre ${homeTeam} y ${awayTeam}`}
      >
        <defs>
          <linearGradient id="rtvMomentumHomeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="rtvMomentumAwayGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Half-time & baseline guides */}
        <line
          x1="10"
          y1={geometry.midY}
          x2={geometry.width - 10}
          y2={geometry.midY}
          stroke="rgba(255,255,255,0.14)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line
          x1={geometry.width / 2}
          y1="10"
          x2={geometry.width / 2}
          y2={geometry.height - 10}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
        />

        {geometry.homeAreaPath && (
          <path d={geometry.homeAreaPath} fill="url(#rtvMomentumHomeGrad)" />
        )}
        {geometry.awayAreaPath && (
          <path d={geometry.awayAreaPath} fill="url(#rtvMomentumAwayGrad)" />
        )}

        <path
          d={geometry.curvePath}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {geometry.eventMarkers.map((ev, idx) => (
          <g key={`${ev.minute}-${idx}`}>
            <circle
              cx={ev.x}
              cy={ev.y}
              r={ev.kind === 'goal_home' || ev.kind === 'goal_away' ? 4.5 : 3}
              fill={
                ev.kind === 'goal_home'
                  ? '#10B981'
                  : ev.kind === 'goal_away'
                    ? '#38BDF8'
                    : '#F59E0B'
              }
              stroke="#07080F"
              strokeWidth="1.5"
            />
          </g>
        ))}

        <text x="10" y={geometry.height - 2} fill="#64748B" fontSize="9" fontFamily="monospace">
          0&apos;
        </text>
        <text
          x={geometry.width / 2 - 8}
          y={geometry.height - 2}
          fill="#64748B"
          fontSize="9"
          fontFamily="monospace"
        >
          45&apos;
        </text>
        <text
          x={geometry.width - 24}
          y={geometry.height - 2}
          fill="#64748B"
          fontSize="9"
          fontFamily="monospace"
        >
          90&apos;
        </text>
      </svg>

      <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
        <span>Índice xG {homeXgPct}%</span>
        <span>{antiSpoilerEnabled ? 'Modo Sin Spoilers activo' : 'Eventos clave en curva'}</span>
        <span>Índice xG {awayXgPct}%</span>
      </div>
    </div>
  );
};
