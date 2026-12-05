/**
 * @module src/components/liveMatch/liveMatchBundle
 * @description Consolidated Live Match Center utilities, tabs, tactical pitch & pinned pill.
 */
import React from 'react';
import { Activity, Shield, Trophy, X } from 'lucide-react';
import { AnimatedScoreNumber } from '../ui/riffan2026UiKit';

export type MatchCenterTab = 'summary' | 'stats' | 'lineups' | 'events' | 'commentary' | 'standings' | string;
export type StatsPeriod = 'all' | 'firstHalf' | 'secondHalf';
export type LineupMetric = 'rating' | 'goals' | 'assists' | 'number' | 'age' | 'height';

export function getRatingBadgeClasses(rating?: number | string | null): string {
  const n = Number(rating);
  if (!Number.isFinite(n)) return 'bg-slate-700 text-slate-200';
  if (n >= 8.0) return 'bg-cyan-500 text-slate-950';
  if (n >= 7.0) return 'bg-emerald-500 text-slate-950';
  if (n >= 6.0) return 'bg-amber-500 text-slate-950';
  return 'bg-rose-500 text-white';
}

export const ClubLogoImg: React.FC<{
  src?: string;
  alt?: string;
  name?: string;
  className?: string;
}> = ({ src, alt, name, className = 'w-6 h-6' }) =>
  src ? (
    <img src={src} alt={alt || name || ''} className={`object-contain ${className}`} loading="lazy" />
  ) : (
    <span className={`inline-flex items-center justify-center rounded-full bg-white/10 text-slate-300 ${className}`}>
      <Shield className="w-3.5 h-3.5" />
    </span>
  );

export const PlayerAvatarImg: React.FC<{
  src?: string;
  name?: string;
  number?: string | number;
  className?: string;
}> = ({ src, name, number, className = 'w-8 h-8' }) =>
  src ? (
    <img src={src} alt={name || ''} className={`rounded-full object-cover ${className}`} loading="lazy" />
  ) : (
    <span className={`inline-flex items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-white ${className}`}>
      {number ?? (name || '?').slice(0, 2).toUpperCase()}
    </span>
  );

export const TacticalPitchHalf: React.FC<{
  teamName?: string;
  formation?: string;
  starters?: Array<Record<string, any>>;
  metric?: LineupMetric;
  color?: string;
  [key: string]: any;
}> = ({ teamName, formation, starters = [] }) => (
  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/30 p-3 space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="font-bold text-white">{teamName || 'Equipo'}</span>
      {formation && <span className="font-mono text-emerald-300">{formation}</span>}
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
      {starters.map((p, idx) => (
        <div key={String(p.id || idx)} className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1 text-[11px] text-slate-200">
          <span className="font-mono text-emerald-400">{p.shirtNumber || p.number || idx + 1}</span>
          <span className="truncate">{p.name || 'Jugador'}</span>
        </div>
      ))}
    </div>
  </div>
);

export const StatsAndShotsTab: React.FC<{
  stats?: Array<Record<string, any>>;
  shots?: Array<Record<string, any>>;
  [key: string]: any;
}> = ({ stats = [] }) => (
  <div className="space-y-2">
    {stats.length === 0 ? (
      <p className="text-xs text-slate-400 text-center py-6">Sin estadísticas disponibles aún.</p>
    ) : (
      stats.map((s, idx) => (
        <div key={idx} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
          <span className="font-mono font-bold text-white">{String(s.home ?? '0')}</span>
          <span className="text-slate-400">{String(s.label || s.title || 'Estadística')}</span>
          <span className="font-mono font-bold text-white">{String(s.away ?? '0')}</span>
        </div>
      ))
    )}
  </div>
);

export const CommentaryTab: React.FC<{ commentary?: Array<Record<string, any>>; [key: string]: any }> = ({
  commentary = [],
}) => (
  <div className="space-y-2">
    {commentary.length === 0 ? (
      <p className="text-xs text-slate-400 text-center py-6">Sin narración en directo disponible.</p>
    ) : (
      commentary.map((c, idx) => (
        <div key={idx} className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-slate-200">
          <span className="font-mono font-bold text-emerald-400 mr-2">{c.minute || c.time || ''}'</span>
          {c.text || c.message || ''}
        </div>
      ))
    )}
  </div>
);

export const EventsTab: React.FC<{ events?: Array<Record<string, any>>; [key: string]: any }> = ({
  events = [],
}) => (
  <div className="space-y-2">
    {events.length === 0 ? (
      <p className="text-xs text-slate-400 text-center py-6">Sin incidencias registradas todavía.</p>
    ) : (
      events.map((ev, idx) => (
        <div key={idx} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs">
          <span className="font-mono text-emerald-300">{ev.minute || ''}'</span>
          <span className="text-white font-medium truncate mx-2">{ev.player || ev.text || ev.type || 'Evento'}</span>
          <span className="text-slate-400 text-[11px]">{ev.team || ''}</span>
        </div>
      ))
    )}
  </div>
);

export const StandingsTab: React.FC<{ standings?: Array<Record<string, any>>; [key: string]: any }> = ({
  standings = [],
}) => (
  <div className="space-y-1">
    {standings.length === 0 ? (
      <p className="text-xs text-slate-400 text-center py-6">Clasificación no disponible.</p>
    ) : (
      standings.map((row, idx) => (
        <div key={idx} className="flex items-center justify-between rounded-lg bg-white/[0.03] px-3 py-1.5 text-xs">
          <span className="text-slate-300 truncate">
            <span className="font-mono text-slate-500 mr-2">{row.rank || idx + 1}.</span>
            {row.team || row.name || ''}
          </span>
          <span className="font-mono font-bold text-white">{row.pts ?? row.points ?? 0} pts</span>
        </div>
      ))
    )}
  </div>
);

export const PinnedLiveMatchPill: React.FC<{
  match?: Record<string, any> | null;
  onOpen?: () => void;
  onDismiss?: () => void;
  [key: string]: any;
}> = ({ match, onOpen, onDismiss }) => {
  if (!match) return null;
  return (
    <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-[#0D131F]/95 px-3 py-2 shadow-2xl backdrop-blur-md">
      <button type="button" onClick={onOpen} className="flex items-center gap-2 text-xs font-bold text-white">
        <Activity className="w-3.5 h-3.5 text-emerald-400" />
        <span className="inline-flex items-center gap-1">
          <span>{match.homeTeam || 'Local'}</span>
          <AnimatedScoreNumber value={Number(match.homeScore ?? 0)} className="text-emerald-300" />
          <span>-</span>
          <AnimatedScoreNumber value={Number(match.awayScore ?? 0)} className="text-emerald-300" />
          <span>{match.awayTeam || 'Visitante'}</span>
        </span>
      </button>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-slate-400 hover:text-white p-0.5" aria-label="Cerrar marcador">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
