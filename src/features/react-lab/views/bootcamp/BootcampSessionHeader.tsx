import React, { memo } from 'react';
import type {
  BootcampPersistedState,
  BootcampSessionRecord,
} from '../../../../shared/reactLabMerge';
import { STAGE_STATUS_META } from '../../components/AcademyWidgets';
import { AcademyButton, AcademyCard, ProgressBar, StatusLabel } from '../../components/ui';
import { BOOTCAMP_SESSIONS, type BootcampSessionSpec } from '../../data/bootcampCurriculum';
import type { BootcampDayStageBreakdown } from '../../engine/guidanceEngine';
import { formatDuration, type BootcampStageId } from './bootcampShared';

interface BootcampSessionHeaderProps {
  bootcampSessions: BootcampPersistedState['sessions'];
  selectedDay: 1 | 2 | 3 | 4 | 5 | 6;
  cleanTitle: string;
  sessionSpec: BootcampSessionSpec;
  sessionRecord: BootcampSessionRecord;
  dayStages: BootcampDayStageBreakdown;
  activeStage: BootcampStageId;
  showObjectives: boolean;
  onTogglePause: () => void;
  onToggleObjectives: () => void;
  onSelectDay: (day: 1 | 2 | 3 | 4 | 5 | 6) => void;
  onSwitchStage: (stage: BootcampStageId) => void;
}

export const BootcampSessionHeader: React.FC<BootcampSessionHeaderProps> = memo(
  ({
    bootcampSessions,
    selectedDay,
    cleanTitle,
    sessionSpec,
    sessionRecord,
    dayStages,
    activeStage,
    showObjectives,
    onTogglePause,
    onToggleObjectives,
    onSelectDay,
    onSwitchStage,
  }) => {
    const overallMeta = STAGE_STATUS_META[dayStages.overallStatus];

    return (
      <AcademyCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs rl-text-secondary">
              <span className="font-mono font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                Día {sessionSpec.day} de 6
              </span>
              <span>·</span>
              <span>
                Duración estimada {Math.round((sessionSpec.targetMinutes / 60) * 10) / 10}h
              </span>
              <span>·</span>
              <StatusLabel tone={overallMeta.tone}>{overallMeta.label}</StatusLabel>
            </div>
            <h2 className="text-lg font-bold rl-text-primary">{cleanTitle}</h2>
            <p className="text-xs rl-text-secondary">{sessionSpec.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs rl-text-secondary tabular-nums">
              {formatDuration(sessionRecord.timeSpentSec || 0)}
            </span>
            <AcademyButton variant="secondary" size="sm" onClick={onTogglePause}>
              {sessionRecord.paused ? 'Reanudar reloj' : 'Pausar reloj'}
            </AcademyButton>
            <AcademyButton variant="ghost" size="sm" onClick={onToggleObjectives}>
              {showObjectives ? 'Ocultar objetivos' : 'Ver objetivos'}
            </AcademyButton>
          </div>
        </div>

        {showObjectives && (
          <div className="rl-surface-elevated rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className="font-semibold rl-text-primary">
              Objetivos de aprendizaje del Día {selectedDay}
            </div>
            <ul className="space-y-1 rl-text-secondary">
              {sessionSpec.objectives.map((obj, idx) => (
                <li key={idx}>• {obj}</li>
              ))}
            </ul>
          </div>
        )}

        <ProgressBar
          value={dayStages.completionPct}
          label="Progreso del día"
          tone={dayStages.overallStatus === 'completed' ? 'success' : 'accent'}
        />

        {/* Compact Day Selector (1..6) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {BOOTCAMP_SESSIONS.map((s) => {
              const rec = bootcampSessions?.[String(s.day)];
              const isUnlocked = Boolean(rec?.unlocked);
              const isCurrent = s.day === selectedDay;
              return (
                <button
                  key={s.day}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectDay(s.day)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed ${
                    isCurrent
                      ? 'rl-pill-btn-active'
                      : isUnlocked
                        ? 'rl-pill-btn rl-text-primary'
                        : 'rl-pill-btn'
                  }`}
                >
                  Día {s.day}
                  {rec?.passed ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4-Stage Progressive Stepper */}
        <div
          role="tablist"
          aria-label="Etapas del día del Bootcamp"
          className="rl-border-t grid grid-cols-2 gap-2 pt-4 lg:grid-cols-4"
        >
          {dayStages.stages.map((st) => {
            const isActive = activeStage === st.id;
            const badge = STAGE_STATUS_META[st.status];
            return (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSwitchStage(st.id)}
                className={`rounded-xl border p-3 text-left transition-colors hover:opacity-95 space-y-1.5 ${
                  isActive ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold rl-text-primary">
                    {st.code}. {st.title}
                  </span>
                  <StatusLabel tone={badge.tone}>{badge.label}</StatusLabel>
                </div>
                <div className="text-[11px] rl-text-secondary">
                  {st.targetMinutes}m {st.score !== null ? `· ${st.score}/100` : ''}
                </div>
              </button>
            );
          })}
        </div>
      </AcademyCard>
    );
  }
);
BootcampSessionHeader.displayName = 'BootcampSessionHeader';
