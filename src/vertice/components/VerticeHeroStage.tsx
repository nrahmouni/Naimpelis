import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Sun } from 'lucide-react';
import {
  LIGHT_SCENES,
  type LightTemperatureId,
  type PavilionCameraPreset,
} from '../data/verticeCatalog';
import {
  mountVerticePavilion,
  type VerticePavilionController,
} from '../engine/verticeThreePavilion';

const CAMERA_OPTIONS: readonly { id: PavilionCameraPreset; label: string }[] = [
  { id: 'facade', label: 'Fachada' },
  { id: 'courtyard', label: 'Patio' },
  { id: 'aerial', label: 'Cenital' },
];

export const VerticeHeroStage: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<VerticePavilionController | null>(null);

  const [lightTemp, setLightTemp] = useState<LightTemperatureId>('tungsten');
  const [azimuth, setAzimuth] = useState<number>(14);
  const [cameraPreset, setCameraPreset] = useState<PavilionCameraPreset>('facade');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [webglError, setWebglError] = useState<boolean>(false);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    try {
      const controller = mountVerticePavilion(container);
      controllerRef.current = controller;
      return () => {
        controller.dispose();
        controllerRef.current = null;
      };
    } catch {
      setWebglError(true);
      return undefined;
    }
  }, []);

  const handleLightChange = (id: LightTemperatureId) => {
    setLightTemp(id);
    controllerRef.current?.setLightTemperature(id);
  };

  const handleAzimuthChange = (degrees: number) => {
    setAzimuth(degrees);
    controllerRef.current?.setLightAzimuth(degrees);
  };

  const handleCameraChange = (preset: PavilionCameraPreset) => {
    setCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const handleReset = () => {
    setLightTemp('tungsten');
    setAzimuth(14);
    setCameraPreset('facade');
    controllerRef.current?.resetView();
  };

  const activeScene = LIGHT_SCENES.find((s) => s.id === lightTemp) ?? LIGHT_SCENES[0];

  return (
    <div className="relative h-[470px] w-full overflow-hidden border border-[#232327] bg-[#0B0B0C] sm:h-[510px] lg:h-[540px]">
      {webglError ? (
        <img
          src="/vertice/pabellon-luz.jpg"
          alt="Pabellón de Luz — Maqueta arquitectónica"
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          ref={stageRef}
          className="h-full w-full cursor-grab active:cursor-grabbing"
          aria-label="Maqueta interactiva 3D del Pabellón de Luz"
        />
      )}

      {/* Subtle top-left architectural readout — no pill, no backdrop-filter */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-col gap-0.5 text-[#EFECE6]">
        <span className="font-mono text-[11px] tracking-[0.18em] text-[#A8A29E] uppercase">
          Maqueta 01 · {activeScene.kelvinLabel} {activeScene.name}
        </span>
        <span className="font-mono text-[11px] text-[#78716C]">
          Arrastra para orbitar · Mueve el cursor sobre el haz
        </span>
      </div>

      {/* Collapsible single-row control dock (solid surface, zero backdrop-filter over WebGL) */}
      <div className="absolute right-4 bottom-4 left-4 flex flex-col items-end">
        <div className="w-full max-w-[660px] border border-[#2A2A2E] bg-[#111113] text-[#EFECE6]">
          <div className="flex items-center justify-between gap-3 px-3.5 py-2">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-[#A8A29E] uppercase">
              <Sun className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              <span>Control lumínico y cámara</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[11px] text-[#A8A29E] transition-colors hover:text-[#EFECE6]"
                aria-label="Restablecer maqueta"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                onClick={() => setDockOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 border border-[#2A2A2E] px-2 py-1 font-mono text-[11px] text-[#EFECE6] transition-colors hover:border-[#D97706]"
                aria-expanded={dockOpen}
              >
                <span>{dockOpen ? 'Ocultar' : 'Controles'}</span>
                {dockOpen ? (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {dockOpen && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#232327] px-3.5 py-2.5">
              {/* Color temperature buttons */}
              <div className="flex items-center gap-1" role="group" aria-label="Temperatura de luz">
                {LIGHT_SCENES.map((sceneItem) => {
                  const selected = sceneItem.id === lightTemp;
                  return (
                    <button
                      key={sceneItem.id}
                      type="button"
                      onClick={() => handleLightChange(sceneItem.id)}
                      className={`px-2.5 py-1 font-mono text-[11px] tracking-[0.06em] transition-colors ${
                        selected
                          ? 'bg-[#D97706] font-semibold text-[#0B0B0C]'
                          : 'bg-[#19191C] text-[#A8A29E] hover:text-[#EFECE6]'
                      }`}
                    >
                      {sceneItem.kelvinLabel}
                    </button>
                  );
                })}
              </div>

              {/* Azimuth angle slider */}
              <label className="flex items-center gap-2 font-mono text-[11px] text-[#A8A29E]">
                <span>Ángulo</span>
                <input
                  type="range"
                  min={-38}
                  max={38}
                  step={1}
                  value={azimuth}
                  onChange={(e) => handleAzimuthChange(Number(e.target.value))}
                  className="h-1 w-24 accent-[#D97706]"
                  aria-label="Ángulo del haz de luz"
                />
                <span className="w-9 text-right tabular-nums text-[#EFECE6]">
                  {azimuth > 0 ? `+${azimuth}°` : `${azimuth}°`}
                </span>
              </label>

              {/* Camera presets */}
              <div className="flex items-center gap-1" role="group" aria-label="Encuadre de cámara">
                {CAMERA_OPTIONS.map((cam) => {
                  const selected = cam.id === cameraPreset;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => handleCameraChange(cam.id)}
                      className={`border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        selected
                          ? 'border-[#EFECE6] text-[#EFECE6]'
                          : 'border-[#26262A] text-[#8E8A84] hover:border-[#52525B] hover:text-[#EFECE6]'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
