import React from 'react';
import type { TacticalTimelineEvent } from '../../../server/services/matchStatsService';

interface LiveMatchTimelineBarProps {
  events: TacticalTimelineEvent[];
  durationMinutes?: number;
  onSelectEvent?: (ev: TacticalTimelineEvent) => void;
  className?: string;
}

export const LiveMatchTimelineBar: React.FC<LiveMatchTimelineBarProps> = ({
  events,
  durationMinutes = 90,
  onSelectEvent,
  className = '',
}) => {
  if (!events || events.length === 0) return null;

  return (
    <div
      aria-label="Línea de tiempo de eventos tácticos"
      className={`relative w-full h-5 select-none pointer-events-auto ${className}`}
    >
      {/* 45' Half-time divider */}
      <div
        className="absolute top-0 bottom-0 w-[1px] bg-white/20 z-0 pointer-events-none"
        style={{ left: '50%' }}
        title="Descanso 45'"
      />

      {events.map((ev) => {
        const pct = Math.min(98, Math.max(2, (ev.minute / durationMinutes) * 100));

        let icon = '⚽';
        let bgClass = 'bg-emerald-500/30 border-emerald-400 text-emerald-200';
        if (ev.type === 'red_card') {
          icon = '🟥';
          bgClass = 'bg-rose-500/30 border-rose-400 text-rose-200';
        } else if (ev.type === 'yellow_card') {
          icon = '🟨';
          bgClass = 'bg-amber-500/30 border-amber-400 text-amber-200';
        } else if (ev.type === 'sub') {
          icon = '🔄';
          bgClass = 'bg-sky-500/30 border-sky-400 text-sky-200';
        }

        return (
          <button
            key={ev.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onSelectEvent) onSelectEvent(ev);
            }}
            style={{ left: `${pct}%` }}
            title={`${ev.minute}': ${ev.player} ${ev.scoreText ? `(${ev.scoreText})` : ''} - ${ev.detail || ''}`}
            className={`absolute top-0 -translate-x-1/2 flex items-center justify-center w-5 h-5 rounded-full border text-[10px] cursor-pointer hover:scale-125 transition-transform z-10 ${bgClass}`}
          >
            <span>{icon}</span>
          </button>
        );
      })}
    </div>
  );
};
