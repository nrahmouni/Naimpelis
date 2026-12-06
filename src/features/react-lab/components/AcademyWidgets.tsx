import React, { memo } from 'react';
import type { GuidedRecommendation, StageCompletionStatus } from '../engine/guidanceEngine';
import type { AnalyticsSummary } from '../engine/analyticsAggregator';
import type { LabTabId } from '../types';
import { AcademyButton, ProgressBar, type AcademyTone } from './ui';

export const STAGE_STATUS_META: Readonly<
  Record<StageCompletionStatus, { label: string; tone: AcademyTone }>
> = {
  completed: { label: 'Completado', tone: 'success' },
  in_progress: { label: 'En progreso', tone: 'accent' },
  incomplete: { label: 'Pendiente', tone: 'neutral' },
};

export const ImprovementAreaCallout: React.FC<{
  recommendation: GuidedRecommendation;
  ctaVariant?: 'primary' | 'secondary';
  className?: string;
  onNavigateTab: (tab: LabTabId) => void;
}> = memo(({ recommendation, ctaVariant = 'secondary', className = '', onNavigateTab }) => (
  <div
    style={{ borderColor: 'var(--rl-border-strong)' }}
    className={`rl-surface-elevated flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${className}`}
  >
    <div className="space-y-1">
      <div className="text-[11px] font-medium" style={{ color: 'var(--rl-warning-text)' }}>
        {recommendation.focusTag}
      </div>
      <div className="text-xs font-semibold rl-text-primary">{recommendation.title}</div>
      <p className="text-[11px] rl-text-secondary">{recommendation.explanation}</p>
    </div>
    <AcademyButton
      variant={ctaVariant}
      size="sm"
      onClick={() => onNavigateTab(recommendation.targetTab)}
    >
      {recommendation.ctaLabel}
    </AcademyButton>
  </div>
));
ImprovementAreaCallout.displayName = 'ImprovementAreaCallout';

export const CompetencyMatrixList: React.FC<{
  breakdown: AnalyticsSummary['competencyBreakdown'];
  heightClass?: string;
  className?: string;
}> = memo(({ breakdown, heightClass = 'h-2', className = 'space-y-3' }) => (
  <div className={className}>
    {breakdown.map((comp) => (
      <ProgressBar
        key={comp.axis}
        label={comp.label}
        value={comp.score}
        tone={comp.score >= 70 ? 'success' : comp.score >= 40 ? 'accent' : 'neutral'}
        heightClass={heightClass}
      />
    ))}
  </div>
));
CompetencyMatrixList.displayName = 'CompetencyMatrixList';
