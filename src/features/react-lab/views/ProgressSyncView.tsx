import React, { useMemo, useState } from 'react';
import type {
  CompetencyAxis,
  GoogleAccountBinding,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import type { ChallengeScenario, SyncStatusBadge } from '../types';

interface ProgressSyncViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  syncStatus: SyncStatusBadge;
  cloudError: string | null;
  storageWarning?: string | null;
  activeWriteSecret?: string;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean }
  ) => void;
  onSyncNow: (state: ReactLabPersistedState) => Promise<void>;
  onLinkUserCode: (code: string, writeSecret?: string) => Promise<{ ok: boolean; error?: string }>;
  onGoogleCredential: (
    credential: string
  ) => Promise<{ ok: boolean; error?: string; account?: GoogleAccountBinding | null }>;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onOpenChallenge: (challengeId: string) => void;
}

const AXES: Array<{ key: CompetencyAxis; label: string }> = [
  { key: 'tsEstricto', label: 'TS Estricto' },
  { key: 'cleanArchitecture', label: 'Clean Arch.' },
  { key: 'asincronia', label: 'Asincronía' },
  { key: 'testing', label: 'Testing' },
  { key: 'refactoring', label: 'Refactoring' },
  { key: 'auditoriaIa', label: 'Auditoría IA' },
];

