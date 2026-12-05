import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, Compass, Layers, Plus, Sparkles } from 'lucide-react';
import type { FootballMatchDetails } from '../../types';

export interface TacticalPitchPlayer {
  name?: string;
  jersey?: string | number;
  shirtNumber?: string | number;
  x?: number;
  y?: number;
  rating?: string | number;
}

function detectSoftwareWebGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const vendor = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(vendor);
  } catch {
    return false;
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.dispose();
      });
    } else if (mat) {
      const std = mat as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.dispose();
    }
  });
}

function createPitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Mowed grass alternating stripes
    const stripes = 14;
    const sw = canvas.width / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#114228' : '#154D2F';
      ctx.fillRect(i * sw, 0, sw + 1, canvas.height);
    }
    ctx.strokeStyle = 'rgba(244, 244, 245, 0.84)';
    ctx.lineWidth = 4;
    const pad = 28;
    const w = canvas.width - pad * 2;
    const h = canvas.height - pad * 2;
    ctx.strokeRect(pad, pad, w, h);
    // Halfway line + center circle
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, pad);
    ctx.lineTo(canvas.width / 2, canvas.height - pad);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 76, 0, Math.PI * 2);
    ctx.stroke();
    // Penalty areas
    ctx.strokeRect(pad, canvas.height / 2 - 145, 138, 290);
    ctx.strokeRect(canvas.width - pad - 138, canvas.height / 2 - 145, 138, 290);
    ctx.strokeRect(pad, canvas.height / 2 - 64, 48, 128);
    ctx.strokeRect(canvas.width - pad - 48, canvas.height / 2 - 64, 48, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDorsalSprite(shirt: string, colorHex: string, name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorHex;
    ctx.beginPath();
    ctx.arc(64, 48, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shirt || '•', 64, 49);

    ctx.fillStyle = 'rgba(9, 10, 15, 0.85)';
    ctx.fillRect(6, 86, 116, 28);
    ctx.fillStyle = '#F4F4F5';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(name.split(' ').slice(-1)[0].slice(0, 11), 64, 101);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.4, 4.4, 1);
  return sprite;
}

function layoutTeamOnHalf(
  players: TacticalPitchPlayer[],
  side: 'home' | 'away'
): Array<{ player: TacticalPitchPlayer; x: number; z: number }> {
  const list = players.slice(0, 11);
  if (list.length === 0) return [];
  const sign = side === 'home' ? -1 : 1;
  const rows = [1, 4, 3, 3];
  const out: Array<{ player: TacticalPitchPlayer; x: number; z: number }> = [];
  let cursor = 0;

  rows.forEach((count, rowIdx) => {
    const rowPlayers = list.slice(cursor, cursor + count);
    cursor += count;
    const xBase = [24, 16, 9, 3.2][rowIdx] * sign;
    rowPlayers.forEach((p, idx) => {
      const spread = rowPlayers.length === 1 ? 0 : (idx / (rowPlayers.length - 1) - 0.5) * 26;
      const customX = typeof p.x === 'number' ? (p.x - 0.5) * 52 : xBase;
      const customZ = typeof p.y === 'number' ? (p.y - 0.5) * 32 : spread;
      out.push({
        player: p,
        x: typeof p.x === 'number' ? customX : xBase,
        z: typeof p.y === 'number' ? customZ : spread,
      });
    });
  });
  return out;
}

type PitchCameraPreset = 'tv_master' | 'tactical_top' | 'corner_south' | 'goal_behind';

const PITCH_CAMERAS: Record<PitchCameraPreset, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  tv_master: { label: 'TV Master', pos: [0, 34, 42], target: [0, 0, 0] },
  tactical_top: { label: 'Táctica Cenital', pos: [0, 58, 6], target: [0, 0, 0] },
  corner_south: { label: 'Córner Sur', pos: [-34, 16, 26], target: [6, 1, -2] },
  goal_behind: { label: 'Portería', pos: [-40, 10, 0], target: [10, 1, 0] },
};

