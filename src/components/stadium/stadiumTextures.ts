import * as THREE from 'three';
import type { StadiumLightingMode } from '../../shared/stadiumMode';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface PitchTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a high-resolution FIFA-proportioned (105x68m) football pitch texture
 * with alternating mowed grass stripes, subtle wear in penalty boxes/center circle,
 * organic micro-grain, and crisp regulation chalk markings.
 */
export function createRegulationPitchTextures(anisotropy: number): PitchTextureSet {
  const width = 2048;
  const height = 1326; // 105 / 68 aspect ratio

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 1024;
  roughCanvas.height = 663;
  const rctx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 1024;
  bumpCanvas.height = 663;
  const bctx = bumpCanvas.getContext('2d');

  if (ctx && rctx && bctx) {
    const rand = seededRand(42019);

    // Base rich emerald turf
    ctx.fillStyle = '#1d6b34';
    ctx.fillRect(0, 0, width, height);

    // 18 longitudinal mowed stripes + subtle cross-cut sheen
    const stripes = 18;
    const stripeW = width / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#1e6e36' : '#268040';
      ctx.fillRect(i * stripeW, 0, stripeW + 1, height);

      rctx.fillStyle = i % 2 === 0 ? '#c8c8c8' : '#b2b2b2';
      rctx.fillRect(
        (i * stripeW) / 2,
        0,
        stripeW / 2 + 1,
        roughCanvas.height
      );
    }

    // Subtle horizontal checkering for authentic stadium mower pattern
    const hStripes = 12;
    const stripeH = height / hStripes;
    for (let j = 0; j < hStripes; j += 1) {
      if (j % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.fillRect(0, j * stripeH, width, stripeH);
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.032)';
        ctx.fillRect(0, j * stripeH, width, stripeH);
      }
    }

    // Subtle turf wear patches near goal mouths and center spot
    const wearSpots: Array<[number, number, number]> = [
      [width * 0.5, height * 0.5, 95],
      [width * 0.06, height * 0.5, 78],
      [width * 0.94, height * 0.5, 78],
    ];
    for (const [wx, wy, wr] of wearSpots) {
      const grad = ctx.createRadialGradient(wx, wy, 4, wx, wy, wr);
      grad.addColorStop(0, 'rgba(116, 102, 58, 0.22)');
      grad.addColorStop(1, 'rgba(116, 102, 58, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(wx - wr, wy - wr, wr * 2, wr * 2);
    }

    // Micro turf noise for PBR realism
    for (let i = 0; i < 18000; i += 1) {
      const gx = rand() * width;
      const gy = rand() * height;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright
        ? `rgba(180, 240, 170, ${0.03 + rand() * 0.045})`
        : `rgba(8, 36, 14, ${0.04 + rand() * 0.055})`;
      ctx.fillRect(gx, gy, 2 + rand() * 2, 1 + rand() * 2);
    }

    // Bump base + grain
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, bumpCanvas.width, bumpCanvas.height);
    for (let i = 0; i < 16000; i += 1) {
      const bx = rand() * bumpCanvas.width;
      const by = rand() * bumpCanvas.height;
      const shade = Math.floor(100 + rand() * 75);
      bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      bctx.fillRect(bx, by, 2, 2);
    }

    // Crisp regulation chalk markings (105m x 68m)
    const mToX = width / 105;
    const mToY = height / 68;
    const padX = 2.0 * mToX;
    const padY = 2.0 * mToY;
    const fieldW = width - padX * 2;
    const fieldH = height - padY * 2;
    const sx = fieldW / 105;
    const sy = fieldH / 68;

    const lineW = Math.max(4, Math.round(0.14 * sx));
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer boundary
    ctx.strokeRect(padX, padY, fieldW, fieldH);

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(width / 2, padY);
    ctx.lineTo(width / 2, height - padY);
    ctx.stroke();

    // Center circle (r = 9.15m) & spot
    ctx.beginPath();
    ctx.ellipse(width / 2, height / 2, 9.15 * sx, 9.15 * sy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 0.36 * sx, 0, Math.PI * 2);
    ctx.fill();

    // Both penalty areas (16.5m x 40.32m), 6-yard boxes (5.5m x 18.32m), spots & arcs
    const drawEnd = (isLeft: boolean) => {
      const dir = isLeft ? 1 : -1;
      const goalLineX = isLeft ? padX : width - padX;

      const penW = 16.5 * sx * dir;
      const penH = 40.32 * sy;
      ctx.strokeRect(goalLineX, height / 2 - penH / 2, penW, penH);

      const sixW = 5.5 * sx * dir;
      const sixH = 18.32 * sy;
      ctx.strokeRect(goalLineX, height / 2 - sixH / 2, sixW, sixH);

      const spotX = goalLineX + 11 * sx * dir;
      ctx.beginPath();
      ctx.arc(spotX, height / 2, 0.3 * sx, 0, Math.PI * 2);
      ctx.fill();

      // Penalty arc outside the 16.5m box
      const arcAngle = Math.acos((16.5 - 11) / 9.15);
      ctx.beginPath();
      if (isLeft) {
        ctx.ellipse(spotX, height / 2, 9.15 * sx, 9.15 * sy, 0, -arcAngle, arcAngle);
      } else {
        ctx.ellipse(
          spotX,
          height / 2,
          9.15 * sx,
          9.15 * sy,
          0,
          Math.PI - arcAngle,
          Math.PI + arcAngle
        );
      }
      ctx.stroke();
    };
    drawEnd(true);
    drawEnd(false);

    // Corner arcs (r = 1m)
    const cr = 1.25 * sx;
    const corners: Array<[number, number, number, number]> = [
      [padX, padY, 0, Math.PI / 2],
      [width - padX, padY, Math.PI / 2, Math.PI],
      [width - padX, height - padY, Math.PI, Math.PI * 1.5],
      [padX, height - padY, Math.PI * 1.5, Math.PI * 2],
    ];
    for (const [cx, cy, a0, a1] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, cr, a0, a1);
      ctx.stroke();
    }

    // Subtle matte chalk edge on roughness map
    rctx.strokeStyle = '#ececec';
    rctx.lineWidth = Math.max(2, lineW / 2);
    rctx.strokeRect(padX / 2, padY / 2, fieldW / 2, fieldH / 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = Math.min(4, anisotropy);
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = Math.min(4, anisotropy);
  bumpMap.needsUpdate = true;

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

export interface ConcreteTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createArchitecturalConcreteTextures(anisotropy: number): ConcreteTextureSet {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const bc = document.createElement('canvas');
  bc.width = 512;
  bc.height = 512;
  const bctx = bc.getContext('2d');

  if (ctx && bctx) {
    const rand = seededRand(8812);
    ctx.fillStyle = '#252932';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle panel seams
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.42)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
      bctx.fillStyle = '#555555';
      bctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }

    for (let i = 0; i < 6500; i += 1) {
      const px = rand() * 512;
      const py = rand() * 512;
      const v = Math.floor(32 + rand() * 28);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.18)`;
      ctx.fillRect(px, py, 2 + rand() * 3, 2 + rand() * 3);
      const bv = Math.floor(105 + rand() * 48);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(px, py, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 2);
  map.anisotropy = Math.min(8, anisotropy);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 2);

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates an illuminated animated LED perimeter board texture with original RiffanTV
 * branding (zero third-party ads).
 */
export function createLedPerimeterTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const segments = [
      { bg: '#07111e', accent: '#22c55e', label: 'RIFFANTV STADIUM' },
      { bg: '#0f172a', accent: '#38bdf8', label: 'MODO ESTADIO 3D' },
      { bg: '#091512', accent: '#10b981', label: 'DIRECTO HD · SIN ANUNCIOS' },
      { bg: '#151221', accent: '#a855f7', label: 'VR · TIEMPO REAL' },
    ];
    const segW = c.width / segments.length;
    segments.forEach((seg, i) => {
      const x = i * segW;
      const g = ctx.createLinearGradient(x, 0, x + segW, c.height);
      g.addColorStop(0, seg.bg);
      g.addColorStop(0.5, '#0c1624');
      g.addColorStop(1, seg.bg);
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, segW, c.height);

      // Top & bottom crisp LED accent rails
      ctx.fillStyle = seg.accent;
      ctx.fillRect(x, 0, segW, 8);
      ctx.fillRect(x, c.height - 8, segW, 8);

      // Diagonal speed stripe motif
      ctx.fillStyle = seg.accent;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(x + 28, c.height);
      ctx.lineTo(x + 76, 0);
      ctx.lineTo(x + 114, 0);
      ctx.lineTo(x + 66, c.height);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.font = '800 38px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(seg.label, x + segW * 0.52, c.height / 2 + 2);
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an alpha-cutout woven diamond/hexagonal goal net texture.
 */
export function createHexGoalNetTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.lineWidth = 3.2;
    const step = 32;
    for (let y = -step; y <= 256 + step; y += step) {
      for (let x = -step; x <= 256 + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, y - step / 2);
        ctx.lineTo(x + step / 2, y);
        ctx.lineTo(x, y + step / 2);
        ctx.lineTo(x - step / 2, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 2.6);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an equirectangular sky dome tailored for Day, Sunset, or Night modes.
 */
export function createStadiumSkyTexture(mode: StadiumLightingMode): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    if (mode === 'day') {
      grad.addColorStop(0.0, '#1e4e8c');
      grad.addColorStop(0.35, '#4b89c8');
      grad.addColorStop(0.56, '#9ec9ea');
      grad.addColorStop(0.68, '#dce9f2');
      grad.addColorStop(1.0, '#2a372f');
    } else if (mode === 'sunset') {
      grad.addColorStop(0.0, '#171d3d');
      grad.addColorStop(0.28, '#4e2f5b');
      grad.addColorStop(0.48, '#b94f47');
      grad.addColorStop(0.60, '#f2994a');
      grad.addColorStop(0.68, '#ffd485');
      grad.addColorStop(1.0, '#1b1d24');
    } else {
      grad.addColorStop(0.0, '#020612');
      grad.addColorStop(0.34, '#071229');
      grad.addColorStop(0.55, '#0f223d');
      grad.addColorStop(0.66, '#1a2f4a');
      grad.addColorStop(1.0, '#090e16');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    const rand = seededRand(mode === 'day' ? 11 : mode === 'sunset' ? 22 : 33);

    if (mode === 'night') {
      for (let i = 0; i < 420; i += 1) {
        const sx = rand() * c.width;
        const sy = rand() * (c.height * 0.52);
        const r = rand() > 0.85 ? 1.6 : 0.9;
        ctx.fillStyle =
          rand() > 0.3
            ? `rgba(255,255,255,${0.4 + rand() * 0.55})`
            : `rgba(186,230,253,${0.35 + rand() * 0.45})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle cool moon glow
      const mx = c.width * 0.24;
      const my = c.height * 0.2;
      const moon = ctx.createRadialGradient(mx, my, 4, mx, my, 120);
      moon.addColorStop(0, 'rgba(226, 238, 255, 0.92)');
      moon.addColorStop(0.18, 'rgba(186, 214, 255, 0.3)');
      moon.addColorStop(1, 'rgba(186, 214, 255, 0)');
      ctx.fillStyle = moon;
      ctx.fillRect(mx - 120, my - 120, 240, 240);
    } else {
      // Soft atmospheric clouds
      for (let i = 0; i < 28; i += 1) {
        const cx = rand() * c.width;
        const cy = c.height * (0.24 + rand() * 0.26);
        const rw = 60 + rand() * 140;
        const rh = 12 + rand() * 26;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
        if (mode === 'day') {
          cg.addColorStop(0, 'rgba(255,255,255,0.28)');
          cg.addColorStop(1, 'rgba(255,255,255,0)');
        } else {
          cg.addColorStop(0, 'rgba(255,190,130,0.26)');
          cg.addColorStop(1, 'rgba(255,130,90,0)');
        }
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sun disc glow
      const sunX = mode === 'day' ? c.width * 0.72 : c.width * 0.56;
      const sunY = mode === 'day' ? c.height * 0.28 : c.height * 0.52;
      const sunR = mode === 'day' ? 180 : 240;
      const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, sunR);
      sun.addColorStop(0, mode === 'day' ? 'rgba(255,252,235,0.95)' : 'rgba(255,232,175,0.95)');
      sun.addColorStop(0.22, mode === 'day' ? 'rgba(255,244,200,0.38)' : 'rgba(255,148,72,0.45)');
      sun.addColorStop(1, 'rgba(255,160,90,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);
    }

    // Distant city/tree horizon glow band
    ctx.fillStyle = mode === 'night' ? 'rgba(255, 198, 120, 0.08)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, c.height * 0.62, c.width, c.height * 0.04);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export interface JumbotronBoardHandle {
  texture: THREE.CanvasTexture;
  update: (params: {
    roomName: string;
    title: string;
    subtitle?: string;
    isLive: boolean;
    participantCount: number;
    bannerText?: string | null;
    reactionFlash?: string | null;
  }) => void;
  dispose: () => void;
}

