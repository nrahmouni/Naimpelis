/**
 * @module src/components/studio/VivoraAndVideo3DPanel
 * @description Browser-native 3D & Talking Avatar modules inspired by:
 * - Vivora / TalkingHead: Photo-to-Talking-Avatar real-time Web Audio / TTS lip-sync renderer
 * - Video2ThreeJS (cpppppp7/video2threejs): Procedural code-only Three.js scene builder + video palette extractor
 * - Open Reality (reality-opened/openreality): Natural-language spatial query engine over the live 3D scene graph
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  Check,
  Code2,
  Copy,
  Mic,
  MicOff,
  Play,
  Search,
  Square,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { notifyRiffanToast } from '../ui/riffan2026UiKit';

export type SceneArchetype = 'stadium' | 'monolith' | 'tactical' | 'relief';

interface SpatialEntityReport {
  name: string;
  x: number;
  y: number;
  z: number;
  distFromCamera: number;
}

const ARCHETYPES: Array<{ id: SceneArchetype; label: string }> = [
  { id: 'stadium', label: 'Estadio 3D' },
  { id: 'tactical', label: 'Jugada Táctica' },
  { id: 'monolith', label: 'Intro Monolito' },
  { id: 'relief', label: 'Relieve Logo' },
];

const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.6)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompositeSceneModel(
  archetype: SceneArchetype,
  primaryHex: string,
  accentHex: string
): THREE.Group {
  const root = new THREE.Group();
  root.name = `hero_${archetype}`;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryHex),
    metalness: 0.45,
    roughness: 0.35,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    metalness: 0.85,
    roughness: 0.16,
    clearcoat: 0.9,
  });
  const matteDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161b26,
    metalness: 0.15,
    roughness: 0.82,
  });

  if (archetype === 'stadium') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 3.0), matteDarkMat);
    deck.name = 'StadiumBaseDeck';
    deck.position.y = 0.11;
    deck.receiveShadow = true;
    root.add(deck);

    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.06, 2.4),
      new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.88, metalness: 0.05 })
    );
    pitch.name = 'PitchTurf';
    pitch.position.y = 0.25;
    pitch.receiveShadow = true;
    root.add(pitch);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 16, 48), accentMat);
    ring.name = 'SuspendedScoreRing';
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.95;
    ring.castShadow = true;
    root.add(ring);

    const towerCoords: Array<[number, number]> = [
      [-1.95, -1.25],
      [1.95, -1.25],
      [-1.95, 1.25],
      [1.95, 1.25],
    ];
    towerCoords.forEach(([tx, tz], idx) => {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 10), matteDarkMat);
      mast.name = `FloodlightTower_${idx + 1}`;
      mast.position.set(tx, 1.2, tz);
      mast.castShadow = true;
      root.add(mast);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.12), accentMat);
      head.name = `FloodlightHead_${idx + 1}`;
      head.position.set(tx * 0.92, 2.28, tz * 0.92);
      head.lookAt(0, 0.25, 0);
      root.add(head);
    });
  } else if (archetype === 'tactical') {
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.16, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.85, metalness: 0.05 })
    );
    pitch.name = 'TacticalPitchSlice';
    pitch.position.y = 0.08;
    pitch.receiveShadow = true;
    root.add(pitch);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.45, 0.26, 0.65),
      new THREE.Vector3(-0.35, 1.25, 0.15),
      new THREE.Vector3(0.8, 0.95, -0.3),
      new THREE.Vector3(1.65, 0.34, -0.1),
    ]);
    const trajectory = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.045, 10, false), accentMat);
    trajectory.name = 'ShotTrajectoryArc';
    trajectory.castShadow = true;
    root.add(trajectory);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 20), accentMat);
    ball.name = 'MatchBall';
    ball.position.set(0.18, 1.16, -0.05);
    ball.castShadow = true;
    root.add(ball);

    const goalBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 1.15), primaryMat);
    goalBar.name = 'GoalFrame';
    goalBar.position.set(1.85, 0.52, -0.08);
    root.add(goalBar);

    const players: Array<[number, number]> = [
      [-1.45, 0.65],
      [-0.55, -0.55],
      [0.45, 0.55],
      [1.25, -0.4],
    ];
    players.forEach(([px, pz], idx) => {
      const marker = new THREE.Group();
      marker.name = `PlayerMarker_${idx + 1}`;
      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.06, 16), matteDarkMat);
      baseRing.position.y = 0.19;
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.26, 6, 12), primaryMat);
      body.position.y = 0.42;
      body.castShadow = true;
      marker.add(baseRing, body);
      marker.position.set(px, 0, pz);
      root.add(marker);
    });
  } else if (archetype === 'relief') {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.75, 0.26, 36), matteDarkMat);
    plinth.name = 'ReliefPedestal';
    plinth.position.y = 0.13;
    plinth.receiveShadow = true;
    root.add(plinth);

    const shieldShape = new THREE.Shape();
    shieldShape.moveTo(0, 1.1);
    shieldShape.lineTo(0.82, 0.72);
    shieldShape.lineTo(0.68, -0.45);
    shieldShape.lineTo(0, -0.95);
    shieldShape.lineTo(-0.68, -0.45);
    shieldShape.lineTo(-0.82, 0.72);
    shieldShape.closePath();

    const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
    });
    shieldGeo.center();
    const shield = new THREE.Mesh(shieldGeo, accentMat);
    shield.name = 'LogoReliefEmblem';
    shield.position.y = 1.35;
    shield.castShadow = true;
    root.add(shield);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.055, 14, 48), primaryMat);
    halo.name = 'MetallicHaloRing';
    halo.position.y = 1.35;
    root.add(halo);
  } else {
    // Cinema Monolith Intro
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.05, 0.2, 40), matteDarkMat);
    stage.name = 'CinemaStageDeck';
    stage.position.y = 0.1;
    stage.receiveShadow = true;
    root.add(stage);

    const pillarSpecs: Array<[number, number, number]> = [
      [-0.75, 1.25, 0.45],
      [0, 1.95, 0.62],
      [0.75, 1.45, 0.45],
    ];
    pillarSpecs.forEach(([x, h, w], idx) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, w),
        idx === 1 ? accentMat : primaryMat
      );
      mesh.name = `KineticMonolith_${idx + 1}`;
      mesh.position.set(x, 0.2 + h / 2, 0);
      mesh.castShadow = true;
      root.add(mesh);
    });

    const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.04, 12, 48), accentMat);
    orbit.name = 'CinemaOrbitalRing';
    orbit.position.y = 1.25;
    orbit.rotation.set(0.45, 0.25, 0.2);
    root.add(orbit);
  }

  return root;
}

function generateProceduralThreeCode(
  archetype: SceneArchetype,
  primaryHex: string,
  accentHex: string
): string {
  return `// Video2ThreeJS Procedural Scene (${archetype}) — Zero external assets
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function mountRiffanProceduralScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090d16');
  scene.fog = new THREE.FogExp2('#090d16', 0.09);

  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 100);
  camera.position.set(3.8, 2.7, 4.6);
  camera.lookAt(0, 1.0, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const keyLight = new THREE.DirectionalLight(0xfff2e0, 2.2);
  keyLight.position.set(4, 6, 4);
  scene.add(keyLight, new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85));

  const primaryMat = new THREE.MeshStandardMaterial({ color: '${primaryHex}', metalness: 0.45, roughness: 0.35 });
  const accentMat = new THREE.MeshPhysicalMaterial({ color: '${accentHex}', metalness: 0.85, roughness: 0.16, clearcoat: 0.9 });
  const hero = new THREE.Group();
  hero.add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.22, 32), primaryMat));
  hero.add(new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 16, 48), accentMat));
  scene.add(hero);

  const clock = new THREE.Clock();
  let raf = 0;
  const tick = () => {
    const dt = clock.getDelta();
    hero.rotation.y += dt * 0.45;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => { cancelAnimationFrame(raf); renderer.dispose(); };
}`;
}

/**
 * Compact Vivora Photo-to-Talking-Avatar Lip-Sync Canvas
 * Reusable inside VoiceAssistantModal (live assistant avatar) and Creator Studio Pro.
 */
