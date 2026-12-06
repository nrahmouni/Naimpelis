import {
  FLOOR_TEXTURE_LABELS,
  MEP_CATALOG,
  type FloorTextureType,
  type PlannerDocument,
  type PlannerVertex,
} from './plannerTypesAndCatalog';

export type Planner2DStyleMode = 'visual' | 'blueprint' | 'renovation';

export interface SelectedEntity {
  type: 'wall' | 'vertex' | 'opening' | 'room' | 'stair' | 'pillar' | 'furniture' | 'mep';
  id: string;
}

export interface TraceImageState {
  img: HTMLImageElement | null;
  url: string | null;
  opacity: number;
  scaleMetersPerPx: number;
  offsetX: number;
  offsetY: number;
}

export interface CalibrationPoint {
  x: number;
  y: number;
}

export interface Render2DParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  doc: PlannerDocument;
  zoom: number; // pixels per meter
  panX: number;
  panY: number;
  styleMode: Planner2DStyleMode;
  showCotas: boolean;
  showMepLayer: boolean;
  selected: SelectedEntity | null;
  hoveredWallId: string | null;
  activeTool: string;
  wallStartVertex: PlannerVertex | null;
  cursorWorld: { x: number; y: number; snapped?: boolean; snapLabel?: string };
  roomDraftStart: { x: number; y: number } | null;
  rulerPoints: Array<{ x: number; y: number }>;
  traceImage: TraceImageState;
  calibrationPoints: CalibrationPoint[];
}

const patternCache = new Map<string, CanvasPattern | null>();

function getFloorCanvasPattern(
  ctx: CanvasRenderingContext2D,
  type: FloorTextureType
): CanvasPattern | null {
  if (patternCache.has(type)) {
    return patternCache.get(type) ?? null;
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;

  if (type === 'parquet') {
    g.fillStyle = '#c69c6d';
    g.fillRect(0, 0, 128, 128);
    const tones = ['#b98d5d', '#cea577', '#be9364', '#b08253'];
    for (let y = 0; y < 128; y += 16) {
      g.fillStyle = tones[(y / 16) % tones.length];
      g.fillRect(0, y, 128, 15);
      g.strokeStyle = 'rgba(65,38,14,0.28)';
      g.lineWidth = 1;
      g.beginPath();
      const joint = (y * 3) % 128;
      g.moveTo(joint, y);
      g.lineTo(joint, y + 16);
      g.stroke();
    }
  } else if (type === 'herringbone') {
    g.fillStyle = '#ba8c5a';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(60,34,12,0.32)';
    g.lineWidth = 1.2;
    for (let y = -32; y < 160; y += 16) {
      for (let x = -32; x < 160; x += 32) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 16, y + 16);
        g.lineTo(x + 32, y);
        g.stroke();
      }
    }
  } else if (type === 'darkwood') {
    g.fillStyle = '#5c3c24';
    g.fillRect(0, 0, 128, 128);
    const tones = ['#4f321c', '#68452b', '#553720'];
    for (let y = 0; y < 128; y += 22) {
      g.fillStyle = tones[(y / 22) % tones.length];
      g.fillRect(0, y, 128, 21);
    }
  } else if (type === 'microcement') {
    g.fillStyle = '#94a3b8';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.arc((i * 37) % 128, (i * 53) % 128, 14, 0, Math.PI * 2);
      g.fill();
    }
  } else if (type === 'marble') {
    g.fillStyle = '#f1f5f9';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(148,163,184,0.42)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, 24);
    g.bezierCurveTo(42, 38, 76, 12, 128, 56);
    g.moveTo(18, 92);
    g.bezierCurveTo(64, 72, 92, 114, 128, 102);
    g.stroke();
    g.strokeStyle = 'rgba(148,163,184,0.22)';
    g.strokeRect(0, 0, 64, 64);
    g.strokeRect(64, 64, 64, 64);
  } else if (type === 'ceramic') {
    g.fillStyle = '#cbd5e1';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#94a3b8';
    g.lineWidth = 1.5;
    for (let i = 0; i <= 128; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      g.moveTo(0, i);
      g.lineTo(128, i);
      g.stroke();
    }
  } else if (type === 'terrazzo') {
    g.fillStyle = '#e5e0d8';
    g.fillRect(0, 0, 128, 128);
    const chips = ['#c2785c', '#64748b', '#9ca3af', '#b45309', '#475569'];
    for (let i = 0; i < 36; i++) {
      g.fillStyle = chips[i % chips.length];
      g.beginPath();
      g.arc((i * 29 + 11) % 128, (i * 43 + 7) % 128, (i % 4) + 2, 0, Math.PI * 2);
      g.fill();
    }
  } else if (type === 'exterior') {
    g.fillStyle = '#2f6f4e';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 64; i += 16) {
      g.fillRect(0, i * 2, 128, 3);
    }
  }

  const pattern = ctx.createPattern(c, 'repeat');
  patternCache.set(type, pattern);
  return pattern;
}

