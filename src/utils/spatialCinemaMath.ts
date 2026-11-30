import * as THREE from 'three';

export interface WebGLPauseCondition {
  isDocumentHidden: boolean;
  isOutOfViewport: boolean;
  isVideoPlayerOpen: boolean;
}

export interface MagneticCardTransformResult {
  rotateX: number;
  rotateY: number;
  glowX: number;
  glowY: number;
  sheenOpacity: number;
}

export interface HeroCameraRigState {
  cameraX: number;
  cameraY: number;
  cameraZ: number;
  lookAtX: number;
  lookAtY: number;
  fov: number;
  screenTiltX: number;
  screenTiltY: number;
  beamIntensity: number;
}

/**
 * Determines whether any active WebGL render loop must immediately pause
 * to save GPU decode/shader bandwidth (e.g. during video playback, off-screen, or tab hidden).
 */
export function shouldPauseWebGLRender(cond: WebGLPauseCondition): boolean {
  return Boolean(cond.isDocumentHidden || cond.isOutOfViewport || cond.isVideoPlayerOpen);
}

/**
 * Synchronous WebGL software-rasterizer detection via debug renderer info.
 * Never uses navigator.userAgent heuristics.
 */
export function detectIsSoftwareWebGL(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined
): boolean {
  if (!gl) return false;
  try {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rawRenderer = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    const rendererStr = typeof rawRenderer === 'string' ? rawRenderer : String(rawRenderer || '');
    return /swiftshader|llvmpipe|softpipe|software/i.test(rendererStr);
  } catch {
    return false;
  }
}

export function clamp(val: number, min: number, max: number): number {
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

/**
 * Pure cursor-to-tilt and specular reflection solver for catalog cards.
 * normX, normY are normalized coordinates in [-1, 1] relative to card center.
 */
export function computeMagneticCardTransform(
  normX: number,
  normY: number,
  maxTiltDeg = 6.5
): MagneticCardTransformResult {
  const cx = clamp(Number.isFinite(normX) ? normX : 0, -1, 1);
  const cy = clamp(Number.isFinite(normY) ? normY : 0, -1, 1);
  // Pointer moving right tilts Y positive; moving down tilts X negative
  const rotateY = Number((cx * maxTiltDeg).toFixed(3));
  const rotateX = Number((-cy * maxTiltDeg).toFixed(3));
  const glowX = Number((((cx + 1) * 0.5) * 100).toFixed(2));
  const glowY = Number((((cy + 1) * 0.5) * 100).toFixed(2));
  const radial = Math.min(1, Math.hypot(cx, cy));
  const sheenOpacity = Number((0.18 + (1 - radial * 0.35) * 0.24).toFixed(3));
  return { rotateX, rotateY, glowX, glowY, sheenOpacity };
}

/**
 * Synchronizes the 3D Hero camera rig & curved dark-crystal display with Lenis vertical scroll
 * and damped pointer inertia.
 */
export function computeHeroCameraRig(
  scrollProgress: number,
  scrollVelocity: number,
  pointerX: number,
  pointerY: number
): HeroCameraRigState {
  const progress = clamp(Number.isFinite(scrollProgress) ? scrollProgress : 0, 0, 1);
  const vel = clamp(Number.isFinite(scrollVelocity) ? scrollVelocity : 0, -40, 40);
  const px = clamp(Number.isFinite(pointerX) ? pointerX : 0, -1, 1);
  const py = clamp(Number.isFinite(pointerY) ? pointerY : 0, -1, 1);

  const absVelNorm = Math.min(1, Math.abs(vel) / 28);

  return {
    cameraX: px * 0.38,
    cameraY: 0.14 - progress * 0.85 - py * 0.22,
    cameraZ: 5.45 + progress * 1.15 - absVelNorm * 0.16,
    lookAtX: px * 0.14,
    lookAtY: -progress * 0.42 - py * 0.08,
    fov: 38 + progress * 4.5 + absVelNorm * 2.2,
    screenTiltX: -py * 0.045 - progress * 0.09,
    screenTiltY: px * 0.075,
    beamIntensity: 1 + absVelNorm * 0.35 - progress * 0.28,
  };
}

const TEXTURE_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'thicknessMap',
  'transmissionMap',
] as const;

function disposeSingleMaterial(material: THREE.Material, disposedTextures: Set<THREE.Texture>): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const val = record[key];
    if (val instanceof THREE.Texture && !disposedTextures.has(val)) {
      disposedTextures.add(val);
      val.dispose();
    }
  }
  const uniforms = (material as THREE.ShaderMaterial).uniforms;
  if (uniforms && typeof uniforms === 'object') {
    for (const u of Object.values(uniforms)) {
      if (u && u.value instanceof THREE.Texture && !disposedTextures.has(u.value)) {
        disposedTextures.add(u.value);
        u.value.dispose();
      }
    }
  }
  material.dispose();
}

/**
 * Recursively frees all GPU geometries, materials, and textures owned by a Three.js scene graph.
 */
export function disposeObject3DTree(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const geo = (obj as THREE.Mesh).geometry;
    if (geo instanceof THREE.BufferGeometry && !disposedGeometries.has(geo)) {
      disposedGeometries.add(geo);
      geo.dispose();
    }
    const mat = (obj as THREE.Mesh).material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m && !disposedMaterials.has(m)) {
          disposedMaterials.add(m);
          disposeSingleMaterial(m, disposedTextures);
        }
      }
    } else if (mat && !disposedMaterials.has(mat)) {
      disposedMaterials.add(mat);
      disposeSingleMaterial(mat, disposedTextures);
    }
  });
}