export const VivoraMiniAvatar: React.FC<{
  photoUrl?: string | null;
  isSpeaking: boolean;
  audioLevel?: number;
  size?: number;
  label?: string;
}> = ({ photoUrl = null, isSpeaking, audioLevel = 0, size = 76, label }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!photoUrl) {
      photoImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      photoImgRef.current = img;
    };
    img.src = photoUrl;
  }, [photoUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const draw = (now: number) => {
      const t = (now - startTime) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Studio radial backdrop
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, w * 0.1, w * 0.5, h * 0.5, w * 0.65);
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(1, '#090b12');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Viseme mouth openness: driven by live mic FFT or synthetic speech cadence
      const syntheticSpeech = isSpeaking
        ? 0.25 + 0.45 * Math.abs(Math.sin(t * 11.5)) * (0.65 + 0.35 * Math.cos(t * 5.2))
        : 0.04;
      const mouthOpen = Math.min(1, Math.max(audioLevel, syntheticSpeech));
      const blink = Math.sin(t * 0.9) > 0.96 ? 0.15 : 1;
      const headTilt = isSpeaking ? Math.sin(t * 3.1) * 0.035 : Math.sin(t * 1.1) * 0.01;

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(headTilt);

      if (photoImgRef.current) {
        // Photo mode: circular cropped portrait + animated lip-sync overlay mesh
        const r = w * 0.44;
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(photoImgRef.current, -r, -r, r * 2, r * 2);
        ctx.restore();

        // Lip-sync aperture overlay calibrated on lower facial third
        const mouthY = r * 0.34;
        const mouthW = r * (0.28 + mouthOpen * 0.1);
        const mouthH = Math.max(2, r * (0.04 + mouthOpen * 0.18));
        ctx.fillStyle = 'rgba(24, 12, 18, 0.82)';
        ctx.beginPath();
        ctx.ellipse(0, mouthY, mouthW, mouthH, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        // Stylized studio broadcast presenter (vector canvas)
        const r = w * 0.34;
        // Shoulders
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.ellipse(0, r * 1.38, r * 1.15, r * 0.62, 0, Math.PI, Math.PI * 2);
        ctx.fill();

        // Head
        ctx.fillStyle = '#e2c4a8';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.05, r * 0.78, r * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hair cap
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(0, -r * 0.22, r * 0.82, Math.PI * 1.02, Math.PI * 1.98);
        ctx.fill();

        // Eyes with natural blink
        const eyeY = -r * 0.14;
        const eyeOffset = r * 0.28;
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(-eyeOffset, eyeY, r * 0.09, r * 0.09 * blink, 0, 0, Math.PI * 2);
        ctx.ellipse(eyeOffset, eyeY, r * 0.09, r * 0.09 * blink, 0, 0, Math.PI * 2);
        ctx.fill();

        // Real-time lip-sync mouth viseme
        const mouthY = r * 0.34;
        const mouthW = r * (0.24 + mouthOpen * 0.12);
        const mouthH = Math.max(2, r * (0.04 + mouthOpen * 0.24));
        ctx.fillStyle = '#4c0519';
        ctx.beginPath();
        ctx.ellipse(0, mouthY, mouthW, mouthH, 0, 0, Math.PI * 2);
        ctx.fill();

        if (mouthOpen > 0.25) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-mouthW * 0.6, mouthY - mouthH * 0.65, mouthW * 1.2, Math.max(2, mouthH * 0.35));
        }
      }

      // Subtle speech ring around avatar border (static hue shift, no pulsing dots)
      ctx.restore();
      ctx.strokeStyle = isSpeaking || audioLevel > 0.12 ? 'rgba(56, 189, 248, 0.85)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
      ctx.stroke();

      if (isSpeaking || audioLevel > 0.05) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [audioLevel, isSpeaking, photoUrl]);

  return (
    <div className="inline-flex flex-col items-center gap-1 shrink-0">
      <canvas
        ref={canvasRef}
        width={size * 2}
        height={size * 2}
        style={{ width: size, height: size }}
        className="rounded-full bg-[#090B12] border border-white/15"
      />
      {label && <span className="text-[10px] text-zinc-400">{label}</span>}
    </div>
  );
};

