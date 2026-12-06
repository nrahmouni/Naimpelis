import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  MEP_CATALOG,
  type FloorTextureType,
  type PlannerDocument,
  type PlannerFurnitureItem,
  type PlannerMepPoint,
} from './plannerTypesAndCatalog';
import type { SelectedEntity } from './planner2dRenderer';

export type WallHeightMode = 'high' | 'cut' | 'low' | 'xray';
export type LightingPreset = 'day' | 'sunset' | 'night';

const threeTextureCache = new Map<string, THREE.CanvasTexture>();

export function getThreeFloorTexture(
  type: FloorTextureType,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const cacheKey = `${type}_${repeatX.toFixed(1)}_${repeatY.toFixed(1)}`;
  const cached = threeTextureCache.get(cacheKey);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  if (type === 'parquet') {
    g.fillStyle = '#c59b6d';
    g.fillRect(0, 0, 256, 256);
    const colors = ['#b88c5c', '#cca477', '#be9363', '#b08252'];
    for (let y = 0; y < 256; y += 32) {
      g.fillStyle = colors[(y / 32) % colors.length];
      g.fillRect(0, y, 256, 30);
      g.fillStyle = '#8b5e34';
      g.fillRect(0, y + 30, 256, 2);
    }
  } else if (type === 'herringbone') {
    g.fillStyle = '#ba8c5a';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(70,40,14,0.35)';
    g.lineWidth = 2;
    for (let y = -32; y < 288; y += 32) {
      for (let x = -32; x < 288; x += 64) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 32, y + 32);
        g.lineTo(x + 64, y);
        g.stroke();
      }
    }
  } else if (type === 'darkwood') {
    g.fillStyle = '#5c3c24';
    g.fillRect(0, 0, 256, 256);
    const colors = ['#4e321d', '#68452b', '#553720'];
    for (let y = 0; y < 256; y += 32) {
      g.fillStyle = colors[(y / 32) % colors.length];
      g.fillRect(0, y, 256, 30);
    }
  } else if (type === 'microcement') {
    g.fillStyle = '#9ca3af';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 90; i++) {
      g.beginPath();
      g.arc((i * 47) % 256, (i * 73) % 256, 24, 0, Math.PI * 2);
      g.fill();
    }
  } else if (type === 'marble') {
    g.fillStyle = '#f3f4f6';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(156,163,175,0.45)';
    g.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, i * 44);
      g.bezierCurveTo(85, i * 44 + 28, 170, i * 44 - 28, 256, i * 44 + 12);
      g.stroke();
    }
    g.strokeStyle = 'rgba(209,213,219,0.75)';
    g.lineWidth = 2;
    g.strokeRect(0, 0, 128, 128);
    g.strokeRect(128, 128, 128, 128);
  } else if (type === 'ceramic') {
    g.fillStyle = '#cbd5e1';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#94a3b8';
    g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 64) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 256);
      g.moveTo(0, i);
      g.lineTo(256, i);
      g.stroke();
    }
  } else if (type === 'terrazzo') {
    g.fillStyle = '#e5e0d8';
    g.fillRect(0, 0, 256, 256);
    const chips = ['#c2785c', '#64748b', '#9ca3af', '#b45309', '#475569'];
    for (let i = 0; i < 95; i++) {
      g.fillStyle = chips[i % chips.length];
      g.beginPath();
      g.arc((i * 39 + 13) % 256, (i * 61 + 19) % 256, (i % 6) + 3, 0, Math.PI * 2);
      g.fill();
    }
  } else if (type === 'exterior') {
    g.fillStyle = '#3b7a57';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 256; i += 32) {
      g.fillRect(0, i, 256, 4);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, repeatX), Math.max(1, repeatY));
  threeTextureCache.set(cacheKey, tex);
  return tex;
}