export interface TacticalPitch3DStageProps {
  details: FootballMatchDetails;
  homePlayers: TacticalPitchPlayer[];
  awayPlayers: TacticalPitchPlayer[];
  onFallback2D: () => void;
}

export const TacticalPitch3DStage: React.FC<TacticalPitch3DStageProps> = ({
  details,
  homePlayers,
  awayPlayers,
  onFallback2D,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [camPreset, setCamPreset] = useState<PitchCameraPreset>('tv_master');
  const [dockOpen, setDockOpen] = useState(true);
  const [fpsText, setFpsText] = useState('60 FPS');
  const camPresetRef = useRef<PitchCameraPreset>(camPreset);
  camPresetRef.current = camPreset;

  const homeColor = '#3B82F6';
  const awayColor = '#EF4444';

  const positionedHome = useMemo(() => layoutTeamOnHalf(homePlayers, 'home'), [homePlayers]);
  const positionedAway = useMemo(() => layoutTeamOnHalf(awayPlayers, 'away'), [awayPlayers]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallback2D();
      return;
    }

    const isSwGl = detectSoftwareWebGl(renderer);
    renderer.setPixelRatio(isSwGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 380);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      onFallback2D();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070A10');
    scene.fog = new THREE.Fog('#070A10', 65, 130);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(
      44,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 380),
      0.5,
      200
    );
    camera.position.set(0, 34, 42);

    const hemi = new THREE.HemisphereLight('#DBEAFE', '#0F291A', 0.85);
    const dirLight = new THREE.DirectionalLight('#FFFFFF', 1.35);
    dirLight.position.set(22, 42, 26);
    scene.add(hemi, dirLight);

    // Pitch surface
    const pitchTex = createPitchTexture();
    const pitchGeo = new THREE.PlaneGeometry(62, 40);
    const pitchMat = new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.84, metalness: 0.06 });
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
    pitchMesh.rotation.x = -Math.PI / 2;
    scene.add(pitchMesh);

    // Stadium surround rim
    const rimGeo = new THREE.BoxGeometry(68, 1.2, 46);
    const rimMat = new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.7, metalness: 0.25 });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = -0.65;
    scene.add(rimMesh);

    // Procedural goals (left & right)
    const goalMat = new THREE.MeshStandardMaterial({ color: '#F4F4F5', metalness: 0.5, roughness: 0.35 });
    const addGoal = (xPos: number) => {
      const g = new THREE.Group();
      const postGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.8, 8);
      const barGeo = new THREE.CylinderGeometry(0.14, 0.14, 7.4, 8);
      const p1 = new THREE.Mesh(postGeo, goalMat);
      p1.position.set(0, 1.4, -3.7);
      const p2 = new THREE.Mesh(postGeo, goalMat);
      p2.position.set(0, 1.4, 3.7);
      const bar = new THREE.Mesh(barGeo, goalMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(0, 2.8, 0);
      g.add(p1, p2, bar);
      g.position.set(xPos, 0, 0);
      scene.add(g);
    };
    addGoal(-29.2);
    addGoal(29.2);

    // Player pawns + dorsal sprites
    const pawnGeo = new THREE.CapsuleGeometry(0.58, 1.15, 6, 12);
    const homeMat = new THREE.MeshStandardMaterial({ color: homeColor, roughness: 0.4, metalness: 0.25 });
    const awayMat = new THREE.MeshStandardMaterial({ color: awayColor, roughness: 0.4, metalness: 0.25 });

    const addPlayerGroup = (
      items: Array<{ player: TacticalPitchPlayer; x: number; z: number }>,
      mat: THREE.MeshStandardMaterial,
      colorHex: string
    ) => {
      for (const item of items) {
        const mesh = new THREE.Mesh(pawnGeo, mat);
        mesh.position.set(item.x, 1.15, item.z);
        scene.add(mesh);
        const sprite = createDorsalSprite(
          String(item.player.shirtNumber || ''),
          colorHex,
          item.player.name || ''
        );
        sprite.position.set(item.x, 3.7, item.z);
        scene.add(sprite);
      }
    };
    addPlayerGroup(positionedHome, homeMat, homeColor);
    addPlayerGroup(positionedAway, awayMat, awayColor);

    // Match ball with animated parabolic pass arc
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.3, metalness: 0.1 })
    );
    scene.add(ball);

    const trailPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 36; i += 1) {
      const t = i / 36;
      const x = THREE.MathUtils.lerp(-14, 16, t);
      const z = Math.sin(t * Math.PI * 2) * 8;
      const y = 0.6 + Math.sin(t * Math.PI) * 5.2;
      trailPoints.push(new THREE.Vector3(x, y, z));
    }
    const trailCurve = new THREE.CatmullRomCurve3(trailPoints);
    const trailLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(trailCurve.getPoints(48)),
      new THREE.LineBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.55 })
    );
    scene.add(trailLine);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(220, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const targetVec = new THREE.Vector3(0, 0, 0);
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let frameCounter = 0;
    let fpsWindowStart = lastTs;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!reducedMotion) elapsed += dt;

      const preset = PITCH_CAMERAS[camPresetRef.current];
      camera.position.x = THREE.MathUtils.damp(camera.position.x, preset.pos[0], 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, preset.pos[1], 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, preset.pos[2], 4.2, dt);
      targetVec.x = THREE.MathUtils.damp(targetVec.x, preset.target[0], 4.5, dt);
      targetVec.y = THREE.MathUtils.damp(targetVec.y, preset.target[1], 4.5, dt);
      targetVec.z = THREE.MathUtils.damp(targetVec.z, preset.target[2], 4.5, dt);
      camera.lookAt(targetVec);

      const passT = (elapsed * 0.22) % 1;
      const ballPos = trailCurve.getPointAt(passT);
      ball.position.copy(ballPos);
      ball.rotation.x += dt * 4;

      renderer.render(scene, camera);

      frameCounter += 1;
      if (now - fpsWindowStart >= 1000) {
        setFpsText(`${Math.min(60, Math.round((frameCounter * 1000) / (now - fpsWindowStart)))} FPS`);
        frameCounter = 0;
        fpsWindowStart = now;
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObject3D(scene);
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [onFallback2D, positionedAway, positionedHome]);

  return (
    <div className="relative w-full h-[390px] sm:h-[440px] rounded-xl overflow-hidden border border-white/[0.1] bg-[#070A10]">
      <div ref={hostRef} className="w-full h-full" />

      {/* Solid (no backdrop-blur) Broadcast HUD Header */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="px-3 py-1.5 rounded-lg bg-[#0B0D14]/92 border border-white/[0.1] text-xs text-white pointer-events-auto">
          <span className="font-semibold">{details.homeTeam?.name || 'Local'}</span>
          <span className="mx-2 text-zinc-400">vs</span>
          <span className="font-semibold">{details.awayTeam?.name || 'Visitante'}</span>
          <span className="ml-2.5 text-[11px] font-mono text-zinc-400 tabular-nums">
            · 3D Broadcast · {fpsText}
          </span>
        </div>
        <button
          type="button"
          onClick={onFallback2D}
          className="px-3 py-1.5 rounded-lg bg-[#0B0D14]/92 hover:bg-[#171A26] border border-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer pointer-events-auto"
        >
          Volver a 2D
        </button>
      </div>

      {/* Collapsible Bottom Broadcast Camera Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[95%] rounded-xl bg-[#0B0D14]/94 border border-white/[0.12] px-2.5 py-2 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="text-[11px] font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5 text-sky-400" />
          <span>Cámaras Broadcast 3D</span>
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>
        {dockOpen && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {(Object.keys(PITCH_CAMERAS) as PitchCameraPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCamPreset(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  camPreset === key
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300'
                }`}
              >
                {PITCH_CAMERAS[key].label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// CREATOR STUDIO PRO 3D STAGE: Spline AI PBR Heightmap Relief + PlanTo3D Rooms
// ============================================================================

const ANODIZED_FINISHES = [
  { id: 'titanium', label: 'Titanio', color: '#CBD5E1', metalness: 0.88, roughness: 0.24 },
  { id: 'gold', label: 'Oro Broadcast', color: '#F59E0B', metalness: 0.92, roughness: 0.2 },
  { id: 'cobalt', label: 'Cobalto', color: '#3B82F6', metalness: 0.82, roughness: 0.28 },
  { id: 'emerald', label: 'Esmeralda', color: '#10B981', metalness: 0.8, roughness: 0.3 },
  { id: 'obsidian', label: 'Obsidiana', color: '#27272A', metalness: 0.68, roughness: 0.36 },
] as const;

export interface SplineAndPlanTo3DStudioStageProps {
  onCapturePng?: (dataUrl: string, title: string) => void;
  onExit3D: () => void;
}

export const SplineAndPlanTo3DStudioStage: React.FC<SplineAndPlanTo3DStudioStageProps> = ({
  onCapturePng,
  onExit3D,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [mode, setMode] = useState<'spline' | 'plan3d'>('spline');
  const [logoText, setLogoText] = useState('RTV');
  const [finishIdx, setFinishIdx] = useState(1);
  const [metalness, setMetalness] = useState(0.9);
  const [roughness, setRoughness] = useState(0.22);
  const [reliefScale, setReliefScale] = useState(1.4);

  // PlanTo3D interactive state
  const [roomCount, setRoomCount] = useState(3);
  const [topDownView, setTopDownView] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const playerPosRef = useRef({ x: 0, z: 7 });
  const keysRef = useRef<Record<string, boolean>>({});
  const [minimapDot, setMinimapDot] = useState({ x: 50, y: 78 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'm') setShowMinimap((v) => !v);
      keysRef.current[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onExit3D();
      return;
    }
    rendererRef.current = renderer;
    const isSwGl = detectSoftwareWebGl(renderer);
    renderer.setPixelRatio(isSwGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 360);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      onExit3D();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090A0F');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 360),
      0.1,
      160
    );

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.4);
    keyLight.position.set(10, 18, 12);
    const rimLight = new THREE.DirectionalLight('#60A5FA', 0.9);
    rimLight.position.set(-12, 8, -10);
    scene.add(new THREE.HemisphereLight('#E0F2FE', '#09090D', 0.65), keyLight, rimLight);

    const pivotGroup = new THREE.Group();
    scene.add(pivotGroup);

    if (mode === 'spline') {
      camera.position.set(0, 7.5, 14.5);
      camera.lookAt(0, 0, 0);

      // Sample 45x45 canvas luminance to build 3D heightmap InstancedMesh
      const grid = 36;
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = grid;
      sampleCanvas.height = grid;
      const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        sctx.fillStyle = '#000000';
        sctx.fillRect(0, 0, grid, grid);
        sctx.strokeStyle = '#666666';
        sctx.lineWidth = 2;
        sctx.strokeRect(3, 3, grid - 6, grid - 6);
        sctx.fillStyle = '#FFFFFF';
        sctx.font = 'bold 14px sans-serif';
        sctx.textAlign = 'center';
        sctx.textBaseline = 'middle';
        sctx.fillText((logoText || 'RTV').slice(0, 4).toUpperCase(), grid / 2, grid / 2 + 1);
      }
      const pixels = sctx ? sctx.getImageData(0, 0, grid, grid).data : new Uint8ClampedArray(grid * grid * 4);
      const finish = ANODIZED_FINISHES[finishIdx] || ANODIZED_FINISHES[0];

      const barGeo = new THREE.BoxGeometry(0.24, 1, 0.24);
      const barMat = new THREE.MeshStandardMaterial({
        color: finish.color,
        metalness,
        roughness,
      });

      const activeCells: Array<{ gx: number; gy: number; lum: number }> = [];
      for (let gy = 0; gy < grid; gy += 1) {
        for (let gx = 0; gx < grid; gx += 1) {
          const idx = (gy * grid + gx) * 4;
          const lum = (pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114) / 255;
          if (lum > 0.14) {
            activeCells.push({ gx, gy, lum });
          }
        }
      }

      const instanced = new THREE.InstancedMesh(barGeo, barMat, Math.max(1, activeCells.length));
      const dummy = new THREE.Object3D();
      activeCells.forEach((cell, i) => {
        const h = 0.25 + cell.lum * reliefScale * 1.45;
        dummy.position.set((cell.gx - grid / 2) * 0.28, h / 2 - 0.4, (cell.gy - grid / 2) * 0.28);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        instanced.setMatrixAt(i, dummy.matrix);
      });
      instanced.instanceMatrix.needsUpdate = true;

      // Pedestal slab
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(11.2, 0.45, 11.2),
        new THREE.MeshStandardMaterial({ color: '#141722', metalness: 0.55, roughness: 0.35 })
      );
      base.position.y = -0.68;
      pivotGroup.add(base, instanced);
    } else {
      // PlanTo3D Procedural Broadcast Studio Rooms (up to 9 rooms)
      const floorGrid = new THREE.GridHelper(48, 48, '#3B82F6', '#1F2433');
      scene.add(floorGrid);

      const wallMat = new THREE.MeshStandardMaterial({ color: '#1A1F2E', roughness: 0.72, metalness: 0.15 });
      const deskMat = new THREE.MeshStandardMaterial({ color: '#273046', roughness: 0.45, metalness: 0.35 });
      const screenMat = new THREE.MeshStandardMaterial({ color: '#38BDF8', emissive: '#1D4ED8', emissiveIntensity: 0.6 });

      for (let i = 0; i < roomCount; i += 1) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const rx = (col - 1) * 9.5;
        const rz = (row - 1) * 9.5;
        const room = new THREE.Group();
        room.position.set(rx, 0, rz);

        // Floor tile
        const fl = new THREE.Mesh(
          new THREE.BoxGeometry(8.2, 0.12, 8.2),
          new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#111420' : '#131826', roughness: 0.85 })
        );
        fl.position.y = -0.06;
        // Back wall + side wall
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.1, 0.24), wallMat);
        backWall.position.set(0, 1.55, -4);
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1, 8.2), wallMat);
        leftWall.position.set(-4, 1.55, 0);
        // Broadcast Desk + Monitor
        const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.9, 1.2), deskMat);
        desk.position.set(0, 0.45, -1.5);
        const mon = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.1, 0.12), screenMat);
        mon.position.set(0, 1.65, -2.1);

        room.add(fl, backWall, leftWall, desk, mon);
        pivotGroup.add(room);
      }
    }

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTs = performance.now();
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (mode === 'spline') {
        pivotGroup.rotation.y += dt * 0.48;
      } else {
        const speed = 7.5 * dt;
        const k = keysRef.current;
        if (k.w || k.arrowup) playerPosRef.current.z -= speed;
        if (k.s || k.arrowdown) playerPosRef.current.z += speed;
        if (k.a || k.arrowleft) playerPosRef.current.x -= speed;
        if (k.d || k.arrowright) playerPosRef.current.x += speed;
        playerPosRef.current.x = THREE.MathUtils.clamp(playerPosRef.current.x, -16, 16);
        playerPosRef.current.z = THREE.MathUtils.clamp(playerPosRef.current.z, -16, 16);

        if (topDownView) {
          camera.position.set(playerPosRef.current.x, 30, playerPosRef.current.z + 0.01);
          camera.lookAt(playerPosRef.current.x, 0, playerPosRef.current.z);
        } else {
          camera.position.set(playerPosRef.current.x, 1.7, playerPosRef.current.z);
          camera.lookAt(playerPosRef.current.x, 1.5, playerPosRef.current.z - 8);
        }
        setMinimapDot({
          x: Math.round(((playerPosRef.current.x + 16) / 32) * 100),
          y: Math.round(((playerPosRef.current.z + 16) / 32) * 100),
        });
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObject3D(scene);
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [finishIdx, logoText, metalness, mode, onExit3D, reliefScale, roomCount, roughness, topDownView]);

  const handleCapture = () => {
    const r = rendererRef.current;
    if (!r || !onCapturePng) return;
    const dataUrl = r.domElement.toDataURL('image/png');
    onCapturePng(dataUrl, mode === 'spline' ? `3D Logo ${logoText}` : `PlanTo3D Estudio ${roomCount} Salas`);
  };

  return (
    <div className="relative w-full h-full min-h-[340px] bg-[#090A0F] flex flex-col">
      <div className="px-3 py-2 bg-[#11131C] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('spline')}
            className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer ${
              mode === 'spline' ? 'bg-sky-600 text-white' : 'bg-white/[0.06] text-zinc-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Spline PBR 3D</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('plan3d')}
            className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 cursor-pointer ${
              mode === 'plan3d' ? 'bg-sky-600 text-white' : 'bg-white/[0.06] text-zinc-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>PlanTo3D ({roomCount})</span>
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {onCapturePng && (
            <button
              type="button"
              onClick={handleCapture}
              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
            >
              Capturar PNG a Studio
            </button>
          )}
          <button
            type="button"
            onClick={onExit3D}
            className="px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 font-semibold cursor-pointer"
          >
            Cerrar 3D
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-[260px]">
        <div ref={hostRef} className="w-full h-full" />

        {mode === 'plan3d' && showMinimap && (
          <div className="absolute top-3 right-3 w-24 h-24 rounded-lg bg-[#0B0D14]/92 border border-white/[0.14] p-1.5">
            <div className="relative w-full h-full bg-[#121622] rounded border border-white/[0.08]">
              <span
                className="absolute w-2.5 h-2.5 -ml-1.25 -mt-1.25 rounded-full bg-emerald-400"
                style={{ left: `${minimapDot.x}%`, top: `${minimapDot.y}%` }}
              />
            </div>
            <p className="text-[9px] font-mono text-zinc-400 text-center mt-0.5">WASD · M</p>
          </div>
        )}
      </div>

      <div className="px-3 py-2 bg-[#11131C] border-t border-white/[0.08] flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
        {mode === 'spline' ? (
          <>
            <input
              type="text"
              maxLength={4}
              value={logoText}
              onChange={(e) => setLogoText(e.target.value)}
              aria-label="Siglas 3D"
              className="w-16 h-7 px-2 rounded bg-[#090A0F] border border-white/[0.1] font-mono uppercase text-white"
            />
            <div className="flex items-center gap-1">
              {ANODIZED_FINISHES.map((fin, idx) => (
                <button
                  key={fin.id}
                  type="button"
                  onClick={() => {
                    setFinishIdx(idx);
                    setMetalness(fin.metalness);
                    setRoughness(fin.roughness);
                  }}
                  className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                    finishIdx === idx ? 'bg-white text-[#090A0F]' : 'bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  {fin.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 tabular-nums">
              <span>Relieve {reliefScale.toFixed(1)}</span>
              <input type="range" min={0.4} max={2.4} step={0.1} value={reliefScale} onChange={(e) => setReliefScale(Number(e.target.value))} className="w-20 accent-sky-500" />
            </label>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setTopDownView((v) => !v)}
              className="px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-sky-400" />
              <span>{topDownView ? 'Cambiar a FPS 1.7m' : 'Vista Cenital 90°'}</span>
            </button>
            <button
              type="button"
              disabled={roomCount >= 9}
              onClick={() => setRoomCount((c) => Math.min(9, c + 1))}
              className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Añadir Sala ({roomCount}/9)</span>
            </button>
            <span className="text-[10px] text-zinc-400">Navega con WASD / Flechas · Pulsa M para minimapa</span>
          </>
        )}
      </div>
    </div>
  );
};
