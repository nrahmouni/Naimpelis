import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  SOLIDO_FINISHES,
  type SolidoFinishId,
  type SolidoFinishSpec,
} from '../data/solidoCatalog';
import {
  mountSolidoThreeScene,
  type CameraPresetId,
  type SolidoSceneController,
} from '../engine/solidoThreeScene';

interface SolidoThreeStageProps {
  explodedProgress: number;
  manualExplode: number | null;
  onManualExplodeChange: (val: number | null) => void;
  activeFinishId: SolidoFinishId;
  onFinishChange: (id: SolidoFinishId) => void;
}

const CAMERA_LABELS: readonly { id: CameraPresetId; label: string }[] = [
  { id: 'hero', label: 'Perspectiva' },
  { id: 'top', label: 'Cenital' },
  { id: 'detail', label: 'Detalle' },
];

export const SolidoThreeStage: React.FC<SolidoThreeStageProps> = ({
  explodedProgress,
  manualExplode,
  onManualExplodeChange,
  activeFinishId,
  onFinishChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SolidoSceneController | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const activeFinish: SolidoFinishSpec =
    SOLIDO_FINISHES.find((f) => f.id === activeFinishId) ?? SOLIDO_FINISHES[0];

  const effectiveExplode = manualExplode !== null ? manualExplode : explodedProgress;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let ctrl: SolidoSceneController | null = null;
    try {
      ctrl = mountSolidoThreeScene(el, activeFinish);
      controllerRef.current = ctrl;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      ctrl.setReducedMotion(mq.matches);
      const onMotionChange = (ev: MediaQueryListEvent) => {
        ctrl?.setReducedMotion(ev.matches);
      };
      mq.addEventListener('change', onMotionChange);
      return () => {
        mq.removeEventListener('change', onMotionChange);
        ctrl?.dispose();
        controllerRef.current = null;
      };
    } catch {
      setWebglUnavailable(true);
      return undefined;
    }
    // Mount WebGL renderer once; updates flow through controllerRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setExplodedTarget(effectiveExplode);
  }, [effectiveExplode]);

  useEffect(() => {
    controllerRef.current?.setFinish(activeFinish);
  }, [activeFinish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
    controllerRef.current?.setPointerTilt(nx, ny);
  };

  const handlePointerLeave = () => {
    controllerRef.current?.setPointerTilt(0, 0);
  };

  const handlePresetClick = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const handleResetView = () => {
    setCameraPreset('hero');
    onManualExplodeChange(null);
    controllerRef.current?.setCameraPreset('hero');
  };

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0E0E0D]"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Isolated WebGL canvas mount */}
      {!webglUnavailable ? (
        <div
          ref={mountRef}
          className="h-full w-full cursor-grab active:cursor-grabbing"
          aria-label="Modelo tridimensional interactivo del sintetizador S-01 Field"
        />
      ) : (
        <div className="relative flex h-full w-full items-center justify-center bg-[#141413]">
          <img
            src="/solido/s01-field.jpg"
            alt="Sintetizador S-01 Field en aluminio anodizado"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-90"
          />
        </div>
      )}

      {/* Quiet top-left specimen label (unboxed typography, zero pulsing dots) */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex items-center gap-2 text-xs text-[#F3F1EC]/75">
        <span className="font-mono font-medium tracking-wide text-[#F3F1EC]">S-01 Field</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">{activeFinish.code}</span>
        <span aria-hidden="true">·</span>
        <span className="hidden sm:inline">Arrastra para rotar</span>
      </div>

      {/* Unified Collapsible Bottom Control Dock (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#151514] px-3 py-1.5 text-xs font-medium text-[#F3F1EC]/85 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
          aria-expanded={!dockCollapsed}
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{dockCollapsed ? 'Mostrar controles' : 'Ocultar controles'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex w-full max-w-[640px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-xl border border-white/12 bg-[#151514]/95 px-3.5 py-2.5 text-xs text-[#F3F1EC] shadow-2xl">
            {/* Exploded view slider */}
            <div className="flex min-w-[155px] flex-1 items-center gap-2.5">
              <label htmlFor="solido-explode-range" className="font-medium text-[#F3F1EC]/75 whitespace-nowrap shrink-0">
                Despiece
              </label>
              <input
                id="solido-explode-range"
                type="range"
                min={0}
                max={100}
                value={Math.round(effectiveExplode * 100)}
                onChange={(e) => onManualExplodeChange(Number(e.target.value) / 100)}
                className="h-1.5 w-full cursor-pointer accent-[#FF4D00]"
              />
              <span className="w-8 text-right font-mono tabular-nums text-[#F3F1EC]/85">
                {Math.round(effectiveExplode * 100)}%
              </span>
            </div>

            {/* Finish swatches */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Acabado metálico">
              {SOLIDO_FINISHES.map((finish) => {
                const selected = finish.id === activeFinishId;
                return (
                  <button
                    key={finish.id}
                    type="button"
                    onClick={() => onFinishChange(finish.id)}
                    title={finish.label}
                    aria-label={finish.label}
                    aria-pressed={selected}
                    className={`h-5 w-5 rounded-full border transition-transform ${
                      selected ? 'scale-110 border-[#FF4D00] ring-2 ring-[#FF4D00]/40' : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: finish.swatchHex }}
                  />
                );
              })}
            </div>

            {/* Camera presets */}
            <div className="flex items-center gap-1">
              {CAMERA_LABELS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handlePresetClick(cam.id)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    cameraPreset === cam.id
                      ? 'bg-[#FF4D00] text-white'
                      : 'text-[#F3F1EC]/75 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleResetView}
                title="Restablecer vista"
                aria-label="Restablecer vista"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[#F3F1EC]/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
