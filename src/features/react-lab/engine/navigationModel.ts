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

export type TopAcademyPageId = 'home' | 'bootcamp' | 'simulacro' | 'library';

export type BootcampRouteMode = 'overview' | 'session' | 'report';

export type BootcampStageSlug = 'theory' | 'practice' | 'exam' | 'review';

export interface ReactLabParsedRoute {
  topPage: TopAcademyPageId;
  tab: LabTabId;
  subRoute: 'lab' | 'selfcheck';
  bootcampMode: BootcampRouteMode;
  bootcampDay?: 1 | 2 | 3 | 4 | 5 | 6;
  bootcampStage?: BootcampStageSlug;
  challengeId?: string;
}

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

export interface TopAcademyNavItem {
  id: TopAcademyPageId;
  label: string;
  mobileLabel: string;
  path: string;
  defaultTab: LabTabId;
}

/**
 * Clean 4-pillar top-level navigation for the redesigned multi-page React Lab:
 * 1. Inicio (/react)
 * 2. Bootcamp 6D (/react/bootcamp)
 * 3. Simulacro 3h (/react/simulacro)
 * 4. Biblioteca y Progreso (/react/practica & /react/progreso)
 */
export const TOP_ACADEMY_NAV: readonly TopAcademyNavItem[] = [
  {
    id: 'home',
    label: 'Inicio',
    mobileLabel: 'Inicio',
    path: '/react',
    defaultTab: 'dashboard',
  },
  {
    id: 'bootcamp',
    label: 'Bootcamp 6D',
    mobileLabel: 'Bootcamp',
    path: '/react/bootcamp',
    defaultTab: 'bootcamp',
  },
  {
    id: 'simulacro',
    label: 'Simulacro 3h',
    mobileLabel: 'Simulacro',
    path: '/react/simulacro',
    defaultTab: 'simulacro',
  },
  {
    id: 'library',
    label: 'Biblioteca y Progreso',
    mobileLabel: 'Biblioteca',
    path: '/react/practica',
    defaultTab: 'challenges',
  },
] as const;

export const LIBRARY_PRACTICE_ITEMS: ReadonlyArray<{
  id: string;
  tab: LabTabId | 'selfcheck';
  slug: string;
  group: 'Práctica y Retos' | 'Progreso y Sistema';
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'challenges',
    tab: 'challenges',
    slug: 'retos',
    group: 'Práctica y Retos',
    label: 'Retos (30)',
    shortDesc: 'Catálogo completo de ingeniería React/TS',
  },
  {
    id: 'workspace',
    tab: 'lab',
    slug: 'ide',
    group: 'Práctica y Retos',
    label: 'IDE Sandbox',
    shortDesc: 'Editor libre con tests y auditor AST',
  },
  {
    id: 'curriculum',
    tab: 'learn',
    slug: 'curriculum',
    group: 'Práctica y Retos',
    label: 'Playbooks y Flashcards',
    shortDesc: 'Guías, flashcards SM-2 y árboles de decisión',
  },
  {
    id: 'drills',
    tab: 'drills',
    slug: 'drills',
    group: 'Práctica y Retos',
    label: 'Práctica Corta',
    shortDesc: '370 ejercicios enfocados',
  },
  {
    id: 'exams',
    tab: 'quiz',
    slug: 'quiz',
    group: 'Práctica y Retos',
    label: 'Quiz Adaptativo',
    shortDesc: 'Diagnóstico y repaso de fallos',
  },
  {
    id: 'interviews',
    tab: 'interviewer',
    slug: 'interviewer',
    group: 'Práctica y Retos',
    label: 'Mock Interviews',
    shortDesc: '8 tracks técnicos cronometrados',
  },
  {
    id: 'state-lab',
    tab: 'state-lab',
    slug: 'state-lab',
    group: 'Práctica y Retos',
    label: 'State Lab',
    shortDesc: '15 rutas y 10 escenarios de estado',
  },
  {
    id: 'architecture-lab',
    tab: 'architecture-lab',
    slug: 'architecture-lab',
    group: 'Práctica y Retos',
    label: 'Arquitectura',
    shortDesc: '18 módulos y 10 diseños con ADR',
  },
  {
    id: 'overview',
    tab: 'analytics',
    slug: 'progreso',
    group: 'Progreso y Sistema',
    label: 'Competencias',
    shortDesc: 'Matriz, notas y áreas de mejora',
  },
  {
    id: 'history',
    tab: 'history',
    slug: 'historial',
    group: 'Progreso y Sistema',
    label: 'Historial',
    shortDesc: 'Sesiones, simulacros e intentos',
  },
  {
    id: 'settings',
    tab: 'settings',
    slug: 'ajustes',
    group: 'Progreso y Sistema',
    label: 'Ajustes y Sync',
    shortDesc: 'Meta diaria, tema y nube',
  },
  {
    id: 'selfcheck',
    tab: 'selfcheck',
    slug: 'selfcheck',
    group: 'Progreso y Sistema',
    label: 'Diagnóstico',
    shortDesc: 'Auto-verificación del motor (SC-01..10)',
  },
];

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