export function worldToScreen(
  wx: number,
  wy: number,
  width: number,
  height: number,
  zoom: number,
  panX: number,
  panY: number
) {
  return {
    x: width / 2 + panX + wx * zoom,
    y: height / 2 + panY + wy * zoom,
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  width: number,
  height: number,
  zoom: number,
  panX: number,
  panY: number
) {
  return {
    x: (sx - width / 2 - panX) / zoom,
    y: (sy - height / 2 - panY) / zoom,
  };
}

export function projectPointOnWall(
  px: number,
  py: number,
  v1: PlannerVertex,
  v2: PlannerVertex
) {
  const dx = v2.x - v1.x;
  const dy = v2.y - v1.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return { t: 0, dist: Math.hypot(px - v1.x, py - v1.y), x: v1.x, y: v1.y };
  let t = ((px - v1.x) * dx + (py - v1.y) * dy) / l2;
  t = Math.max(0.08, Math.min(0.92, t));
  const projX = v1.x + t * dx;
  const projY = v1.y + t * dy;
  return { t, dist: Math.hypot(px - projX, py - projY), x: projX, y: projY };
}

export function computeSnapPoint(
  rawX: number,
  rawY: number,
  doc: PlannerDocument,
  snapEnabled: boolean,
  anchorVertex: PlannerVertex | null
): { x: number; y: number; snappedVertex: PlannerVertex | null; snapLabel?: string } {
  if (!snapEnabled) {
    return { x: rawX, y: rawY, snappedVertex: null };
  }

  // 1. Magnetic snap to existing vertex (within 0.24m)
  for (const v of doc.vertices) {
    if (Math.hypot(v.x - rawX, v.y - rawY) < 0.24) {
      return { x: v.x, y: v.y, snappedVertex: v, snapLabel: 'VÉRTICE' };
    }
  }

  let x = rawX;
  let y = rawY;
  let snapLabel: string | undefined;

  // 2. Orthogonal / 45° angle lock relative to anchorVertex
  if (anchorVertex) {
    const dx = x - anchorVertex.x;
    const dy = y - anchorVertex.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.15) {
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const snapAngles = [-180, -135, -90, -45, 0, 45, 90, 135, 180];
      for (const targetAngle of snapAngles) {
        if (Math.abs(angleDeg - targetAngle) < 6.5) {
          const rad = (targetAngle * Math.PI) / 180;
          const snappedDist = Math.round(dist * 20) / 20; // 5cm increments
          x = anchorVertex.x + Math.cos(rad) * snappedDist;
          y = anchorVertex.y + Math.sin(rad) * snappedDist;
          snapLabel = `${ (targetAngle + 360) % 360 }° ORTO`;
          break;
        }
      }
    }
  }

  // 3. Coordinate alignment with other vertices (X or Y guide)
  if (!snapLabel) {
    for (const v of doc.vertices) {
      if (Math.abs(v.x - x) < 0.12) {
        x = v.x;
        snapLabel = 'ALINEADO X';
      }
      if (Math.abs(v.y - y) < 0.12) {
        y = v.y;
        snapLabel = 'ALINEADO Y';
      }
    }
  }

  // 4. Default 10cm CAD grid snap
  x = Math.round(x * 10) / 10;
  y = Math.round(y * 10) / 10;
  return { x, y, snappedVertex: null, snapLabel };
}