export const VivoraAndVideo3DPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'vivora' | 'video3d'>('vivora');

  // ── Vivora Talking Avatar Lip-Sync state ──
  const [avatarPhotoUrl, setAvatarPhotoUrl] = useState<string | null>(null);
  const [avatarScript, setAvatarScript] = useState(
    'Bienvenidos a RiffanTV. Hoy analizamos el partido de la jornada con datos tácticos en directo.'
  );
  const [avatarSpeaking, setAvatarSpeaking] = useState(false);
  const [micLipSync, setMicLipSync] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const micCleanupRef = useRef<(() => void) | null>(null);

  // ── Video2ThreeJS + Open Reality Spatial Query state ──
  const [archetype, setArchetype] = useState<SceneArchetype>('stadium');
  const [primaryHex, setPrimaryHex] = useState('#1d4ed8');
  const [accentHex, setAccentHex] = useState('#f59e0b');
  const [spatialQuery, setSpatialQuery] = useState('distancias');
  const [spatialAnswer, setSpatialAnswer] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const spatialSnapshotRef = useRef<SpatialEntityReport[]>([]);

  // Cleanup mic lip-sync & speech synthesis on unmount
  useEffect(() => {
    return () => {
      micCleanupRef.current?.();
      if (avatarPhotoUrl) URL.revokeObjectURL(avatarPhotoUrl);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [avatarPhotoUrl]);

  const toggleMicLipSync = async () => {
    if (micLipSync) {
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      setMicLipSync(false);
      setMicLevel(0);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;

      const sample = () => {
        analyser.getByteFrequencyData(bins);
        // Vocal formant range (~300Hz–3kHz)
        let sum = 0;
        for (let i = 4; i < 36; i++) sum += bins[i];
        const avg = sum / (32 * 255);
        setMicLevel(Math.min(1, avg * 2.6));
        raf = requestAnimationFrame(sample);
      };
      sample();

      micCleanupRef.current = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        void audioCtx.close();
      };
      setMicLipSync(true);
    } catch {
      notifyRiffanToast.error('Micrófono no disponible', 'Permite acceso al micrófono para Lip-Sync.');
    }
  };

  const speakAvatarScript = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (avatarSpeaking) {
      window.speechSynthesis.cancel();
      setAvatarSpeaking(false);
      return;
    }
    const clean = avatarScript.trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'es-ES';
    utter.rate = 1.02;
    utter.onstart = () => setAvatarSpeaking(true);
    utter.onend = () => setAvatarSpeaking(false);
    utter.onerror = () => setAvatarSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  // Extract dominant palette from an uploaded reference image/video frame (Video2ThreeJS)
  const handleExtractReferencePalette = (file: File) => {
    const url = URL.createObjectURL(file);
    const applyFromCanvas = (source: HTMLImageElement | HTMLVideoElement, w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      const ctx = c.getContext('2d');
      if (ctx && w > 0 && h > 0) {
        ctx.drawImage(source, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          if (lum > 110) {
            r2 += data[i]; g2 += data[i + 1]; b2 += data[i + 2]; n2++;
          } else {
            r1 += data[i]; g1 += data[i + 1]; b1 += data[i + 2]; n1++;
          }
        }
        const toHex = (r: number, g: number, b: number) =>
          '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
        if (n1 > 0) setPrimaryHex(toHex(r1 / n1, g1 / n1, b1 / n1));
        if (n2 > 0) setAccentHex(toHex(r2 / n2, g2 / n2, b2 / n2));
        notifyRiffanToast.success('Paleta extraída del vídeo/imagen', 'Escena Three.js actualizada.');
      }
      URL.revokeObjectURL(url);
    };

    if (file.type.startsWith('video/')) {
      const vid = document.createElement('video');
      vid.src = url;
      vid.muted = true;
      vid.currentTime = 0.2;
      vid.onloadeddata = () => applyFromCanvas(vid, vid.videoWidth, vid.videoHeight);
    } else {
      const img = new Image();
      img.onload = () => applyFromCanvas(img, img.naturalWidth, img.naturalHeight);
      img.src = url;
    }
  };

  // Mount live procedural Three.js viewport only when Video2ThreeJS tab is active
  useEffect(() => {
    if (subTab !== 'video3d') return;
    const container = threeMountRef.current;
    if (!container) return;

    setWebglLost(false);
    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(240, container.clientWidth);
    const height = Math.max(168, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglLost(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvasEl = renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvasEl);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => setWebglLost(false);
    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d16);
    scene.fog = new THREE.FogExp2(0x090d16, 0.085);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(3.8, 2.75, 4.5);
    camera.lookAt(0, 0.9, 0);

    // 3-point warm/cool studio rig
    const keyLight = new THREE.DirectionalLight(0xfff2e0, 2.1);
    keyLight.position.set(4.5, 6.5, 4.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rim.position.set(-4, 3, -3.5);
    scene.add(keyLight, hemi, rim);

    // Grounded contact shadow plane
    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6.5, 6.5),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.02;
    scene.add(shadowPlane);

    const heroGroup = buildCompositeSceneModel(archetype, primaryHex, accentHex);
    scene.add(heroGroup);

    // Snapshot spatial coordinates for Open Reality natural-language queries
    heroGroup.updateMatrixWorld(true);
    const reports: SpatialEntityReport[] = [];
    heroGroup.children.forEach((child) => {
      child.getWorldPosition(_tmpVec);
      reports.push({
        name: child.name || 'Object3D',
        x: Number(_tmpVec.x.toFixed(2)),
        y: Number(_tmpVec.y.toFixed(2)),
        z: Number(_tmpVec.z.toFixed(2)),
        distFromCamera: Number(_tmpVec.distanceTo(camera.position).toFixed(2)),
      });
    });
    spatialSnapshotRef.current = reports;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      heroGroup.rotation.y += dt * 0.42;
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [accentHex, archetype, primaryHex, subTab]);

  const runSpatialQuery = () => {
    const q = spatialQuery.trim().toLowerCase();
    const entities = spatialSnapshotRef.current;
    if (entities.length === 0) {
      setSpatialAnswer('Abre la vista 3D para indexar las coordenadas de la escena.');
      return;
    }
    if (q.includes('cam') || q.includes('cám')) {
      setSpatialAnswer('Cámara en (3.80, 2.75, 4.50) mirando a (0.00, 0.90, 0.00), FOV 42°.');
      return;
    }
    if (q.includes('alto') || q.includes('altura') || q.includes('top')) {
      const highest = [...entities].sort((a, b) => b.y - a.y)[0];
      setSpatialAnswer(
        `Elemento más alto: ${highest.name} en Y=${highest.y}m (distancia ${highest.distFromCamera}m).`
      );
      return;
    }
    const matched = entities.filter((e) => e.name.toLowerCase().includes(q));
    const list = (matched.length > 0 ? matched : entities).slice(0, 3);
    setSpatialAnswer(
      list
        .map((e) => `${e.name} [${e.x}, ${e.y}, ${e.z}] · ${e.distFromCamera}m`)
        .join(' | ')
    );
  };

  const handleCopyThreeCode = async () => {
    const code = generateProceduralThreeCode(archetype, primaryHex, accentHex);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
      notifyRiffanToast.success('Código Three.js copiado', 'Listo para pegar en React Lab.');
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <section className="p-3 rounded-lg bg-[#090A0F] border border-white/[0.08] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
          <Box className="w-3.5 h-3.5 text-amber-400" />
          <span>Vivora Avatar · Video2ThreeJS</span>
        </h4>
        <span className="text-[10px] text-zinc-400">Lip-Sync · WebGL</span>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#11131C] border border-white/[0.06]">
        <button
          type="button"
          onClick={() => setSubTab('vivora')}
          className={`h-7 px-2 rounded text-[10px] font-medium cursor-pointer transition-colors ${
            subTab === 'vivora'
              ? 'bg-amber-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Vivora Avatar Lip-Sync
        </button>
        <button
          type="button"
          onClick={() => setSubTab('video3d')}
          className={`h-7 px-2 rounded text-[10px] font-medium cursor-pointer transition-colors ${
            subTab === 'video3d'
              ? 'bg-amber-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Video2ThreeJS + 3D Query
        </button>
      </div>

      {subTab === 'vivora' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            <VivoraMiniAvatar
              photoUrl={avatarPhotoUrl}
              isSpeaking={avatarSpeaking}
              audioLevel={micLevel}
              size={84}
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-[11px] text-zinc-300 leading-snug">
                Sube una foto o usa el presentador de estudio con sincronización labial en navegador.
              </p>
              <label className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-[10px] font-semibold text-zinc-100 cursor-pointer">
                <UserCircle2 className="w-3.5 h-3.5 text-amber-300" />
                <span>Subir foto avatar</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (avatarPhotoUrl) URL.revokeObjectURL(avatarPhotoUrl);
                    setAvatarPhotoUrl(URL.createObjectURL(file));
                  }}
                />
              </label>
            </div>
          </div>

          <textarea
            rows={2}
            value={avatarScript}
            onChange={(e) => setAvatarScript(e.target.value)}
            placeholder="Texto para que hable el avatar..."
            className="w-full p-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none resize-none"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={speakAvatarScript}
              className={`h-8 rounded text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                avatarSpeaking
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-amber-600 hover:bg-amber-500'
              }`}
            >
              {avatarSpeaking ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>Detener voz</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>Hablar (TTS)</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void toggleMicLipSync()}
              className={`h-8 rounded text-[11px] font-semibold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                micLipSync
                  ? 'bg-emerald-600/30 border-emerald-400 text-emerald-100'
                  : 'bg-[#11131C] border-white/[0.1] text-zinc-200 hover:bg-white/[0.08]'
              }`}
            >
              {micLipSync ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{micLipSync ? 'Micrófono activo' : 'Lip-Sync Mic'}</span>
            </button>
          </div>
        </div>
      )}

      {subTab === 'video3d' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1">
            {ARCHETYPES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setArchetype(item.id)}
                className={`h-7 px-1 rounded text-[10px] font-medium truncate border cursor-pointer ${
                  archetype === item.id
                    ? 'bg-amber-600/25 border-amber-400 text-white'
                    : 'bg-[#11131C] border-white/[0.08] text-zinc-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full h-44 rounded-lg overflow-hidden border border-white/[0.1] bg-[#090d16]">
            {webglLost ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-zinc-400 p-4 text-center">
                <span>Vista 2D segura activa (WebGL no disponible en este dispositivo).</span>
                <span className="text-[10px] font-mono text-amber-300">
                  Escena: {archetype} · {primaryHex} / {accentHex}
                </span>
              </div>
            ) : (
              <div ref={threeMountRef} className="w-full h-full" />
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Color primario escena 3D"
                value={primaryHex}
                onChange={(e) => setPrimaryHex(e.target.value)}
                className="w-6 h-6 rounded bg-transparent border border-white/15 cursor-pointer"
              />
              <input
                type="color"
                aria-label="Color acento escena 3D"
                value={accentHex}
                onChange={(e) => setAccentHex(e.target.value)}
                className="w-6 h-6 rounded bg-transparent border border-white/15 cursor-pointer"
              />
              <label className="h-7 px-2 rounded bg-[#11131C] hover:bg-white/[0.08] border border-white/[0.08] text-[10px] text-zinc-200 inline-flex items-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3 text-amber-300" />
                <span>Desde Vídeo/Img</span>
                <input
                  type="file"
                  accept="video/*,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleExtractReferencePalette(f);
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyThreeCode()}
              className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-500 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedCode ? <Check className="w-3 h-3" /> : <Code2 className="w-3 h-3" />}
              <span>{copiedCode ? 'Copiado' : 'Código 3D'}</span>
            </button>
          </div>

          {/* Open Reality Spatial Query Bar */}
          <div className="space-y-1 pt-1.5 border-t border-white/[0.06]">
            <span className="text-[10px] text-zinc-400">
              Consulta espacial 3D (Open Reality)
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={spatialQuery}
                onChange={(e) => setSpatialQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runSpatialQuery();
                }}
                placeholder="Ej: cámara, altura, Floodlight, distancias..."
                className="flex-1 h-7.5 px-2 rounded bg-[#11131C] border border-white/[0.08] text-[11px] text-white outline-none"
              />
              <button
                type="button"
                onClick={runSpatialQuery}
                className="h-7.5 px-2.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Search className="w-3 h-3" />
                <span>Consultar</span>
              </button>
            </div>
            {spatialAnswer && (
              <p className="text-[10px] font-mono tabular-nums text-sky-300 leading-snug bg-[#11131C] p-2 rounded border border-white/[0.06]">
                {spatialAnswer}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
