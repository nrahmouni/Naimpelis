import type { LabLevel } from '../../../../shared/reactLabMerge';
import type { AcademyTone } from '../../components/ui';
import type { ChallengeScenario, LabExecutionState } from '../../types';

export type LeftPanelTab = 'brief' | 'feedback' | 'ast-graph' | 'commits';
export type MobilePanelKey = 'left' | 'editor' | 'right';

export const LEVEL_FILTER_OPTIONS = ['all', 'basico', 'medium', 'senior', 'tipos'] as const;

export const LEVEL_LABELS: Readonly<Record<'all' | LabLevel, string>> = {
  all: 'Todos',
  basico: 'Básico',
  medium: 'Medium',
  senior: 'Senior',
  tipos: 'Solo Tipos',
};

export const MODE_LABELS: Readonly<Record<ChallengeScenario['mode'], string>> = {
  'a-mano': 'A Mano (Sin IA)',
  refactoring: 'Refactoring Clean',
  'agente-ia': 'Auditoría Agente IA',
};

export const STATUS_META_MAP: Readonly<
  Record<LabExecutionState['status'], { label: string; tone: AcademyTone }>
> = {
  idle: { label: 'Listo', tone: 'neutral' },
  editing: { label: 'Editando', tone: 'warning' },
  compiling: { label: 'Compilando...', tone: 'accent' },
  auditing_ast: { label: 'Auditando AST...', tone: 'warning' },
  testing: { label: 'Ejecutando Tests...', tone: 'accent' },
  timeout_error: { label: 'Error / Bloqueado', tone: 'danger' },
  passed: { label: 'Aprobado + AST OK', tone: 'success' },
};
