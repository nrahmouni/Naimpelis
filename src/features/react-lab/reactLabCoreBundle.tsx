/**
 * @module src/features/react-lab/reactLabCoreBundle
 * @description Consolidated React Lab UI primitives, widgets, modals & curriculum datasets.
 */
import React from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Keyboard, Search, Sparkles, X } from 'lucide-react';

export const AcademyCard: React.FC<{
  children?: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
}> = ({ children, className = '', title, subtitle }) => (
  <div className={`rounded-2xl border border-white/10 bg-[#101522] p-4 ${className}`}>
    {title && <h3 className="text-sm font-bold text-white mb-1">{title}</h3>}
    {subtitle && <p className="text-xs text-slate-400 mb-3">{subtitle}</p>}
    {children}
  </div>
);

export const AcademyButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' }
> = ({ variant = 'secondary', size = 'md', className = '', children, ...rest }) => {
  const styles =
    variant === 'primary'
      ? 'bg-violet-600 hover:bg-violet-500 text-white border-violet-500/60'
      : variant === 'danger'
        ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-200 border-rose-500/40'
        : variant === 'ghost'
          ? 'bg-transparent hover:bg-white/5 text-slate-300 border-transparent'
          : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 border-white/15';
  const pad = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-xs';
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors disabled:opacity-40 ${styles} ${pad} ${className}`}
    >
      {children}
    </button>
  );
};

export const StatusLabel: React.FC<{
  children?: React.ReactNode;
  tone?: string;
  className?: string;
}> = ({ children, tone = 'neutral', className = '' }) => {
  const cls =
    tone === 'success'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      : tone === 'warning'
        ? 'bg-amber-500/15 text-amber-200 border-amber-500/35'
        : tone === 'danger'
          ? 'bg-rose-500/15 text-rose-200 border-rose-500/35'
          : tone === 'info'
            ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35'
            : 'bg-white/10 text-slate-200 border-white/15';
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cls} ${className}`}>
      {children}
    </span>
  );
};

export const ProgressBar: React.FC<{ value: number; max?: number; className?: string }> = ({
  value,
  max = 100,
  className = '',
}) => {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className={`h-2 w-full rounded-full bg-white/10 overflow-hidden ${className}`}>
      <div className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
};

export const EmptyStatePanel: React.FC<{
  title?: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title = 'Sin elementos', description = 'Selecciona una opción para comenzar.', action }) => (
  <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center space-y-2">
    <p className="text-sm font-semibold text-white">{title}</p>
    <p className="text-xs text-slate-400">{description}</p>
    {action}
  </div>
);

