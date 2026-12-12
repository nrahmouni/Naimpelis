import React, { useState, useEffect } from 'react';
import { X, Activity, Shield } from 'lucide-react';
import type { MatchLiveStats } from '../../../server/services/matchStatsService';
import { useSportsAntiSpoiler } from '../../utils/sportsAntiSpoiler';
import { BroadcastMotionTelemetry } from './BroadcastMotionTelemetry';

interface LiveMatchStatsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  matchId: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: number;
  awayScore?: number;
}

export const LiveMatchStatsDrawer: React.FC<LiveMatchStatsDrawerProps> = ({
  isOpen,
  onClose,
  matchId,
  homeTeam = 'Local',
  awayTeam = 'Visitante',
  homeScore = 0,
  awayScore = 0,
}) => {
  const [stats, setStats] = useState<MatchLiveStats | null>(null);
  const [activeTab, setActiveTab] = useState<'stats' | 'lineups' | 'timeline'>('stats');
  const [antiSpoilerEnabled] = useSportsAntiSpoiler();

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const fetchStats = async () => {
      try {
        const query = new URLSearchParams({
          matchId,
          homeTeam,
          awayTeam,
          homeScore: String(homeScore),
          awayScore: String(awayScore),
        });
        const res = await fetch(`/api/sports/match-stats?${query.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted && data.success && data.stats) {
          setStats(data.stats);
        }
      } catch {
        // silent fallback
      }
    };

    void fetchStats();
    return () => {
      isMounted = false;
    };
  }, [isOpen, matchId, homeTeam, awayTeam, homeScore, awayScore]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[280] bg-black/60 backdrop-blur-sm flex justify-end animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Estadísticas en vivo"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm sm:max-w-md h-full bg-[#0D0D14] border-l border-white/10 flex flex-col text-white shadow-2xl animate-sheet-left overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold leading-tight">Estadísticas en Directo</h2>
              <p className="text-[10px] text-zinc-400">{homeTeam} vs {awayTeam}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 cursor-pointer"
            aria-label="Cerrar panel de estadísticas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="grid grid-cols-3 p-2 bg-black/40 border-b border-white/5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`py-1.5 rounded-lg text-center cursor-pointer transition-colors ${
              activeTab === 'stats' ? 'bg-[#9146FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Estadísticas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lineups')}
            className={`py-1.5 rounded-lg text-center cursor-pointer transition-colors ${
              activeTab === 'lineups' ? 'bg-[#9146FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Alineaciones
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className={`py-1.5 rounded-lg text-center cursor-pointer transition-colors ${
              activeTab === 'timeline' ? 'bg-[#9146FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Eventos
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs custom-scrollbar">
          {activeTab === 'stats' && stats && (
            <div className="space-y-4">
              <BroadcastMotionTelemetry
                stats={stats}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                antiSpoilerEnabled={antiSpoilerEnabled}
              />

              {/* Possession */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-zinc-300">
                  <span>{stats.possession.home}%</span>
                  <span className="text-zinc-400 font-normal">Posesión</span>
                  <span>{stats.possession.away}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-800 flex overflow-hidden">
                  <div
                    style={{ width: `${stats.possession.home}%` }}
                    className="bg-emerald-500 h-full"
                  />
                  <div
                    style={{ width: `${stats.possession.away}%` }}
                    className="bg-sky-500 h-full"
                  />
                </div>
              </div>

              {/* xG */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-zinc-300">
                  <span className="font-mono text-emerald-400">{stats.xG.home}</span>
                  <span className="text-zinc-400 font-normal">Goles esperados (xG)</span>
                  <span className="font-mono text-sky-400">{stats.xG.away}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-zinc-800 flex overflow-hidden">
                  <div
                    style={{ width: `${(stats.xG.home / (stats.xG.home + stats.xG.away || 1)) * 100}%` }}
                    className="bg-emerald-500 h-full"
                  />
                  <div
                    style={{ width: `${(stats.xG.away / (stats.xG.home + stats.xG.away || 1)) * 100}%` }}
                    className="bg-sky-500 h-full"
                  />
                </div>
              </div>

              {/* Numeric Stats */}
              <div className="divide-y divide-white/5 bg-white/[0.02] border border-white/5 rounded-xl p-3 space-y-2">
                {[
                  { label: 'Tiros totales', h: stats.shotsTotal.home, a: stats.shotsTotal.away },
                  { label: 'Tiros a puerta', h: stats.shotsOnTarget.home, a: stats.shotsOnTarget.away },
                  { label: 'Córners', h: stats.corners.home, a: stats.corners.away },
                  { label: 'Faltas cometidas', h: stats.fouls.home, a: stats.fouls.away },
                  { label: 'Tarjetas amarillas', h: stats.yellowCards.home, a: stats.yellowCards.away },
                  { label: 'Tarjetas rojas', h: stats.redCards.home, a: stats.redCards.away },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between pt-2 text-[11px]">
                    <span className="font-mono font-bold text-white w-8 text-left">{row.h}</span>
                    <span className="text-zinc-400 flex-1 text-center">{row.label}</span>
                    <span className="font-mono font-bold text-white w-8 text-right">{row.a}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'lineups' && stats?.lineups && (
            <div className="space-y-4 text-[11px]">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="font-bold text-emerald-400 border-b border-white/10 pb-1 flex justify-between">
                    <span>{homeTeam}</span>
                    <span className="font-mono text-zinc-400">{stats.lineups.homeFormation}</span>
                  </div>
                  <div className="space-y-1">
                    {stats.lineups.homeStarting.map((p) => (
                      <div key={p.number} className="flex items-center gap-1.5 py-0.5">
                        <span className="w-5 text-zinc-500 font-mono text-[10px]">{p.number}</span>
                        <span className="text-zinc-200">{p.name}</span>
                        <span className="ml-auto text-[9px] text-zinc-500 font-mono">{p.pos}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-bold text-sky-400 border-b border-white/10 pb-1 flex justify-between">
                    <span>{awayTeam}</span>
                    <span className="font-mono text-zinc-400">{stats.lineups.awayFormation}</span>
                  </div>
                  <div className="space-y-1">
                    {stats.lineups.awayStarting.map((p) => (
                      <div key={p.number} className="flex items-center gap-1.5 py-0.5">
                        <span className="w-5 text-zinc-500 font-mono text-[10px]">{p.number}</span>
                        <span className="text-zinc-200">{p.name}</span>
                        <span className="ml-auto text-[9px] text-zinc-500 font-mono">{p.pos}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'timeline' && stats && (
            antiSpoilerEnabled ? (
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                <Shield className="w-5 h-5 text-emerald-400 mx-auto" />
                <p className="text-xs font-bold text-white">Eventos ocultos (Modo Sin Spoilers)</p>
                <p className="text-[11px] text-zinc-400">
                  Los goles, tarjetas y minutos exactos están ocultos para no adelantarte el partido.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {stats.timeline.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-start gap-2.5"
                  >
                    <span className="font-mono font-bold text-emerald-400 text-xs shrink-0 w-8">
                      {ev.minute}'
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs">
                          {ev.type === 'goal' ? '⚽' : ev.type === 'red_card' ? '🟥' : '🟨'}
                        </span>
                        <span className="font-bold text-white truncate">{ev.player}</span>
                        {ev.scoreText && (
                          <span className="font-mono font-black text-emerald-300 ml-auto">
                            {ev.scoreText}
                          </span>
                        )}
                      </div>
                      {ev.detail && <p className="text-[10px] text-zinc-400 mt-0.5">{ev.detail}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