export function hitTest2D(
  wx: number,
  wy: number,
  doc: PlannerDocument,
  showMepLayer: boolean
): SelectedEntity | null {
  // 1. MEP points (if visible)
  if (showMepLayer && doc.mep) {
    for (let i = doc.mep.length - 1; i >= 0; i--) {
      const m = doc.mep[i];
      if (Math.hypot(wx - m.x, wy - m.y) < 0.28) {
        return { type: 'mep', id: m.id };
      }
    }
  }

  // 2. Furniture
  for (let i = doc.furniture.length - 1; i >= 0; i--) {
    const f = doc.furniture[i];
    const rad = (-f.rot * Math.PI) / 180;
    const dx = wx - f.x;
    const dy = wy - f.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= f.w / 2 + 0.06 && Math.abs(ly) <= f.d / 2 + 0.06) {
      return { type: 'furniture', id: f.id };
    }
  }

  // 3. Pillars
  for (let i = doc.pillars.length - 1; i >= 0; i--) {
    const p = doc.pillars[i];
    if (Math.abs(wx - p.x) <= p.size / 2 + 0.08 && Math.abs(wy - p.y) <= p.size / 2 + 0.08) {
      return { type: 'pillar', id: p.id };
    }
  }

  // 4. Stairs
  for (let i = doc.stairs.length - 1; i >= 0; i--) {
    const s = doc.stairs[i];
    const rad = (-s.rot * Math.PI) / 180;
    const dx = wx - s.x;
    const dy = wy - s.y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= s.w / 2 + 0.05 && Math.abs(ly) <= s.d / 2 + 0.05) {
      return { type: 'stair', id: s.id };
    }
  }

  // 5. Openings
  for (const op of doc.openings) {
    const w = doc.walls.find((x) => x.id === op.wallId);
    if (!w) continue;
    const v1 = doc.vertices.find((v) => v.id === w.v1);
    const v2 = doc.vertices.find((v) => v.id === w.v2);
    if (!v1 || !v2) continue;
    const ox = v1.x + (v2.x - v1.x) * op.t;
    const oy = v1.y + (v2.y - v1.y) * op.t;
    if (Math.hypot(wx - ox, wy - oy) < op.width / 2 + 0.14) {
      return { type: 'opening', id: op.id };
    }
  }

  // 6. Vertices
  for (const v of doc.vertices) {
    if (Math.hypot(wx - v.x, wy - v.y) < 0.22) {
      return { type: 'vertex', id: v.id };
    }
  }

  // 7. Walls
  for (const w of doc.walls) {
    const v1 = doc.vertices.find((v) => v.id === w.v1);
    const v2 = doc.vertices.find((v) => v.id === w.v2);
    if (!v1 || !v2) continue;
    const proj = projectPointOnWall(wx, wy, v1, v2);
    if (proj.dist < Math.max(0.18, w.thickness * 0.85)) {
      return { type: 'wall', id: w.id };
    }
  }

  // 8. Rooms
  for (let i = doc.rooms.length - 1; i >= 0; i--) {
    const r = doc.rooms[i];
    if (Math.abs(wx - r.x) <= r.w / 2 && Math.abs(wy - r.y) <= r.d / 2) {
      return { type: 'room', id: r.id };
    }
  }

  return null;
}

function drawCotaLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  label: string,
  color = '#38bdf8',
  bgColor = 'rgba(9,13,22,0.88)'
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const tick = 5;
  for (const [px, py] of [
    [x1, y1],
    [x2, y2],
  ]) {
    ctx.beginPath();
    ctx.moveTo(
      px - Math.cos(angle + Math.PI / 4) * tick,
      py - Math.sin(angle + Math.PI / 4) * tick
    );
    ctx.lineTo(
      px + Math.cos(angle + Math.PI / 4) * tick,
      py + Math.sin(angle + Math.PI / 4) * tick
    );
    ctx.stroke();
  }

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  ctx.font = '700 10px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = bgColor;
  ctx.fillRect(mx - tw / 2, my - 8, tw, 16);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(mx - tw / 2, my - 8, tw, 16);
  ctx.fillStyle = color === '#0f172a' ? '#0f172a' : '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my);
  ctx.restore();
}