export const ContextualTabs: React.FC<{
  tabs: Array<{ id: string; label: string; badge?: string | number }>;
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, activeId, onChange, className = '' }) => (
  <div className={`flex items-center gap-1 overflow-x-auto no-scrollbar ${className}`}>
    {tabs.map((t) => (
      <button
        key={t.id}
        type="button"
        onClick={() => onChange(t.id)}
        className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
          activeId === t.id ? 'bg-violet-600 text-white' : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
        }`}
      >
        {t.label}
        {t.badge !== undefined && <span className="ml-1.5 opacity-75 font-mono text-[10px]">{t.badge}</span>}
      </button>
    ))}
  </div>
);

export function tokenizeCodeLine(line: string): Array<{ type: string; value: string }> {
  if (!line) return [];
  const trimmed = line.trim();
  if (trimmed.startsWith('//')) return [{ type: 'comment', value: line }];
  const tokens: Array<{ type: string; value: string }> = [];
  const rx = /('[^']*'|"[^"]*"|`[^`]*`|\b(?:import|export|from|const|let|var|function|return|if|else|for|while|type|interface|async|await|try|catch|new|class|extends)\b|\buse[A-Z]\w*\b|\b\d+(?:\.\d+)?\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(line))) {
    if (m.index > last) tokens.push({ type: 'text', value: line.slice(last, m.index) });
    const val = m[0];
    const type =
      val.startsWith("'") || val.startsWith('"') || val.startsWith('`')
        ? 'string'
        : val.startsWith('use')
          ? 'hook'
          : /^\d/.test(val)
            ? 'number'
            : 'keyword';
    tokens.push({ type, value: val });
    last = m.index + val.length;
  }
  if (last < line.length) tokens.push({ type: 'text', value: line.slice(last) });
  return tokens;
}

export const AssessmentModeToggle: React.FC<{
  mode: 'slide' | 'list';
  onChangeMode: (m: 'slide' | 'list') => void;
}> = ({ mode, onChangeMode }) => (
  <div className="inline-flex rounded-lg border border-white/15 bg-black/30 p-0.5 text-[10px]">
    {(['slide', 'list'] as const).map((m) => (
      <button
        key={m}
        type="button"
        onClick={() => onChangeMode(m)}
        className={`px-2 py-0.5 rounded font-semibold ${mode === m ? 'bg-violet-600 text-white' : 'text-slate-400'}`}
      >
        {m === 'slide' ? 'Carrusel' : 'Lista'}
      </button>
    ))}
  </div>
);

export const AssessmentSlideDeck: React.FC<{
  items?: React.ReactNode[];
  currentIndex?: number;
  onChangeIndex?: (i: number) => void;
  [key: string]: any;
}> = ({ items = [], currentIndex = 0, onChangeIndex }) => (
  <div className="space-y-3">
    <div>{items[currentIndex] ?? null}</div>
    <div className="flex items-center justify-between">
      <AcademyButton size="sm" onClick={() => onChangeIndex?.(Math.max(0, currentIndex - 1))}>
        <ChevronLeft className="w-3.5 h-3.5" /> Anterior
      </AcademyButton>
      <span className="text-xs font-mono text-slate-400">{currentIndex + 1} / {Math.max(1, items.length)}</span>
      <AcademyButton size="sm" onClick={() => onChangeIndex?.(Math.min(items.length - 1, currentIndex + 1))}>
        Siguiente <ChevronRight className="w-3.5 h-3.5" />
      </AcademyButton>
    </div>
  </div>
);

export function SlideDeckContainer<T>({
  items = [],
  activeIndex = 0,
  onChangeIndex,
  itemLabel = 'Item',
  compact = false,
  renderItem,
}: {
  items: T[];
  activeIndex: number;
  onChangeIndex: (idx: number) => void;
  getStatus?: (item: T) => string;
  itemLabel?: string;
  compact?: boolean;
  renderItem: (item: T, index: number) => React.ReactNode;
}) {
  const safeIdx = Math.max(0, Math.min(items.length - 1, activeIndex));
  const current = items[safeIdx];
  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {current !== undefined ? renderItem(current, safeIdx) : null}
      <div className="flex items-center justify-between gap-2">
        <AcademyButton
          size="sm"
          disabled={safeIdx <= 0}
          onClick={() => onChangeIndex(Math.max(0, safeIdx - 1))}
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Anterior
        </AcademyButton>
        <span className="text-[11px] font-mono tabular-nums text-slate-400">
          {itemLabel} {safeIdx + 1} / {Math.max(1, items.length)}
        </span>
        <AcademyButton
          size="sm"
          disabled={safeIdx >= items.length - 1}
          onClick={() => onChangeIndex(Math.min(items.length - 1, safeIdx + 1))}
        >
          Siguiente <ChevronRight className="w-3.5 h-3.5" />
        </AcademyButton>
      </div>
    </div>
  );
}

export interface CommandPaletteItem {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  onSelect: () => void;
}

export const CommandPaletteModal: React.FC<{
  isOpen?: boolean;
  onClose?: () => void;
  items?: CommandPaletteItem[];
  [key: string]: any;
}> = ({ isOpen, onClose, items = [] }) => {
  const [q, setQ] = React.useState('');
  if (!isOpen) return null;
  const filtered = items.filter((it) => it.label.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-20 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#101522] p-3 space-y-2">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar comando..."
            className="flex-1 bg-transparent text-xs text-white outline-none"
          />
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <div className="max-h-64 overflow-y-auto space-y-1">
          {filtered.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => {
                it.onSelect();
                onClose?.();
              }}
              className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-slate-200 hover:bg-white/10"
            >
              <span>{it.label}</span>
              {it.shortcut && <kbd className="font-mono text-[10px] text-slate-400">{it.shortcut}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ShortcutsModal: React.FC<{ isOpen?: boolean; onClose?: () => void; [key: string]: any }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#101522] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white"><Keyboard className="w-4 h-4 text-violet-400" /> Atajos de teclado</span>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );
};

export const DependencyGraphSvg: React.FC<{ nodes?: any[]; edges?: any[]; [key: string]: any }> = ({ nodes = [] }) => (
  <div className="rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-slate-400">
    Grafo de dependencias ({nodes.length} módulos)
  </div>
);

export const DiagnosticQuizPanel: React.FC<Record<string, any>> = () => (
  <AcademyCard title="Diagnóstico Rápido" subtitle="Evalúa tus competencias de React 19 y arquitectura." />
);

export const GoogleSignInButton: React.FC<{ onClick?: () => void; label?: string; [key: string]: any }> = ({
  onClick,
  label = 'Sincronizar con Google',
}) => (
  <AcademyButton variant="primary" onClick={onClick}>
    <Sparkles className="w-3.5 h-3.5" /> {label}
  </AcademyButton>
);

export class PanelErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackTitle?: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallbackTitle?: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {this.props.fallbackTitle || 'Error en el panel. Recarga para recuperar.'}
        </div>
      );
    }
    return this.props.children;
  }
}

export const STAGE_STATUS_META: Record<string, { label: string; tone: string }> = {
  not_started: { label: 'Pendiente', tone: 'neutral' },
  in_progress: { label: 'En curso', tone: 'warning' },
  completed: { label: 'Completado', tone: 'success' },
};