export function buildFurnitureMesh3D(item: PlannerFurnitureItem): THREE.Group {
  const g = new THREE.Group();
  const w = item.w;
  const d = item.d;
  const h = item.h;
  const mainMat = new THREE.MeshStandardMaterial({
    color: item.color || '#64748b',
    roughness: 0.55,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.45,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    roughness: 0.55,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.15,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.4,
    roughness: 0.08,
    transmission: 0.5,
  });

  const id = item.catalogId;

  if (id === 'sofa3' || id === 'armchair') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, d), mainMat);
    base.position.y = h * 0.23;
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.58, d * 0.24), mainMat);
    back.position.set(0, h * 0.68, -d * 0.38);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.65, d), mainMat);
    armL.position.set(-w / 2 + 0.07, h * 0.36, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.65, d), mainMat);
    armR.position.set(w / 2 - 0.07, h * 0.36, 0);
    g.add(base, back, armL, armR);
  } else if (id === 'sofaL') {
    const baseMain = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, d * 0.56), mainMat);
    baseMain.position.set(0, h * 0.23, -d * 0.22);
    const chaise = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, h * 0.42, d * 0.44), mainMat);
    chaise.position.set(w * 0.31, h * 0.23, d * 0.28);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.58, 0.22), mainMat);
    back.position.set(0, h * 0.68, -d / 2 + 0.11);
    g.add(baseMain, chaise, back);
  } else if (
    id === 'coffeetable' ||
    id === 'dining4' ||
    id === 'dining6' ||
    id === 'desk'
  ) {
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, d), mainMat);
    top.position.y = h - 0.028;
    g.add(top);
    const legGeo = new THREE.CylinderGeometry(0.028, 0.022, h - 0.05, 10);
    const coords = [
      [-w / 2 + 0.08, -d / 2 + 0.08],
      [w / 2 - 0.08, -d / 2 + 0.08],
      [-w / 2 + 0.08, d / 2 - 0.08],
      [w / 2 - 0.08, d / 2 - 0.08],
    ];
    for (const [lx, lz] of coords) {
      const leg = new THREE.Mesh(legGeo, darkMat);
      leg.position.set(lx, (h - 0.05) / 2, lz);
      g.add(leg);
    }
    if (id === 'dining4' || id === 'dining6') {
      const chairPositions =
        id === 'dining6' ? [-w * 0.3, 0, w * 0.3] : [-w * 0.24, w * 0.24];
      for (const cx of chairPositions) {
        for (const side of [-1, 1]) {
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), whiteMat);
          seat.position.set(cx, 0.45, side * (d / 2 + 0.24));
          const cback = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.05), whiteMat);
          cback.position.set(cx, 0.68, side * (d / 2 + 0.43));
          g.add(seat, cback);
        }
      }
    }
  } else if (id === 'roundtable') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.05, 28), mainMat);
    top.position.y = h - 0.025;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, h - 0.05, 18), darkMat);
    ped.position.y = (h - 0.05) / 2;
    g.add(top, ped);
  } else if (id === 'tvstand') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.48, d), woodMat);
    cab.position.y = 0.24;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.86, 0.72, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.15, metalness: 0.8 })
    );
    screen.position.set(0, 0.92, -0.05);
    g.add(cab, screen);
  } else if (id === 'bed_double' || id === 'bed_single') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, d), woodMat);
    frame.position.y = 0.14;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.24, d * 0.92), whiteMat);
    mattress.position.set(0, 0.38, 0.04);
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, 0.25, d * 0.56), mainMat);
    blanket.position.set(0, 0.39, d * 0.2);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), woodMat);
    headboard.position.set(0, h / 2, -d / 2 + 0.06);
    const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 0.1, 0.32), whiteMat);
    pillow1.position.set(id === 'bed_double' ? -w * 0.23 : 0, 0.54, -d * 0.3);
    g.add(frame, mattress, blanket, headboard, pillow1);
    if (id === 'bed_double') {
      const pillow2 = pillow1.clone();
      pillow2.position.x = w * 0.23;
      g.add(pillow2);
    }
  } else if (id === 'kitchen_counter' || id === 'kitchen_island') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.05, d), mainMat);
    body.position.y = (h - 0.05) / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, d + 0.04), whiteMat);
    top.position.y = h - 0.025;
    g.add(body, top);
    if (id === 'kitchen_counter') {
      const sink = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.4), chromeMat);
      sink.position.set(-w * 0.25, h + 0.005, 0);
      const hob = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.015, 0.5), darkMat);
      hob.position.set(w * 0.22, h + 0.005, 0);
      g.add(sink, hob);
    } else {
      for (const sx of [-w * 0.3, 0, w * 0.3]) {
        const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), woodMat);
        stool.position.set(sx, 0.65, d / 2 + 0.26);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.64, 12), darkMat);
        leg.position.set(sx, 0.32, d / 2 + 0.26);
        g.add(stool, leg);
      }
    }
  } else if (id === 'spa_jacuzzi') {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.88, d), woodMat);
    skirt.position.y = (h * 0.88) / 2;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.14, d + 0.04), whiteMat);
    rim.position.y = h - (h * 0.14) / 2;
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.18, 0.06, d - 0.18),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.08,
        metalness: 0.2,
      })
    );
    water.position.y = h - 0.04;
    const headrest1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 0.08, 0.16), darkMat);
    headrest1.position.set(-w * 0.2, h + 0.03, -d / 2 + 0.12);
    const headrest2 = headrest1.clone();
    headrest2.position.x = w * 0.2;
    g.add(skirt, rim, water, headrest1, headrest2);
  } else if (id === 'bathtub') {
    const outer = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), whiteMat);
    outer.position.y = h / 2;
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.16, 0.05, d - 0.16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1 })
    );
    water.position.y = h - 0.06;
    g.add(outer, water);
  } else if (id === 'shower') {
    const tray = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), whiteMat);
    tray.position.y = 0.04;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, h - 0.08, 0.03), glassMat);
    glass.position.set(-w * 0.16, h / 2, d / 2 - 0.02);
    g.add(tray, glass);
  } else if (id === 'toilet') {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.42, 16), whiteMat);
    bowl.position.set(0, 0.21, 0.08);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.18), whiteMat);
    tank.position.set(0, 0.56, -0.18);
    g.add(bowl, tank);
  } else if (id === 'vanity') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mainMat);
    cab.position.y = h / 2;
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.9, 0.78, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, metalness: 0.9, roughness: 0.05 })
    );
    mirror.position.set(0, h + 0.52, -d / 2 + 0.02);
    g.add(cab, mirror);
  } else if (id === 'plant') {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.36, 16), whiteMat);
    pot.position.y = 0.18;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 8), woodMat);
    trunk.position.y = 0.55;
    const leavesMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });
    const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), leavesMat);
    c1.position.set(0, 0.98, 0);
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), leavesMat);
    c2.position.set(0.14, 1.18, 0.08);
    g.add(pot, trunk, c1, c2);
  } else if (id === 'rug') {
    const rug = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, d), mainMat);
    rug.position.y = 0.01;
    g.add(rug);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mainMat);
    box.position.y = h / 2;
    g.add(box);
  }

  g.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return g;
}