const PRACTICA_SLUG_TO_TAB: Readonly<Record<string, LabTabId>> = {
  retos: 'challenges',
  challenges: 'challenges',
  ide: 'lab',
  lab: 'lab',
  workspace: 'lab',
  curriculum: 'learn',
  learn: 'learn',
  drills: 'drills',
  quiz: 'quiz',
  interviewer: 'interviewer',
  'state-lab': 'state-lab',
  'architecture-lab': 'architecture-lab',
};

const PROGRESO_SLUG_TO_TAB: Readonly<Record<string, LabTabId>> = {
  competencias: 'analytics',
  analytics: 'analytics',
  historial: 'history',
  history: 'history',
  ajustes: 'settings',
  settings: 'settings',
};

const TAB_TO_PRACTICA_SLUG: Readonly<Partial<Record<LabTabId, string>>> = {
  challenges: 'retos',
  lab: 'ide',
  learn: 'curriculum',
  drills: 'drills',
  quiz: 'quiz',
  interviewer: 'interviewer',
  'state-lab': 'state-lab',
  'architecture-lab': 'architecture-lab',
};

export function resolveTopAcademyPage(
  tab: LabTabId,
  subRoute: 'lab' | 'selfcheck' = 'lab'
): TopAcademyPageId {
  if (subRoute === 'selfcheck') return 'library';
  if (tab === 'dashboard') return 'home';
  if (tab === 'bootcamp') return 'bootcamp';
  if (tab === 'simulacro') return 'simulacro';
  return 'library';
}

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

function clampBootcampDay(raw?: string | null): (1 | 2 | 3 | 4 | 5 | 6) | undefined {
  if (!raw) return undefined;
  const n = Number.parseInt(raw.replace(/^dia-?/i, ''), 10);
  if (n >= 1 && n <= 6) return n as 1 | 2 | 3 | 4 | 5 | 6;
  return undefined;
}

function clampBootcampStage(raw?: string | null): BootcampStageSlug | undefined {
  if (raw === 'theory' || raw === 'practice' || raw === 'exam' || raw === 'review') {
    return raw;
  }
  return undefined;
}

