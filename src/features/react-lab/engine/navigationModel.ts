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

export interface SectionSubViewConfig {
  ariaLabel: string;
  items: ReadonlyArray<{
    id: string;
    tab: LabTabId | 'selfcheck';
    label: string;
    shortDesc: string;
  }>;
}

export const SECTION_SUBVIEWS_CONFIG: Partial<
  Record<PrimarySectionId, SectionSubViewConfig>
> = {
  learning: {
    ariaLabel: 'Módulos de Mi Aprendizaje',
    items: LEARNING_SUBVIEWS,
  },
  lab: {
    ariaLabel: 'Herramientas de Ingeniería',
    items: LAB_SUBVIEWS,
  },
  progress: {
    ariaLabel: 'Secciones de Mi Progreso',
    items: PROGRESS_SUBVIEWS,
  },
};

export const SECTION_DEFAULT_TAB: Readonly<Record<PrimarySectionId, LabTabId>> = {
  home: 'dashboard',
  learning: 'bootcamp',
  lab: 'lab',
  progress: 'analytics',
};

const SELFCHECK_DESTINATION: NavigationDestination = {
  section: 'lab',
  subView: 'selfcheck',
  legacyTab: 'lab',
  isSelfCheck: true,
};

const TAB_TO_DESTINATION: Readonly<Record<LabTabId, NavigationDestination>> = {
  dashboard: { section: 'home', subView: 'overview', legacyTab: 'dashboard' },
  bootcamp: { section: 'learning', subView: 'bootcamp', legacyTab: 'bootcamp' },
  learn: { section: 'learning', subView: 'curriculum', legacyTab: 'learn' },
  drills: { section: 'learning', subView: 'drills', legacyTab: 'drills' },
  quiz: { section: 'learning', subView: 'exams', legacyTab: 'quiz' },
  interviewer: { section: 'learning', subView: 'interviews', legacyTab: 'interviewer' },
  simulacro: { section: 'learning', subView: 'assessment', legacyTab: 'simulacro' },
  lab: { section: 'lab', subView: 'workspace', legacyTab: 'lab' },
  challenges: { section: 'lab', subView: 'challenges', legacyTab: 'challenges' },
  'state-lab': { section: 'lab', subView: 'state-lab', legacyTab: 'state-lab' },
  'architecture-lab': {
    section: 'lab',
    subView: 'architecture-lab',
    legacyTab: 'architecture-lab',
  },
  analytics: { section: 'progress', subView: 'overview', legacyTab: 'analytics' },
  history: { section: 'progress', subView: 'history', legacyTab: 'history' },
  settings: { section: 'progress', subView: 'settings', legacyTab: 'settings' },
  progress: { section: 'progress', subView: 'settings', legacyTab: 'settings' },
};

const KNOWN_TABS: ReadonlySet<string> = new Set<LabTabId>(
  Object.keys(TAB_TO_DESTINATION) as LabTabId[]
);

export function resolveNavigationDestination(
  tab: LabTabId,
  subRoute: 'lab' | 'selfcheck' = 'lab'
): NavigationDestination {
  if (subRoute === 'selfcheck') {
    return SELFCHECK_DESTINATION;
  }
  return TAB_TO_DESTINATION[tab] || TAB_TO_DESTINATION.dashboard;
}

export function resolveInitialTabFromSearch(
  search: string,
  initialChallengeId?: string
): LabTabId {
  if (search) {
    const params = new URLSearchParams(search);
    const tabParam = params.get('tab');
    if (tabParam && KNOWN_TABS.has(tabParam)) {
      return tabParam as LabTabId;
    }
    if (params.get('challenge')) {
      return 'lab';
    }
  }
  return initialChallengeId ? 'lab' : 'dashboard';
}

const SESSION_TITLE_PREFIX_RE = /^Sesión \d+\s*·\s*/i;

export function stripBootcampSessionPrefix(title: string): string {
  return title.replace(SESSION_TITLE_PREFIX_RE, '');
}

