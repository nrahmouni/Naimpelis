import React, { memo, useCallback } from 'react';
import type {
  GoogleAccountBinding,
  LabUserSettings,
  ReactLabPersistedState,
} from '../../../shared/reactLabMerge';
import { AcademyCard } from '../reactLabCoreBundle';
import type { ChallengeScenario, SyncStatusBadge } from '../types';
import { ProgressSyncView } from './ProgressSyncView';

const DEFAULT_SETTINGS: LabUserSettings = {
  dailyGoalMinutes: 90,
  targetLevel: 'senior',
  strictNoAiMode: false,
  compactEditor: false,
  updatedAt: 0,
};

interface SettingsViewProps {
  challenges: ChallengeScenario[];
  labState: ReactLabPersistedState;
  syncStatus: SyncStatusBadge;
  cloudError: string | null;
  storageWarning?: string | null;
  activeWriteSecret?: string;
  theme?: 'dark' | 'light';
  onThemeChange?: (theme: 'dark' | 'light') => void;
  quietMode?: boolean;
  onQuietModeChange?: (val: boolean) => void;
  highContrast?: boolean;
  onHighContrastChange?: (val: boolean) => void;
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

export const SettingsView: React.FC<SettingsViewProps> = memo(({
  challenges,
  labState,
  syncStatus,
  cloudError,
  storageWarning,
  activeWriteSecret,
  theme = 'dark',
  onThemeChange,
  quietMode = false,
  onQuietModeChange,
  highContrast = false,
  onHighContrastChange,
  updateLabState,
  onSyncNow,
  onLinkUserCode,
  onGoogleCredential,
  onImportJson,
  onOpenChallenge,
}) => {
  const settings = labState.settings || DEFAULT_SETTINGS;

  const patchSettings = useCallback(
    (patch: Partial<LabUserSettings>) => {
      const now = Date.now();
      updateLabState(
        (prev) => ({
          ...prev,
          settings: {
            ...DEFAULT_SETTINGS,
            ...prev.settings,
            ...patch,
            updatedAt: now,
          },
        }),
        { immediate: true }
      );
    },
    [updateLabState]
  );

  return (
    <div className="mx-auto max-w-[1160px] space-y-6" data-testid="settings-view">
      <AcademyCard className="p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium rl-text-secondary">Preferencias y Apariencia</div>
            <h1 className="mt-0.5 text-xl font-bold rl-text-primary">
              Ajustes de Estudio, Tema y Sincronización
            </h1>
            <p className="mt-1 text-xs rl-text-secondary">
              Configura tu objetivo diario, nivel de entrevista, tema visual y respaldo multi-dispositivo.
            </p>
          </div>

          {onThemeChange && (
            <div
              role="group"
              aria-label="Seleccionar tema visual"
              className="flex items-center gap-1.5 rl-surface-elevated rounded-lg p-1"
            >
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => onThemeChange('dark')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  theme === 'dark' ? 'rl-pill-btn-active' : 'rl-btn-ghost'
                }`}
              >
                Modo Oscuro
              </button>
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => onThemeChange('light')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  theme === 'light' ? 'rl-pill-btn-active' : 'rl-btn-ghost'
                }`}
              >
                Modo Claro
              </button>
            </div>
          )}
        </div>

        <div className="rl-border-t grid grid-cols-1 gap-4 pt-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="rl-daily-goal" className="text-xs font-semibold rl-text-primary">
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
              className="rl-input w-full rounded-lg px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rl-target-level" className="text-xs font-semibold rl-text-primary">
              Nivel Objetivo Entrevista
            </label>
            <select
              id="rl-target-level"
              value={settings.targetLevel}
              onChange={(e) =>
                patchSettings({ targetLevel: e.target.value as 'mid' | 'senior' | 'staff' })
              }
              className="rl-input w-full rounded-lg px-3 py-2 text-xs"
            >
              <option value="mid">Mid-Level Engineer</option>
              <option value="senior">Senior Software Engineer</option>
              <option value="staff">Staff / Tech Lead</option>
            </select>
          </div>

          <label className="rl-surface-elevated flex cursor-pointer items-center gap-3 rounded-xl p-3">
            <input
              type="checkbox"
              checked={settings.strictNoAiMode}
              onChange={(e) => patchSettings({ strictNoAiMode: e.target.checked })}
              className="h-4 w-4 accent-blue-600"
            />
            <div>
              <div className="text-xs font-semibold rl-text-primary">Modo estricto sin IA</div>
              <div className="text-[11px] rl-text-secondary">Oculta pistas automáticas</div>
            </div>
          </label>

          <label className="rl-surface-elevated flex cursor-pointer items-center gap-3 rounded-xl p-3">
            <input
              type="checkbox"
              checked={settings.compactEditor}
              onChange={(e) => patchSettings({ compactEditor: e.target.checked })}
              className="h-4 w-4 accent-blue-600"
            />
            <div>
              <div className="text-xs font-semibold rl-text-primary">Editor compacto</div>
              <div className="text-[11px] rl-text-secondary">Alta densidad en workspace</div>
            </div>
          </label>

          {onQuietModeChange && (
            <label className="rl-surface-elevated flex cursor-pointer items-center gap-3 rounded-xl p-3">
              <input
                type="checkbox"
                checked={quietMode}
                onChange={(e) => onQuietModeChange(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
              <div>
                <div className="text-xs font-semibold rl-text-primary">
                  Modo sobrio sin celebraciones
                </div>
                <div className="text-[11px] rl-text-secondary">
                  Reduce animaciones y distracciones
                </div>
              </div>
            </label>
          )}

          {onHighContrastChange && (
            <label className="rl-surface-elevated flex cursor-pointer items-center gap-3 rounded-xl p-3">
              <input
                type="checkbox"
                checked={highContrast}
                onChange={(e) => onHighContrastChange(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
              <div>
                <div className="text-xs font-semibold rl-text-primary">Modo alto contraste</div>
                <div className="text-[11px] rl-text-secondary">
                  Refuerza bordes y legibilidad
                </div>
              </div>
            </label>
          )}
        </div>
      </AcademyCard>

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
});
SettingsView.displayName = 'SettingsView';
