import React, { useEffect, useRef, useState } from 'react';
import { Application, Graphics } from 'pixi.js';
import { Volume2, VolumeX } from 'lucide-react';

type WaveMode = 'harmonic' | 'interference' | 'pulse';

interface WavePreset {
  id: WaveMode;
  label: string;
  tension: number;
  density: number;
  frequency: number;
}

const WAVE_PRESETS: readonly WavePreset[] = [
  { id: 'harmonic', label: 'Armónico', tension: 58, density: 18, frequency: 44 },
  { id: 'interference', label: 'Interferencia', tension: 82, density: 26, frequency: 68 },
  { id: 'pulse', label: 'Pulso', tension: 36, density: 12, frequency: 84 },
];

export const SolidoPixiLab: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<WaveMode>('harmonic');
  const [tension, setTension] = useState(58);
  const [density, setDensity] = useState(18);
  const [frequency, setFrequency] = useState(44);
  const [audioActive, setAudioActive] = useState(false);

  const paramsRef = useRef({
    mode: 'harmonic' as WaveMode,
    tension: 58,
    density: 18,
    frequency: 44,
    pointerX: 0.5,
    pointerY: 0.5,
    pointerInside: false,
    inView: false,
    reducedMotion: false,
  });

  paramsRef.current.mode = mode;
  paramsRef.current.tension = tension;
  paramsRef.current.density = density;
  paramsRef.current.frequency = frequency;

  // Optional Web Audio API synthesis (off by default; starts only on explicit click)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    if (!audioActive) {
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(0.0001, audioCtxRef.current.currentTime, 0.04);
      }
      const timer = window.setTimeout(() => {
        try {
          oscRef.current?.stop();
          oscRef.current?.disconnect();
          gainRef.current?.disconnect();
          void audioCtxRef.current?.close();
        } catch {
          // ignore audio context already closed
        }
        oscRef.current = null;
        gainRef.current = null;
        audioCtxRef.current = null;
      }, 90);
      return () => window.clearTimeout(timer);
    }

    const AudioCtor = window.AudioContext;
    if (!AudioCtor) {
      setAudioActive(false);
      return undefined;
    }

    const ctx = new AudioCtor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = mode === 'pulse' ? 'triangle' : 'sine';
    osc.frequency.value = 110 + frequency * 3.8;
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.setTargetAtTime(0.045, ctx.currentTime, 0.06);

    audioCtxRef.current = ctx;
    oscRef.current = osc;
    gainRef.current = gain;

    return () => {
      try {
        osc.stop();
        osc.disconnect();
        gain.disconnect();
        void ctx.close();
      } catch {
        // ignore cleanup error
      }
      oscRef.current = null;
      gainRef.current = null;
      audioCtxRef.current = null;
    };
  }, [audioActive, mode, frequency]);

  useEffect(() => {
    if (oscRef.current && audioCtxRef.current) {
      const targetHz = 110 + frequency * 3.8 + tension * 0.45;
      oscRef.current.frequency.setTargetAtTime(targetHz, audioCtxRef.current.currentTime, 0.04);
      oscRef.current.type = mode === 'pulse' ? 'triangle' : mode === 'interference' ? 'sawtooth' : 'sine';
    }
  }, [frequency, tension, mode]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    paramsRef.current.reducedMotion = mq.matches;
    const onMotionChange = (ev: MediaQueryListEvent) => {
      paramsRef.current.reducedMotion = ev.matches;
    };
    mq.addEventListener('change', onMotionChange);

    const observer = new IntersectionObserver(
      (entries) => {
        paramsRef.current.inView = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(container);

    let cancelled = false;
    const app = new Application();
    let initialized = false;
    let phase = 0;

    void (async () => {
      try {
        await app.init({
          resizeTo: container,
          background: '#0E0E0D',
          antialias: true,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          preference: 'webgl',
        });
      } catch {
        // Fallback to canvas/default renderer if WebGL context unavailable
        if (cancelled) return;
        await app.init({
          resizeTo: container,
          background: '#0E0E0D',
          antialias: true,
          autoDensity: true,
          resolution: 1,
        });
      }

      if (cancelled) {
        app.destroy(true);
        return;
      }

      initialized = true;
      app.canvas.style.display = 'block';
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(app.canvas);

      const waveGraphic = new Graphics();
      app.stage.addChild(waveGraphic);

      const drawFrame = (dtFrames: number) => {
        const p = paramsRef.current;
        if (!p.inView && phase > 0.1) return;

        const w = Math.max(app.renderer.width, 300);
        const h = Math.max(app.renderer.height, 260);
        if (!p.reducedMotion) {
          phase += dtFrames * (0.012 + p.frequency * 0.00055);
        }

        waveGraphic.clear();

        // Architectural subtle vertical calibration lines
        const gridCols = 8;
        for (let g = 1; g < gridCols; g++) {
          const gx = (w / gridCols) * g;
          waveGraphic.moveTo(gx, 0);
          waveGraphic.lineTo(gx, h);
        }
        waveGraphic.stroke({ color: 0xffffff, alpha: 0.045, width: 1 });

        const lines = Math.max(8, Math.min(34, Math.round(p.density)));
        const ampBase = 14 + p.tension * 0.68;
        const freqNorm = 0.008 + p.frequency * 0.00024;
        const px = p.pointerX * w;
        const py = p.pointerY * h;
        const steps = 64;

        for (let lineIdx = 0; lineIdx < lines; lineIdx++) {
          const ratio = lineIdx / Math.max(lines - 1, 1);
          const baseY = h * 0.14 + ratio * h * 0.72;
          const isLead = lineIdx === Math.floor(lines / 2);

          for (let s = 0; s <= steps; s++) {
            const x = (s / steps) * w;
            const normX = s / steps;
            const edgeFade = Math.sin(normX * Math.PI);

            let wave = 0;
            if (p.mode === 'harmonic') {
              wave =
                Math.sin(x * freqNorm + phase + lineIdx * 0.24) * ampBase * edgeFade +
                Math.cos(x * freqNorm * 2.1 - phase * 0.8 + ratio * 3.1) * (ampBase * 0.26) * edgeFade;
            } else if (p.mode === 'interference') {
              wave =
                Math.sin(x * freqNorm * 1.4 + phase + ratio * 5.2) *
                Math.cos(x * freqNorm * 0.6 - phase * 1.2) *
                ampBase *
                1.25 *
                edgeFade;
            } else {
              const raw = Math.sin(x * freqNorm * 1.6 + phase * 1.4 + lineIdx * 0.18);
              wave = Math.sign(raw) * Math.pow(Math.abs(raw), 0.55) * ampBase * 0.78 * edgeFade;
            }

            // Pointer magnetic acoustic displacement
            let pointerLift = 0;
            if (p.pointerInside) {
              const dx = x - px;
              const dy = baseY - py;
              const distSq = dx * dx + dy * dy;
              const influence = Math.exp(-distSq / 26000);
              pointerLift = influence * (dy >= 0 ? 1 : -1) * (26 + p.tension * 0.35);
            }

            const y = baseY + wave + pointerLift;
            if (s === 0) waveGraphic.moveTo(x, y);
            else waveGraphic.lineTo(x, y);
          }

          waveGraphic.stroke({
            color: isLead ? 0xff4d00 : 0xf3f1ec,
            alpha: isLead ? 0.96 : 0.14 + (1 - Math.abs(ratio - 0.5) * 2) * 0.32,
            width: isLead ? 2.2 : 1.1,
          });
        }
      };

      app.ticker.add((ticker) => {
        drawFrame(ticker.deltaTime);
      });
      drawFrame(1);
    })();

    return () => {
      cancelled = true;
      mq.removeEventListener('change', onMotionChange);
      observer.disconnect();
      if (initialized) {
        app.destroy(true);
      }
    };
  }, []);

  const applyPreset = (preset: WavePreset) => {
    setMode(preset.id);
    setTension(preset.tension);
    setDensity(preset.density);
    setFrequency(preset.frequency);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    paramsRef.current.pointerX = (e.clientX - rect.left) / Math.max(rect.width, 1);
    paramsRef.current.pointerY = (e.clientY - rect.top) / Math.max(rect.height, 1);
    paramsRef.current.pointerInside = true;
  };

  const handlePointerLeave = () => {
    paramsRef.current.pointerInside = false;
  };

  const computedHz = Math.round(110 + frequency * 3.8 + tension * 0.45);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
      {/* PixiJS Live Generative Canvas */}
      <div className="lg:col-span-8">
        <div
          className="relative h-[380px] w-full overflow-hidden rounded-2xl border border-[#141413]/15 bg-[#0E0E0D] sm:h-[440px]"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <div
            ref={hostRef}
            className="h-full w-full"
            aria-label="Campo acústico generativo interactivo en PixiJS"
          />
          <div className="pointer-events-none absolute top-4 left-5 flex items-center gap-2 text-xs text-[#F3F1EC]/70">
            <span className="font-mono text-[#FF4D00] tabular-nums">{computedHz} Hz</span>
            <span aria-hidden="true">·</span>
            <span>Mueve el puntero sobre la onda para modular la fase</span>
          </div>
        </div>
      </div>

      {/* Physical Parameter Rack */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#141413]/12 bg-[#FAF9F6] p-6 sm:p-7 lg:col-span-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#6B6860]">Perfil de síntesis</span>
            <button
              type="button"
              onClick={() => setAudioActive((v) => !v)}
              aria-pressed={audioActive}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                audioActive
                  ? 'border-[#FF4D00] bg-[#FF4D00] text-white'
                  : 'border-[#141413]/15 bg-white text-[#141413] hover:border-[#141413]/40'
              }`}
            >
              {audioActive ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{audioActive ? 'Silenciar tono' : 'Probar tono'}</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#EAE7DF] p-1">
            {WAVE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === preset.id
                    ? 'bg-[#141413] text-white'
                    : 'text-[#4F4D47] hover:text-[#141413]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-7 space-y-6">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <label htmlFor="pixi-tension" className="font-semibold text-[#141413]">
                  Tensión armónica
                </label>
                <span className="font-mono tabular-nums text-[#6B6860]">{tension}%</span>
              </div>
              <input
                id="pixi-tension"
                type="range"
                min={10}
                max={100}
                value={tension}
                onChange={(e) => setTension(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#FF4D00]"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <label htmlFor="pixi-density" className="font-semibold text-[#141413]">
                  Densidad de trazos
                </label>
                <span className="font-mono tabular-nums text-[#6B6860]">{density} líneas</span>
              </div>
              <input
                id="pixi-density"
                type="range"
                min={8}
                max={32}
                value={density}
                onChange={(e) => setDensity(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#FF4D00]"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <label htmlFor="pixi-frequency" className="font-semibold text-[#141413]">
                  Frecuencia portadora
                </label>
                <span className="font-mono tabular-nums text-[#FF4D00]">{computedHz} Hz</span>
              </div>
              <input
                id="pixi-frequency"
                type="range"
                min={10}
                max={100}
                value={frequency}
                onChange={(e) => setFrequency(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#FF4D00]"
              />
            </div>
          </div>
        </div>

        <p className="mt-7 border-t border-[#141413]/10 pt-4 text-xs leading-relaxed text-[#5C5952]">
          Renderizado vectorial acelerado por GPU con PixiJS y audio sintetizado en el navegador mediante Web Audio API.
        </p>
      </div>
    </div>
  );
};