export function parseReactLabPath(
  pathname: string,
  search = '',
  fallbackChallengeId?: string
): ReactLabParsedRoute {
  const segments = String(pathname || '/react')
    .split('/')
    .map((s) => decodeURIComponent(s).trim().toLowerCase())
    .filter(Boolean);

  const seg1 = segments[0] === 'react' ? segments[1] || '' : '';
  const seg2 = segments[0] === 'react' ? segments[2] || '' : '';
  const seg3 = segments[0] === 'react' ? segments[3] || '' : '';
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);

  if (seg1 === 'selfcheck' || params.get('selfcheck') === '1') {
    return {
      topPage: 'library',
      tab: 'lab',
      subRoute: 'selfcheck',
      bootcampMode: 'overview',
    };
  }

  if (seg1 === 'bootcamp') {
    if (seg2 === 'informe') {
      return {
        topPage: 'bootcamp',
        tab: 'bootcamp',
        subRoute: 'lab',
        bootcampMode: 'report',
      };
    }
    if (seg2 === 'dia' && seg3) {
      const parsedDay = clampBootcampDay(seg3) || 1;
      const stage = clampBootcampStage(params.get('stage'));
      return {
        topPage: 'bootcamp',
        tab: 'bootcamp',
        subRoute: 'lab',
        bootcampMode: 'session',
        bootcampDay: parsedDay,
        bootcampStage: stage,
      };
    }
    const directDay = clampBootcampDay(seg2);
    if (directDay) {
      return {
        topPage: 'bootcamp',
        tab: 'bootcamp',
        subRoute: 'lab',
        bootcampMode: 'session',
        bootcampDay: directDay,
        bootcampStage: clampBootcampStage(params.get('stage')),
      };
    }
    return {
      topPage: 'bootcamp',
      tab: 'bootcamp',
      subRoute: 'lab',
      bootcampMode: 'overview',
    };
  }

  if (seg1 === 'simulacro') {
    return {
      topPage: 'simulacro',
      tab: 'simulacro',
      subRoute: 'lab',
      bootcampMode: 'overview',
    };
  }

  if (seg1 === 'practica') {
    const mappedTab = (seg2 && PRACTICA_SLUG_TO_TAB[seg2]) || 'challenges';
    const challengeId = params.get('challenge')?.trim() || fallbackChallengeId;
    return {
      topPage: 'library',
      tab: challengeId && !seg2 ? 'lab' : mappedTab,
      subRoute: 'lab',
      bootcampMode: 'overview',
      challengeId,
    };
  }

  if (seg1 === 'progreso') {
    const mappedTab = (seg2 && PROGRESO_SLUG_TO_TAB[seg2]) || 'analytics';
    return {
      topPage: 'library',
      tab: mappedTab,
      subRoute: 'lab',
      bootcampMode: 'overview',
    };
  }

  if (seg1 === 'reto' && seg2) {
    return {
      topPage: 'library',
      tab: 'lab',
      subRoute: 'lab',
      bootcampMode: 'overview',
      challengeId: segments[2] || fallbackChallengeId,
    };
  }

  const legacyTab = resolveInitialTabFromSearch(search, fallbackChallengeId);
  return {
    topPage: resolveTopAcademyPage(legacyTab, 'lab'),
    tab: legacyTab,
    subRoute: 'lab',
    bootcampMode: 'overview',
    challengeId: params.get('challenge')?.trim() || fallbackChallengeId,
  };
}

export function buildReactLabUrl(opts: {
  tab: LabTabId;
  subRoute?: 'lab' | 'selfcheck';
  bootcampMode?: BootcampRouteMode;
  bootcampDay?: number;
  bootcampStage?: BootcampStageSlug;
  challengeId?: string;
}): string {
  if (opts.subRoute === 'selfcheck') {
    return '/react/selfcheck';
  }
  switch (opts.tab) {
    case 'dashboard':
      return '/react';
    case 'bootcamp': {
      if (opts.bootcampMode === 'report') {
        return '/react/bootcamp/informe';
      }
      if (opts.bootcampMode === 'session' && opts.bootcampDay) {
        const dayPath = `/react/bootcamp/dia/${opts.bootcampDay}`;
        return opts.bootcampStage ? `${dayPath}?stage=${opts.bootcampStage}` : dayPath;
      }
      return '/react/bootcamp';
    }
    case 'simulacro':
      return '/react/simulacro';
    case 'analytics':
      return '/react/progreso';
    case 'history':
      return '/react/progreso/historial';
    case 'settings':
    case 'progress':
      return '/react/progreso/ajustes';
    case 'lab':
      if (opts.challengeId) {
        return `/react/practica/ide?challenge=${encodeURIComponent(opts.challengeId)}`;
      }
      return '/react/practica/ide';
    default: {
      const slug = TAB_TO_PRACTICA_SLUG[opts.tab];
      return slug ? `/react/practica/${slug}` : '/react/practica/retos';
    }
  }
}

const SESSION_TITLE_PREFIX_RE = /^Sesión \d+\s*·\s*/i;

export function stripBootcampSessionPrefix(title: string): string {
  return title.replace(SESSION_TITLE_PREFIX_RE, '');
}
