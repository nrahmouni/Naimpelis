import React from 'react';
import type { GoogleAccountBinding, ReactLabPersistedState } from '../../../shared/reactLabMerge';
import type { ChallengeScenario, SyncStatusBadge } from '../types';
import { ProgressSyncView } from './ProgressSyncView';

interface SettingsViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  syncStatus: SyncStatusBadge;
  cloudError: string | null;
  storageWarning?: string | null;
  activeWriteSecret?: string;
  updateLabState: (
    updater: (prev: ReactLabPersistedState) => ReactLabPersistedState,
    opts?: { syncCloud?: boolean; immediate?: boolean }
  ) => void;
  onSyncNow: (state: ReactLabPersistedState) => Promise<void>;
  onLinkUserCode: (code: string, writeSecret?: string) => Promise<{ ok: boolean; error?: string }>;
  onGoogleCredential: (
    credential: string
  ) => Promise<{ ok: boolean; error?: string; account?: GoogleAccountBinding | null }>;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onOpenChallenge: (challengeId: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  challenges,
  labState,
  syncStatus,
  cloudError,
  storageWarning,
  activeWriteSecret,
  updateLabState,
  onSyncNow,
  onLinkUserCode,
  onGoogleCredential,
  onImportJson,
  onOpenChallenge,
}) => {
  const settings = labState.settings || {
    dailyGoalMinutes: 90,
    targetLevel: 'senior' as const,
    strictNoAiMode: false,
    compactEditor: false,
    updatedAt: Date.now(),
  };

  const patchSettings = (patch: Partial<typeof settings>) => {
    const now = Date.now();
    updateLabState(
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
          updatedAt: now,
        },
      }),
      { immediate: true }
    );
  };

  return (
    <div className="space-y-6" data-testid="settings-view">
      <div className="rl-card rounded-2xl p-5 md:p-6 space-y-4">
        <div>
          <div className="font-mono text-[11px] text-cyan-300">PREFERENCIAS Y PERFIL DE ESTUDIO</div>
          <h1 className="mt-1 text-xl font-bold text-slate-50">
            Ajustes de Estudio, Guardado y Sincronización
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Configura tu meta diaria de estudio, nivel objetivo de entrevista y gestión de respaldo multi-dispositivo.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 border-t border-slate-800 pt-4">
          <div className="space-y-1.5">
            <label htmlFor="rl-daily-goal" className="text-xs font-semibold text-slate-200">
              Objetivo diario (minutos)
            </label>
            <input
              id="rl-daily-goal"
              type="number"
              min={15}
              max={360}
              step={15}
              value={settings.dailyGoalMinutes}
              onChange={(e) =>
                patchSettings({
                  dailyGoalMinutes: Math.min(360, Math.max(15, Number(e.target.value) || 60)),
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rl-target-level" className="text-xs font-semibold text-slate-200">
              Nivel Objetivo Entrevista
            </label>
            <select
              id="rl-target-level"
              value={settings.targetLevel}
              onChange={(e) =>
                patchSettings({ targetLevel: e.target.value as 'mid' | 'senior' | 'staff' })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="mid">Mid-Level Engineer</option>
              <option value="senior">Senior Software Engineer</option>
              <option value="staff">Staff / Tech Lead</option>
            </select>
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.strictNoAiMode}
              onChange={(e) => patchSettings({ strictNoAiMode: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
            <div>
              <div className="text-xs font-semibold text-slate-100">Modo Entrevista A Mano</div>
              <div className="text-[11px] text-slate-400">Oculta botones de solución automática cuando sea posible</div>
            </div>
          </label>

          <label className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.compactEditor}
              onChange={(e) => patchSettings({ compactEditor: e.target.checked })}
              className="h-4 w-4 accent-cyan-500"
            />
            <div>
              <div className="text-xs font-semibold text-slate-100">Editor Compacto</div>
              <div className="text-[11px] text-slate-400">Reduce relleno en paneles de código</div>
            </div>
          </label>
        </div>
      </div>

      {/* Unified Cloud Sync, Google Account, User Code & JSON Backup */}
      <ProgressSyncView
        challenges={challenges}
        labState={labState}
        syncStatus={syncStatus}
        cloudError={cloudError}
        storageWarning={storageWarning}
        activeWriteSecret={activeWriteSecret}
        updateLabState={updateLabState}
        onSyncNow={onSyncNow}
        onLinkUserCode={onLinkUserCode}
        onGoogleCredential={onGoogleCredential}
        onImportJson={onImportJson}
        onOpenChallenge={onOpenChallenge}
      />
    </div>
  );
};
