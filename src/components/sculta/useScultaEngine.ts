/**
 * @module src/components/sculta/useScultaEngine
 * @description Gestor del motor de modelado 3D Sculta (motor Rust, WASM, 3 MB).
 * Proporciona una sesión transaccional para evaluar scripts Sculta (modelado B-rep
 * preciso, alternativo a Blender por código) y exportar a GLB/PNG para el visor
 * Three.js de la sección Sculta.
 *
 * El WASM se carga una sola vez (cacheado por la librería sculta-3d) desde
 * public/sculta/sculta.wasm.
 */

import React, { useCallback, useState } from "react";
import {
  loadSculta,
  exportMesh,
  renderPng,
  getSpec,
  type ScultaEngine,
  type ScultaSession,
  type ScultaObservation,
  type ScultaExportFormat,
} from "sculta-3d";

const WASM_URL = "/sculta/sculta.wasm";

export interface ScultaEngineState {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
}

export interface UseScultaEngineReturn {
  engine: ScultaEngine | null;
  session: ScultaSession | null;
  state: ScultaEngineState;
  /** Carga el engine WASM (lazy, cacheado). */
  load: () => Promise<void>;
  /** Evalúa un script Sculta y devuelve la observación. */
  eval: (code: string) => Promise<ScultaObservation | null>;
  /** Exporta un script Sculta a GLB bytes (Uint8Array). */
  exportToGlb: (code: string) => Promise<Uint8Array | null>;
  /** Renderiza un script Sculta a PNG bytes (estudio 4 vistas). */
  renderPng: (code: string, size?: number) => Promise<Uint8Array | null>;
  /** Devuelve la especificación del lenguaje Sculta. */
  spec: () => Promise<string | null>;
  /** Limpia la sesión actual (nueva sesión vacía). */
  reset: () => void;
  /** Libera el engine y la sesión de memoria WASM. */
  free: () => void;
}

let loadPromise: Promise<ScultaEngine> | null = null;
let cachedEngine: ScultaEngine | null = null;

/** Hook de estado simple (extraído para poder llamarlo antes del return). */
function useEngineState(): ScultaEngineState {
  return useState<ScultaEngineState>({ status: "idle", error: null })[0];
}

/**
 * Hook para el motor Sculta WASM. Sólo debe usarse en el cliente (navegador).
 */
export function useScultaEngine(): UseScultaEngineReturn {
  const state = useEngineState();
  const [engine, setEngine] = useState<ScultaEngine | null>(null);
  const [session, setSession] = useState<ScultaSession | null>(null);
  const [, setState] = useState<ScultaEngineState>(state);

  const load = useCallback(async () => {
    if (engine || loadPromise) return;
    setState({ status: "loading", error: null });
    try {
      const eng = await (loadPromise ??= loadSculta(WASM_URL));
      loadPromise = null;
      cachedEngine = eng;
      setEngine(eng);
      const sess = eng.createSession();
      setSession(sess);
      setState({ status: "ready", error: null });
    } catch (err) {
      loadPromise = null;
      const msg = err instanceof Error ? err.message : "Error cargando el motor Sculta WASM.";
      setState({ status: "error", error: msg });
      console.error("[sculta] motor WASM:", err);
    }
  }, [engine]);

  const evalCode = useCallback(
    async (code: string): Promise<ScultaObservation | null> => {
      if (!session) return null;
      try {
        return session.eval(code);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error evaluando el script Sculta.";
        setState({ status: "error", error: msg });
        console.error("[sculta] eval:", err);
        return null;
      }
    },
    [session]
  );

  const exportToGlb = useCallback(
    async (code: string): Promise<Uint8Array | null> => {
      try {
        return await exportMesh(code, "glb", { wasm: WASM_URL });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error exportando a GLB.";
        setState({ status: "error", error: msg });
        console.error("[sculta] exportMesh:", err);
        return null;
      }
    },
    []
  );

  const renderPngCode = useCallback(
    async (code: string, size = 512): Promise<Uint8Array | null> => {
      try {
        return await renderPng(code, size, { wasm: WASM_URL });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error renderizando PNG.";
        setState({ status: "error", error: msg });
        console.error("[sculta] renderPng:", err);
        return null;
      }
    },
    []
  );

  const getSpecCode = useCallback(async (): Promise<string | null> => {
    try {
      return await getSpec({ wasm: WASM_URL });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error obteniendo la especificación.";
      setState({ status: "error", error: msg });
      console.error("[sculta] spec:", err);
      return null;
    }
  }, []);

  const reset = useCallback(() => {
    if (engine) {
      try {
        const sess = engine.createSession();
        setSession(sess);
        setState((prev) => ({ ...prev, error: null }));
      } catch {
        // no-op
      }
    }
  }, [engine]);

  const free = useCallback(() => {
    try {
      session?.free();
    } catch {
      // no-op
    }
    setEngine(null);
    setSession(null);
    setState({ status: "idle", error: null });
  }, [engine, session]);

  return {
    engine,
    session,
    state,
    load,
    eval: evalCode,
    exportToGlb,
    renderPng: renderPngCode,
    spec: getSpecCode,
    reset,
    free,
  };
}

export type { ScultaEngine, ScultaSession, ScultaObservation, ScultaExportFormat };
