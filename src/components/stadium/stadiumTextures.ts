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

    // Base lush Camp Nou emerald turf
    ctx.fillStyle = '#2d8a35';
    ctx.fillRect(0, 0, width, height);

    // Iconic Camp Nou crisp checkerboard mowing pattern (18 x 12)
    const stripesX = 18;
    const stripesY = 12;
    const tileW = width / stripesX;
    const tileH = height / stripesY;
    for (let j = 0; j < stripesY; j += 1) {
      for (let i = 0; i < stripesX; i += 1) {
        const isLight = (i + j) % 2 === 0;
        ctx.fillStyle = isLight ? '#44a842' : '#2e8c34';
        ctx.fillRect(i * tileW, j * tileH, tileW + 1, tileH + 1);

        rctx.fillStyle = isLight ? '#aeaeae' : '#cfcfcf';
        rctx.fillRect((i * tileW) / 2, (j * tileH) / 2, tileW / 2 + 1, tileH / 2 + 1);
      }
    }

    // Subtle sunlit longitudinal striping grain
    for (let i = 0; i < stripesX; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
      ctx.fillRect(i * tileW, 0, tileW, height);
    }

    // Subtle turf wear patches near goal mouths and center spot
    const wearSpots: Array<[number, number, number]> = [
      [width * 0.5, height * 0.5, 86],
      [width * 0.055, height * 0.5, 72],
      [width * 0.945, height * 0.5, 72],
    ];
    for (const [wx, wy, wr] of wearSpots) {
      const grad = ctx.createRadialGradient(wx, wy, 4, wx, wy, wr);
      grad.addColorStop(0, 'rgba(130, 118, 66, 0.16)');
      grad.addColorStop(1, 'rgba(130, 118, 66, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(wx - wr, wy - wr, wr * 2, wr * 2);
    }

    // Micro turf noise for PBR realism
    for (let i = 0; i < 20000; i += 1) {
      const gx = rand() * width;
      const gy = rand() * height;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright
        ? `rgba(210, 255, 190, ${0.03 + rand() * 0.045})`
        : `rgba(12, 48, 16, ${0.035 + rand() * 0.05})`;
      ctx.fillRect(gx, gy, 2 + rand() * 2, 1 + rand() * 2);
    }

    // Bump base + grain
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, bumpCanvas.width, bumpCanvas.height);
    for (let i = 0; i < 16000; i += 1) {
      const bx = rand() * bumpCanvas.width;
      const by = rand() * bumpCanvas.height;
      const shade = Math.floor(104 + rand() * 68);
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

    const lineW = Math.max(4, Math.round(0.15 * sx));
    ctx.strokeStyle = 'rgba(250, 252, 255, 0.96)';
    ctx.fillStyle = 'rgba(250, 252, 255, 0.96)';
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
    ctx.arc(width / 2, height / 2, 0.38 * sx, 0, Math.PI * 2);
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
      ctx.arc(spotX, height / 2, 0.32 * sx, 0, Math.PI * 2);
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

/**
 * Generates warm weathered brutalist concrete matching Camp Nou's iconic exterior shell.
 */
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
    // Iconic warm limestone-grey brutalist concrete
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle vertical board-form streaks & weathering gradient
    for (let x = 0; x < 512; x += 8) {
      const shade = Math.floor(124 + rand() * 26);
      ctx.fillStyle = `rgba(${shade},${shade - 6},${shade - 14},0.28)`;
      ctx.fillRect(x, 0, 8, 512);
      const bShade = Math.floor(114 + rand() * 28);
      bctx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bctx.fillRect(x, 0, 8, 512);
    }

    // Horizontal architectural formwork seams
    ctx.strokeStyle = 'rgba(54, 48, 42, 0.34)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
      bctx.fillStyle = '#4e4e4e';
      bctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }

    // Subtle rain runoff darkening near top & base
    const topGrad = ctx.createLinearGradient(0, 0, 0, 96);
    topGrad.addColorStop(0, 'rgba(42,38,34,0.34)');
    topGrad.addColorStop(1, 'rgba(42,38,34,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, 512, 96);

    const botGrad = ctx.createLinearGradient(0, 420, 0, 512);
    botGrad.addColorStop(0, 'rgba(38,34,30,0)');
    botGrad.addColorStop(1, 'rgba(38,34,30,0.32)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, 420, 512, 92);

    // Fine aggregate mineral grain
    for (let i = 0; i < 8500; i += 1) {
      const px = rand() * 512;
      const py = rand() * 512;
      const v = Math.floor(96 + rand() * 68);
      ctx.fillStyle = `rgba(${v},${v - 5},${v - 11},0.15)`;
      ctx.fillRect(px, py, 2 + rand() * 2, 2 + rand() * 2);
      const bv = Math.floor(100 + rand() * 56);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(px, py, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(14, 2);
  map.anisotropy = Math.min(8, anisotropy);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(14, 2);

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

export interface CampNouSeatTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates high-density Camp Nou tiered seating bowl textures with individual chair rows,
 * radial concrete stairs, recessed vomitory tunnels, and authentic yellow mosaic lettering.
 *
 * UV horizontal coordinate u in [0, 1] maps continuously clockwise around the rounded oval:
 *   - ~0.00..0.25 : South Tribuna (covered main stand, +Z) -> 'FC BARCELONA' + orange VIP patch
 *   - ~0.25..0.50 : West Gol Nord (-X) -> classic yellow swoosh accent
 *   - ~0.50..0.75 : North Lateral (-Z) -> 'MÉS QUE UN CLUB'
 *   - ~0.75..1.00 : East Gol Sud (+X) -> deep Blaugrana / grana wrap
 */
export function createCampNouTierTextures(
  tier: 'lower' | 'middle' | 'upper',
  anisotropy: number
): CampNouSeatTextureSet {
  const width = 2048;
  const height = 256;

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');

  const bc = document.createElement('canvas');
  bc.width = width;
  bc.height = height;
  const bctx = bc.getContext('2d');

  if (ctx && bctx) {
    const rand = seededRand(tier === 'lower' ? 101 : tier === 'middle' ? 202 : 303);
    const rows = tier === 'lower' ? 12 : tier === 'middle' ? 10 : 14;
    const rowH = height / rows;
    const seatW = 4;

    // Base concrete backing behind seats
    ctx.fillStyle = '#3f4652';
    ctx.fillRect(0, 0, width, height);
    bctx.fillStyle = '#505050';
    bctx.fillRect(0, 0, width, height);

    const drawMosaicText = (
      text: string,
      centerU: number,
      spanU: number,
      startRow: number,
      rowSpan: number,
      color: string
    ) => {
      const tmpW = 512;
      const tmpH = 64;
      const tmp = document.createElement('canvas');
      tmp.width = tmpW;
      tmp.height = tmpH;
      const tctx = tmp.getContext('2d');
      if (!tctx) return null;
      tctx.fillStyle = '#000000';
      tctx.fillRect(0, 0, tmpW, tmpH);
      tctx.fillStyle = color;
      tctx.textAlign = 'center';
      tctx.textBaseline = 'middle';
      tctx.font = '900 44px Inter, Arial, sans-serif';
      tctx.fillText(text, tmpW / 2, tmpH / 2 + 2, tmpW - 24);
      return {
        data: tctx.getImageData(0, 0, tmpW, tmpH).data,
        tmpW,
        tmpH,
        uStart: centerU - spanU * 0.5,
        uEnd: centerU + spanU * 0.5,
        startRow,
        endRow: startRow + rowSpan,
      };
    };

    const tribunaText =
      tier === 'middle' ? drawMosaicText('FC BARCELONA', 0.108, 0.185, 0.9, 7.6, '#facc15') : null;
    const lateralText =
      tier === 'middle' ? drawMosaicText('MÉS QUE UN CLUB', 0.608, 0.19, 1.0, 7.4, '#facc15') : null;

    // Color lookup per seat (returns [r, g, b])
    const baseRgb: [number, number, number] =
      tier === 'middle' ? [26, 72, 168] : [182, 42, 58]; // royal blue 2nd tier, grana red 1st & 3rd

    for (let r = 0; r < rows; r += 1) {
      const y = r * rowH;
      // Dark riser shadow at the base of each concrete row
      ctx.fillStyle = 'rgba(12, 16, 24, 0.62)';
      ctx.fillRect(0, y, width, Math.max(2, rowH * 0.22));
      bctx.fillStyle = '#282828';
      bctx.fillRect(0, y, width, Math.max(2, rowH * 0.24));

      for (let x = 0; x < width; x += seatW) {
        const u = x / width;
        let cr = baseRgb[0];
        let cg = baseRgb[1];
        let cb = baseRgb[2];

        // Subtle sunlit weathered grey-silver upper seating patch on 3rd tier corners (matches refs!)
        if (tier === 'upper' && ((u > 0.22 && u < 0.41) || (u > 0.72 && u < 0.87)) && r < rows - 2) {
          const blend = 0.68;
          cr = Math.round(cr * (1 - blend) + 186 * blend);
          cg = Math.round(cg * (1 - blend) + 184 * blend);
          cb = Math.round(cb * (1 - blend) + 188 * blend);
        }

        // Authentic Camp Nou yellow accent swoosh on West Gol Nord (middle tier)
        if (tier === 'middle' && u > 0.305 && u < 0.41) {
          const t = (u - 0.305) / 0.105;
          const curveRow = 6.2 - Math.sin(t * Math.PI * 0.92) * 3.4;
          const thickness = t < 0.38 ? 1.55 : 0.95 - (t - 0.38) * 0.5;
          if (Math.abs(r - curveRow) < thickness) {
            cr = 248;
            cg = 202;
            cb = 28;
          }
        }

        // Subtle orange/amber presidential VIP section right in Tribuna middle tier (matches Image 5!)
        if (tier === 'middle' && u > 0.088 && u < 0.128 && r >= rows - 3) {
          cr = 234;
          cg = 138;
          cb = 38;
        }

        // Giant yellow mosaic lettering on Tribuna (FC BARCELONA) & Lateral (MÉS QUE UN CLUB)
        const applyMosaic = (m: ReturnType<typeof drawMosaicText>) => {
          if (!m || u < m.uStart || u > m.uEnd || r < m.startRow || r > m.endRow) return;
          const tx = Math.min(m.tmpW - 1, Math.floor(((u - m.uStart) / (m.uEnd - m.uStart)) * m.tmpW));
          const ty = Math.min(
            m.tmpH - 1,
            Math.floor(((r - m.startRow) / (m.endRow - m.startRow)) * m.tmpH)
          );
          const idx = (ty * m.tmpW + tx) * 4;
          if (m.data[idx] > 120) {
            cr = 248;
            cg = 204;
            cb = 24;
          }
        };
        applyMosaic(tribunaText);
        applyMosaic(lateralText);

        // Organic per-seat shading variation so rows feel populated with real molded chairs
        const jitter = (rand() - 0.5) * 26;
        const fR = Math.max(0, Math.min(255, Math.round(cr + jitter)));
        const fG = Math.max(0, Math.min(255, Math.round(cg + jitter * 0.9)));
        const fB = Math.max(0, Math.min(255, Math.round(cb + jitter)));

        ctx.fillStyle = `rgb(${fR},${fG},${fB})`;
        ctx.fillRect(x + 0.5, y + rowH * 0.24, seatW - 1.1, rowH * 0.68);
        bctx.fillStyle = '#cfcfcf';
        bctx.fillRect(x + 0.5, y + rowH * 0.24, seatW - 1.1, rowH * 0.66);
      }
    }

    // Crisp radial concrete stair aisles spaced evenly around the oval
    const aisleCount = 28;
    for (let a = 0; a < aisleCount; a += 1) {
      const ax = (a / aisleCount) * width + 18;
      ctx.fillStyle = '#b4b9c2';
      ctx.fillRect(ax - 3.5, 0, 7, height);
      // Faint dark handrail shadow down center of aisle
      ctx.fillStyle = 'rgba(20, 26, 36, 0.35)';
      ctx.fillRect(ax - 0.6, 0, 1.2, height);
      // Stair tread bars
      ctx.fillStyle = 'rgba(60, 68, 82, 0.36)';
      for (let y = 0; y < height; y += rowH * 0.5) {
        ctx.fillRect(ax - 3.5, y, 7, 1.2);
      }
      bctx.fillStyle = '#707070';
      bctx.fillRect(ax - 3.5, 0, 7, height);
    }

    // Recessed concrete vomitory tunnel portals evenly spaced
    const vomCount = 14;
    const vomY = tier === 'lower' ? height * 0.42 : tier === 'middle' ? height * 0.48 : height * 0.52;
    const vomH = Math.max(18, rowH * 2.1);
    for (let v = 0; v < vomCount; v += 1) {
      const vx = ((v + 0.5) / vomCount) * width;
      ctx.fillStyle = '#181c24';
      ctx.fillRect(vx - 11, vomY - vomH * 0.5, 22, vomH);
      ctx.strokeStyle = '#9aa1ac';
      ctx.lineWidth = 2;
      ctx.strokeRect(vx - 12, vomY - vomH * 0.5, 24, vomH);
      bctx.fillStyle = '#101010';
      bctx.fillRect(vx - 11, vomY - vomH * 0.5, 22, vomH);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = Math.min(4, anisotropy);
  bumpMap.needsUpdate = true;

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
 * Generates vibrant Camp Nou-style horizontal Blaugrana tier fascia advertising ribbon.
 */
export function createCampNouRibbonTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (ctx) {
    const panels = [
      { bg: '#0b4ea2', fg: '#f8fafc', accent: '#facc15', text: 'CAMP NOU' },
      { bg: '#c81e32', fg: '#ffffff', accent: '#0b4ea2', text: 'MÉS QUE UN CLUB' },
      { bg: '#166534', fg: '#fef08a', accent: '#22c55e', text: 'RIFFANTV 3D' },
      { bg: '#0f2c6f', fg: '#f8fafc', accent: '#facc15', text: 'FC BARCELONA' },
      { bg: '#e11d48', fg: '#ffffff', accent: '#facc15', text: 'BARÇA · 1899' },
      { bg: '#1d4ed8', fg: '#f8fafc', accent: '#ef4444', text: 'ESTADIO DIRECTO' },
    ];
    const pw = c.width / panels.length;
    panels.forEach((p, idx) => {
      const x = idx * pw;
      ctx.fillStyle = p.bg;
      ctx.fillRect(x, 0, pw, c.height);
      ctx.fillStyle = p.accent;
      ctx.fillRect(x, 0, pw, 8);
      ctx.fillRect(x, c.height - 8, pw, 8);
      ctx.font = '800 32px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.fg;
      ctx.fillText(p.text, x + pw * 0.5, c.height * 0.52);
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
 * Generates iconic Camp Nou rooftop scoreboard texture (West Gol Nord).
 */
export function createCampNouScoreboardTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 384;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, c.width, c.height);

    // Side sponsor-style club panels
    ctx.fillStyle = '#172554';
    ctx.fillRect(24, 24, 178, 152);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(24, 198, 178, 162);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(822, 24, 178, 152);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(822, 198, 178, 162);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 34px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FCB', 113, 100);
    ctx.fillStyle = '#facc15';
    ctx.font = '800 28px Inter, Arial, sans-serif';
    ctx.fillText('1899', 113, 279);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('LIVE', 911, 100);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('CAMP NOU', 911, 279);

    // Central LED matrix panel
    const g = ctx.createLinearGradient(224, 24, 800, 360);
    g.addColorStop(0, '#0f2557');
    g.addColorStop(0.5, '#1e3a8a');
    g.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = g;
    ctx.fillRect(224, 24, 576, 336);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(224, 24, 576, 336);

    // Simple iconic Blaugrana crest shield silhouette
    ctx.save();
    ctx.translate(512, 128);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-44, -52);
    ctx.lineTo(44, -52);
    ctx.lineTo(50, 12);
    ctx.lineTo(0, 56);
    ctx.lineTo(-50, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-38, 8, 25, 28);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-13, 8, 26, 28);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(13, 8, 25, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-38, -42, 36, 40);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-24, -42, 8, 40);
    ctx.fillRect(-38, -26, 36, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(2, -42, 36, 40);
    ctx.fillStyle = '#dc2626';
    for (let sx = 6; sx < 38; sx += 10) {
      ctx.fillRect(sx, -42, 5, 40);
    }
    ctx.restore();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 44px Inter, Arial, sans-serif';
    ctx.fillText('FC BARCELONA', 512, 240);
    ctx.fillStyle = '#facc15';
    ctx.font = '800 32px Inter, Arial, sans-serif';
    ctx.fillText('EST. 1957 · BARCELONA', 512, 304);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates vertical Blaugrana exterior mural banners mounted on Camp Nou's concrete facade.
 */
export function createCampNouFacadeBannerTexture(variant: 0 | 1, anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Bold Blaugrana vertical stripes backdrop
    const stripes = variant === 0 ? 5 : 4;
    const sw = c.width / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#123d8a' : '#a81e30';
      ctx.fillRect(i * sw, 0, sw + 1, c.height);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, c.height);
    shade.addColorStop(0, 'rgba(0,0,0,0.35)');
    shade.addColorStop(0.5, 'rgba(0,0,0,0.08)');
    shade.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, c.width, c.height);

    // Gold emblem bar
    ctx.fillStyle = '#facc15';
    ctx.fillRect(28, 128, c.width - 56, 8);
    ctx.fillRect(28, 376, c.width - 56, 8);

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (variant === 0) {
      ctx.font = '900 44px Inter, Arial, sans-serif';
      ctx.fillText('CAMP', c.width / 2, 212);
      ctx.fillText('NOU', c.width / 2, 266);
      ctx.fillStyle = '#facc15';
      ctx.font = '800 28px Inter, Arial, sans-serif';
      ctx.fillText('BARCELONA', c.width / 2, 324);
    } else {
      ctx.font = '900 48px Inter, Arial, sans-serif';
      ctx.fillText('FCB', c.width / 2, 210);
      ctx.fillStyle = '#facc15';
      ctx.font = '800 26px Inter, Arial, sans-serif';
      ctx.fillText('MÉS QUE', c.width / 2, 274);
      ctx.fillText('UN CLUB', c.width / 2, 312);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Catalan Senyera or Blaugrana flag cloth texture for rim masts.
 */
export function createStadiumFlagTexture(variant: 'senyera' | 'blaugrana' | 'crest'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 84;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (variant === 'senyera') {
      const stripes = 9;
      const sh = c.height / stripes;
      for (let i = 0; i < stripes; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#dc2626';
        ctx.fillRect(0, i * sh, c.width, sh + 1);
      }
    } else if (variant === 'blaugrana') {
      ctx.fillStyle = '#123d8a';
      ctx.fillRect(0, 0, c.width, c.height / 2);
      ctx.fillStyle = '#a81e30';
      ctx.fillRect(0, c.height / 2, c.width, c.height / 2);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(c.width / 2, c.height / 2, 16, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#123d8a';
      ctx.fillRect(0, 0, c.width, 16);
      ctx.fillStyle = '#a81e30';
      ctx.fillRect(0, c.height - 16, c.width, 16);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(c.width / 2 - 14, c.height / 2 - 14, 28, 28);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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