export function renderPlanner2D(params: Render2DParams) {
  const {
    ctx,
    width,
    height,
    doc,
    zoom,
    panX,
    panY,
    styleMode,
    showCotas,
    showMepLayer,
    selected,
    hoveredWallId,
    activeTool,
    wallStartVertex,
    cursorWorld,
    roomDraftStart,
    rulerPoints,
    traceImage,
    calibrationPoints,
  } = params;

  const isBlueprint = styleMode === 'blueprint';
  const isRenovation = styleMode === 'renovation';

  ctx.clearRect(0, 0, width, height);

  // 1. Background fill
  ctx.fillStyle = isBlueprint ? '#071426' : '#090d16';
  ctx.fillRect(0, 0, width, height);

  const toScreen = (wx: number, wy: number) =>
    worldToScreen(wx, wy, width, height, zoom, panX, panY);

  // 2. Sub-grid (0.5m) & Master Grid (1.0m)
  const stepHalf = zoom * 0.5;
  const ox = (width / 2 + panX) % stepHalf;
  const oy = (height / 2 + panY) % stepHalf;

  ctx.strokeStyle = isBlueprint ? 'rgba(56,189,248,0.08)' : 'rgba(148,163,184,0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox; x < width; x += stepHalf) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = oy; y < height; y += stepHalf) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  const stepMeter = zoom;
  const oxM = (width / 2 + panX) % stepMeter;
  const oyM = (height / 2 + panY) % stepMeter;
  ctx.strokeStyle = isBlueprint ? 'rgba(56,189,248,0.18)' : 'rgba(148,163,184,0.11)';
  ctx.beginPath();
  for (let x = oxM; x < width; x += stepMeter) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = oyM; y < height; y += stepMeter) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Origin axes
  const origin = toScreen(0, 0);
  ctx.strokeStyle = isBlueprint ? 'rgba(56,189,248,0.35)' : 'rgba(56,189,248,0.2)';
  ctx.beginPath();
  ctx.moveTo(origin.x, 0);
  ctx.lineTo(origin.x, height);
  ctx.moveTo(0, origin.y);
  ctx.lineTo(width, origin.y);
  ctx.stroke();

  // 3. Background Trace Blueprint Image (Calcar Plano)
  if (traceImage.img) {
    ctx.save();
    ctx.globalAlpha = traceImage.opacity;
    const center = toScreen(traceImage.offsetX, traceImage.offsetY);
    const iw = traceImage.img.width * traceImage.scaleMetersPerPx * zoom;
    const ih = traceImage.img.height * traceImage.scaleMetersPerPx * zoom;
    ctx.drawImage(traceImage.img, center.x - iw / 2, center.y - ih / 2, iw, ih);
    ctx.restore();
  }

  // 4. Rooms / Floor Zones
  for (const r of doc.rooms) {
    const tl = toScreen(r.x - r.w / 2, r.y - r.d / 2);
    const rw = r.w * zoom;
    const rd = r.d * zoom;
    const isSel = selected?.type === 'room' && selected.id === r.id;

    ctx.save();
    if (isBlueprint) {
      ctx.fillStyle = 'rgba(14, 116, 144, 0.14)';
      ctx.fillRect(tl.x, tl.y, rw, rd);
      // Technical cross-hatch for wet rooms or exterior
      if (r.texture === 'marble' || r.texture === 'ceramic') {
        ctx.strokeStyle = 'rgba(56,189,248,0.14)';
        ctx.lineWidth = 0.8;
        const tileStep = Math.max(12, zoom * 0.5);
        ctx.beginPath();
        for (let x = tl.x; x <= tl.x + rw; x += tileStep) {
          ctx.moveTo(x, tl.y);
          ctx.lineTo(x, tl.y + rd);
        }
        for (let y = tl.y; y <= tl.y + rd; y += tileStep) {
          ctx.moveTo(tl.x, y);
          ctx.lineTo(tl.x + rw, y);
        }
        ctx.stroke();
      }
    } else {
      const pat = getFloorCanvasPattern(ctx, r.texture);
      if (pat) {
        ctx.fillStyle = pat;
        ctx.globalAlpha = isRenovation ? 0.45 : 0.86;
        ctx.fillRect(tl.x, tl.y, rw, rd);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(tl.x, tl.y, rw, rd);
      }
    }

    ctx.strokeStyle = isSel
      ? '#38bdf8'
      : isBlueprint
      ? 'rgba(56,189,248,0.45)'
      : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = isSel ? 2.5 : 1;
    if (isSel) ctx.setLineDash([6, 4]);
    ctx.strokeRect(tl.x, tl.y, rw, rd);
    ctx.restore();

    // Room Technical Label Badge
    const center = toScreen(r.x, r.y);
    const areaM2 = (r.w * r.d).toFixed(1);
    const perimM = (2 * (r.w + r.d)).toFixed(1);
    const matLabel = FLOOR_TEXTURE_LABELS[r.texture]?.label.split(' ')[0] || r.texture;

    ctx.save();
    ctx.fillStyle = isBlueprint ? 'rgba(7, 20, 38, 0.9)' : 'rgba(9, 13, 22, 0.82)';
    const boxW = isBlueprint ? 136 : 122;
    const boxH = isBlueprint ? 46 : 38;
    ctx.fillRect(center.x - boxW / 2, center.y - boxH / 2, boxW, boxH);
    ctx.strokeStyle = isSel
      ? '#38bdf8'
      : isBlueprint
      ? 'rgba(56,189,248,0.5)'
      : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(center.x - boxW / 2, center.y - boxH / 2, boxW, boxH);

    ctx.fillStyle = isBlueprint ? '#e0f2fe' : '#f8fafc';
    ctx.font = '700 11px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(r.name, center.x, center.y - (isBlueprint ? 11 : 7));

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText(`${areaM2} m² · ${r.w.toFixed(1)}×${r.d.toFixed(1)}m`, center.x, center.y + 6);

    if (isBlueprint) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillText(`P: ${perimM} ml · ${matLabel.toUpperCase()}`, center.x, center.y + 17);
    }
    ctx.restore();
  }

  // Room creation draft preview
  if (roomDraftStart && activeTool === 'room') {
    const p1 = toScreen(roomDraftStart.x, roomDraftStart.y);
    const p2 = toScreen(cursorWorld.x, cursorWorld.y);
    const rx = Math.min(p1.x, p2.x);
    const ry = Math.min(p1.y, p2.y);
    const rw = Math.abs(p2.x - p1.x);
    const rd = Math.abs(p2.y - p1.y);
    ctx.save();
    ctx.fillStyle = 'rgba(56,189,248,0.18)';
    ctx.fillRect(rx, ry, rw, rd);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(rx, ry, rw, rd);
    const wM = Math.abs(cursorWorld.x - roomDraftStart.x).toFixed(2);
    const dM = Math.abs(cursorWorld.y - roomDraftStart.y).toFixed(2);
    const aM = (
      Math.abs(cursorWorld.x - roomDraftStart.x) * Math.abs(cursorWorld.y - roomDraftStart.y)
    ).toFixed(1);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${wM}m × ${dM}m (${aM} m²)`, rx + rw / 2, ry + rd / 2);
    ctx.restore();
  }

  // 5. Stairs
  for (const s of doc.stairs) {
    const p = toScreen(s.x, s.y);
    const sw = s.w * zoom;
    const sd = s.d * zoom;
    const isSel = selected?.type === 'stair' && selected.id === s.id;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((s.rot * Math.PI) / 180);
    ctx.fillStyle = isBlueprint ? '#0f2942' : s.color || '#b45309';
    ctx.strokeStyle = isSel ? '#38bdf8' : isBlueprint ? '#38bdf8' : '#f8fafc';
    ctx.lineWidth = isSel ? 2.5 : 1.3;

    if (s.type === 'straight') {
      ctx.fillRect(-sw / 2, -sd / 2, sw, sd);
      ctx.strokeRect(-sw / 2, -sd / 2, sw, sd);
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const sy = -sd / 2 + (sd / steps) * i;
        ctx.beginPath();
        ctx.moveTo(-sw / 2, sy);
        ctx.lineTo(sw / 2, sy);
        ctx.stroke();
      }
      // Direction arrow
      ctx.beginPath();
      ctx.moveTo(0, sd / 2 - 8);
      ctx.lineTo(0, -sd / 2 + 8);
      ctx.lineTo(-5, -sd / 2 + 16);
      ctx.moveTo(0, -sd / 2 + 8);
      ctx.lineTo(5, -sd / 2 + 16);
      ctx.stroke();
    } else {
      ctx.fillRect(-sw / 2, -sd / 2, sw, sd);
      ctx.strokeRect(-sw / 2, -sd / 2, sw, sd);
    }
    ctx.restore();
  }

  // 6. Furniture (2D CAD Top-Down Symbols)
  for (const f of doc.furniture) {
    const p = toScreen(f.x, f.y);
    const fw = f.w * zoom;
    const fd = f.d * zoom;
    const isSel = selected?.type === 'furniture' && selected.id === f.id;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((f.rot * Math.PI) / 180);

    ctx.fillStyle = isBlueprint
      ? 'rgba(14, 116, 144, 0.22)'
      : isRenovation
      ? 'rgba(30, 41, 59, 0.55)'
      : f.color || '#475569';
    ctx.strokeStyle = isSel
      ? '#38bdf8'
      : isBlueprint
      ? '#38bdf8'
      : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = isSel ? 2.5 : 1.2;

    if (f.catalogId === 'roundtable' || f.catalogId === 'plant' || f.catalogId === 'floorlamp') {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(fw, fd) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(-fw / 2, -fd / 2, fw, fd, 4);
      ctx.fill();
      ctx.stroke();

      // Architectural interior detail lines (pillows for beds, cushions for sofas, burner rings for kitchen)
      ctx.strokeStyle = isBlueprint ? 'rgba(56,189,248,0.65)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      if (f.catalogId.startsWith('bed')) {
        ctx.strokeRect(-fw * 0.42, -fd * 0.44, fw * 0.36, fd * 0.18);
        if (f.catalogId === 'bed_double') {
          ctx.strokeRect(fw * 0.06, -fd * 0.44, fw * 0.36, fd * 0.18);
        }
        ctx.beginPath();
        ctx.moveTo(-fw / 2, -fd * 0.18);
        ctx.lineTo(fw / 2, -fd * 0.18);
        ctx.stroke();
      } else if (f.catalogId.startsWith('sofa')) {
        ctx.strokeRect(-fw / 2 + 3, -fd / 2 + 3, fw - 6, fd * 0.24);
      } else if (f.catalogId === 'kitchen_counter') {
        // Sink + induction circles
        ctx.strokeRect(-fw * 0.35, -fd * 0.3, fw * 0.25, fd * 0.6);
        ctx.beginPath();
        ctx.arc(fw * 0.22, -fd * 0.15, Math.min(fw, fd) * 0.12, 0, Math.PI * 2);
        ctx.arc(fw * 0.22, fd * 0.15, Math.min(fw, fd) * 0.12, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.catalogId === 'bathtub') {
        ctx.beginPath();
        ctx.roundRect(-fw * 0.42, -fd * 0.36, fw * 0.84, fd * 0.72, 8);
        ctx.stroke();
      }
    }

    // Front orientation indicator tick
    ctx.fillStyle = isSel ? '#38bdf8' : 'rgba(255,255,255,0.45)';
    ctx.fillRect(-5, fd / 2 - 2.5, 10, 2.5);

    ctx.fillStyle = isBlueprint ? '#bae6fd' : '#f8fafc';
    ctx.font = '600 9px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shortName = f.name.length > 16 ? `${f.name.slice(0, 15)}…` : f.name;
    ctx.fillText(shortName, 0, 0);
    ctx.restore();
  }

  // 7. Walls (with Renovation Phase styling: Existing vs Demolition vs New)
  for (const w of doc.walls) {
    const v1 = doc.vertices.find((v) => v.id === w.v1);
    const v2 = doc.vertices.find((v) => v.id === w.v2);
    if (!v1 || !v2) continue;

    const p1 = toScreen(v1.x, v1.y);
    const p2 = toScreen(v2.x, v2.y);
    const isSel = selected?.type === 'wall' && selected.id === w.id;
    const isHov = hoveredWallId === w.id;
    const phase = w.phase || 'existing';
    const wallPx = Math.max(5, w.thickness * zoom);

    ctx.save();
    ctx.lineCap = 'square';

    if (phase === 'demolition') {
      // Dashed red demolition wall
      ctx.strokeStyle = isSel ? '#facc15' : '#ef4444';
      ctx.lineWidth = wallPx + 2;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.setLineDash([]);
      ctx.lineWidth = wallPx;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else if (phase === 'new' && (isRenovation || isBlueprint)) {
      // Emerald / Cyan accent for new partition walls
      ctx.strokeStyle = isSel ? '#38bdf8' : '#10b981';
      ctx.lineWidth = wallPx + 3;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = isBlueprint ? '#064e3b' : '#d1fae5';
      ctx.lineWidth = Math.max(2, wallPx - 2);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else {
      // Existing standard wall
      ctx.strokeStyle = isSel
        ? '#38bdf8'
        : isHov
        ? '#7dd3fc'
        : isBlueprint
        ? '#38bdf8'
        : '#334155';
      ctx.lineWidth = wallPx + 3;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = isSel
        ? '#bae6fd'
        : isBlueprint
        ? '#0c4a6e'
        : w.colorInt || '#e2e8f0';
      ctx.lineWidth = Math.max(2, wallPx - 1);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    ctx.restore();

    // Wall Cota / Dimension Label
    if (showCotas) {
      const len = Math.hypot(v2.x - v1.x, v2.y - v1.y);
      if (len > 0.25) {
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const nx = -Math.sin(angle) * (isBlueprint ? 22 : 16);
        const ny = Math.cos(angle) * (isBlueprint ? 22 : 16);
        const tag =
          phase === 'demolition'
            ? `DEMO ${len.toFixed(2)}m`
            : phase === 'new' && isRenovation
            ? `NUEVO ${len.toFixed(2)}m`
            : `${len.toFixed(2)}m`;
        const cotaColor =
          phase === 'demolition'
            ? '#f87171'
            : phase === 'new' && isRenovation
            ? '#34d399'
            : '#38bdf8';
        drawCotaLine(ctx, p1.x + nx, p1.y + ny, p2.x + nx, p2.y + ny, tag, cotaColor);
      }
    }
  }

  // 8. Pillars
  for (const pil of doc.pillars) {
    const p = toScreen(pil.x, pil.y);
    const sz = pil.size * zoom;
    const isSel = selected?.type === 'pillar' && selected.id === pil.id;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((pil.rot * Math.PI) / 180);
    ctx.fillStyle = isBlueprint ? '#0284c7' : pil.color || '#64748b';
    ctx.strokeStyle = isSel ? '#38bdf8' : '#0f172a';
    ctx.lineWidth = isSel ? 2.5 : 1.5;
    if (pil.shape === 'round') {
      ctx.beginPath();
      ctx.arc(0, 0, sz / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);
      // Structural cross
      ctx.beginPath();
      ctx.moveTo(-sz / 2, -sz / 2);
      ctx.lineTo(sz / 2, sz / 2);
      ctx.moveTo(sz / 2, -sz / 2);
      ctx.lineTo(-sz / 2, sz / 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 9. Openings (Doors, Sliding Glass, Windows, Arches + Blueprint Carpentry Codes)
  let doorIdx = 1;
  let winIdx = 1;
  for (const op of doc.openings) {
    const w = doc.walls.find((x) => x.id === op.wallId);
    if (!w) continue;
    const v1 = doc.vertices.find((v) => v.id === w.v1);
    const v2 = doc.vertices.find((v) => v.id === w.v2);
    if (!v1 || !v2) continue;

    const p1 = toScreen(v1.x, v1.y);
    const p2 = toScreen(v2.x, v2.y);
    const ox = p1.x + (p2.x - p1.x) * op.t;
    const oy = p1.y + (p2.y - p1.y) * op.t;
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const ow = op.width * zoom;
    const th = Math.max(8, w.thickness * zoom + 4);
    const isSel = selected?.type === 'opening' && selected.id === op.id;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);

    // Cut wall background
    ctx.fillStyle = isBlueprint ? '#071426' : '#090d16';
    ctx.fillRect(-ow / 2, -th / 2, ow, th);

    if (op.type === 'door') {
      const dir = op.flip ? -1 : 1;
      ctx.strokeStyle = isSel ? '#38bdf8' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-ow / 2, 0);
      ctx.lineTo(-ow / 2, ow * dir);
      ctx.stroke();

      ctx.strokeStyle = isSel ? 'rgba(56,189,248,0.75)' : 'rgba(245,158,11,0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(-ow / 2, 0, ow, dir > 0 ? 0 : -Math.PI / 2, dir > 0 ? Math.PI / 2 : 0);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (op.type === 'sliding') {
      ctx.strokeStyle = isSel ? '#38bdf8' : '#22d3ee';
      ctx.lineWidth = 2;
      ctx.strokeRect(-ow / 2, -th / 2 + 1, ow, th - 2);
      ctx.beginPath();
      ctx.moveTo(-ow / 2 + 3, -1.5);
      ctx.lineTo(3, -1.5);
      ctx.moveTo(-3, 1.5);
      ctx.lineTo(ow / 2 - 3, 1.5);
      ctx.stroke();
    } else if (op.type === 'window') {
      ctx.fillStyle = 'rgba(56,189,248,0.24)';
      ctx.fillRect(-ow / 2, -th / 2 + 1, ow, th - 2);
      ctx.strokeStyle = isSel ? '#38bdf8' : '#7dd3fc';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-ow / 2, -th / 2 + 1, ow, th - 2);
      ctx.beginPath();
      ctx.moveTo(-ow / 2, 0);
      ctx.lineTo(ow / 2, 0);
      ctx.stroke();
    } else if (op.type === 'arch') {
      ctx.strokeStyle = isSel ? '#38bdf8' : '#a855f7';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(-ow / 2, -th / 2 + 1, ow, th - 2);
      ctx.setLineDash([]);
    }
    ctx.restore();

    if (isBlueprint) {
      const code =
        op.type === 'door'
          ? `P-${String(doorIdx++).padStart(2, '0')}`
          : op.type === 'sliding'
          ? `C-${String(doorIdx++).padStart(2, '0')}`
          : op.type === 'window'
          ? `V-${String(winIdx++).padStart(2, '0')}`
          : `A-${doorIdx++}`;
      ctx.save();
      ctx.fillStyle = '#071426';
      ctx.fillRect(ox - 16, oy - 7, 32, 14);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(ox - 16, oy - 7, 32, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, ox, oy);
      ctx.restore();
    }
  }

  // 10. Vertices
  for (const v of doc.vertices) {
    const p = toScreen(v.x, v.y);
    const isSel = selected?.type === 'vertex' && selected.id === v.id;
    ctx.beginPath();
    ctx.arc(p.x, p.y, isSel ? 6.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isSel ? '#38bdf8' : isBlueprint ? '#0284c7' : '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // 11. MEP Technical Layer (Electrical, Plumbing, Lighting, Climate)
  if ((showMepLayer || isRenovation) && doc.mep) {
    for (const m of doc.mep) {
      const p = toScreen(m.x, m.y);
      const def = MEP_CATALOG.find((c) => c.type === m.type);
      const col = def?.color || '#38bdf8';
      const isSel = selected?.type === 'mep' && selected.id === m.id;

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSel ? 11 : 8.5, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();
      ctx.strokeStyle = isSel ? '#ffffff' : col;
      ctx.lineWidth = isSel ? 2.5 : 1.8;
      ctx.stroke();

      // Inner symbol
      ctx.fillStyle = col;
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const shortSym =
        m.type === 'socket230'
          ? 'E'
          : m.type === 'switch'
          ? 'I'
          : m.type === 'light_point'
          ? '☼'
          : m.type === 'water_cold_hot'
          ? 'W'
          : m.type === 'drain'
          ? 'Ø'
          : m.type === 'ac_split'
          ? 'AC'
          : m.type === 'radiator'
          ? 'R'
          : 'D';
      ctx.fillText(shortSym, p.x, p.y);

      // Label tag
      ctx.fillStyle = 'rgba(9,13,22,0.88)';
      const tag = m.label || def?.code || '';
      const tw = ctx.measureText(tag).width + 6;
      ctx.fillRect(p.x - tw / 2, p.y + 11, tw, 12);
      ctx.fillStyle = col;
      ctx.font = '600 8px "JetBrains Mono", monospace';
      ctx.fillText(tag, p.x, p.y + 17);
      ctx.restore();
    }
  }

  // 12. Active Wall Drawing Preview
  if (activeTool === 'wall' && wallStartVertex) {
    const p1 = toScreen(wallStartVertex.x, wallStartVertex.y);
    const p2 = toScreen(cursorWorld.x, cursorWorld.y);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();

    const dist = Math.hypot(
      cursorWorld.x - wallStartVertex.x,
      cursorWorld.y - wallStartVertex.y
    );
    const angleDeg = Math.round(
      ((Math.atan2(cursorWorld.y - wallStartVertex.y, cursorWorld.x - wallStartVertex.x) * 180) /
        Math.PI +
        360) %
        360
    );
    const label = `${dist.toFixed(2)}m · ${angleDeg}°${
      cursorWorld.snapLabel ? ` [${cursorWorld.snapLabel}]` : ''
    }`;
    drawCotaLine(ctx, p1.x, p1.y - 16, p2.x, p2.y - 16, label, '#38bdf8');
  }

  // 13. Ruler Measurement Tool
  if (rulerPoints.length > 0) {
    const p1 = toScreen(rulerPoints[0].x, rulerPoints[0].y);
    const p2 =
      rulerPoints.length > 1
        ? toScreen(rulerPoints[1].x, rulerPoints[1].y)
        : toScreen(cursorWorld.x, cursorWorld.y);
    const endW = rulerPoints.length > 1 ? rulerPoints[1] : cursorWorld;
    const dist = Math.hypot(endW.x - rulerPoints[0].x, endW.y - rulerPoints[0].y);
    drawCotaLine(ctx, p1.x, p1.y, p2.x, p2.y, `MEDIDA: ${dist.toFixed(2)} m`, '#facc15');
  }

  // 14. 2-Point Scale Calibration Overlay
  if (calibrationPoints.length > 0) {
    for (let i = 0; i < calibrationPoints.length; i++) {
      const cp = toScreen(calibrationPoints[i].x, calibrationPoints[i].y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#f43f5e';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cp.x, cp.y);
      ctx.restore();
    }
    const p1 = toScreen(calibrationPoints[0].x, calibrationPoints[0].y);
    const p2 =
      calibrationPoints.length > 1
        ? toScreen(calibrationPoints[1].x, calibrationPoints[1].y)
        : toScreen(cursorWorld.x, cursorWorld.y);
    drawCotaLine(ctx, p1.x, p1.y, p2.x, p2.y, 'CALIBRAR ESCALA (2 PUNTOS)', '#f43f5e');
  }

  // 15. Technical Blueprint Title Block (Cajetín Técnico ISO 7200) & North Compass
  if (isBlueprint && width > 420 && height > 260) {
    // North Compass Rose (top-right)
    ctx.save();
    const nx = width - 42;
    const ny = 42;
    ctx.beginPath();
    ctx.arc(nx, ny, 18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 20, 38, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(nx, ny - 13);
    ctx.lineTo(nx + 5, ny + 6);
    ctx.lineTo(nx, ny + 2);
    ctx.lineTo(nx - 5, ny + 6);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', nx, ny - 21);
    ctx.restore();

    // ISO Title Block (bottom-right)
    const bw = 270;
    const bh = 74;
    const bx = width - bw - 14;
    const by = height - bh - 14;
    ctx.save();
    ctx.fillStyle = 'rgba(7, 20, 38, 0.94)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.beginPath();
    ctx.moveTo(bx, by + 24);
    ctx.lineTo(bx + bw, by + 24);
    ctx.moveTo(bx, by + 48);
    ctx.lineTo(bx + bw, by + 48);
    ctx.moveTo(bx + 175, by + 24);
    ctx.lineTo(bx + 175, by + bh);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(doc.meta.title.slice(0, 32), bx + 8, by + 15);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '600 9px "Inter", sans-serif';
    ctx.fillText(`ARQ: ${doc.meta.architect}`, bx + 8, by + 39);
    ctx.fillText(`ESCALA: ${doc.meta.scaleLabel}`, bx + 183, by + 39);

    const totalM2 = doc.rooms
      .filter((r) => r.texture !== 'exterior')
      .reduce((acc, r) => acc + r.w * r.d, 0)
      .toFixed(1);
    ctx.fillText(`SUP. ÚTIL: ${totalM2} m²`, bx + 8, by + 63);
    ctx.fillText(`H. LIBRE: ${doc.meta.ceilingHeight.toFixed(2)}m`, bx + 183, by + 63);
    ctx.restore();
  }
}