export const ProgressSyncView: React.FC<ProgressSyncViewProps> = ({
  challenges,
  labState,
  syncStatus,
  cloudError,
  storageWarning,
  activeWriteSecret = '',
  updateLabState,
  onSyncNow,
  onLinkUserCode,
  onGoogleCredential,
  onImportJson,
  onOpenChallenge,
}) => {
  const [codeInput, setCodeInput] = useState<string>(labState.userCode);
  const [secretInput, setSecretInput] = useState<string>('');
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState<boolean>(false);
  const [secretCopied, setSecretCopied] = useState<boolean>(false);

  const axisScores = useMemo(() => {
    const out: Record<CompetencyAxis, number> = {
      tsEstricto: 15,
      cleanArchitecture: 15,
      asincronia: 15,
      testing: 15,
      refactoring: 15,
      auditoriaIa: 15,
    };
    for (const c of challenges) {
      const prog = labState.challengeProgress[c.id];
      if (!prog?.passed) continue;
      for (const axis of c.competencies) {
        out[axis] = Math.min(100, out[axis] + 28);
      }
    }
    const solvedPlaybooks = Object.values(labState.playbookProgress || {}).filter((p) => p.fixSolved).length;
    const reviewedCards = Object.keys(labState.flashcards || {}).length;
    for (const ax of AXES) {
      out[ax.key] = Math.min(100, out[ax.key] + solvedPlaybooks * 4 + Math.min(15, Math.floor(reviewedCards / 2)));
    }
    return out;
  }, [challenges, labState.challengeProgress, labState.flashcards, labState.playbookProgress]);

  const sortedWeakAxes = useMemo(
    () => [...AXES].sort((a, b) => axisScores[a.key] - axisScores[b.key]),
    [axisScores]
  );

  const recommendedChallenge = useMemo(() => {
    const weakest = sortedWeakAxes[0]?.key;
    return (
      challenges.find(
        (c) => c.competencies.includes(weakest) && !labState.challengeProgress[c.id]?.passed
      ) || challenges[0]
    );
  }, [challenges, labState.challengeProgress, sortedWeakAxes]);

  const studyTasks = useMemo(() => {
    const horizon = labState.studyPlan?.horizonDays || 14;
    const base = [
      { id: 'sp-1', day: 'Día 1–2', title: 'Completar Playbooks FSM & Clean Architecture + 15 Flashcards SM-2' },
      { id: 'sp-2', day: horizon === 7 ? 'Día 3' : 'Día 3–5', title: 'Resolver Retos #1, #2 y #3 en Modo A Mano (sin pistas)' },
      { id: 'sp-3', day: horizon === 7 ? 'Día 4–5' : 'Día 6–9', title: 'Refactoring God Component (#4) y Race Condition AbortController (#5)' },
      { id: 'sp-4', day: horizon === 7 ? 'Día 6' : 'Día 10–12', title: 'Arquitectura Senior: Patrón Command 10k nodos (#6) + Auditoría IA (#8)' },
      { id: 'sp-5', day: horizon === 7 ? 'Día 7' : `Día ${horizon - 1}–${horizon}`, title: 'Simulacro completo cronometrado de 3 horas con Defensa Oral' },
    ];
    return base;
  }, [labState.studyPlan?.horizonDays]);

  // SVG Radar geometry
  const cx = 140;
  const cy = 140;
  const radius = 96;
  const radarPoints = AXES.map((ax, idx) => {
    const angle = (Math.PI * 2 * idx) / AXES.length - Math.PI / 2;
    const ratio = (axisScores[ax.key] || 15) / 100;
    const x = cx + Math.cos(angle) * radius * ratio;
    const y = cy + Math.sin(angle) * radius * ratio;
    const lx = cx + Math.cos(angle) * (radius + 24);
    const ly = cy + Math.sin(angle) * (radius + 24);
    return { ...ax, x, y, lx, ly, score: axisScores[ax.key] };
  });

  const handleExportMarkdown = () => {
    const solvedCount = challenges.filter((c) => labState.challengeProgress[c.id]?.passed).length;
    const md = [
      `# Informe React & TS Architecture Lab (${labState.userCode})`,
      `Fecha: ${new Date().toISOString()}`,
      `Retos aprobados: ${solvedCount}/${challenges.length}`,
      '',
      '## Competencias (/100)',
      ...AXES.map((a) => `- ${a.label}: ${axisScores[a.key]}/100`),
      '',
      '## Historial de Simulacros',
      ...(labState.simulacroHistory.length === 0
        ? ['- Sin simulacros completados']
        : labState.simulacroHistory.map(
            (s) => `- ${new Date(s.completedAt).toLocaleDateString()}: ${s.totalScore}/100`
          )),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `react-lab-report-${labState.userCode}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = activeWriteSecret
      ? { userCode: labState.userCode, writeSecret: activeWriteSecret, state: labState }
      : labState;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `react-lab-backup-${labState.userCode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {storageWarning && (
        <div className="rounded-lg border border-[#EF4444]/60 bg-[#0A0A0A] px-4 py-3 text-xs text-[#FCA5A5]">
          {storageWarning}
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* 6-Axis Competency Radar */}
        <section className="rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5 lg:col-span-5">
          <h2 className="text-base font-semibold text-[#F5F5F5]">Radar de Competencias (6 Ejes)</h2>
          <p className="mt-1 text-xs text-[#A3A3A3]">
            Evaluación basada en retos aprobados con AST limpio, playbooks y tarjetas SM-2.
          </p>
          <div className="mt-4 flex justify-center">
            <svg viewBox="0 0 280 280" className="h-64 w-64" role="img" aria-label="Radar de 6 competencias">
              {[0.33, 0.66, 1].map((scale) => (
                <polygon
                  key={scale}
                  points={AXES.map((_, idx) => {
                    const angle = (Math.PI * 2 * idx) / AXES.length - Math.PI / 2;
                    return `${cx + Math.cos(angle) * radius * scale},${cy + Math.sin(angle) * radius * scale}`;
                  }).join(' ')}
                  fill="none"
                  stroke="#1F1F1F"
                  strokeWidth="1"
                />
              ))}
              {radarPoints.map((pt) => (
                <line key={pt.key} x1={cx} y1={cy} x2={pt.lx} y2={pt.ly} stroke="#1F1F1F" strokeWidth="1" />
              ))}
              <polygon
                points={radarPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(16, 185, 129, 0.18)"
                stroke="#10B981"
                strokeWidth="1.8"
              />
              {radarPoints.map((pt) => (
                <text
                  key={pt.key}
                  x={pt.lx}
                  y={pt.ly}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#D4D4D4"
                  fontSize="10"
                >
                  {pt.label}
                </text>
              ))}
            </svg>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {AXES.map((ax) => (
              <div key={ax.key} className="flex justify-between rounded border border-[#1F1F1F] bg-[#000000] px-2.5 py-1.5">
                <span className="text-[#A3A3A3]">{ax.label}</span>
                <span className="font-mono tabular-nums text-[#F5F5F5]">{axisScores[ax.key]}/100</span>
              </div>
            ))}
          </div>
        </section>

        {/* Blind-Spot Detector & Adaptive Study Planner */}
        <section className="space-y-5 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5 lg:col-span-7">
          <div className="rounded-md border border-[#1F1F1F] bg-[#000000] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-[#F59E0B]">Detector de Puntos Ciegos</div>
                <h3 className="mt-0.5 text-sm font-semibold text-[#F5F5F5]">
                  Prioridad inmediata: {sortedWeakAxes[0]?.label} ({axisScores[sortedWeakAxes[0]?.key]}/100)
                </h3>
                <p className="mt-1 text-xs text-[#A3A3A3]">
                  Siguiente reto recomendado: {recommendedChallenge.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenChallenge(recommendedChallenge.id)}
                className="rounded-md bg-[#F5F5F5] px-3 py-1.5 text-xs font-medium text-[#000000]"
              >
                Practicar ahora →
              </button>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#F5F5F5]">Planificador Adaptativo</h3>
              <div className="flex items-center gap-1">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() =>
                      updateLabState((prev) => ({
                        ...prev,
                        studyPlan: {
                          ...prev.studyPlan,
                          horizonDays: days,
                          updatedAt: Date.now(),
                        },
                      }))
                    }
                    className={`rounded px-2.5 py-1 text-xs font-mono ${
                      labState.studyPlan.horizonDays === days
                        ? 'bg-[#F5F5F5] text-[#000000]'
                        : 'border border-[#1F1F1F] bg-[#000000] text-[#A3A3A3]'
                    }`}
                  >
                    {days} días
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {studyTasks.map((task) => {
                const checked = labState.studyPlan.completedTaskIds.includes(task.id);
                return (
                  <label
                    key={task.id}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          updateLabState((prev) => {
                            const cur = prev.studyPlan.completedTaskIds;
                            const next = e.target.checked
                              ? Array.from(new Set([...cur, task.id]))
                              : cur.filter((id) => id !== task.id);
                            return {
                              ...prev,
                              studyPlan: {
                                ...prev.studyPlan,
                                completedTaskIds: next,
                                updatedAt: Date.now(),
                              },
                            };
                          })
                        }
                      />
                      <span className={checked ? 'line-through text-[#737373]' : 'text-[#F5F5F5]'}>
                        {task.title}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#A3A3A3]">{task.day}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#1F1F1F] pt-3">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
            >
              Exportar Informe Markdown
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
            >
              Imprimir / Guardar PDF
            </button>
          </div>
        </section>
      </div>

      {/* Dual Persistence: Portable User Code + Google Identity Services */}
      <section className="grid grid-cols-1 gap-6 rounded-lg border border-[#1F1F1F] bg-[#0A0A0A] p-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#F5F5F5]">
              Modo 1 · Código de Usuario Portátil
            </h3>
            <span className="font-mono text-xs text-[#10B981]">
              Estado: {syncStatus.label}
            </span>
          </div>
          <p className="text-xs text-[#A3A3A3]">
            Tu progreso se guarda offline en <span className="font-mono text-[#F5F5F5]">localStorage</span> cada 400ms y sincroniza con PostgreSQL usando este código único entre dispositivos.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="lab-user-code"
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 font-mono text-sm font-semibold tracking-wider text-[#F5F5F5]"
            >
              {labState.userCode}
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(labState.userCode);
                setCodeCopied(true);
                setTimeout(() => setCodeCopied(false), 1800);
              }}
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs text-[#F5F5F5]"
            >
              {codeCopied ? 'Copiado' : 'Copiar código'}
            </button>
            <button
              type="button"
              onClick={() => void onSyncNow(labState)}
              className="rounded bg-[#F5F5F5] px-3 py-2 text-xs font-medium text-[#000000]"
            >
              Sincronizar ahora
            </button>
          </div>

          {activeWriteSecret && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#1F1F1F] bg-[#000000] px-3 py-2 text-xs">
              <span className="truncate text-[#A3A3A3]">
                Clave de escritura (necesaria si escribes desde otro navegador):{' '}
                <span className="font-mono text-[#F5F5F5]">{activeWriteSecret.slice(0, 8)}...</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(activeWriteSecret);
                  setSecretCopied(true);
                  setTimeout(() => setSecretCopied(false), 1800);
                }}
                className="rounded border border-[#1F1F1F] bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-[#F5F5F5]"
              >
                {secretCopied ? 'Clave copiada' : 'Copiar clave'}
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onLinkUserCode(codeInput, secretInput || undefined).then((res) => {
                setLinkFeedback(
                  res.ok
                    ? 'Código vinculado y fusionado sin pérdida de progreso.'
                    : res.error || 'Error al vincular.'
                );
              });
            }}
            className="flex flex-wrap gap-2 pt-2"
          >
            <input
              aria-label="Vincular otro código RTV-XXXX-XXXX"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="RTV-XXXX-XXXX"
              className="min-w-[140px] flex-1 rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 font-mono text-xs text-[#F5F5F5]"
            />
            <input
              aria-label="Clave de escritura opcional"
              type="password"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              placeholder="Clave escritura (opcional)"
              className="min-w-[150px] flex-1 rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 font-mono text-xs text-[#F5F5F5]"
            />
            <button
              type="submit"
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
            >
              Cargar y Fusionar
            </button>
          </form>

          {linkFeedback && <div className="text-xs text-[#10B981]">{linkFeedback}</div>}
          {cloudError && <div className="text-xs text-[#F59E0B]">Nota de red: {cloudError} (guardado local intacto)</div>}
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            Modo 2 · Google Sign-In & Backup JSON
          </h3>
          <GoogleSignInButton
            googleAccount={labState.googleAccount}
            onCredential={onGoogleCredential}
          />

          <div className="flex flex-wrap items-center gap-3 border-t border-[#1F1F1F] pt-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]"
            >
              Exportar JSON Completo
            </button>
            <label className="cursor-pointer rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs text-[#F5F5F5] hover:border-[#404040]">
              Importar JSON
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void file.text().then((raw) => {
                    const res = onImportJson(raw);
                    setLinkFeedback(res.ok ? 'Backup JSON importado y fusionado.' : res.error || 'Error JSON');
                  });
                }}
              />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