export function buildMepMesh3D(m: PlannerMepPoint): THREE.Group {
  const g = new THREE.Group();
  const def = MEP_CATALOG.find((c) => c.type === m.type);
  const col = new THREE.Color(def?.color || '#38bdf8');
  const mat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  if (m.type === 'ac_split') {
    const unit = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.28, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
    );
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.23), mat);
    led.position.set(0.28, -0.08, 0);
    g.add(unit, led);
  } else if (m.type === 'radiator') {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.58, 0.1), mat);
    g.add(rad);
  } else if (m.type === 'light_point') {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20), mat);
    g.add(ring);
  } else {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), mat);
    g.add(plate);
  }
  g.position.set(m.x, m.elevation || def?.elevation || 0.3, m.y);
  return g;
}

export interface Build3DSceneOptions {
  rootGroup: THREE.Group;
  doc: PlannerDocument;
  wallMode: WallHeightMode;
  lighting: LightingPreset;
  selected: SelectedEntity | null;
  showMep3D: boolean;
  showDemolition3D: boolean;
}

export function rebuildPlanner3DScene(opts: Build3DSceneOptions): THREE.Object3D[] {
  const { rootGroup, doc, wallMode, lighting, selected, showMep3D, showDemolition3D } = opts;

  // Dispose existing meshes inside rootGroup
  while (rootGroup.children.length > 0) {
    const child = rootGroup.children[0];
    rootGroup.remove(child);
  }

  const pickables: THREE.Object3D[] = [];

  // 1. Rooms (Floors & Optional Interior Ceiling Point Lights)
  for (const r of doc.rooms) {
    const tex = getThreeFloorTexture(r.texture, r.w / 1.5, r.d / 1.5);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: r.texture === 'marble' ? 0.18 : r.texture === 'microcement' ? 0.42 : 0.62,
      metalness: r.texture === 'marble' ? 0.08 : 0.02,
    });
    const isSel = selected?.type === 'room' && selected.id === r.id;
    if (isSel) {
      mat.emissive = new THREE.Color(0x0284c7);
      mat.emissiveIntensity = 0.22;
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.08, r.d), mat);
    mesh.position.set(r.x, 0.04, r.y);
    mesh.receiveShadow = true;
    mesh.userData = { entity: { type: 'room', id: r.id } };
    rootGroup.add(mesh);
    pickables.push(mesh);

    if (r.hasLight && r.texture !== 'exterior') {
      const intensity = lighting === 'night' ? 4.2 : lighting === 'sunset' ? 2.2 : 0.85;
      const pt = new THREE.PointLight(0xffedd5, intensity, Math.max(r.w, r.d) * 2.1, 1.5);
      pt.position.set(r.x, 2.55, r.y);
      rootGroup.add(pt);

      const lampMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.04, 20),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
      );
      lampMesh.position.set(r.x, 2.76, r.y);
      rootGroup.add(lampMesh);
    }
  }

  // 2. Walls & True Boolean-Like Segment Cutouts for Openings
  for (const w of doc.walls) {
    const phase = w.phase || 'existing';
    if (phase === 'demolition' && !showDemolition3D) {
      continue;
    }

    const v1 = doc.vertices.find((v) => v.id === w.v1);
    const v2 = doc.vertices.find((v) => v.id === w.v2);
    if (!v1 || !v2) continue;

    const dx = v2.x - v1.x;
    const dy = v2.y - v1.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) continue;
    const angle = Math.atan2(dy, dx);

    const effH =
      wallMode === 'low' ? 0.45 : wallMode === 'cut' ? 1.38 : w.height || 2.8;
    const isXray = wallMode === 'xray';
    const isSel = selected?.type === 'wall' && selected.id === w.id;

    let wallMat: THREE.MeshStandardMaterial;
    if (phase === 'demolition') {
      wallMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.28,
        roughness: 0.6,
      });
    } else {
      wallMat = new THREE.MeshStandardMaterial({
        color: w.colorInt || '#f8fafc',
        roughness: 0.72,
        transparent: isXray,
        opacity: isXray ? 0.26 : 1,
      });
      if (isSel) {
        wallMat.emissive = new THREE.Color(0x0284c7);
        wallMat.emissiveIntensity = 0.28;
      }
    }

    const wallGroup = new THREE.Group();
    wallGroup.position.set(v1.x, 0, v1.y);
    wallGroup.rotation.y = -angle;

    const ops = doc.openings
      .filter((o) => o.wallId === w.id && phase !== 'demolition')
      .sort((a, b) => a.t - b.t);

    let cursor = 0;

    const addWallSegment = (s0: number, s1: number, y0: number, y1: number) => {
      const segLen = s1 - s0;
      const segH = y1 - y0;
      if (segLen <= 0.01 || segH <= 0.01) return;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, segH, w.thickness),
        wallMat
      );
      m.position.set(s0 + segLen / 2, y0 + segH / 2, 0);
      m.castShadow = !isXray && phase !== 'demolition';
      m.receiveShadow = true;
      m.userData = { entity: { type: 'wall', id: w.id } };
      wallGroup.add(m);
      pickables.push(m);
    };

    for (const op of ops) {
      const center = op.t * len;
      const s0 = Math.max(cursor, center - op.width / 2);
      const s1 = Math.min(len, center + op.width / 2);

      if (s0 > cursor) {
        addWallSegment(cursor, s0, 0, effH);
      }

      const sill = op.type === 'window' ? op.sill : 0;
      const top = Math.min(effH, sill + op.height);

      if (sill > 0) {
        addWallSegment(s0, s1, 0, Math.min(effH, sill));
      }
      if (top < effH) {
        addWallSegment(s0, s1, top, effH);
      }

      // Opening 3D Carpentry Mesh
      if (effH > sill + 0.15) {
        const opH = Math.min(op.height, effH - sill);
        const opGroup = new THREE.Group();
        opGroup.position.set(center, sill, 0);

        const frameMat = new THREE.MeshStandardMaterial({
          color: op.type === 'door' ? 0x78350f : 0x334155,
          roughness: 0.4,
        });
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: 0xbae6fd,
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
          transmission: 0.55,
        });

        if (op.type === 'door') {
          const postL = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, opH, w.thickness + 0.03),
            frameMat
          );
          postL.position.set(-op.width / 2 + 0.025, opH / 2, 0);
          const postR = postL.clone();
          postR.position.x = op.width / 2 - 0.025;
          opGroup.add(postL, postR);

          const pivot = new THREE.Group();
          pivot.position.set(-op.width / 2 + 0.04, 0, 0);
          const leafW = op.width - 0.08;
          const leaf = new THREE.Mesh(
            new THREE.BoxGeometry(leafW, opH - 0.04, 0.045),
            new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.48 })
          );
          leaf.position.set(leafW / 2, opH / 2, 0);
          leaf.castShadow = true;

          // Door handle
          const handle = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, 0.025, 0.12),
            new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.2 })
          );
          handle.position.set(leafW - 0.1, opH * 0.48, 0);
          leaf.add(handle);

          pivot.add(leaf);
          const openRad = ((op.openPct || 0) / 100) * (Math.PI * 0.48) * (op.flip ? -1 : 1);
          pivot.rotation.y = openRad;
          opGroup.add(pivot);
        } else if (op.type === 'sliding') {
          const half = op.width / 2;
          const slideOffset = ((op.openPct || 0) / 100) * (half * 0.82);
          const p1 = new THREE.Mesh(new THREE.BoxGeometry(half, opH, 0.035), glassMat);
          p1.position.set(-half / 2 + slideOffset, opH / 2, -0.025);
          const p2 = new THREE.Mesh(new THREE.BoxGeometry(half, opH, 0.035), glassMat);
          p2.position.set(half / 2, opH / 2, 0.025);
          opGroup.add(p1, p2);
        } else if (op.type === 'window') {
          const glass = new THREE.Mesh(new THREE.BoxGeometry(op.width - 0.08, opH - 0.08, 0.03), glassMat);
          glass.position.set(0, opH / 2, 0);
          const sillMesh = new THREE.Mesh(
            new THREE.BoxGeometry(op.width + 0.06, 0.04, w.thickness + 0.06),
            frameMat
          );
          sillMesh.position.set(0, 0.02, 0);
          const mullion = new THREE.Mesh(
            new THREE.BoxGeometry(0.04, opH, 0.05),
            frameMat
          );
          mullion.position.set(0, opH / 2, 0);
          opGroup.add(glass, sillMesh, mullion);
        }

        opGroup.traverse((c) => {
          c.userData = { entity: { type: 'opening', id: op.id } };
        });
        wallGroup.add(opGroup);
        pickables.push(opGroup);
      }

      cursor = s1;
    }

    if (cursor < len) {
      addWallSegment(cursor, len, 0, effH);
    }

    rootGroup.add(wallGroup);
  }

  // 3. Stairs
  for (const s of doc.stairs) {
    const sg = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: s.color || '#b45309', roughness: 0.52 });
    const steps = 12;
    const stepH = s.height / steps;
    const stepD = s.d / steps;
    for (let i = 0; i < steps; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, stepH * (i + 1), stepD),
        mat
      );
      m.position.set(0, (stepH * (i + 1)) / 2, s.d / 2 - stepD * (i + 0.5));
      m.castShadow = true;
      m.receiveShadow = true;
      sg.add(m);
    }
    sg.position.set(s.x, 0, s.y);
    sg.rotation.y = (-s.rot * Math.PI) / 180;
    sg.traverse((c) => {
      c.userData = { entity: { type: 'stair', id: s.id } };
    });
    rootGroup.add(sg);
    pickables.push(sg);
  }

  // 4. Pillars
  for (const p of doc.pillars) {
    const effH = wallMode === 'low' ? 0.45 : wallMode === 'cut' ? 1.38 : p.height;
    const mat = new THREE.MeshStandardMaterial({ color: p.color || '#94a3b8', roughness: 0.55 });
    const geo =
      p.shape === 'round'
        ? new THREE.CylinderGeometry(p.size / 2, p.size / 2, effH, 24)
        : new THREE.BoxGeometry(p.size, effH, p.size);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(p.x, effH / 2, p.y);
    m.rotation.y = (-p.rot * Math.PI) / 180;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData = { entity: { type: 'pillar', id: p.id } };
    rootGroup.add(m);
    pickables.push(m);
  }

  // 5. 3D Furniture
  for (const f of doc.furniture) {
    const fg = buildFurnitureMesh3D(f);
    fg.position.set(f.x, f.elevation || 0, f.y);
    fg.rotation.y = (-f.rot * Math.PI) / 180;

    if (selected?.type === 'furniture' && selected.id === f.id) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(
          Math.max(f.w, f.d) * 0.55,
          Math.max(f.w, f.d) * 0.62,
          32
        ),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      fg.add(ring);
    }

    fg.traverse((c) => {
      c.userData = { entity: { type: 'furniture', id: f.id } };
    });
    rootGroup.add(fg);
    pickables.push(fg);
  }

  // 6. 3D MEP Installations
  if (showMep3D && doc.mep) {
    for (const m of doc.mep) {
      const mg = buildMepMesh3D(m);
      mg.traverse((c) => {
        c.userData = { entity: { type: 'mep', id: m.id } };
      });
      rootGroup.add(mg);
      pickables.push(mg);
    }
  }

  return pickables;
}

export function createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  pmremGenerator.dispose();
  return envTexture;
}