export function createJumbotronStandbyBoard(): JumbotronBoardHandle {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const update: JumbotronBoardHandle['update'] = (params) => {
    if (!ctx) return;
    const w = c.width;
    const h = c.height;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 60, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#0f2720');
    bg.addColorStop(0.55, '#091118');
    bg.addColorStop(1, '#040609');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Pitch tactical grid motif
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, w - 96, h - 96);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 118, 0, Math.PI * 2);
    ctx.stroke();

    // Top bar
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(48, 48, w - 96, 76);

    ctx.font = '800 28px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#22c55e';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('RIFFANTV ESTADIO 3D', 82, 86);

    ctx.font = '600 24px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${params.roomName} · ${params.participantCount} ${
        params.participantCount === 1 ? 'espectador' : 'espectadores'
      }`,
      w - 82,
      86
    );

    // Live indicator badge
    if (params.isLive) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w / 2 - 90, 178, 180, 44);
      ctx.font = '800 22px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText('EN DIRECTO', w / 2, 201);
    }

    // Main title
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 54px Inter, system-ui, sans-serif';
    const cleanTitle = (params.title || 'Pantalla Gigante Lista').slice(0, 46);
    ctx.fillText(cleanTitle, w / 2, h / 2 - 12);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 28px Inter, system-ui, sans-serif';
    ctx.fillText(
      (
        params.subtitle ||
        'Pon un partido, canal o vídeo en la sala para proyectarlo aquí en directo'
      ).slice(0, 74),
      w / 2,
      h / 2 + 56
    );

    if (params.bannerText) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fillRect(140, h - 165, w - 280, 72);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(140, h - 165, w - 280, 72);
      ctx.fillStyle = '#fde68a';
      ctx.font = '600 24px Inter, system-ui, sans-serif';
      ctx.fillText(params.bannerText.slice(0, 78), w / 2, h - 129);
    }

    if (params.reactionFlash) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 112px Inter, system-ui, sans-serif';
      ctx.fillText(params.reactionFlash, w / 2, h / 2);
    }

    texture.needsUpdate = true;
  };

  return {
    texture,
    update,
    dispose: () => {
      texture.dispose();
    },
  };
}

/**
 * Generates a crisp floating name tag sprite for each participant avatar.
 */
export function createAvatarNameTagTexture(
  name: string,
  accentColor: string,
  isHost: boolean
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, c.width, c.height);
    // Pill backdrop
    ctx.fillStyle = 'rgba(9, 13, 20, 0.88)';
    ctx.strokeStyle = accentColor || '#22c55e';
    ctx.lineWidth = 3;
    const x = 18;
    const y = 16;
    const w = c.width - 36;
    const h = 64;
    const r = 32;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 30px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = isHost ? `★ ${name.slice(0, 14)}` : name.slice(0, 16);
    ctx.fillText(label, c.width / 2, c.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