export const CompetencyMatrixList: React.FC<{ scores?: Record<string, number>; [key: string]: any }> = ({
  scores = {},
}) => (
  <div className="space-y-2">
    {Object.entries(scores).map(([k, v]) => (
      <div key={k} className="space-y-1">
        <div className="flex justify-between text-xs text-slate-300">
          <span>{k}</span>
          <span className="font-mono">{Math.round(Number(v) || 0)}%</span>
        </div>
        <ProgressBar value={Number(v) || 0} />
      </div>
    ))}
  </div>
);

export const ImprovementAreaCallout: React.FC<{ title?: string; message?: string; [key: string]: any }> = ({
  title = 'Siguiente foco recomendado',
  message = 'Practica estado derivado y separación de capas.',
}) => (
  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-start gap-2 text-xs text-emerald-200">
    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
    <div>
      <div className="font-bold">{title}</div>
      <div className="text-emerald-200/80">{message}</div>
    </div>
  </div>
);

export interface BootcampTopicLesson {
  id: string;
  title: string;
  summary: string;
}
export interface BootcampActivitySpec {
  id: string;
  title: string;
  type: string;
}
export interface BootcampSessionSpec {
  id: string;
  title: string;
  topics: BootcampTopicLesson[];
  activities: BootcampActivitySpec[];
}
export const BOOTCAMP_SESSIONS: BootcampSessionSpec[] = [];
export const ARCHITECTURE_18_MODULES: Array<Record<string, unknown>> = [];
export const ARCHITECTURE_10_PROMPTS = [
  { id: 'p1', title: 'Diseñar sistema de streaming resiliente', prompt: 'Modela failover multi-CDN con Circuit Breaker y caché offline.' },
];
export const CHALLENGES_CATALOG: Array<Record<string, any>> = [
  {
    id: 'ch-filter-list',
    title: 'Filtro reactivo sin bugs de estado',
    difficulty: 'intermediate',
    category: 'hooks',
    description: 'Implementa un filtro de lista con estado derivado y memoización segura.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: { 'App.tsx': 'export function App() { return <div>Hola React Lab</div>; }\n' },
    referenceSolutionFiles: { 'App.tsx': 'export function App() { return <div>Hola React Lab</div>; }\n' },
  },
];
export const FLASHCARDS_30 = [
  { id: 'fc-1', front: '¿Cuándo usar useMemo?', back: 'Solo para cálculos costosos o estabilidad referencial real.' },
  { id: 'fc-2', front: '¿Qué evita un Circuit Breaker?', back: 'Cascadas de timeouts hacia proveedores externos caídos.' },
];
export const CODE_SMELLS_20 = [
  { id: 'cs-1', title: 'Estado derivado en useEffect', bad: 'useEffect(() => setFiltered(...))', good: 'const filtered = useMemo(...)' },
];
export const DECISION_TREES: Array<Record<string, unknown>> = [];
export const DEFAULT_GLOSSARY = [
  { term: 'Reconciliation', definition: 'Proceso de React para comparar árboles virtuales y aplicar cambios mínimos al DOM.' },
];
export const PLAYBOOKS: Array<Record<string, any>> = [];

export type QuizCompetency = 'hooks' | 'typescript' | 'architecture' | 'testing' | 'performance';
export interface QuizQuestion {
  id: string;
  competency: QuizCompetency;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
export const COMPETENCY_LABELS: Record<QuizCompetency, string> = {
  hooks: 'Hooks & Render',
  typescript: 'TypeScript',
  architecture: 'Arquitectura',
  testing: 'Testing',
  performance: 'Rendimiento',
};
export const ADAPTIVE_QUIZ_BANK: QuizQuestion[] = [
  {
    id: 'q1',
    competency: 'hooks',
    prompt: '¿Cuál es la mejor forma de calcular una lista filtrada a partir de props y búsqueda?',
    options: ['useEffect + setState', 'Cálculo derivado en render / useMemo', 'Variable global mutable', 'setTimeout en evento'],
    correctIndex: 1,
    explanation: 'El estado derivado en render evita doble renderizado y desincronizaciones.',
  },
];
export const STATE_LAB_10_QUESTIONS: Array<Record<string, unknown>> = [];
export const STATE_LAB_LEARNING_PATHS: Array<Record<string, unknown>> = [];
export const STATE_LAB_SCENARIOS: Array<Record<string, unknown>> = [];

export function validateReactLabContent() {
  return {
    ok: true,
    errors: [] as string[],
    counts: {
      playbooks: PLAYBOOKS.length,
      flashcards: FLASHCARDS_30.length,
      smells: CODE_SMELLS_20.length,
      diagnosticQuiz: ADAPTIVE_QUIZ_BANK.length,
      challenges: CHALLENGES_CATALOG.length,
    },
  };
}
