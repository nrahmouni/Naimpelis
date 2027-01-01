/**
 * @module src/components/sculta/ScultaWorldView
 * @description Sección "Sculta": estudio de escultura 3D integrado con las IA de
 * RiffanTV (Flux 3 → concepto, TRELLIS → imagen a GLB, Cosmos 3 Nano → entorno) y
 * con el motor Rust Sculta (WASM, modelado B-rep preciso como Blender por código).
 * Permite crear esculturas por prompt o por script Sculta, verlas en un visor 3D
 * (Three.js + OrbitControls), exportar .glb y guardarlas en una galería local.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Box,
  Code2,
  Download,
  Eye,
  Image,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Video,
  Zap,
} from "lucide-react";
import type { AppLanguage } from "../../types";
import { pickLang } from "../../utils/i18n";
import { triggerHaptic } from "../../utils/haptics";
import { Button, SegmentedControl } from "../ui/DesignSystem";
import { useScultaEngine } from "./useScultaEngine";

// Three.js está disponible como dependencia del proyecto (three ^0.187.0, @types/three).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

type ScultaSection = "studio" | "viewer" | "gallery";
type ScultaMode = "ai" | "code";

interface ScultaArtifact {
  id: string;
  title: string;
  prompt: string;
  source: "ai" | "code";
  conceptImage?: string; // data URI de la imagen de concepto (Flux 3 o preview Sculta)
  glbDataUri?: string; // data URI del modelo GLB (Trellis o motor Rust)
  worldPrompt?: string; // prompt del entorno (Cosmos 3 Nano)
  scultaCode?: string; // código Sculta (si source === 'code')
  createdAt: number;
}

const EMPTY_GALLERY: ScultaArtifact[] = [];

const t = (lang: AppLanguage, es: string, ca: string, en: string) =>
  pickLang(lang, { es, ca, en });

async function postAiHub(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: `invalid_json_http_${res.status}`, raw: text.slice(0, 300) };
  }
  return data;
}

function fileToDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function downloadDataUri(dataUri: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = dataUri;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function dataUriFromBytes(bytes: Uint8Array, mime: string): string {
  const base64 = btoa(String.fromCharCode(...bytes));
  return `data:${mime};base64,${base64}`;
}

export const ScultaWorldView: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const [section, setSection] = useState<ScultaSection>("studio");
  const [mode, setMode] = useState<ScultaMode>("ai");
  const [activeArtifact, setActiveArtifact] = useState<ScultaArtifact | null>(null);
  const [gallery, setGallery] = useState<ScultaArtifact[]>(EMPTY_GALLERY);
  const [loading, setLoading] = useState<{
    stage: "none" | "image" | "model" | "world" | "code";
    progress: number;
  }>({ stage: "none", progress: 0 });
  const [error, setError] = useState<string | null>(null);

  // Borradores
  const [draftPrompt, setDraftPrompt] = useState("");
  const [draftWorldPrompt, setDraftWorldPrompt] = useState("");
  const [scultaCode, setScultaCode] = useState(
    `base = box(3, 2, 0.5)\n  | mat("steel", color=(0.6, 0.65, 0.7), metallic=0.9)\n  | cut(cyl(0.35, 0.7), at=[(0,0,0)])\n  | cut(cyl(0.15, 0.7), at=[(-0.9,0,0), (0.9,0,0)])\n`
  );

  // Motor Sculta Rust (WASM)
  const sculta = useScultaEngine();

  // Three.js viewer refs
  const containerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  const title = t(lang, "Sculta", "Escultura 3D", "Scultura 3D");

  // ── Limpieza del contexto Three.js al desmontar ──
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── Render loop del visor 3D ──
  useEffect(() => {
    const glb = activeArtifact?.glbDataUri;
    if (section !== "viewer" || !glb || !containerRef.current) return;

    const container = containerRef.current;
    container.innerHTML = "";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0c10);
    scene.fog = new THREE.FogExp2(0x0b0c10, 0.015);

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight || 1,
      0.1,
      100
    );
    camera.position.set(2, 1.5, 3);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 0.5;
    controls.maxDistance = 12;

    const ambient = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(3, 5, 3);
    keyLight.castShadow = true;
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(0x7c9dff, 0.8);
    fillLight.position.set(-3, 1, 2);
    scene.add(fillLight);

    const rimLight = new THREE.SpotLight(0xff6b35, 1.2);
    rimLight.position.set(2, 4, -3);
    rimLight.angle = Math.PI / 6;
    rimLight.penumbra = 0.6;
    rimLight.castShadow = true;
    scene.add(rimLight);

    const grid = new THREE.GridHelper(12, 24, 0x222233, 0x111118);
    grid.position.y = 0;
    scene.add(grid);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(5, 4.6, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.6, metalness: 0.2 })
    );
    base.position.y = -0.06;
    base.receiveShadow = true;
    scene.add(base);

    let model: THREE.Object3D | null = null;
    const loader = new GLTFLoader();
    loader.parse(
      glb,
      "",
      (gltf) => {
        model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = maxDim > 0 ? 2.4 / maxDim : 1;
        model.scale.setScalar(scale);
        model.position.sub(center.multiplyScalar(scale));
        model.position.y += size.y * scale * 0.5;
        model.traverse((child) => {
          if (child.type === "Mesh") {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        scene.add(model);

        const radius = maxDim * scale * 1.4;
        camera.position.set(radius * 0.7, radius * 0.55, radius);
        controls.target.set(0, size.y * scale * 0.45, 0);
        controls.update();
      },
      (err) => {
        console.error("[sculta] error cargando GLB", err);
        setError("No se pudo cargar el modelo 3D.");
      }
    );

    const clock = new THREE.Clock();
    const animate = () => {
      rafRef.current = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight || 1;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      controls.dispose();
      renderer.dispose();
      container.innerHTML = "";
    };
  }, [section, activeArtifact?.glbDataUri, lang]);

  // ── Acciones IA ──
  const generateConcept = useCallback(async () => {
    if (!draftPrompt.trim()) {
      setError(
        t(
          lang,
          "Escribe una descripción de la escultura.",
          "Escriviu una descripció de l'escultura.",
          "Write a description of the sculpture."
        )
      );
      return;
    }
    setLoading({ stage: "image", progress: 0 });
    setError(null);
    try {
      const data = await postAiHub("/api/ai-hub/image", {
        prompt: draftPrompt,
        width: 1024,
        height: 1024,
        steps: 28,
      });
      if (!data.ok) {
        setError(String(data.error || "Error generando la imagen de concepto."));
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      const imageUrl =
        (data.image as string) ||
        (data.data_uri as string) ||
        (data.url as string) ||
        (typeof data.image_url === "string" ? data.image_url : undefined);
      if (!imageUrl) {
        setError("La IA no devolvió una imagen de concepto.");
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      const conceptUri = imageUrl.startsWith("data:")
        ? imageUrl
        : `data:image/png;base64,${imageUrl}`;
      setActiveArtifact({
        id: `sculta-${Date.now()}`,
        title: draftPrompt.slice(0, 40),
        prompt: draftPrompt,
        source: "ai",
        conceptImage: conceptUri,
        createdAt: Date.now(),
      });
      setLoading({ stage: "none", progress: 0 });
      setSection("viewer");
      triggerHaptic("light");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error inesperado generando el concepto."
      );
      setLoading({ stage: "none", progress: 0 });
    }
  }, [draftPrompt, lang, t]);

  const generateModel3d = useCallback(async () => {
    const art = activeArtifact;
    if (!art?.conceptImage) {
      setError(
        t(
          lang,
          "Genera primero la imagen de concepto.",
          "Genera primer la imatge de concepte.",
          "Generate the concept image first."
        )
      );
      return;
    }
    setLoading({ stage: "model", progress: 0 });
    try {
      const data = await postAiHub("/api/ai-hub/3d", { image: art.conceptImage });
      if (!data.ok) {
        setError(String(data.error || "Error generando el modelo 3D."));
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      const glb =
        (data.glb as string) ||
        (data.model as string) ||
        (data.data_uri as string) ||
        (data.url as string);
      if (!glb) {
        setError("TRELLIS no devolvió un modelo 3D.");
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      const glbUri = glb.startsWith("data:") ? glb : `data:model/gltf-binary;base64,${glb}`;
      setActiveArtifact((prev) => (prev ? { ...prev, glbDataUri: glbUri } : prev));
      setLoading({ stage: "none", progress: 0 });
      triggerHaptic("medium");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error inesperado creando el modelo 3D."
      );
      setLoading({ stage: "none", progress: 0 });
    }
  }, [activeArtifact?.conceptImage, lang, t]);

  const generateWorld = useCallback(async () => {
    if (!draftWorldPrompt.trim()) {
      setError(
        t(
          lang,
          "Escribe una descripción del entorno.",
          "Escriviu una descripció de l'entorn.",
          "Write a description of the environment."
        )
      );
      return;
    }
    setLoading({ stage: "world", progress: 0 });
    try {
      const data = await postAiHub("/api/ai-hub/cosmos", { prompt: draftWorldPrompt });
      if (!data.ok) {
        setError(String(data.error || "Error generando el entorno."));
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      const worldUrl =
        (data.video as string) ||
        (data.world as string) ||
        (data.url as string) ||
        (data.data_uri as string);
      if (!worldUrl) {
        setError("Cosmos 3 Nano no devolvió un entorno.");
        setLoading({ stage: "none", progress: 0 });
        return;
      }
      setActiveArtifact((prev) =>
        prev ? { ...prev, worldPrompt: draftWorldPrompt } : prev
      );
      setLoading({ stage: "none", progress: 0 });
      triggerHaptic("light");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error inesperado generando el entorno."
      );
      setLoading({ stage: "none", progress: 0 });
    }
  }, [draftWorldPrompt, lang, t]);

  // ── Acciones motor Sculta Rust (código) ──
  const loadScultaEngine = useCallback(() => {
    void sculta.load();
  }, [sculta.load]);

  const generateFromScultaCode = useCallback(async () => {
    if (!scultaCode.trim()) {
      setError(
        t(
          lang,
          "Escribe un script Sculta.",
          "Escriviu un script Sculta.",
          "Write a Sculta script."
        )
      );
      return;
    }
    if (sculta.state.status !== "ready" && sculta.state.status !== "idle") {
      setError("El motor Sculta no está listo. Cárgalo primero.");
      return;
    }
    await sculta.load();
    if (sculta.state.status !== "ready") {
      setError(sculta.state.error || "El motor Sculta no pudo cargarse.");
      return;
    }

    setLoading({ stage: "code", progress: 0 });
    setError(null);

    // 1) Vista previa PNG (4 vistas de estudio)
    const pngBytes = await sculta.renderPng(scultaCode, 512);
    if (!pngBytes) {
      setLoading({ stage: "none", progress: 0 });
      return;
    }
    const previewUri = dataUriFromBytes(pngBytes, "image/png");

    // 2) Exportar a GLB
    const glbBytes = await sculta.exportToGlb(scultaCode);
    if (!glbBytes) {
      setLoading({ stage: "none", progress: 0 });
      return;
    }
    const glbUri = dataUriFromBytes(glbBytes, "model/gltf-binary");

    setActiveArtifact({
      id: `sculta-code-${Date.now()}`,
      title: `Esculta-${Date.now().toString(36)}`,
      prompt: scultaCode.slice(0, 60),
      source: "code",
      conceptImage: previewUri,
      glbDataUri: glbUri,
      scultaCode,
      createdAt: Date.now(),
    });
    setLoading({ stage: "none", progress: 0 });
    setSection("viewer");
    triggerHaptic("medium");
  }, [scultaCode, sculta, t]);

  // ── Galería ──
  const saveArtifact = useCallback(() => {
    if (!activeArtifact) return;
    setGallery((prev) => {
      const exists = prev.some((a) => a.id === activeArtifact!.id);
      if (exists) return prev;
      return [activeArtifact!, ...prev].slice(0, 40);
    });
    setSection("gallery");
    triggerHaptic("light");
  }, [activeArtifact]);

  const openArtifact = useCallback((a: ScultaArtifact) => {
    setActiveArtifact(a);
    setSection("viewer");
  }, []);

  const deleteArtifact = useCallback((id: string) => {
    setGallery((prev) => prev.filter((a) => a.id !== id));
    if (activeArtifact?.id === id) setActiveArtifact(null);
    triggerHaptic("light");
  }, [activeArtifact?.id]);

  const resetStudio = useCallback(() => {
    setDraftPrompt("");
    setDraftWorldPrompt("");
    setScultaCode(
      `base = box(3, 2, 0.5)\n  | mat("steel", color=(0.6, 0.65, 0.7), metallic=0.9)\n  | cut(cyl(0.35, 0.7), at=[(0,0,0)])\n  | cut(cyl(0.15, 0.7), at=[(-0.9,0,0), (0.9,0,0)])\n`
    );
    setError(null);
    setLoading({ stage: "none", progress: 0 });
    setSection("studio");
    setMode("ai");
  }, []);

  const isLoading = loading.stage !== "none";

  return (
    <div className="sculta-root min-h-screen flex flex-col bg-[#050608] text-[#E8EAED]">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-[#161922]/60 bg-[#050608]/80 backdrop-blur">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7c3aed] to-[#2563eb] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold tracking-tight text-[#F3F4F6] text-lg">{title}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={resetStudio}
              disabled={isLoading}
              className="text-xs px-3 py-1.5"
            >
              <RefreshCw className="w-3 h-3 mr-1.5" /> {t(lang, "Nueva", "Nova", "New")}
            </Button>
            <Button
              onClick={() => setSection("gallery")}
              className="text-xs px-3 py-1.5"
            >
              <Image className="w-3 h-3 mr-1.5" /> {t(lang, "Galería", "Galeria", "Gallery")}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col overflow-hidden">
        {/* ── Estudio de creación ── */}
        {section === "studio" && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-10">
            <div className="max-w-4xl mx-auto">
              <div className="mb-8">
                <span className="text-xs font-semibold text-[#7c3aed] tracking-wider uppercase">
                  {t(lang, "Estudio de escultura", "Estudi d'escultura", "Sculpture studio")}
                </span>
                <h1 className="mt-1 text-3xl font-extrabold text-white tracking-tight sm:text-4xl">
                  {t(lang, "Crea esculturas 3D con IA o código", "Crea escultures 3D amb IA o codi", "Create 3D sculptures with AI or code")}
                </h1>
                <p className="mt-3 text-[#9CA3AF] leading-relaxed max-w-2xl">
                  {t(lang, "IA: describe la pieza y genera el concepto con Flux 3, conviértelo a modelo 3D con TRELLIS y añade un entorno con Cosmos 3 Nano. Código: escribe un script Sculta (modelado B-rep preciso como Blender por código) y exporta directo a GLB con el motor Rust.", "IA: descriguï la peça i genera el concepte amb Flux 3, converteix-lo a model 3D amb TRELLIS i afegeix un entorn amb Cosmos 3 Nano. Codi: escriviu un script Sculta (modelat B-rep precis com Blender per codi) i exporta directe a GLB amb el motor Rust.", "AI: describe the piece and generate the concept with Flux 3, convert it to a 3D model with TRELLIS and add an environment with Cosmos 3 Nano. Code: write a Sculta script (precise B-rep modeling like Blender via code) and export directly to GLB with the Rust engine.")}
                </p>
              </div>

              {/* Modo: IA vs Código */}
              <div className="mb-6 rounded-xl border border-[#252933]/60 bg-[#0B0D11]/40 p-1">
                <SegmentedControl<ScultaMode>
                  value={mode}
                  onChange={setMode}
                  options={[
                    { id: "ai", label: t(lang, "IA (prompt)", "IA (prompt)", "AI (prompt)"), icon: <Zap className="w-4 h-4" /> },
                    { id: "code", label: t(lang, "Código Sculta", "Codi Sculta", "Sculta Code"), icon: <Code2 className="w-4 h-4" /> },
                  ] as const}
                />
              </div>

              {/* ── Columna IA ── */}
              {mode === "ai" && (
                <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-sm font-semibold text-[#D1D5DB]">
                        <Zap className="w-4 h-4 text-[#7c3aed]" />
                        {t(lang, "Prompt de escultura", "Prompt d'escultura", "Sculpture prompt")}
                      </label>
                      <textarea
                        value={draftPrompt}
                        onChange={(e) => setDraftPrompt(e.target.value)}
                        placeholder="Ej: busto de león en mármol blanco, detalles tallados a mano, estilo renacentista"
                        rows={4}
                        className="w-full rounded-xl bg-[#0B0D11] border border-[#252933]/60 p-4 text-sm text-[#E5E7EB] focus:ring-2 focus:ring-[#7c3aed]/50 outline-none transition-colors resize-none"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-sm font-semibold text-[#D1D5DB]">
                        <Video className="w-4 h-4 text-[#7c3aed]" />
                        {t(lang, "Entorno / mundo (opcional)", "Entorn / món (opcional)", "Environment / world (optional)")}
                      </label>
                      <textarea
                        value={draftWorldPrompt}
                        onChange={(e) => setDraftWorldPrompt(e.target.value)}
                        placeholder="Ej: estudio de escultor con luz cenital, polvo de mármol, caballete"
                        rows={3}
                        className="w-full rounded-xl bg-[#0B0D11] border border-[#252933]/60 p-4 text-sm text-[#E5E7EB] focus:ring-2 focus:ring-[#7c3aed]/50 outline-none transition-colors resize-none"
                      />
                    </div>

                    <div className="space-y-3">
                      <Button
                        onClick={generateConcept}
                        disabled={isLoading || !draftPrompt.trim()}
                        className="w-full bg-gradient-to-r from-[#7c3aed] to-[#2563eb] text-white font-bold py-4 rounded-xl shadow-lg shadow-[#7c3aed]/25 hover:shadow-[#7c3aed]/40 transition-all"
                      >
                        {loading.stage === "image" ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> {t(lang, "Generando concepto…", "Generant concepte…", "Generating concept…")}
                          </>
                        ) : (
                          <>
                            <Image className="w-5 h-5 mr-2" /> {t(lang, "1 · Generar concepto (Flux 3)", "1 · Generar concepte (Flux 3)", "1 · Generate concept (Flux 3)")}
                          </>
                        )}
                      </Button>

                      <Button
                        onClick={generateModel3d}
                        disabled={isLoading || !activeArtifact?.conceptImage}
                        className="w-full border border-[#252933] bg-[#0B0D11]/60 text-[#E5E7EB] font-bold py-4 rounded-xl hover:bg-[#11131b] transition-colors"
                      >
                        {loading.stage === "model" ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> {t(lang, "Creando modelo 3D…", "Creant model 3D…", "Creating 3D model…")}
                          </>
                        ) : (
                          <>
                            <Play className="w-5 h-5 mr-2" /> {t(lang, "2 · Convertir a modelo 3D (TRELLIS)", "2 · Converteix a model 3D (TRELLIS)", "2 · Convert to 3D model (TRELLIS)")}
                          </>
                        )}
                      </Button>

                      <Button
                        onClick={generateWorld}
                        disabled={isLoading || !draftWorldPrompt.trim()}
                        className="w-full border border-[#252933] bg-[#0B0D11]/60 text-[#E5E7EB] font-bold py-4 rounded-xl hover:bg-[#11131b] transition-colors"
                      >
                        {loading.stage === "world" ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> {t(lang, "Generando entorno…", "Generant entorn…", "Generating environment…")}
                          </>
                        ) : (
                          <>
                            <Video className="w-5 h-5 mr-2" /> {t(lang, "3 · Añadir entorno (Cosmos 3 Nano)", "3 · Afegir entorn (Cosmos 3 Nano)", "3 · Add environment (Cosmos 3 Nano)")}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-xl border border-[#252933]/70 bg-[#0B0D11] overflow-hidden shadow-xl aspect-[1/1]">
                      {activeArtifact?.conceptImage ? (
                        <img src={activeArtifact.conceptImage} alt="Concepto" className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex flex-col items-center justify-center h-[300px] text-[#6B7280]">
                          <Eye className="w-10 h-10 opacity-30 mb-3" />
                          <span className="text-sm">{t(lang, "Aquí aparecerá el concepto generado", "Aquí apareixerà el concepte generat", "The generated concept will appear here")}</span>
                        </div>
                      )}
                    </div>
                    {error && (
                      <div className="rounded-xl bg-[#7f1d1d]/10 border border-[#991b1b]/40 p-4 text-sm text-[#FCA5A5]">
                        {error}
                      </div>
                    )}
                    <Button
                      onClick={saveArtifact}
                      disabled={!activeArtifact || isLoading}
                      className="w-full bg-[#0B0D11] border border-[#252933] text-[#E5E7EB] font-bold py-3 rounded-xl hover:bg-[#11131b] transition-colors"
                    >
                      <Download className="w-4 h-4 mr-2" /> {t(lang, "Guardar en galería", "Desar a la galeria", "Save to gallery")}
                    </Button>
                  </div>
                </div>
              )}

              {/* ── Columna Código Sculta ── */}
              {mode === "code" && (
                <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
                  <div className="space-y-5">
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-sm font-semibold text-[#D1D5DB]">
                        <Code2 className="w-4 h-4 text-[#7c3aed]" />
                        {t(lang, "Script Sculta (modelado B-rep)", "Script Sculta (modelat B-rep)", "Sculta script (B-rep modeling)")}
                      </label>
                      <textarea
                        value={scultaCode}
                        onChange={(e) => setScultaCode(e.target.value)}
                        spellCheck={false}
                        rows={14}
                        className="w-full font-mono text-xs rounded-xl bg-[#0B0D11] border border-[#252933]/60 p-4 text-[#E5E7EB] focus:ring-2 focus:ring-[#7c3aed]/50 outline-none transition-colors resize-none"
                      />
                    </div>

                    <div className="space-y-3">
                      <Button
                        onClick={loadScultaEngine}
                        disabled={sculta.state.status === "loading"}
                        className="w-full border border-[#252933] bg-[#0B0D11]/60 text-[#E5E7EB] font-bold py-3 rounded-xl hover:bg-[#11131b] transition-colors"
                      >
                        {sculta.state.status === "loading" ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin mr-2" /> {t(lang, "Cargando motor…", "Carregant motor…", "Loading engine…")}
                          </>
                        ) : (
                          <>
                            <Box className="w-4 h-4 mr-2" /> {t(lang, "Cargar motor Sculta (WASM)", "Carregar motor Sculta (WASM)", "Load Sculta engine (WASM)")}
                          </>
                        )}
                      </Button>

                      <Button
                        onClick={generateFromScultaCode}
                        disabled={
                          isLoading ||
                          !scultaCode.trim() ||
                          sculta.state.status !== "ready"
                        }
                        className="w-full bg-gradient-to-r from-[#7c3aed] to-[#2563eb] text-white font-bold py-4 rounded-xl shadow-lg shadow-[#7c3aed]/25 hover:shadow-[#7c3aed]/40 transition-all"
                      >
                        {loading.stage === "code" ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin mr-2" /> {t(lang, "Generando desde código…", "Generant des del codi…", "Generating from code…")}
                          </>
                        ) : (
                          <>
                            <Play className="w-5 h-5 mr-2" /> {t(lang, "Generar modelo 3D desde script (Rust WASM)", "Generar model 3D des del script (Rust WASM)", "Generate 3D model from script (Rust WASM)")}
                          </>
                        )}
                      </Button>

                      {sculta.state.status === "error" && (
                        <div className="rounded-xl bg-[#7f1d1d]/10 border border-[#991b1b]/40 p-4 text-sm text-[#FCA5A5]">
                          {sculta.state.error}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-xl border border-[#252933]/70 bg-[#0B0D11] overflow-hidden shadow-xl aspect-[1/1]">
                      {activeArtifact?.source === "code" && activeArtifact?.conceptImage ? (
                        <img src={activeArtifact.conceptImage} alt="Previsualización Sculta" className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex flex-col items-center justify-center h-[300px] text-[#6B7280]">
                          <Eye className="w-10 h-10 opacity-30 mb-3" />
                          <span className="text-sm">{t(lang, "Previsualización del modelo generado", "Previsualització del model generat", "Generated model preview")}</span>
                        </div>
                      )}
                    </div>
                    {error && (
                      <div className="rounded-xl bg-[#7f1d1d]/10 border border-[#991b1b]/40 p-4 text-sm text-[#FCA5A5]">
                        {error}
                      </div>
                    )}
                    <Button
                      onClick={saveArtifact}
                      disabled={!activeArtifact || isLoading}
                      className="w-full bg-[#0B0D11] border border-[#252933] text-[#E5E7EB] font-bold py-3 rounded-xl hover:bg-[#11131b] transition-colors"
                    >
                      <Download className="w-4 h-4 mr-2" /> {t(lang, "Guardar en galería", "Desar a la galeria", "Save to gallery")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Visor 3D (escultura) ── */}
        {section === "viewer" && activeArtifact && (
          <div className="flex-1 relative bg-[#050608]">
            <div className="absolute inset-0 z-10 flex items-end justify-between p-6 pointer-events-none lg:p-10">
              <div className="flex gap-3 pointer-events-auto">
                <Button variant="ghost" size="sm" onClick={() => setSection("studio")}>
                  <ArrowRight className="w-4 h-4 rotate-180 mr-1.5" /> {t(lang, "Volver al estudio", "Tornar a l'estudi", "Back to studio")}
                </Button>
                <Button
                  onClick={() =>
                    downloadDataUri(
                      activeArtifact.glbDataUri!,
                      `${activeArtifact.title.replace(/[^a-z0-9]/gi, "_")}.glb`
                    )
                  }
                  className="text-xs px-3 py-1.5"
                >
                  <Download className="w-3 h-3 mr-1.5" /> GLB
                </Button>
              </div>
            </div>
            <div ref={containerRef} className="absolute inset-0" />
            <div className="absolute bottom-6 left-6 z-20 flex flex-col gap-2 pointer-events-none">
              <span className="px-3 py-1 rounded-full bg-[#0B0D11]/80 border border-[#252933]/50 text-xs text-[#9CA3AD] backdrop-blur pointer-events-auto select-none">
                Orbit: arrastra · Zoom: rueda · Enfoque: clic
              </span>
              <span className="px-3 py-1 rounded-full bg-[#0B0D11]/80 border border-[#252933]/50 text-xs text-[#9CA3AD] backdrop-blur pointer-events-auto select-none">
                {activeArtifact.title} ({activeArtifact.source === "code" ? t(lang, "código", "codi", "code") : t(lang, "IA", "IA", "AI")})
              </span>
            </div>
            {error && (
              <div className="absolute top-6 left-6 z-30 rounded-xl bg-[#7f1d1d]/10 border border-[#991b1b]/40 p-4 text-sm text-[#FCA5A5] pointer-events-auto">
                {error}
              </div>
            )}
          </div>
        )}

        {/* ── Galería ── */}
        {section === "gallery" && (
          <div className="flex-1 overflow-y-auto p-6 lg:p-10">
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <span className="text-xs font-semibold text-[#7c3aed] tracking-wider uppercase">
                    {t(lang, "Galería de esculturas", "Galeria d'escultures", "Sculpture gallery")}
                  </span>
                  <h2 className="mt-1 text-2xl font-extrabold text-white">{t(lang, "Tu colección 3D", "La vostra col·lecció 3D", "Your 3D collection")}</h2>
                </div>
                {gallery.length === 0 && (
                  <Button variant="ghost" onClick={() => setSection("studio")}>
                    {t(lang, "Crear primera escultura", "Crear primera escultura", "Create first sculpture")}
                  </Button>
                )}
              </div>

              {gallery.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-[#6B7280] rounded-2xl border-2 border-dashed border-[#252933]/50 bg-[#0B0D11]/30">
                  <Sparkles className="w-12 h-12 opacity-30 mb-4" />
                  <p className="text-lg font-medium">{t(lang, "Aún no hay esculturas guardadas.", "Encara no hi ha escultures desades.", "No sculptures saved yet.")}</p>
                  <p className="mt-2 text-sm">{t(lang, "Crea tu primera pieza en el estudio.", "Crea la teva primera peça a l'estudi.", "Create your first piece in the studio.")}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                  {gallery.map((a) => (
                    <div
                      key={a.id}
                      className="group rounded-xl border border-[#252933]/60 bg-[#0B0D11]/60 overflow-hidden hover:border-[#7c3aed]/50 transition-all cursor-pointer"
                      onClick={() => openArtifact(a)}
                    >
                      <div className="relative aspect-[4/3] overflow-hidden">
                        {a.conceptImage ? (
                          <img src={a.conceptImage} alt={a.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#11131b] text-[#4B5563]">
                            <Box className="w-10 h-10 opacity-50" />
                          </div>
                        )}
                        <div className="absolute top-3 right-3 flex gap-2">
                          <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); deleteArtifact(a.id); }} className="p-1.5">
                            <Trash2 className="w-4 h-4 text-[#FCA5A5]" />
                          </Button>
                          {a.glbDataUri && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadDataUri(a.glbDataUri!, `${a.title}.glb`);
                              }}
                              className="p-1.5"
                            >
                              <Download className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="p-4">
                        <h3 className="font-bold text-[#E5E7EB] text-sm leading-tight group-hover:text-[#7c3aed] transition-colors">{a.title}</h3>
                        <p className="mt-1 text-xs text-[#9CA3AD] truncate">{a.prompt}</p>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="text-xs font-mono text-[#6B7280]">
                            {a.glbDataUri ? "Model 3D listo" : "Solo concepto"}
                          </span>
                          <span className="text-xs text-[#6B7280]">
                            {new Date(a.createdAt).toLocaleDateString(
                              lang === "ca" ? "ca-ES" : lang === "en" ? "en-US" : "es-ES",
                              { day: "numeric", month: "short" }
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default ScultaWorldView;
