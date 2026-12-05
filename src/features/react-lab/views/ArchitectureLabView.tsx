import React, { useEffect, useMemo, useState } from 'react';
import type {
  ArchitectureComponentNode,
  ArchitectureEntityModel,
  ArchitectureWorkspaceRecord,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import {
  ARCHITECTURE_10_PROMPTS,
  ARCHITECTURE_18_MODULES,
} from '../reactLabCoreBundle';
import { evaluateArchitectureWorkspace } from '../engine/evaluationEngine';
import { withLearningActivity, withStudyTimeAdded } from '../hooks/useReactLabSync';
import { ArchitectureWorkbenchTabs } from '../components/AntiSlopAndArchitectureTools';

interface ArchitectureLabViewProps {
  labState: ReactLabPersistedState;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
}

const LAYER_COLORS: Record<ArchitectureComponentNode['layer'], string> = {
  presentation: '#38BDF8',
  application: '#A78BFA',
  domain: '#34D399',
  infrastructure: '#FBBF24',
  data: '#F472B6',
  async: '#FB7185',
};

function createEmptyWorkspace(scenarioId: string): ArchitectureWorkspaceRecord {
  return {
    scenarioId,
    status: 'pending',
    attempts: 0,
    bestScore: 0,
    passed: false,
    assumptions: '',
    functionalReqs: '',
    nonFunctionalReqs: '',
    components: [
      {
        id: 'c-1',
        name: 'API Gateway / Controller',
        layer: 'presentation',
        responsibility: 'Validación de entrada y autenticación/autorización en frontera',
        dependencies: 'UseCase Orchestrator',
      },
      {
        id: 'c-2',
        name: 'UseCase Orchestrator',
        layer: 'application',
        responsibility: 'Coordina reglas de dominio, puertos e idempotencia',
        dependencies: 'Domain Core, Repository Port',
      },
    ],
    contracts: '',
    entities: [
      {
        id: 'e-1',
        name: 'MainAggregate',
        fields: 'id, owner_id, status, updated_at',
        relations: '1:N con ChildItems (índice compuesto owner_id, updated_at)',
      },
    ],
    dataFlow: '',
    failureModes: '',
    scalingStrategy: '',
    alternatives: '',
    tradeoffs: '',
    adrTitle: '',
    adrDecision: '',
    adrConsequences: '',
    lastEvaluation: null,
    timeSpentSec: 0,
    updatedAt: Date.now(),
  };
}

export const ArchitectureLabView: React.FC<ArchitectureLabViewProps> = ({
  labState,
  updateLabState,
}) => {
  const [mode, setMode] = useState<'workspace' | 'modules' | 'tools'>('workspace');
  const [selectedPromptId, setSelectedPromptId] = useState<string>(ARCHITECTURE_10_PROMPTS[0]!.id);

  const prompt = useMemo(
    () => ARCHITECTURE_10_PROMPTS.find((p) => p.id === selectedPromptId) || ARCHITECTURE_10_PROMPTS[0]!,
    [selectedPromptId]
  );

  const savedWs = labState.architectureLab?.workspaces?.[prompt.id];
  const [ws, setWs] = useState<ArchitectureWorkspaceRecord>(() =>
    savedWs || createEmptyWorkspace(prompt.id)
  );

  useEffect(() => {
    setWs(savedWs || createEmptyWorkspace(prompt.id));
  }, [prompt.id, savedWs]);

  useEffect(() => {
    if (mode !== 'workspace') return undefined;
    const id = setInterval(() => {
      updateLabState((prev) => withStudyTimeAdded(prev, 15, `arch-lab:${prompt.id}`), {
        syncCloud: false,
      });
    }, 15_000);
    return () => clearInterval(id);
  }, [mode, prompt.id, updateLabState]);

  const handleToggleModule = (modId: string) => {
    const now = Date.now();
    updateLabState(
      (prev) => {
        const cur = prev.architectureLab?.modulesCompleted || {};
        const next = { ...cur };
        if (next[modId]) delete next[modId];
        else next[modId] = now;
        return {
          ...prev,
          architectureLab: {
            ...prev.architectureLab,
            modulesCompleted: next,
            updatedAt: now,
          },
        };
      },
      { immediate: true }
    );
  };

  const handleSaveDraft = () => {
    const now = Date.now();
    const draft: ArchitectureWorkspaceRecord = {
      ...ws,
      status: ws.passed ? 'passed' : 'in_progress',
      updatedAt: now,
    };
    updateLabState(
      (prev) => ({
        ...prev,
        architectureLab: {
          ...prev.architectureLab,
          workspaces: {
            ...prev.architectureLab?.workspaces,
            [prompt.id]: draft,
          },
          updatedAt: now,
        },
      }),
      { immediate: true }
    );
  };

  const handleEvaluateWorkspace = () => {
    const evaluation = evaluateArchitectureWorkspace(ws, prompt.expectedSignals);
    const now = Date.now();
    const everPassed = Boolean(ws.passed || evaluation.passed);
    const nextWs: ArchitectureWorkspaceRecord = {
      ...ws,
      status: everPassed ? 'passed' : 'needs_review',
      attempts: (ws.attempts || 0) + 1,
      bestScore: Math.max(ws.bestScore || 0, evaluation.score),
      passed: everPassed,
      lastEvaluation: evaluation,
      timeSpentSec: (ws.timeSpentSec || 0) + 300,
      updatedAt: now,
    };
    setWs(nextWs);

    updateLabState(
      (prev) => {
        const withEvent = withLearningActivity(prev, {
          kind: 'architecture_lab',
          targetId: prompt.id,
          title: `Architecture Lab · ${prompt.title}`,
          score: evaluation.score,
          durationSec: 900,
          passed: evaluation.passed,
          detail: evaluation.explanation,
        });
        return {
          ...withEvent,
          architectureLab: {
            ...withEvent.architectureLab,
            workspaces: {
              ...withEvent.architectureLab?.workspaces,
              [prompt.id]: nextWs,
            },
            updatedAt: now,
          },
        };
      },
      { immediate: true }
    );
  };

  const addComponent = () => {
    setWs((prev) => ({
      ...prev,
      components: [
        ...prev.components,
        {
          id: `c-${Date.now().toString(36)}`,
          name: '',
          layer: 'domain',
          responsibility: '',
          dependencies: '',
        },
      ],
    }));
  };

  const updateComponent = (id: string, patch: Partial<ArchitectureComponentNode>) => {
    setWs((prev) => ({
      ...prev,
      components: prev.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const removeComponent = (id: string) => {
    setWs((prev) => ({
      ...prev,
      components: prev.components.filter((c) => c.id !== id),
    }));
  };

  const addEntity = () => {
    setWs((prev) => ({
      ...prev,
      entities: [
        ...prev.entities,
        { id: `e-${Date.now().toString(36)}`, name: '', fields: '', relations: '' },
      ],
    }));
  };

  const updateEntity = (id: string, patch: Partial<ArchitectureEntityModel>) => {
    setWs((prev) => ({
      ...prev,
      entities: prev.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const completedModules = Object.keys(labState.architectureLab?.modulesCompleted || {}).length;
  const passedWorkspaces = ARCHITECTURE_10_PROMPTS.filter(
    (p) => labState.architectureLab?.workspaces?.[p.id]?.passed
  ).length;

  return (
    <div className="space-y-6" data-testid="architecture-lab-view">
      {/* Banner */}
      <div className="rl-card rounded-2xl p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-md border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 font-semibold text-violet-300">
                ARCHITECTURE & SYSTEM DESIGN LAB
              </span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-300">
                {completedModules}/18 módulos · {passedWorkspaces}/10 diseños aprobados
              </span>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-slate-50">
              Laboratorio de Arquitectura de Software y System Design
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-slate-400">
              Modela sistemas completos con supuestos, requisitos FR/NFR, capas de componentes con grafo SVG vivo,
              contratos API/BD, modos de fallo, escalado, trade-offs y ADRs justificados.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('workspace')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                mode === 'workspace'
                  ? 'bg-violet-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              Workspace Práctico (10 Retos)
            </button>
            <button
              type="button"
              onClick={() => setMode('modules')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${
                mode === 'modules'
                  ? 'bg-violet-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-200'
              }`}
            >
              18 Módulos Arquitectónicos
            </button>
            <button
              type="button"
              onClick={() => setMode('tools')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                mode === 'tools'
                  ? 'bg-cyan-500 text-zinc-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-200 hover:text-white'
              }`}
            >
              Suite Visual (D2 · C4 · JSON · Spec)
            </button>
          </div>
        </div>
      </div>

      {/* SUITE VISUAL WORKBENCH (BLOCK A) */}
      {mode === 'tools' && <ArchitectureWorkbenchTabs />}

      {/* 18 MODULES */}
      {mode === 'modules' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ARCHITECTURE_18_MODULES.map((m) => {
            const done = Boolean(labState.architectureLab?.modulesCompleted?.[m.id]);
            return (
              <article key={m.id} className="rl-card rounded-2xl p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-violet-300">
                      MÓDULO #{String(m.number).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleModule(m.id)}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        done
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                          : 'bg-slate-900 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {done ? 'Estudiado ✓' : 'Marcar leído'}
                    </button>
                  </div>
                  <h2 className="text-sm font-bold text-slate-100">{m.title}</h2>
                  <p className="text-xs text-slate-300">{m.summary}</p>
                  <ul className="space-y-1 text-[11px] text-cyan-300">
                    {m.keyPrinciples.map((kp, idx) => (
                      <li key={idx}>• {kp}</li>
                    ))}
                  </ul>
                </div>
                <div className="border-t border-slate-800 pt-2 text-[11px] text-slate-400 space-y-1">
                  <div>
                    <strong className="text-slate-200">Trade-offs:</strong> {m.tradeOffs}
                  </div>
                  <div>
                    <strong className="text-slate-200">Evitar cuando:</strong> {m.whenToAvoid}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* STRUCTURED SYSTEM DESIGN WORKSPACE */}
      {mode === 'workspace' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <aside className="lg:col-span-4 space-y-2">
            {ARCHITECTURE_10_PROMPTS.map((p) => {
              const rec = labState.architectureLab?.workspaces?.[p.id];
              const active = p.id === prompt.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPromptId(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-violet-500 bg-violet-950/30'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-violet-300">{p.category}</span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        rec?.passed
                          ? 'bg-emerald-950 text-emerald-300'
                          : rec?.bestScore
                            ? 'bg-amber-950 text-amber-300'
                            : 'bg-slate-900 text-slate-400'
                      }`}
                    >
                      {rec?.bestScore ? `${rec.bestScore}/100` : 'Pendiente'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-100">{p.title}</div>
                </button>
              );
            })}
          </aside>

          <section className="lg:col-span-8 rl-card rounded-2xl p-5 space-y-5">
            <div className="border-b border-slate-800 pb-3">
              <div className="font-mono text-[11px] text-violet-300">{prompt.category}</div>
              <h2 className="mt-1 text-base font-bold text-slate-50">{prompt.title}</h2>
              <p className="mt-1 text-xs text-slate-300">{prompt.brief}</p>
              <ul className="mt-2 space-y-0.5 text-[11px] text-cyan-300">
                {prompt.guidingPrompts.map((g, i) => (
                  <li key={i}>• {g}</li>
                ))}
              </ul>
            </div>

            {/* 1. Assumptions & FR/NFR */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Supuestos y Escala</label>
                <textarea
                  rows={3}
                  value={ws.assumptions}
                  onChange={(e) => setWs((p) => ({ ...p, assumptions: e.target.value }))}
                  placeholder="DAU, RPS pico, tamaño payload, equipo..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Requisitos Funcionales (FR)</label>
                <textarea
                  rows={3}
                  value={ws.functionalReqs}
                  onChange={(e) => setWs((p) => ({ ...p, functionalReqs: e.target.value }))}
                  placeholder="Capacidades esenciales del usuario/sistema..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Requisitos No Funcionales (NFR)</label>
                <textarea
                  rows={3}
                  value={ws.nonFunctionalReqs}
                  onChange={(e) => setWs((p) => ({ ...p, nonFunctionalReqs: e.target.value }))}
                  placeholder="p95 latencia, disponibilidad, consistencia, seguridad..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
            </div>

            {/* 2. Interactive Architecture Components & Live SVG Dependency Map */}
            <div className="space-y-3 border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  Componentes de Arquitectura y Mapa Visual
                </span>
                <button
                  type="button"
                  onClick={addComponent}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                >
                  + Añadir Componente
                </button>
              </div>

              <div className="space-y-2">
                {ws.components.map((comp) => (
                  <div
                    key={comp.id}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 md:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={comp.name}
                      onChange={(e) => updateComponent(comp.id, { name: e.target.value })}
                      placeholder="Nombre componente"
                      className="md:col-span-3 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                    <select
                      value={comp.layer}
                      onChange={(e) =>
                        updateComponent(comp.id, {
                          layer: e.target.value as ArchitectureComponentNode['layer'],
                        })
                      }
                      className="md:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="presentation">Presentación</option>
                      <option value="application">Aplicación</option>
                      <option value="domain">Dominio</option>
                      <option value="infrastructure">Infraestructura</option>
                      <option value="data">Datos / DB</option>
                      <option value="async">Cola / Async</option>
                    </select>
                    <input
                      type="text"
                      value={comp.responsibility}
                      onChange={(e) => updateComponent(comp.id, { responsibility: e.target.value })}
                      placeholder="Responsabilidad única"
                      className="md:col-span-4 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      value={comp.dependencies}
                      onChange={(e) => updateComponent(comp.id, { dependencies: e.target.value })}
                      placeholder="Depende de..."
                      className="md:col-span-2 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => removeComponent(comp.id)}
                      className="md:col-span-1 rounded border border-slate-800 text-xs text-slate-400 hover:text-red-300"
                      aria-label="Eliminar componente"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              {/* Dynamic SVG Component Diagram */}
              {ws.components.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-[#070A0F] p-3 overflow-x-auto">
                  <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Vista de Dependencias en Tiempo Real ({ws.components.length} nodos)
                  </div>
                  <svg
                    viewBox={`0 0 ${Math.max(560, ws.components.length * 165)} 120`}
                    className="h-28 w-full min-w-[480px]"
                    role="img"
                    aria-label="Diagrama de componentes de arquitectura"
                  >
                    {ws.components.map((comp, idx) => {
                      const x = 14 + idx * 162;
                      const color = LAYER_COLORS[comp.layer] || '#94A3B8';
                      return (
                        <g key={comp.id}>
                          {idx < ws.components.length - 1 && (
                            <line
                              x1={x + 142}
                              y1={55}
                              x2={x + 162}
                              y2={55}
                              stroke="#475569"
                              strokeWidth="2"
                              strokeDasharray="3 3"
                            />
                          )}
                          <rect
                            x={x}
                            y={14}
                            width={142}
                            height={84}
                            rx={10}
                            fill="#0F172A"
                            stroke={color}
                            strokeWidth="1.5"
                          />
                          <text x={x + 10} y={32} fill={color} fontSize="9" fontFamily="monospace">
                            {comp.layer.toUpperCase()}
                          </text>
                          <text x={x + 10} y={50} fill="#F8FAFC" fontSize="11" fontWeight="bold">
                            {(comp.name || 'Sin nombre').slice(0, 18)}
                          </text>
                          <text x={x + 10} y={70} fill="#94A3B8" fontSize="9">
                            {(comp.responsibility || 'Define responsabilidad').slice(0, 21)}
                          </text>
                          <text x={x + 10} y={85} fill="#64748B" fontSize="8">
                            {comp.dependencies ? `-> ${comp.dependencies.slice(0, 18)}` : ''}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* 3. Entities & Contracts */}
            <div className="grid grid-cols-1 gap-4 border-t border-slate-800 pt-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-200">Modelo de Entidades e Índices</label>
                  <button
                    type="button"
                    onClick={addEntity}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200"
                  >
                    + Entidad
                  </button>
                </div>
                {ws.entities.map((ent) => (
                  <div key={ent.id} className="space-y-1 rounded-lg border border-slate-800 bg-slate-950 p-2">
                    <input
                      type="text"
                      value={ent.name}
                      onChange={(e) => updateEntity(ent.id, { name: e.target.value })}
                      placeholder="Tabla / Agregado"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      value={ent.fields}
                      onChange={(e) => updateEntity(ent.id, { fields: e.target.value })}
                      placeholder="Campos clave y restricciones"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      value={ent.relations}
                      onChange={(e) => updateEntity(ent.id, { relations: e.target.value })}
                      placeholder="Relaciones e índices compuestos"
                      className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-200">
                  Contratos API / Interfaces y Puertos
                </label>
                <textarea
                  rows={6}
                  value={ws.contracts}
                  onChange={(e) => setWs((p) => ({ ...p, contracts: e.target.value }))}
                  placeholder="POST /api/... (Idempotency-Key, validaciones Zod, códigos 202/400/429), interfaces de Repository..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            {/* 4. Data Flow, Failure Modes, Scaling, Alternatives & Tradeoffs */}
            <div className="grid grid-cols-1 gap-3 border-t border-slate-800 pt-4 md:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Flujo de Datos End-to-End</label>
                <textarea
                  rows={3}
                  value={ws.dataFlow}
                  onChange={(e) => setWs((p) => ({ ...p, dataFlow: e.target.value }))}
                  placeholder="Camino de lectura y escritura paso a paso..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Modos de Fallo y Resiliencia</label>
                <textarea
                  rows={3}
                  value={ws.failureModes}
                  onChange={(e) => setWs((p) => ({ ...p, failureModes: e.target.value }))}
                  placeholder="Caída de BD/cola/red, timeouts, retries con backoff, DLQ, degradación..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Estrategia de Escalado y Caching</label>
                <textarea
                  rows={3}
                  value={ws.scalingStrategy}
                  onChange={(e) => setWs((p) => ({ ...p, scalingStrategy: e.target.value }))}
                  placeholder="Cuellos de botella, caché TTL/invalidación, réplicas o particionado..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-200">Alternativas Descartadas y Trade-offs</label>
                <textarea
                  rows={3}
                  value={`${ws.alternatives}${ws.tradeoffs ? `\n${ws.tradeoffs}` : ''}`}
                  onChange={(e) =>
                    setWs((p) => ({ ...p, alternatives: e.target.value, tradeoffs: e.target.value }))
                  }
                  placeholder="Por qué eliges esto frente a otra opción y qué complejidad/coste asumes..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100"
                />
              </div>
            </div>

            {/* 5. ADR Record */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
              <div className="text-xs font-bold text-violet-300">
                Architecture Decision Record (ADR)
              </div>
              <input
                type="text"
                value={ws.adrTitle}
                onChange={(e) => setWs((p) => ({ ...p, adrTitle: e.target.value }))}
                placeholder="ADR-001: Título de decisión arquitectónica clave"
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                <textarea
                  rows={2}
                  value={ws.adrDecision}
                  onChange={(e) => setWs((p) => ({ ...p, adrDecision: e.target.value }))}
                  placeholder="Decisión tomada y justificación técnica..."
                  className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-xs text-slate-100"
                />
                <textarea
                  rows={2}
                  value={ws.adrConsequences}
                  onChange={(e) => setWs((p) => ({ ...p, adrConsequences: e.target.value }))}
                  placeholder="Consecuencias positivas, negativas y deuda asumida..."
                  className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleEvaluateWorkspace}
                className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Evaluar Diseño Arquitectónico según Rúbrica
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-200 hover:border-slate-500"
              >
                Guardar Borrador Ahora
              </button>
            </div>

            {ws.lastEvaluation && (
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  ws.lastEvaluation.passed
                    ? 'border-emerald-700/60 bg-emerald-950/25'
                    : 'border-amber-700/60 bg-amber-950/25'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-100">Veredicto del Diseño</span>
                  <span className="font-mono text-xs font-bold text-violet-300">
                    {ws.lastEvaluation.score}/100 ·{' '}
                    {ws.lastEvaluation.passed ? 'APROBADO' : 'REQUIERE REFUERZO'}
                  </span>
                </div>
                <p className="text-xs text-slate-200">{ws.lastEvaluation.explanation}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ws.lastEvaluation.dimensions.map((d) => (
                    <div key={d.dimension} className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-[11px]">
                      <div className="flex justify-between font-semibold text-slate-200">
                        <span>{d.dimension}</span>
                        <span className="font-mono">{d.score}/100</span>
                      </div>
                      <div className="mt-1 text-slate-400">{d.feedback}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
