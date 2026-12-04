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
  syllabusOpen: boolean;
  onToggleSyllabus: () => void;
  onBackToOverview: () => void;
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
    syllabusOpen,
    onToggleSyllabus,
    onBackToOverview,
    onTogglePause,
    onToggleObjectives,
    onSelectDay,
    onSwitchStage,
  }) => {
    const overallMeta = STAGE_STATUS_META[dayStages.overallStatus];

    return (
      <AcademyCard className="p-4 sm:p-5 space-y-4">
        {/* Top Course Player Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <AcademyButton variant="ghost" size="sm" onClick={onBackToOverview}>
              ← Roadmap
            </AcademyButton>
            <button
              type="button"
              onClick={onToggleSyllabus}
              aria-expanded={syllabusOpen}
              className="rl-btn-secondary rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {syllabusOpen ? 'Ocultar temario' : 'Ver temario'}
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs rl-text-secondary pl-1">
              <span className="font-mono font-semibold" style={{ color: 'var(--rl-accent-text)' }}>
                Día {sessionSpec.day}/6
              </span>
              <span aria-hidden="true">·</span>
              <StatusLabel tone={overallMeta.tone}>{overallMeta.label}</StatusLabel>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs rl-text-secondary tabular-nums">
              {formatDuration(sessionRecord.timeSpentSec || 0)}
            </span>
            <AcademyButton variant="secondary" size="sm" onClick={onTogglePause}>
              {sessionRecord.paused ? 'Reanudar' : 'Pausar'}
            </AcademyButton>
            <AcademyButton variant="ghost" size="sm" onClick={onToggleObjectives}>
              {showObjectives ? 'Ocultar metas' : 'Metas'}
            </AcademyButton>
          </div>
        </div>

        {/* Title & Quick Day Selector */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-lg sm:text-xl font-bold rl-text-primary leading-snug">
              Día {sessionSpec.day}: {cleanTitle}
            </h1>
            <p className="text-xs rl-text-secondary">{sessionSpec.subtitle}</p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
            {BOOTCAMP_SESSIONS.map((s) => {
              const rec = bootcampSessions?.[String(s.day)];
              const isCurrent = s.day === selectedDay;
              return (
                <button
                  key={s.day}
                  type="button"
                  onClick={() => onSelectDay(s.day)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isCurrent
                      ? 'rl-pill-btn-active'
                      : 'rl-pill-btn rl-text-primary hover:border-[var(--rl-border-strong)]'
                  }`}
                >
                  D{s.day}
                  {rec?.passed ? ' ✓' : ''}
                </button>
              );
            })}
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
          label="Avance del día"
          tone={dayStages.overallStatus === 'completed' ? 'success' : 'accent'}
          heightClass="h-1.5"
        />

        {/* 4-Stage Clean Stepper Tabs */}
        <div
          role="tablist"
          aria-label="Etapas del día del Bootcamp"
          className="rl-border-t flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3"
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
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isActive ? 'rl-tab-btn-active' : 'rl-tab-btn'
                }`}
              >
                <span className="font-mono">
                  {st.code}. {st.title}
                </span>
                <span className="text-[11px] opacity-80 font-normal">
                  {st.score !== null ? `${st.score}/100` : badge.label}
                </span>
              </button>
            );
          })}
        </div>
      </AcademyCard>
    );
  }
);
BootcampSessionHeader.displayName = 'BootcampSessionHeader';
