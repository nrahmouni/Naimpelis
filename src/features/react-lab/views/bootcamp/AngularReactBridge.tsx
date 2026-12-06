import React, { memo, useEffect, useMemo, useState } from 'react';
import { AcademyButton, AcademyCard, StatusLabel } from '../../components/ui';
import { CodeViewer } from '../../components/CodeViewer';
import type { DayCurriculumBridge } from '../../data/angularBridgeCurriculum';

export interface AngularTranslationAnalysis {
  matchedPatterns: Array<{
    angularPattern: string;
    reactEquivalent: string;
    reason: string;
  }>;
  steps: string[];
  suggestedReactSnippet: string;
}

const ANGULAR_TRANSLATION_RULES: Array<{
  test: (src: string) => boolean;
  angularPattern: string;
  reactEquivalent: string;
  reason: string;
  step: string;
  snippetLine: string;
}> = [
  {
    test: (s) => /\bsignal\s*(<[^>]+>)?\s*\(/.test(s),
    angularPattern: 'signal(initialValue)',
    reactEquivalent: 'const [value, setValue] = useState(initialValue)',
    reason: 'useState desencadena un nuevo render con una referencia inmutable en cada setter.',
    step: 'Convierte cada `signal()` en `useState(...)` y reemplaza `.update(fn)` por `setValue(prev => fn(prev))`.',
    snippetLine: 'const [state, setState] = useState(initialValue);',
  },
  {
    test: (s) => /\bcomputed\s*\(/.test(s),
    angularPattern: 'computed(() => ...)',
    reactEquivalent: 'const derived = ... (o useMemo si es costoso)',
    reason: 'En React, cualquier constante calculada durante el render se recalcula automáticamente al cambiar las props/estado.',
    step: 'Sustituye `computed()` por cálculo directo en el cuerpo del componente o `useMemo(() => ..., [deps])`.',
    snippetLine: 'const derived = useMemo(() => computeFrom(state), [state]);',
  },
  {
    test: (s) => /\beffect\s*\(/.test(s),
    angularPattern: 'effect((onCleanup) => ...)',
    reactEquivalent: 'useEffect(() => { ... return () => cleanup(); }, [deps])',
    reason: 'useEffect declara dependencias explícitas en el array final y limpia suscripciones con su función de retorno.',
    step: 'Migra `effect()` a `useEffect` listando todas las dependencias leídas y devolviendo la función de limpieza.',
    snippetLine: 'useEffect(() => {\n  const timer = setTimeout(() => {}, 250);\n  return () => clearTimeout(timer);\n}, [state]);',
  },
  {
    test: (s) => /@if\b|\*ngIf\b/.test(s),
    angularPattern: '@if / *ngIf',
    reactEquivalent: '{condition ? <A /> : <B />} o {condition && <A />}',
    reason: 'JSX es JavaScript puro: no requiere directivas estructurales.',
    step: 'Reemplaza `@if (...) { ... }` por ternarios JS o cortocircuito booleano dentro del JSX.',
    snippetLine: '{isReady ? <Content data={derived} /> : <span>Cargando...</span>}',
  },
  {
    test: (s) => /@for\b|\*ngFor\b|track\b/.test(s),
    angularPattern: '@for (...; track item.id)',
    reactEquivalent: '{items.map(item => <Row key={item.id} item={item} />)}',
    reason: 'La prop `key` estable cumple el rol exacto de `trackBy` en el reconciliador Fiber.',
    step: 'Itera con `.map(...)` y asigna `key={item.id}` único (evita usar el índice si la lista muta).',
    snippetLine: '{items.map(item => <li key={item.id}>{item.name}</li>)}',
  },
  {
    test: (s) => /\[\(ngModel\)\]|FormControl|FormGroup/.test(s),
    angularPattern: '[(ngModel)] / ReactiveForms',
    reactEquivalent: 'value={val} + onChange={e => setVal(e.target.value)}',
    reason: 'React aplica flujo unidireccional controlado: el DOM refleja siempre el estado React.',
    step: 'Conecta `value={field}` y `onChange={(e) => setField(e.target.value)}` como única fuente de verdad.',
    snippetLine: '<input value={query} onChange={(e) => setQuery(e.target.value)} />',
  },
  {
    test: (s) => /@Input|@Output|EventEmitter|\binput\s*\(|\boutput\s*\(/.test(s),
    angularPattern: '@Input() / @Output() EventEmitter',
    reactEquivalent: 'Props de lectura + callbacks (onAction)',
    reason: 'En React, datos y eventos bajan como props tipadas en la misma interfaz TypeScript.',
    step: 'Unifica `@Input()` y `@Output()` como propiedades y callbacks en la interfaz `Props`.',
    snippetLine: 'interface Props { value: string; onChangeValue: (next: string) => void; }',
  },
  {
    test: (s) => /@Injectable|inject\s*\(|BehaviorSubject/.test(s),
    angularPattern: '@Injectable() / inject() / BehaviorSubject',
    reactEquivalent: 'Custom Hook + Context o Store externo (useSyncExternalStore / useReducer)',
    reason: 'React no usa inyector jerárquico DI: comparte lógica con Custom Hooks y estado global con Context o Zustand.',
    step: 'Extrae la lógica del servicio a un Custom Hook (`useFeature`) o `createContext` / `useReducer`.',
    snippetLine: 'const ctx = useContext(FeatureContext);',
  },
  {
    test: (s) => /OnPush|ChangeDetectionStrategy/.test(s),
    angularPattern: 'ChangeDetectionStrategy.OnPush',
    reactEquivalent: 'React.memo(Component) + useCallback(fn, [])',
    reason: 'React.memo omite re-renders si las props conservan identidad referencial (`Object.is`).',
    step: 'Envuelve el componente hijo en `React.memo` y estabiliza sus callbacks con `useCallback`.',
    snippetLine: 'const handleItem = useCallback((id: string) => setSelected(id), []);',
  },
  {
    test: (s) => /switchMap|takeUntil|debounceTime/.test(s),
    angularPattern: 'RxJS switchMap / debounceTime / takeUntil',
    reactEquivalent: 'useEffect + setTimeout + AbortController en cleanup',
    reason: 'AbortController cancela la petición en vuelo anterior al disparar el cleanup del efecto.',
    step: 'Sustituye `switchMap` por `const controller = new AbortController()` y retorna `() => controller.abort()`.',
    snippetLine: 'const controller = new AbortController();\nfetch(url, { signal: controller.signal });\nreturn () => controller.abort();',
  },
];

export function translateAngularSnippetToReact(snippet: string): AngularTranslationAnalysis {
  const source = snippet.trim();
  const matched = ANGULAR_TRANSLATION_RULES.filter((rule) => rule.test(source));

  if (matched.length === 0) {
    return {
      matchedPatterns: [
        {
          angularPattern: 'Componente / Servicio TypeScript general',
          reactEquivalent: 'Función pura JSX + React Hooks (useState / useMemo / useEffect)',
          reason: 'Todo componente Angular basado en clase y plantilla se traduce a una función que retorna JSX y gestiona estado mediante Hooks inmutables.',
        },
      ],
      steps: [
        '1. Declara tus propiedades reactivas con `useState` o `useReducer`.',
        '2. Deriva cálculos síncronamente en el cuerpo de la función (`const` / `useMemo`).',
        '3. Retorna JSX puro sustituyendo directivas de plantilla por expresiones JS (`.map`, ternarios).',
      ],
      suggestedReactSnippet: `export const TranslatedComponent: React.FC = () => {\n  const [value, setValue] = useState('');\n  return (\n    <div>\n      <input value={value} onChange={(e) => setValue(e.target.value)} />\n      <span>{value}</span>\n    </div>\n  );\n};`,
    };
  }

  return {
    matchedPatterns: matched.map(({ angularPattern, reactEquivalent, reason }) => ({
      angularPattern,
      reactEquivalent,
      reason,
    })),
    steps: matched.map((r, i) => `${i + 1}. ${r.step}`),
    suggestedReactSnippet: [
      `import React, { useState, useMemo, useEffect, useCallback } from 'react';`,
      '',
      'export const MigratedFromAngular: React.FC = () => {',
      ...matched.map((r) =>
        r.snippetLine
          .split('\n')
          .map((l) => `  ${l}`)
          .join('\n')
      ),
      '  return <div className="p-3">{/* JSX declarado según props y estado */}</div>;',
      '};',
    ].join('\n'),
  };
}

interface AngularSafetyNetModalProps {
  open: boolean;
  onClose: () => void;
  dayBridge: DayCurriculumBridge;
  preferredKey?: string;
}

export const AngularSafetyNetModal: React.FC<AngularSafetyNetModalProps> = memo(
  ({ open, onClose, dayBridge, preferredKey }) => {
    const netEntries = useMemo(() => Object.entries(dayBridge.safetyNets), [dayBridge.safetyNets]);
    const [activeSafetyNetKey, setActiveSafetyNetKey] = useState<string>(
      preferredKey && dayBridge.safetyNets[preferredKey]
        ? preferredKey
        : netEntries[0]?.[0] || ''
    );
    const [customAngularInput, setCustomAngularInput] = useState<string>('');
    const [analysisResult, setAnalysisResult] = useState<AngularTranslationAnalysis | null>(null);

    useEffect(() => {
      if (preferredKey && dayBridge.safetyNets[preferredKey]) {
        setActiveSafetyNetKey(preferredKey);
      } else if (!dayBridge.safetyNets[activeSafetyNetKey]) {
        setActiveSafetyNetKey(netEntries[0]?.[0] || '');
      }
    }, [activeSafetyNetKey, dayBridge.day, dayBridge.safetyNets, netEntries, preferredKey]);

    const activeSafetyNet =
      dayBridge.safetyNets[activeSafetyNetKey] || netEntries[0]?.[1];

    useEffect(() => {
      if (activeSafetyNet && !customAngularInput.trim()) {
        setCustomAngularInput(activeSafetyNet.angularSolution);
        setAnalysisResult(null);
      }
    }, [activeSafetyNet, customAngularInput]);

    if (!open) return null;

    const handleSelectKey = (key: string) => {
      setActiveSafetyNetKey(key);
      const picked = dayBridge.safetyNets[key];
      if (picked) {
        setCustomAngularInput(picked.angularSolution);
        setAnalysisResult(null);
      }
    };

    const handleAnalyzeCustomAngular = () => {
      const target = customAngularInput.trim() || activeSafetyNet?.angularSolution || '';
      setAnalysisResult(translateAngularSnippetToReact(target));
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fadeIn">
        <div
          className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border p-5 md:p-6 space-y-5 shadow-2xl"
          style={{
            backgroundColor: 'var(--rl-bg-surface)',
            borderColor: 'var(--rl-border-strong)',
          }}
          role="dialog"
          aria-label="Red de Seguridad Angular a React"
        >
          <div className="rl-border-b flex items-start justify-between gap-3 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--rl-warning-text)' }}>
                <span>🛡️</span>
                <span>Red de Seguridad: Piensa en Angular, Resuelve en React</span>
              </div>
              <h3 className="text-base font-bold rl-text-primary mt-0.5">
                Traductor Interactivo Angular ➔ React 19 (Día {dayBridge.day})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Red de Seguridad"
              className="rl-btn-ghost rounded-lg px-2 py-1 text-sm"
            >
              ✕
            </button>
          </div>

          {/* Selector de retos del día */}
          {netEntries.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold rl-text-secondary">
                Patrón del reto:
              </span>
              {netEntries.map(([key], idx) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectKey(key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeSafetyNetKey === key ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  Nivel {idx + 1} ({key})
                </button>
              ))}
            </div>
          )}

          {/* Interactive Analyzer: student writes Angular & gets guided React translation */}
          <div className="rl-surface-elevated rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold rl-text-primary">
                Plantea o edita tu solución en Angular (Signals / TypeScript):
              </span>
              <AcademyButton variant="primary" size="sm" onClick={handleAnalyzeCustomAngular}>
                Analizar y traducir a React 19 →
              </AcademyButton>
            </div>
            <textarea
              aria-label="Tu solución en Angular"
              value={customAngularInput}
              onChange={(e) => setCustomAngularInput(e.target.value)}
              rows={5}
              placeholder="Ej: items = signal([]); total = computed(() => ...); @for (x of items(); track x.id)"
              className="rl-input w-full rounded-xl p-3 font-mono text-xs focus:outline-none"
            />
          </div>

          {analysisResult && (
            <div className="rl-tone-accent rounded-xl border p-4 space-y-3">
              <div className="text-xs font-bold">
                Diagnóstico de Traducción GUIADA ({analysisResult.matchedPatterns.length} patrón(es) Angular detectados)
              </div>
              <div className="space-y-2">
                {analysisResult.matchedPatterns.map((p, idx) => (
                  <div key={idx} className="rl-card rounded-lg p-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="font-semibold" style={{ color: 'var(--rl-danger-text)' }}>
                        {p.angularPattern}
                      </span>
                      <span className="rl-text-muted">➔</span>
                      <span className="font-semibold" style={{ color: 'var(--rl-success-text)' }}>
                        {p.reactEquivalent}
                      </span>
                    </div>
                    <div className="rl-text-secondary text-[11px]">{p.reason}</div>
                  </div>
                ))}
              </div>
              <CodeViewer
                code={analysisResult.suggestedReactSnippet}
                language="tsx"
                title="Esqueleto Traducido a React 19"
                badge="Auto-Traducción"
                maxHeight="max-h-[220px]"
              />
            </div>
          )}

          {activeSafetyNet ? (
            <div className="space-y-4">
              <div>
                <span className="text-xs font-semibold block mb-1" style={{ color: 'var(--rl-danger-text)' }}>
                  1. Referencia Angular (Signals / TS):
                </span>
                <CodeViewer
                  code={activeSafetyNet.angularSolution}
                  language="angular"
                  badge="Angular Solution"
                  maxHeight="max-h-[200px]"
                />
              </div>

              <div className="rl-surface-elevated p-4 rounded-xl space-y-2">
                <span className="text-xs font-semibold block" style={{ color: 'var(--rl-warning-text)' }}>
                  2. El Puente de Transpilación Mental:
                </span>
                <ol className="text-xs rl-text-secondary space-y-1.5 list-decimal list-inside">
                  {activeSafetyNet.mentalTranspilationSteps.map((step, sIdx) => {
                    const colonIdx = step.indexOf(':');
                    const prefix = colonIdx >= 0 ? step.slice(0, colonIdx + 1) : '';
                    const rest = colonIdx >= 0 ? step.slice(colonIdx + 1) : step;
                    return (
                      <li key={sIdx} className="leading-relaxed">
                        {prefix && <strong className="rl-text-primary">{prefix}</strong>}
                        {rest}
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div>
                <span className="text-xs font-semibold block mb-1" style={{ color: 'var(--rl-success-text)' }}>
                  3. Equivalente Idiomático en React 19:
                </span>
                <CodeViewer
                  code={activeSafetyNet.reactIdiomaticSolution}
                  language="tsx"
                  badge="React Idiomatic"
                  maxHeight="max-h-[220px]"
                />
              </div>

              <div className="rl-border-t text-xs rl-text-secondary space-y-1 pt-3">
                <span className="font-semibold rl-text-primary">Por qué funciona:</span>
                <ul className="list-disc list-inside space-y-0.5">
                  {activeSafetyNet.keyDifferencesExplained.map((diff, dIdx) => (
                    <li key={dIdx}>{diff}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="text-xs rl-text-secondary py-6 text-center">
              Esta lección cubre conceptos transversales de arquitectura.
            </div>
          )}

          <div className="rl-border-t flex justify-end pt-3">
            <AcademyButton variant="primary" size="md" onClick={onClose}>
              Entendido, volver al código →
            </AcademyButton>
          </div>
        </div>
      </div>
    );
  }
);
AngularSafetyNetModal.displayName = 'AngularSafetyNetModal';

interface AngularReactBridgeProps {
  dayBridge: DayCurriculumBridge;
  className?: string;
}

export const AngularReactBridge: React.FC<AngularReactBridgeProps> = memo(
  ({ dayBridge, className = '' }) => {
    const [selectedTab, setSelectedTab] = useState<'concepts' | 'code' | 'pitfalls' | 'diagram'>('concepts');
    const [codeViewMode, setCodeViewMode] = useState<'sideBySide' | 'angular' | 'react'>('sideBySide');
    const [showSafetyNetModal, setShowSafetyNetModal] = useState<boolean>(false);

    return (
      <div className={`space-y-4 ${className}`} data-testid="angular-react-bridge">
        {/* Header Strip with Safety Net CTA */}
        <div className="rl-surface-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
          <div className="flex items-center gap-3">
            <span className="rl-tone-danger flex items-center justify-center w-8 h-8 rounded-lg font-bold text-sm border">
              NG
            </span>
            <span className="rl-text-muted text-xs">➔</span>
            <span className="rl-tone-accent flex items-center justify-center w-8 h-8 rounded-lg font-bold text-sm border">
              RE
            </span>
            <div>
              <div className="text-xs font-semibold rl-text-primary">
                Bloque 2 · El Puente Angular ➔ React (Decodificador Mental)
              </div>
              <div className="text-[11px] rl-text-secondary">
                Traductor conceptual para expertos en Angular migrando a React 19 · {dayBridge.blockTimes.bridge} min
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AcademyButton
              variant="secondary"
              size="sm"
              onClick={() => setShowSafetyNetModal(true)}
            >
              🛡️ ¿Te has atascado? Plantea tu solución en Angular
            </AcademyButton>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="rl-border-b flex gap-1.5 pb-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedTab('concepts')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              selectedTab === 'concepts' ? 'rl-pill-btn-active' : 'rl-pill-btn'
            }`}
          >
            Mapeo Conceptual ({dayBridge.conceptMappings.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('code')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              selectedTab === 'code' ? 'rl-pill-btn-active' : 'rl-pill-btn'
            }`}
          >
            Código Lado a Lado
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('diagram')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              selectedTab === 'diagram' ? 'rl-pill-btn-active' : 'rl-pill-btn'
            }`}
          >
            Diagrama Arquitectónico
          </button>
          <button
            type="button"
            onClick={() => setSelectedTab('pitfalls')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              selectedTab === 'pitfalls' ? 'rl-pill-btn-active' : 'rl-pill-btn'
            }`}
          >
            Trampas Habituales ({dayBridge.pitfalls.length})
          </button>
        </div>

        {/* Tab 1: Conceptual Mapping */}
        {selectedTab === 'concepts' && (
          <div className="grid grid-cols-1 gap-3">
            {dayBridge.conceptMappings.map((map, idx) => (
              <AcademyCard key={idx} className="p-4 space-y-3">
                <div className="rl-border-b grid grid-cols-1 md:grid-cols-2 gap-3 pb-3">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--rl-danger-text)' }}>
                      En Angular
                    </span>
                    <div className="rl-tone-danger font-mono text-xs font-semibold p-2.5 rounded-lg border">
                      {map.angularConcept}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--rl-accent-text)' }}>
                      En React 19
                    </span>
                    <div className="rl-tone-accent font-mono text-xs font-semibold p-2.5 rounded-lg border">
                      {map.reactConcept}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="font-semibold rl-text-primary">Cambio de mentalidad: </span>
                    <span className="rl-text-secondary">{map.mentalShift}</span>
                  </div>
                  <div className="rl-tone-warning flex items-start gap-2 p-2.5 rounded-lg border">
                    <span className="font-bold">⚠️ Trampa común:</span>
                    <span>{map.pitfall}</span>
                  </div>
                  <div className="text-[11px] font-medium" style={{ color: 'var(--rl-success-text)' }}>
                    💡 Regla de oro: {map.ruleOfThumb}
                  </div>
                </div>
              </AcademyCard>
            ))}
          </div>
        )}

        {/* Tab 2: Code Side-by-Side */}
        {selectedTab === 'code' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold rl-text-primary">
                {dayBridge.codeComparisons[0]?.title}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCodeViewMode('sideBySide')}
                  className={`px-2.5 py-1 text-[11px] rounded-md border ${
                    codeViewMode === 'sideBySide' ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  Comparativa Dividida
                </button>
                <button
                  type="button"
                  onClick={() => setCodeViewMode('angular')}
                  className={`px-2.5 py-1 text-[11px] rounded-md border ${
                    codeViewMode === 'angular' ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  Solo Angular
                </button>
                <button
                  type="button"
                  onClick={() => setCodeViewMode('react')}
                  className={`px-2.5 py-1 text-[11px] rounded-md border ${
                    codeViewMode === 'react' ? 'rl-pill-btn-active' : 'rl-pill-btn'
                  }`}
                >
                  Solo React 19
                </button>
              </div>
            </div>

            {dayBridge.codeComparisons.map((pair, idx) => (
              <div key={idx} className="space-y-3">
                {codeViewMode === 'sideBySide' ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <CodeViewer
                      code={pair.angularCode}
                      language="angular"
                      title="Angular 18+ (Signals / Standalone)"
                      badge="Angular"
                      maxHeight="max-h-[420px]"
                    />
                    <CodeViewer
                      code={pair.reactCode}
                      language="tsx"
                      title="React 19 (Idiomático)"
                      badge="React"
                      maxHeight="max-h-[420px]"
                    />
                  </div>
                ) : codeViewMode === 'angular' ? (
                  <CodeViewer
                    code={pair.angularCode}
                    language="angular"
                    title="Angular 18+ (Signals)"
                    badge="Angular"
                    maxHeight="max-h-[500px]"
                  />
                ) : (
                  <CodeViewer
                    code={pair.reactCode}
                    language="tsx"
                    title="React 19 (Idiomático)"
                    badge="React"
                    maxHeight="max-h-[500px]"
                  />
                )}

                <div className="rl-surface-elevated p-3 rounded-xl space-y-1.5">
                  <div className="text-xs font-semibold rl-text-primary">
                    Notas de arquitectura y diferencias clave:
                  </div>
                  <ul className="text-xs rl-text-secondary space-y-1">
                    {pair.architecturalNotes.map((note, nIdx) => (
                      <li key={nIdx} className="flex items-start gap-2">
                        <span style={{ color: 'var(--rl-accent-text)' }} className="font-bold">→</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Architecture Diagram */}
        {selectedTab === 'diagram' && (
          <AcademyCard className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold rl-text-primary">
                Diagrama de Flujo y Reconciliación del Día {dayBridge.day}
              </span>
              <StatusLabel tone="accent">Arquitectura Visual</StatusLabel>
            </div>
            <CodeViewer
              code={dayBridge.asciiDiagram}
              language="ascii"
              showLineNumbers={false}
              maxHeight="max-h-[450px]"
            />
          </AcademyCard>
        )}

        {/* Tab 4: Pitfalls */}
        {selectedTab === 'pitfalls' && (
          <AcademyCard className="p-4 space-y-3">
            <div className="text-xs font-semibold rl-text-primary">
              Trampas y Errores Típicos para Desarrolladores de Angular
            </div>
            <div className="space-y-2.5">
              {dayBridge.pitfalls.map((pitfall, pIdx) => (
                <div
                  key={pIdx}
                  className="rl-tone-danger p-3 rounded-lg border text-xs space-y-1"
                >
                  <div className="font-semibold flex items-center gap-2">
                    <span>⚠️</span>
                    <span>Punto Crítico #{pIdx + 1}</span>
                  </div>
                  <p className="rl-text-primary leading-relaxed">{pitfall}</p>
                </div>
              ))}
            </div>
          </AcademyCard>
        )}

        <AngularSafetyNetModal
          open={showSafetyNetModal}
          onClose={() => setShowSafetyNetModal(false)}
          dayBridge={dayBridge}
        />
      </div>
    );
  }
);
AngularReactBridge.displayName = 'AngularReactBridge';
