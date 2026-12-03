import type { LabTabId } from '../types';

export type PrimarySectionId = 'home' | 'learning' | 'lab' | 'progress';

export type LearningSubViewId =
  | 'bootcamp'
  | 'curriculum'
  | 'drills'
  | 'exams'
  | 'interviews'
  | 'assessment';

export type LabSubViewId =
  | 'workspace'
  | 'challenges'
  | 'state-lab'
  | 'architecture-lab'
  | 'selfcheck';

export type ProgressSubViewId = 'overview' | 'history' | 'settings';

export interface NavigationDestination {
  section: PrimarySectionId;
  subView: LearningSubViewId | LabSubViewId | ProgressSubViewId | 'overview';
  legacyTab: LabTabId;
  isSelfCheck?: boolean;
}

export interface PrimaryNavSectionMeta {
  id: PrimarySectionId;
  label: string;
  mobileLabel: string;
  description: string;
  defaultTab: LabTabId;
}

export const PRIMARY_NAV_SECTIONS: readonly PrimaryNavSectionMeta[] = [
  {
    id: 'home',
    label: 'Inicio',
    mobileLabel: 'Inicio',
    description: 'Resumen, siguiente paso y progreso actual',
    defaultTab: 'dashboard',
  },
  {
    id: 'learning',
    label: 'Mi Aprendizaje',
    mobileLabel: 'Aprender',
    description: 'Bootcamp 6 días, currículo, ejercicios, exámenes y simulacros',
    defaultTab: 'bootcamp',
  },
  {
    id: 'lab',
    label: 'Laboratorio',
    mobileLabel: 'Lab',
    description: 'Workspace de código, Estado, Arquitectura y Diagnóstico',
    defaultTab: 'lab',
  },
  {
    id: 'progress',
    label: 'Mi Progreso',
    mobileLabel: 'Progreso',
    description: 'Competencias, notas, recomendaciones y ajustes',
    defaultTab: 'analytics',
  },
] as const;

export const LEARNING_SUBVIEWS: ReadonlyArray<{
  id: LearningSubViewId;
  tab: LabTabId;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'bootcamp',
    tab: 'bootcamp',
    label: 'Bootcamp 6D',
    shortDesc: 'Ruta guiada en 4 etapas',
  },
  {
    id: 'curriculum',
    tab: 'learn',
    label: 'Currículo y Teoría',
    shortDesc: 'Playbooks, Flashcards SM-2 y Árboles',
  },
  {
    id: 'drills',
    tab: 'drills',
    label: 'Práctica Corta',
    shortDesc: '370 ejercicios enfocados',
  },
  {
    id: 'exams',
    tab: 'quiz',
    label: 'Quiz Adaptativo',
    shortDesc: 'Diagnóstico y repaso de fallos',
  },
  {
    id: 'interviews',
    tab: 'interviewer',
    label: 'Mock Interviews',
    shortDesc: '8 tracks técnicos cronometrados',
  },
  {
    id: 'assessment',
    tab: 'simulacro',
    label: 'Simulador 3h',
    shortDesc: 'Evaluación integral final',
  },
];

export const LAB_SUBVIEWS: ReadonlyArray<{
  id: LabSubViewId;
  tab: LabTabId | 'selfcheck';
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'workspace',
    tab: 'lab',
    label: 'Editor & Sandbox',
    shortDesc: 'Workspace IDE con tests y auditor AST',
  },
  {
    id: 'challenges',
    tab: 'challenges',
    label: 'Retos (30)',
    shortDesc: 'Catálogo completo de ingeniería',
  },
  {
    id: 'state-lab',
    tab: 'state-lab',
    label: 'State Lab',
    shortDesc: '15 rutas y 10 escenarios de estado',
  },
  {
    id: 'architecture-lab',
    tab: 'architecture-lab',
    label: 'Arquitectura & System Design',
    shortDesc: '18 módulos y 10 diseños con ADR',
  },
  {
    id: 'selfcheck',
    tab: 'selfcheck',
    label: 'Testing & Diagnóstico',
    shortDesc: 'Auto-verificación del motor (SC-01..10)',
  },
];

export const PROGRESS_SUBVIEWS: ReadonlyArray<{
  id: ProgressSubViewId;
  tab: LabTabId;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'overview',
    tab: 'analytics',
    label: 'Competencias y Rendimiento',
    shortDesc: 'Matriz, notas, debilidades y guías',
  },
  {
    id: 'history',
    tab: 'history',
    label: 'Historial de Actividad',
    shortDesc: 'Sesiones, exámenes e intentos',
  },
  {
    id: 'settings',
    tab: 'settings',
    label: 'Sincronización y Ajustes',
    shortDesc: 'Meta diaria, tema y cuenta',
  },
];

export function resolveNavigationDestination(
  tab: LabTabId,
  subRoute: 'lab' | 'selfcheck' = 'lab'
): NavigationDestination {
  if (subRoute === 'selfcheck') {
    return {
      section: 'lab',
      subView: 'selfcheck',
      legacyTab: 'lab',
      isSelfCheck: true,
    };
  }

  switch (tab) {
    case 'dashboard':
      return { section: 'home', subView: 'overview', legacyTab: 'dashboard' };
    case 'bootcamp':
      return { section: 'learning', subView: 'bootcamp', legacyTab: 'bootcamp' };
    case 'learn':
      return { section: 'learning', subView: 'curriculum', legacyTab: 'learn' };
    case 'drills':
      return { section: 'learning', subView: 'drills', legacyTab: 'drills' };
    case 'quiz':
      return { section: 'learning', subView: 'exams', legacyTab: 'quiz' };
    case 'interviewer':
      return { section: 'learning', subView: 'interviews', legacyTab: 'interviewer' };
    case 'simulacro':
      return { section: 'learning', subView: 'assessment', legacyTab: 'simulacro' };
    case 'lab':
      return { section: 'lab', subView: 'workspace', legacyTab: 'lab' };
    case 'challenges':
      return { section: 'lab', subView: 'challenges', legacyTab: 'challenges' };
    case 'state-lab':
      return { section: 'lab', subView: 'state-lab', legacyTab: 'state-lab' };
    case 'architecture-lab':
      return { section: 'lab', subView: 'architecture-lab', legacyTab: 'architecture-lab' };
    case 'analytics':
      return { section: 'progress', subView: 'overview', legacyTab: 'analytics' };
    case 'history':
      return { section: 'progress', subView: 'history', legacyTab: 'history' };
    case 'progress':
    case 'settings':
      return { section: 'progress', subView: 'settings', legacyTab: 'settings' };
    default:
      return { section: 'home', subView: 'overview', legacyTab: 'dashboard' };
  }
}

export function resolveInitialTabFromSearch(
  search: string,
  initialChallengeId?: string
): LabTabId {
  const params = new URLSearchParams(search);
  const tabParam = params.get('tab') as LabTabId | null;
  const knownTabs: Set<LabTabId> = new Set([
    'dashboard',
    'challenges',
    'bootcamp',
    'lab',
    'state-lab',
    'architecture-lab',
    'interviewer',
    'analytics',
    'history',
    'settings',
    'drills',
    'quiz',
    'simulacro',
    'learn',
    'progress',
  ]);
  if (tabParam && knownTabs.has(tabParam)) {
    return tabParam;
  }
  if (params.get('challenge') || initialChallengeId) {
    return 'lab';
  }
  return 'dashboard';
}
