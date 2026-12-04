import React, { memo } from 'react';
import type { BootcampActivityRecord } from '../../../../shared/reactLabMerge';
import { StatusLabel } from '../../components/ui';

export type BootcampStageId = 'theory' | 'practice' | 'exam' | 'review';

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`;
}

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const EvaluationResultBox: React.FC<{
  activityState: BootcampActivityRecord | undefined;
}> = memo(({ activityState }) => {
  if (!activityState?.lastEvaluation) return null;
  const ev = activityState.lastEvaluation;
  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        ev.passed ? 'rl-tone-success' : 'rl-tone-warning'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold rl-text-primary">
          Resultado de evaluación ({ev.source})
        </div>
        <StatusLabel tone={ev.passed ? 'success' : 'warning'}>
          {ev.score}/100 · {ev.passed ? 'Aprobado' : 'Mejorable'}
        </StatusLabel>
      </div>
      <p className="text-xs rl-text-primary leading-relaxed">{ev.explanation}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ev.dimensions.map((d) => (
          <div key={d.dimension} className="rl-card rounded-lg p-2.5 text-[11px] space-y-1">
            <div className="flex justify-between font-semibold rl-text-primary">
              <span>{d.dimension}</span>
              <span className="font-mono tabular-nums">{d.score}/100</span>
            </div>
            <div className="rl-text-secondary">{d.feedback}</div>
          </div>
        ))}
      </div>
      {ev.suggestions.length > 0 && (
        <ul className="space-y-1 text-[11px] rl-text-primary">
          {ev.suggestions.map((s, i) => (
            <li key={i}>• {s}</li>
          ))}
        </ul>
      )}
    </div>
  );
});
EvaluationResultBox.displayName = 'EvaluationResultBox';
