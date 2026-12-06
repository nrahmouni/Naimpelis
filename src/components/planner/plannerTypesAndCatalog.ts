export type WallPhase = 'existing' | 'demolition' | 'new';

export type FloorTextureType =
  | 'parquet'
  | 'herringbone'
  | 'darkwood'
  | 'microcement'
  | 'marble'
  | 'ceramic'
  | 'terrazzo'
  | 'exterior';

export type OpeningType = 'door' | 'sliding' | 'window' | 'arch';

export type MepType =
  | 'socket230'
  | 'switch'
  | 'light_point'
  | 'water_cold_hot'
  | 'drain'
  | 'ac_split'
  | 'radiator'
  | 'rj45_tv';

export interface PlannerVertex {
  id: string;
  x: number;
  y: number;
}

export interface PlannerWall {
  id: string;
  v1: string;
  v2: string;
  thickness: number;
  height: number;
  colorInt: string;
  colorExt: string;
  phase?: WallPhase;
}

export interface PlannerOpening {
  id: string;
  wallId: string;
  type: OpeningType;
  t: number; // 0.08 .. 0.92 along wall
  width: number;
  height: number;
  sill: number;
  flip: boolean;
  openPct: number; // 0 .. 100
}

export interface PlannerRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  d: number;
  texture: FloorTextureType;
  hasLight: boolean;
}

export interface PlannerStair {
  id: string;
  type: 'straight' | 'L';
  x: number;
  y: number;
  w: number;
  d: number;
  height: number;
  rot: number;
  color: string;
}

export interface PlannerPillar {
  id: string;
  shape: 'square' | 'round';
  x: number;
  y: number;
  size: number;
  height: number;
  rot: number;
  color: string;
}

export interface PlannerFurnitureItem {
  id: string;
  catalogId: string;
  name: string;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  elevation: number;
  rot: number;
  color: string;
  priceEur?: number;
}

export interface PlannerMepPoint {
  id: string;
  type: MepType;
  label: string;
  x: number;
  y: number;
  elevation: number;
  circuit?: string;
}

export interface PlannerProjectMeta {
  title: string;
  architect: string;
  client: string;
  scaleLabel: string;
  ceilingHeight: number;
  notes?: string;
}

export interface PlannerDocument {
  meta: PlannerProjectMeta;
  vertices: PlannerVertex[];
  walls: PlannerWall[];
  openings: PlannerOpening[];
  rooms: PlannerRoom[];
  stairs: PlannerStair[];
  pillars: PlannerPillar[];
  furniture: PlannerFurnitureItem[];
  mep: PlannerMepPoint[];
}

export interface CatalogFurnitureDef {
  id: string;
  cat: 'Salón' | 'Comedor' | 'Dormitorio' | 'Cocina' | 'Baño' | 'Decoración';
  name: string;
  w: number;
  d: number;
  h: number;
  color: string;
  elevation?: number;
  priceEur: number;
}

export interface CatalogMepDef {
  type: MepType;
  name: string;
  code: string;
  color: string;
  elevation: number;
  unitPriceEur: number;
  description: string;
}

export const FLOOR_TEXTURE_LABELS: Record<
  FloorTextureType,
  { label: string; pricePerM2: number; swatch: string }
> = {
  parquet: { label: 'Parquet Roble Natural', pricePerM2: 48, swatch: '#c59b6d' },
  herringbone: { label: 'Espiga Roble Francés', pricePerM2: 68, swatch: '#b58453' },
  darkwood: { label: 'Nogal Americano Oscuro', pricePerM2: 56, swatch: '#63412c' },
  microcement: { label: 'Microcemento Continuo Gris', pricePerM2: 64, swatch: '#9ca3af' },
  marble: { label: 'Mármol Blanco Carrara', pricePerM2: 85, swatch: '#f3f4f6' },
  ceramic: { label: 'Porcelánico Rectificado 60×60', pricePerM2: 42, swatch: '#cbd5e1' },
  terrazzo: { label: 'Terrazo Veneciano Artesanal', pricePerM2: 54, swatch: '#e5e0d8' },
  exterior: { label: 'Tarima Exterior IPE & Césped', pricePerM2: 52, swatch: '#3b7a57' },
};

export const WALL_COLOR_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Blanco Puro RAL 9010', hex: '#f8fafc' },
  { name: 'Lino Cálido', hex: '#f3efe6' },
  { name: 'Arena Suave', hex: '#e6dec8' },
  { name: 'Gris Piedra', hex: '#cbd5e1' },
  { name: 'Verde Salvia', hex: '#a3b899' },
  { name: 'Azul Nórdico', hex: '#93c5fd' },
  { name: 'Terracota Suave', hex: '#d98a6c' },
  { name: 'Antracita Arquitectura', hex: '#475569' },
];

export const MEP_CATALOG: CatalogMepDef[] = [
  {
    type: 'socket230',
    name: 'Base Enchufe Schuko 230V',
    code: 'E-16A',
    color: '#38bdf8',
    elevation: 0.3,
    unitPriceEur: 45,
    description: 'Mecanismo empotrado 16A/230V con toma de tierra',
  },
  {
    type: 'switch',
    name: 'Interruptor / Conmutador',
    code: 'I-10A',
    color: '#a855f7',
    elevation: 1.1,
    unitPriceEur: 42,
    description: 'Mecanismo de encendido o conmutado de iluminación',
  },
  {
    type: 'light_point',
    name: 'Punto de Luz Techo LED',
    code: 'L-LED',
    color: '#facc15',
    elevation: 2.65,
    unitPriceEur: 58,
    description: 'Downlight o luminaria suspendida DALI/LED cálido 3000K',
  },
  {
    type: 'rj45_tv',
    name: 'Toma Datos RJ45 + TV Coaxial',
    code: 'D-CAT6',
    color: '#2dd4bf',
    elevation: 0.3,
    unitPriceEur: 65,
    description: 'Caja doble telecomunicaciones Ethernet Cat6A + TV',
  },
  {
    type: 'water_cold_hot',
    name: 'Toma Agua Fría / ACS (PEX)',
    code: 'AF/ACS',
    color: '#3b82f6',
    elevation: 0.55,
    unitPriceEur: 95,
    description: 'Doble toma fontanería multicapa con llaves de escuadra',
  },
  {
    type: 'drain',
    name: 'Desagüe Sifónico PVC Ø40/110',
    code: 'DES',
    color: '#fb923c',
    elevation: 0.1,
    unitPriceEur: 85,
    description: 'Evacuación conectada a bajante con bote sifónico',
  },
  {
    type: 'ac_split',
    name: 'Split Climatización Inverter A+++',
    code: 'CLIM',
    color: '#06b6d4',
    elevation: 2.25,
    unitPriceEur: 690,
    description: 'Unidad interior aerotermia/split con línea frigorífica',
  },
  {
    type: 'radiator',
    name: 'Radiador Aluminio / Toallero',
    code: 'RAD',
    color: '#f43f5e',
    elevation: 0.45,
    unitPriceEur: 240,
    description: 'Emisor térmico con válvula termostática bitubo',
  },
];

export const FURNITURE_CATALOG: CatalogFurnitureDef[] = [
  // Salón
  { id: 'sofa3', cat: 'Salón', name: 'Sofá 3 Plazas Modular', w: 2.2, d: 0.92, h: 0.82, color: '#475569', priceEur: 890 },
  { id: 'sofaL', cat: 'Salón', name: 'Sofá Chaise Longue L', w: 2.75, d: 1.65, h: 0.82, color: '#64748b', priceEur: 1350 },
  { id: 'armchair', cat: 'Salón', name: 'Butaca Lounge Nórdica', w: 0.85, d: 0.85, h: 0.78, color: '#d97706', priceEur: 340 },
  { id: 'coffeetable', cat: 'Salón', name: 'Mesa de Centro Roble', w: 1.15, d: 0.62, h: 0.42, color: '#b45309', priceEur: 210 },
  { id: 'tvstand', cat: 'Salón', name: 'Mueble TV + OLED 65"', w: 1.85, d: 0.45, h: 1.25, color: '#334155', priceEur: 1120 },
  { id: 'bookshelf', cat: 'Salón', name: 'Estantería Librería Alta', w: 1.2, d: 0.36, h: 2.0, color: '#78350f', priceEur: 390 },
  { id: 'rug', cat: 'Salón', name: 'Alfombra Tejida Berber', w: 2.4, d: 1.7, h: 0.02, color: '#cbd5e1', priceEur: 185 },

  // Comedor
  { id: 'dining4', cat: 'Comedor', name: 'Mesa Comedor 4 Plazas', w: 1.45, d: 0.9, h: 0.76, color: '#92400e', priceEur: 540 },
  { id: 'dining6', cat: 'Comedor', name: 'Mesa Comedor 6 Plazas', w: 2.0, d: 1.0, h: 0.76, color: '#78350f', priceEur: 790 },
  { id: 'roundtable', cat: 'Comedor', name: 'Mesa Redonda Escandinava', w: 1.2, d: 1.2, h: 0.76, color: '#b45309', priceEur: 460 },

  // Dormitorio
  { id: 'bed_double', cat: 'Dormitorio', name: 'Cama King Size 160×200', w: 1.65, d: 2.05, h: 0.95, color: '#e2e8f0', priceEur: 780 },
  { id: 'bed_single', cat: 'Dormitorio', name: 'Cama Individual 95×195', w: 0.98, d: 1.98, h: 0.85, color: '#cbd5e1', priceEur: 420 },
  { id: 'nightstand', cat: 'Dormitorio', name: 'Mesita de Noche Flotante', w: 0.48, d: 0.42, h: 0.52, color: '#92400e', priceEur: 115 },
  { id: 'wardrobe', cat: 'Dormitorio', name: 'Armario Empotrado Lacado', w: 1.8, d: 0.6, h: 2.25, color: '#f1f5f9', priceEur: 960 },
  { id: 'desk', cat: 'Dormitorio', name: 'Escritorio Estudio + Silla', w: 1.35, d: 0.65, h: 0.76, color: '#b45309', priceEur: 370 },

  // Cocina
  { id: 'kitchen_counter', cat: 'Cocina', name: 'Encimera Fregadero + Inducción', w: 2.4, d: 0.62, h: 0.9, color: '#f8fafc', priceEur: 1850 },
  { id: 'kitchen_island', cat: 'Cocina', name: 'Isla Central + 3 Taburetes', w: 1.85, d: 0.92, h: 0.92, color: '#334155', priceEur: 1490 },
  { id: 'fridge', cat: 'Cocina', name: 'Frigorífico Combi Inox', w: 0.72, d: 0.72, h: 1.92, color: '#94a3b8', priceEur: 820 },
  { id: 'oven_tower', cat: 'Cocina', name: 'Columna Horno + Microondas', w: 0.62, d: 0.62, h: 2.15, color: '#1e293b', priceEur: 940 },

  // Baño
  { id: 'bathtub', cat: 'Baño', name: 'Bañera Exenta Acrílica', w: 1.7, d: 0.78, h: 0.58, color: '#ffffff', priceEur: 890 },
  { id: 'shower', cat: 'Baño', name: 'Plato Ducha Resina + Mampara', w: 1.2, d: 0.85, h: 2.05, color: '#e0f2fe', priceEur: 680 },
  { id: 'toilet', cat: 'Baño', name: 'Inodoro Suspendido Compacto', w: 0.44, d: 0.62, h: 0.78, color: '#ffffff', priceEur: 360 },
  { id: 'vanity', cat: 'Baño', name: 'Mueble Lavabo Doble + Espejo LED', w: 1.1, d: 0.5, h: 0.86, color: '#cbd5e1', priceEur: 590 },
  { id: 'washer', cat: 'Baño', name: 'Lavadora-Secadora 9kg', w: 0.6, d: 0.6, h: 0.85, color: '#f1f5f9', priceEur: 560 },

  // Decoración
  { id: 'plant', cat: 'Decoración', name: 'Planta Monstera / Ficus XL', w: 0.55, d: 0.55, h: 1.35, color: '#15803d', priceEur: 85 },
  { id: 'floorlamp', cat: 'Decoración', name: 'Lámpara de Pie Arco Latón', w: 0.45, d: 0.45, h: 1.72, color: '#fbbf24', priceEur: 165 },
  { id: 'fireplace', cat: 'Decoración', name: 'Chimenea Bioetanol Empotrada', w: 1.25, d: 0.38, h: 1.05, color: '#1e293b', priceEur: 740 },
  { id: 'wallart', cat: 'Decoración', name: 'Cuadro Lienzo Minimalista', w: 1.2, d: 0.06, h: 0.8, color: '#38bdf8', elevation: 1.35, priceEur: 140 },
];

export interface BudgetLineItem {
  code: string;
  chapter: string;
  concept: string;
  unit: 'm²' | 'ml' | 'ud' | 'm³';
  quantity: number;
  unitPriceEur: number;
  totalEur: number;
}

export interface RenovationBudgetSummary {
  totalBuiltAreaM2: number;
  totalUsefulAreaM2: number;
  totalWallLengthM: number;
  demolitionWallLengthM: number;
  newWallLengthM: number;
  openingsCount: number;
  mepPointsCount: number;
  furnitureCount: number;
  lines: BudgetLineItem[];
  subtotalCivilEur: number;
  subtotalMepEur: number;
  subtotalFurnitureEur: number;
  subtotalBeforeTaxEur: number;
  ivaEur: number;
  grandTotalEur: number;
}

export function getWallLength(doc: PlannerDocument, wall: PlannerWall): number {
  const v1 = doc.vertices.find((v) => v.id === wall.v1);
  const v2 = doc.vertices.find((v) => v.id === wall.v2);
  if (!v1 || !v2) return 0;
  return Math.hypot(v2.x - v1.x, v2.y - v1.y);
}

export function calculateRenovationBudget(doc: PlannerDocument): RenovationBudgetSummary {
  const lines: BudgetLineItem[] = [];

  let totalUsefulAreaM2 = 0;
  const floorByTexture = new Map<FloorTextureType, { area: number; perimeter: number }>();

  for (const r of doc.rooms) {
    const area = Math.max(0, r.w * r.d);
    const perim = Math.max(0, 2 * (r.w + r.d));
    if (r.texture !== 'exterior') {
      totalUsefulAreaM2 += area;
    }
    const prev = floorByTexture.get(r.texture) || { area: 0, perimeter: 0 };
    floorByTexture.set(r.texture, {
      area: prev.area + area,
      perimeter: prev.perimeter + perim,
    });
  }

  let totalWallLengthM = 0;
  let demolitionWallLengthM = 0;
  let demolitionAreaM2 = 0;
  let newWallLengthM = 0;
  let newWallAreaM2 = 0;
  let paintAreaM2 = 0;

  for (const w of doc.walls) {
    const len = getWallLength(doc, w);
    const h = w.height || 2.8;
    const phase = w.phase || 'existing';
    totalWallLengthM += len;

    if (phase === 'demolition') {
      demolitionWallLengthM += len;
      demolitionAreaM2 += len * h;
    } else if (phase === 'new') {
      newWallLengthM += len;
      newWallAreaM2 += len * h;
      paintAreaM2 += len * h * 2;
    } else {
      paintAreaM2 += len * h * 1.5;
    }
  }

  // 01. Demoliciones
  if (demolitionAreaM2 > 0.01) {
    lines.push({
      code: '01.01',
      chapter: '01. Demoliciones',
      concept: 'Demolición de tabiquería interior + carga y transporte a vertedero autorizado',
      unit: 'm²',
      quantity: Number(demolitionAreaM2.toFixed(2)),
      unitPriceEur: 24,
      totalEur: Number((demolitionAreaM2 * 24).toFixed(2)),
    });
  }

  // 02. Albañilería y Tabiquería Nueva
  if (newWallAreaM2 > 0.01) {
    lines.push({
      code: '02.01',
      chapter: '02. Tabiquería Nueva',
      concept: 'Tabique trasdosado/entramado PYL doble placa con aislamiento acústico lana mineral',
      unit: 'm²',
      quantity: Number(newWallAreaM2.toFixed(2)),
      unitPriceEur: 49,
      totalEur: Number((newWallAreaM2 * 49).toFixed(2)),
    });
  }

  // 03. Pavimentos y Rodapiés
  let floorIdx = 1;
  for (const [tex, stats] of floorByTexture.entries()) {
    const info = FLOOR_TEXTURE_LABELS[tex] || FLOOR_TEXTURE_LABELS.parquet;
    lines.push({
      code: `03.0${floorIdx++}`,
      chapter: '03. Pavimentos',
      concept: `Suministro y colocación de ${info.label} incl. nivelación y rodapié`,
      unit: 'm²',
      quantity: Number(stats.area.toFixed(2)),
      unitPriceEur: info.pricePerM2,
      totalEur: Number((stats.area * info.pricePerM2).toFixed(2)),
    });
  }

  // 04. Pintura y Acabados
  if (paintAreaM2 > 0.1) {
    lines.push({
      code: '04.01',
      chapter: '04. Pintura y Acabados',
      concept: 'Alisado, imprimación y doble mano de pintura plástica ecológica lavable mate',
      unit: 'm²',
      quantity: Number(paintAreaM2.toFixed(2)),
      unitPriceEur: 14.5,
      totalEur: Number((paintAreaM2 * 14.5).toFixed(2)),
    });
  }

  // 05. Carpintería
  const openingCounts: Record<OpeningType, number> = {
    door: 0,
    sliding: 0,
    window: 0,
    arch: 0,
  };
  for (const op of doc.openings) {
    openingCounts[op.type] = (openingCounts[op.type] || 0) + 1;
  }
  const openingMeta: Record<OpeningType, { label: string; price: number }> = {
    door: { label: 'Puerta de paso abatible maciza lacada con herrajes', price: 380 },
    sliding: { label: 'Cerramiento corredero aluminio rotura puente térmico doble vidrio', price: 960 },
    window: { label: 'Ventana oscilobatiente RPT con vidrio bajo emisivo Climalit', price: 520 },
    arch: { label: 'Embocadura / Paso abierto revestido sin hoja', price: 210 },
  };
  let carpIdx = 1;
  (Object.keys(openingCounts) as OpeningType[]).forEach((k) => {
    const count = openingCounts[k];
    if (count > 0) {
      lines.push({
        code: `05.0${carpIdx++}`,
        chapter: '05. Carpintería',
        concept: openingMeta[k].label,
        unit: 'ud',
        quantity: count,
        unitPriceEur: openingMeta[k].price,
        totalEur: count * openingMeta[k].price,
      });
    }
  });

  const subtotalCivilEur = lines.reduce((acc, l) => acc + l.totalEur, 0);

  // 06. Instalaciones MEP
  const mepGroup = new Map<MepType, number>();
  for (const m of doc.mep || []) {
    mepGroup.set(m.type, (mepGroup.get(m.type) || 0) + 1);
  }
  let mepIdx = 1;
  let subtotalMepEur = 0;
  for (const [mType, count] of mepGroup.entries()) {
    const def = MEP_CATALOG.find((c) => c.type === mType);
    if (!def) continue;
    const lineTotal = count * def.unitPriceEur;
    subtotalMepEur += lineTotal;
    lines.push({
      code: `06.0${mepIdx++}`,
      chapter: '06. Instalaciones MEP',
      concept: `${def.name} (${def.code}) — ${def.description}`,
      unit: 'ud',
      quantity: count,
      unitPriceEur: def.unitPriceEur,
      totalEur: lineTotal,
    });
  }

  // 07. Mobiliario y Equipamiento
  let furnIdx = 1;
  let subtotalFurnitureEur = 0;
  const furnGroup = new Map<string, { name: string; count: number; unitPrice: number }>();
  for (const f of doc.furniture) {
    const catItem = FURNITURE_CATALOG.find((c) => c.id === f.catalogId);
    const unitPrice = f.priceEur ?? catItem?.priceEur ?? 320;
    const key = `${f.catalogId}::${f.name}`;
    const prev = furnGroup.get(key) || { name: f.name, count: 0, unitPrice };
    furnGroup.set(key, { name: f.name, count: prev.count + 1, unitPrice });
  }
  for (const item of furnGroup.values()) {
    const total = item.count * item.unitPrice;
    subtotalFurnitureEur += total;
    lines.push({
      code: `07.${String(furnIdx++).padStart(2, '0')}`,
      chapter: '07. Mobiliario y Equipamiento',
      concept: item.name,
      unit: 'ud',
      quantity: item.count,
      unitPriceEur: item.unitPrice,
      totalEur: total,
    });
  }

  const subtotalBeforeTaxEur = Number(
    (subtotalCivilEur + subtotalMepEur + subtotalFurnitureEur).toFixed(2)
  );
  const ivaEur = Number((subtotalBeforeTaxEur * 0.1).toFixed(2)); // 10% IVA reducido reforma vivienda
  const grandTotalEur = Number((subtotalBeforeTaxEur + ivaEur).toFixed(2));

  return {
    totalBuiltAreaM2: Number((totalUsefulAreaM2 * 1.14).toFixed(2)),
    totalUsefulAreaM2: Number(totalUsefulAreaM2.toFixed(2)),
    totalWallLengthM: Number(totalWallLengthM.toFixed(2)),
    demolitionWallLengthM: Number(demolitionWallLengthM.toFixed(2)),
    newWallLengthM: Number(newWallLengthM.toFixed(2)),
    openingsCount: doc.openings.length,
    mepPointsCount: (doc.mep || []).length,
    furnitureCount: doc.furniture.length,
    lines,
    subtotalCivilEur: Number(subtotalCivilEur.toFixed(2)),
    subtotalMepEur: Number(subtotalMepEur.toFixed(2)),
    subtotalFurnitureEur: Number(subtotalFurnitureEur.toFixed(2)),
    subtotalBeforeTaxEur,
    ivaEur,
    grandTotalEur,
  };
}

export const PLANNER_TEMPLATES: Record<
  'mi_casa' | 'house45' | 'apt2bed' | 'studio' | 'empty',
  { label: string; subtitle: string; create: () => PlannerDocument }
> = {
  mi_casa: {
    label: 'Mi Casa Real · 4.0×12.5m + Jardín y Spa',
    subtitle: 'Tu plano exacto: Entrada/Escalera 1.55m, Habitación 2.45×2.50m, W.C. 1.0m, Salón 5.0m, Cocina 4.0m + Spa y Jardín',
    create: () => ({
      meta: {
        title: 'PLANO MI CASA REAL · 4.00M × 12.50M + JARDÍN Y SPA',
        architect: 'Estudio ArquiCAD 3D',
        client: 'Mi Casa (Croquis Original)',
        scaleLabel: '1:50',
        ceilingHeight: 2.8,
        notes: 'Reconstrucción exacta del croquis a mano alzada: ancho 4.00m (1.55m + 2.45m), longitudes 2.50m + 1.00m + 5.00m + 4.00m + Jardín.',
      },
      vertices: [
        // Bottom Front Façade (y = 6.25, width = 4.00m from x = -2.00 to x = +2.00)
        { id: 'v_bl', x: -2.0, y: 6.25 },
        { id: 'v_bm', x: -0.45, y: 6.25 }, // 1.55m from left, 2.45m from right
        { id: 'v_br', x: 2.0, y: 6.25 },

        // Top of Habitación / Bottom of W.C. (y = 3.75, depth = 2.50m from front)
        { id: 'v_wc_bl', x: -0.45, y: 3.75 },
        { id: 'v_wc_br', x: 2.0, y: 3.75 },

        // Top of W.C. & Entrance Corridor / Bottom of Salón (y = 2.75, W.C. depth = 1.00m)
        { id: 'v_sal_bl', x: -2.0, y: 2.75 },
        { id: 'v_sal_bm', x: -0.45, y: 2.75 },
        { id: 'v_sal_br', x: 2.0, y: 2.75 },

        // Top of Salón / Bottom of Cocina (y = -2.25, Salón depth = 5.00m)
        { id: 'v_sal_tl', x: -2.0, y: -2.25 },
        { id: 'v_coc_div', x: -0.65, y: -2.25 },
        { id: 'v_sal_tr', x: 2.0, y: -2.25 },

        // Bottom of Spa enclosure inside top-left zone (y = -3.85)
        { id: 'v_spa_bl', x: -2.0, y: -3.85 },
        { id: 'v_spa_br', x: -0.65, y: -3.85 },

        // Top Interior Façade of Cocina & Spa (y = -6.25, Cocina depth = 4.00m)
        { id: 'v_top_l', x: -2.0, y: -6.25 },
        { id: 'v_spa_tr', x: -0.65, y: -6.25 },
        { id: 'v_jar_bl', x: -1.1, y: -6.25 },
        { id: 'v_jar_br', x: 1.85, y: -6.25 },
        { id: 'v_top_r', x: 2.0, y: -6.25 },

        // Top Exterior Jardín Perimeter (y = -8.75, Jardín depth = 2.50m)
        { id: 'v_jar_tl', x: -1.1, y: -8.75 },
        { id: 'v_jar_tr', x: 1.85, y: -8.75 },
      ],
      walls: [
        // Front façade (4.00m total: 1.55m entrance + 2.45m Habitación)
        { id: 'w_front_l', v1: 'v_bl', v2: 'v_bm', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_front_r', v1: 'v_bm', v2: 'v_br', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },

        // Left exterior wall (3.50m entrance/stair + 5.00m Salón + 1.60m pass + 2.40m Spa)
        { id: 'w_left_1', v1: 'v_bl', v2: 'v_sal_bl', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_left_2', v1: 'v_sal_bl', v2: 'v_sal_tl', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_left_3', v1: 'v_sal_tl', v2: 'v_spa_bl', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_left_4', v1: 'v_spa_bl', v2: 'v_top_l', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },

        // Right exterior wall (2.50m Habitación + 1.00m WC + 5.00m Salón + 4.00m Cocina)
        { id: 'w_right_1', v1: 'v_br', v2: 'v_wc_br', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_right_2', v1: 'v_wc_br', v2: 'v_sal_br', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_right_3', v1: 'v_sal_br', v2: 'v_sal_tr', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_right_4', v1: 'v_sal_tr', v2: 'v_top_r', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },

        // Habitación & W.C. interior walls (x = -0.45, width = 2.45m)
        { id: 'w_hab_left', v1: 'v_bm', v2: 'v_wc_bl', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },
        { id: 'w_hab_top', v1: 'v_wc_bl', v2: 'v_wc_br', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },
        { id: 'w_wc_left', v1: 'v_wc_bl', v2: 'v_sal_bm', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },
        { id: 'w_wc_top', v1: 'v_sal_bm', v2: 'v_sal_br', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },

        // Hallway door wall into Salón (1.55m wide)
        { id: 'w_hall_top', v1: 'v_sal_bl', v2: 'v_sal_bm', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },

        // Divider between Salón and Cocina + Spa
        { id: 'w_sal_coc_l', v1: 'v_sal_tl', v2: 'v_coc_div', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },
        { id: 'w_sal_coc_r', v1: 'v_coc_div', v2: 'v_sal_tr', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },

        // Spa partition walls & Cocina counter wall (x = -0.65)
        { id: 'w_spa_bot', v1: 'v_spa_bl', v2: 'v_spa_br', thickness: 0.14, height: 2.8, colorInt: '#e0f2fe', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w_spa_right', v1: 'v_spa_br', v2: 'v_spa_tr', thickness: 0.14, height: 2.8, colorInt: '#e0f2fe', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w_coc_mid', v1: 'v_coc_div', v2: 'v_spa_br', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },

        // Top exterior wall (Spa Ventana + Cocina exit to Jardín)
        { id: 'w_top_spa', v1: 'v_top_l', v2: 'v_spa_tr', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w_top_coc', v1: 'v_spa_tr', v2: 'v_top_r', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },

        // Jardín perimeter walls (low garden walls height = 1.35m)
        { id: 'w_jar_l', v1: 'v_jar_bl', v2: 'v_jar_tl', thickness: 0.18, height: 1.35, colorInt: '#cbd5e1', colorExt: '#94a3b8', phase: 'existing' },
        { id: 'w_jar_t', v1: 'v_jar_tl', v2: 'v_jar_tr', thickness: 0.18, height: 1.35, colorInt: '#cbd5e1', colorExt: '#94a3b8', phase: 'existing' },
        { id: 'w_jar_r', v1: 'v_jar_tr', v2: 'v_jar_br', thickness: 0.18, height: 1.35, colorInt: '#cbd5e1', colorExt: '#94a3b8', phase: 'existing' },
      ],
      openings: [
        // Front entrance door in the 1.55m hallway
        { id: 'op_entry', wallId: 'w_front_l', type: 'door', t: 0.62, width: 0.92, height: 2.1, sill: 0, flip: false, openPct: 40 },
        // Front window in Habitación (annotated 1,50 in sketch)
        { id: 'op_hab_win', wallId: 'w_front_r', type: 'window', t: 0.5, width: 1.5, height: 1.25, sill: 0.9, flip: false, openPct: 0 },
        // Door into Habitación on its left wall
        { id: 'op_hab_door', wallId: 'w_hab_left', type: 'door', t: 0.45, width: 0.82, height: 2.1, sill: 0, flip: true, openPct: 45 },
        // Door into W.C.
        { id: 'op_wc_door', wallId: 'w_wc_left', type: 'door', t: 0.5, width: 0.72, height: 2.1, sill: 0, flip: true, openPct: 35 },
        // Door from 1.55m Entrance Corridor into Salón
        { id: 'op_sal_door', wallId: 'w_hall_top', type: 'door', t: 0.65, width: 0.88, height: 2.1, sill: 0, flip: false, openPct: 50 },
        // Door/Passage on top-left of Salón + wide open arch on right into Cocina
        { id: 'op_sal_top_l', wallId: 'w_sal_coc_l', type: 'door', t: 0.45, width: 0.85, height: 2.1, sill: 0, flip: false, openPct: 45 },
        { id: 'op_sal_coc_arch', wallId: 'w_sal_coc_r', type: 'arch', t: 0.55, width: 1.9, height: 2.35, sill: 0, flip: false, openPct: 100 },
        // Door into Spa
        { id: 'op_spa_door', wallId: 'w_spa_bot', type: 'door', t: 0.55, width: 0.78, height: 2.1, sill: 0, flip: false, openPct: 35 },
        // Top Window in Spa (annotated "Ventana" in sketch)
        { id: 'op_spa_win', wallId: 'w_top_spa', type: 'window', t: 0.5, width: 0.95, height: 0.95, sill: 1.2, flip: false, openPct: 0 },
        // Top Exterior Door from Cocina to Jardín
        { id: 'op_jar_door', wallId: 'w_top_coc', type: 'door', t: 0.45, width: 0.95, height: 2.15, sill: 0, flip: true, openPct: 55 },
      ],
      rooms: [
        { id: 'r_hall', name: 'Entrada / Escalera (1.55m)', x: -1.225, y: 4.5, w: 1.55, d: 3.5, texture: 'parquet', hasLight: true },
        { id: 'r_hab', name: 'Habitación (2.45×2.50m)', x: 0.775, y: 5.0, w: 2.45, d: 2.5, texture: 'parquet', hasLight: true },
        { id: 'r_wc', name: 'W.C. (2.45×1.00m)', x: 0.775, y: 3.25, w: 2.45, d: 1.0, texture: 'marble', hasLight: true },
        { id: 'r_salon', name: 'Salón (4.00×5.00m)', x: 0.0, y: 0.25, w: 4.0, d: 5.0, texture: 'herringbone', hasLight: true },
        { id: 'r_cocina', name: 'Cocina (2.65×4.00m)', x: 0.675, y: -4.25, w: 2.65, d: 4.0, texture: 'microcement', hasLight: true },
        { id: 'r_spa', name: 'Spa + Ventana (1.35×2.40m)', x: -1.325, y: -5.05, w: 1.35, d: 2.4, texture: 'terrazzo', hasLight: true },
        { id: 'r_spa_pass', name: 'Paso Spa', x: -1.325, y: -3.05, w: 1.35, d: 1.6, texture: 'microcement', hasLight: false },
        { id: 'r_jardin', name: 'Jardín Exterior', x: 0.375, y: -7.5, w: 2.95, d: 2.5, texture: 'exterior', hasLight: false },
      ],
      stairs: [
        // Straight staircase along bottom-left wall going up (as drawn in sketch)
        { id: 'st_main', type: 'straight', x: -1.52, y: 4.55, w: 0.86, d: 2.65, height: 2.8, rot: 0, color: '#b45309' },
      ],
      pillars: [],
      furniture: [
        // Habitación (2.45 x 2.50m)
        { id: 'f_hab_bed', catalogId: 'bed_double', name: 'Cama Doble Habitación', x: 1.05, y: 5.05, w: 1.5, d: 1.95, h: 0.92, elevation: 0, rot: -90, color: '#e2e8f0', priceEur: 780 },
        { id: 'f_hab_ward', catalogId: 'wardrobe', name: 'Armario Habitación', x: 0.85, y: 4.05, w: 1.5, d: 0.52, h: 2.2, elevation: 0, rot: 0, color: '#f1f5f9', priceEur: 960 },

        // W.C. (2.45 x 1.00m)
        { id: 'f_wc_toilet', catalogId: 'toilet', name: 'Inodoro W.C.', x: 1.55, y: 3.25, w: 0.44, d: 0.62, h: 0.78, elevation: 0, rot: -90, color: '#ffffff', priceEur: 360 },
        { id: 'f_wc_vanity', catalogId: 'vanity', name: 'Lavabo Compacto W.C.', x: 0.45, y: 3.05, w: 0.75, d: 0.44, h: 0.85, elevation: 0, rot: 0, color: '#cbd5e1', priceEur: 490 },

        // Salón (4.00 x 5.00m)
        { id: 'f_sal_sofa', catalogId: 'sofaL', name: 'Sofá Salón 5.0m', x: -1.1, y: 0.8, w: 2.6, d: 1.45, h: 0.82, elevation: 0, rot: 90, color: '#475569', priceEur: 1350 },
        { id: 'f_sal_table', catalogId: 'coffeetable', name: 'Mesa de Centro Roble', x: 0.1, y: 0.8, w: 1.1, d: 0.6, h: 0.42, elevation: 0, rot: 90, color: '#b45309', priceEur: 210 },
        { id: 'f_sal_tv', catalogId: 'tvstand', name: 'Mueble TV + Smart TV 65"', x: 1.68, y: 0.8, w: 1.85, d: 0.45, h: 1.25, elevation: 0, rot: -90, color: '#334155', priceEur: 1120 },
        { id: 'f_sal_dining', catalogId: 'dining4', name: 'Mesa Comedor Salón', x: 0.55, y: -1.15, w: 1.45, d: 0.9, h: 0.76, elevation: 0, rot: 0, color: '#92400e', priceEur: 540 },

        // Cocina (2.65 x 4.00m) — counter along the left divider wall as drawn in sketch
        { id: 'f_coc_counter', catalogId: 'kitchen_counter', name: 'Encimera Cocina + Fregadero + Placa', x: -0.28, y: -4.3, w: 2.5, d: 0.62, h: 0.9, elevation: 0, rot: 90, color: '#f8fafc', priceEur: 1850 },
        { id: 'f_coc_fridge', catalogId: 'fridge', name: 'Frigorífico Combi Inox', x: -0.25, y: -2.68, w: 0.7, d: 0.7, h: 1.92, elevation: 0, rot: 90, color: '#94a3b8', priceEur: 820 },

        // Spa (1.35 x 2.40m) — top-left corner with window
        { id: 'f_spa_tub', catalogId: 'spa_jacuzzi', name: 'Spa Hidromasaje / Jacuzzi', x: -1.32, y: -5.15, w: 1.18, d: 1.65, h: 0.68, elevation: 0, rot: 0, color: '#38bdf8', priceEur: 1690 },

        // Jardín Exterior
        { id: 'f_jar_plant1', catalogId: 'plant', name: 'Olivo / Monstera Jardín', x: -0.6, y: -8.1, w: 0.65, d: 0.65, h: 1.45, elevation: 0, rot: 0, color: '#15803d', priceEur: 85 },
        { id: 'f_jar_plant2', catalogId: 'plant', name: 'Jardinera Exterior', x: 1.35, y: -8.1, w: 0.65, d: 0.65, h: 1.45, elevation: 0, rot: 0, color: '#15803d', priceEur: 85 },
      ],
      mep: [
        { id: 'm_wc_af', type: 'water_cold_hot', label: 'AF/ACS W.C.', x: 1.1, y: 2.9, elevation: 0.55, circuit: 'FONT' },
        { id: 'm_wc_des', type: 'drain', label: 'DES-WC', x: 1.65, y: 3.25, elevation: 0.1, circuit: 'SANE' },
        { id: 'm_coc_af', type: 'water_cold_hot', label: 'AF/ACS COCINA', x: -0.5, y: -4.3, elevation: 0.55, circuit: 'FONT' },
        { id: 'm_spa_af', type: 'water_cold_hot', label: 'AF/ACS SPA', x: -1.8, y: -5.2, elevation: 0.55, circuit: 'FONT' },
        { id: 'm_spa_des', type: 'drain', label: 'DES-SPA', x: -1.3, y: -5.2, elevation: 0.1, circuit: 'SANE' },
        { id: 'm_sal_tv', type: 'rj45_tv', label: 'TV SALÓN', x: 1.88, y: 0.8, elevation: 0.35, circuit: 'ICT' },
        { id: 'm_sal_clim', type: 'ac_split', label: 'SPLIT SALÓN', x: 1.85, y: -0.5, elevation: 2.35, circuit: 'C9' },
        { id: 'm_sal_led', type: 'light_point', label: 'LED SALÓN', x: 0.0, y: 0.25, elevation: 2.75, circuit: 'C1' },
        { id: 'm_coc_led', type: 'light_point', label: 'LED COCINA', x: 0.7, y: -4.25, elevation: 2.75, circuit: 'C1' },
        { id: 'm_spa_led', type: 'light_point', label: 'LED SPA', x: -1.32, y: -5.05, elevation: 2.75, circuit: 'C1' },
      ],
    }),
  },

  house45: {
    label: 'Casa 4.5m · Reforma Integral',
    subtitle: 'Salón-Cocina, Dormitorio, Baño, Terraza + Fases de Reforma e Instalaciones',
    create: () => ({
      meta: {
        title: 'PROYECTO REFORMA VIVIENDA 4.5M + TERRAZA',
        architect: 'Estudio ArquiCAD 3D',
        client: 'Propiedad Residencial',
        scaleLabel: '1:50',
        ceilingHeight: 2.8,
      },
      vertices: [
        { id: 'v1', x: -4.5, y: -3.2 },
        { id: 'v2', x: 0.2, y: -3.2 },
        { id: 'v3', x: 4.5, y: -3.2 },
        { id: 'v4', x: -4.5, y: 0.4 },
        { id: 'v5', x: 0.2, y: 0.4 },
        { id: 'v6', x: 4.5, y: 0.4 },
        { id: 'v7', x: -4.5, y: 3.2 },
        { id: 'v8', x: 0.2, y: 3.2 },
        { id: 'v9', x: 4.5, y: 3.2 },
        // Old partition marked for demolition to open the living-kitchen space
        { id: 'v10', x: -1.8, y: -3.2 },
        { id: 'v11', x: -1.8, y: 0.4 },
      ],
      walls: [
        { id: 'w1', v1: 'v1', v2: 'v2', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w2', v1: 'v2', v2: 'v3', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w3', v1: 'v3', v2: 'v6', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w4', v1: 'v6', v2: 'v9', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w5', v1: 'v9', v2: 'v8', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w6', v1: 'v8', v2: 'v7', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w7', v1: 'v7', v2: 'v4', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w8', v1: 'v4', v2: 'v1', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        // Interior walls
        { id: 'w9', v1: 'v2', v2: 'v5', thickness: 0.14, height: 2.8, colorInt: '#f3efe6', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w10', v1: 'v5', v2: 'v8', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w11', v1: 'v4', v2: 'v5', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'existing' },
        { id: 'w12', v1: 'v5', v2: 'v6', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        // Demolished old partition wall
        { id: 'w13', v1: 'v10', v2: 'v11', thickness: 0.12, height: 2.8, colorInt: '#ef4444', colorExt: '#ef4444', phase: 'demolition' },
      ],
      openings: [
        { id: 'op1', wallId: 'w6', type: 'door', t: 0.3, width: 0.92, height: 2.1, sill: 0, flip: false, openPct: 35 },
        { id: 'op2', wallId: 'w9', type: 'door', t: 0.65, width: 0.82, height: 2.1, sill: 0, flip: true, openPct: 45 },
        { id: 'op3', wallId: 'w10', type: 'door', t: 0.5, width: 0.75, height: 2.1, sill: 0, flip: false, openPct: 30 },
        { id: 'op4', wallId: 'w11', type: 'arch', t: 0.5, width: 1.6, height: 2.25, sill: 0, flip: false, openPct: 100 },
        { id: 'op5', wallId: 'w1', type: 'sliding', t: 0.5, width: 2.3, height: 2.2, sill: 0, flip: false, openPct: 45 },
        { id: 'op6', wallId: 'w2', type: 'window', t: 0.5, width: 1.6, height: 1.25, sill: 0.9, flip: false, openPct: 0 },
        { id: 'op7', wallId: 'w3', type: 'window', t: 0.5, width: 1.4, height: 1.25, sill: 0.9, flip: false, openPct: 0 },
        { id: 'op8', wallId: 'w5', type: 'window', t: 0.5, width: 0.9, height: 0.8, sill: 1.35, flip: false, openPct: 0 },
      ],
      rooms: [
        { id: 'r1', name: 'Salón Principal', x: -2.15, y: -1.4, w: 4.7, d: 3.6, texture: 'herringbone', hasLight: true },
        { id: 'r2', name: 'Cocina & Comedor', x: -2.15, y: 1.8, w: 4.7, d: 2.8, texture: 'microcement', hasLight: true },
        { id: 'r3', name: 'Dormitorio Suite', x: 2.35, y: -1.4, w: 4.3, d: 3.6, texture: 'parquet', hasLight: true },
        { id: 'r4', name: 'Baño Completo', x: 2.35, y: 1.8, w: 4.3, d: 2.8, texture: 'marble', hasLight: true },
        { id: 'r5', name: 'Terraza Exterior', x: 0, y: -4.4, w: 9.0, d: 2.4, texture: 'exterior', hasLight: false },
      ],
      stairs: [],
      pillars: [
        { id: 'p1', shape: 'square', x: -0.1, y: -0.1, size: 0.3, height: 2.8, rot: 0, color: '#cbd5e1' },
      ],
      furniture: [
        { id: 'f1', catalogId: 'sofaL', name: 'Sofá Chaise Longue L', x: -2.7, y: -1.7, w: 2.6, d: 1.55, h: 0.82, elevation: 0, rot: 0, color: '#475569', priceEur: 1350 },
        { id: 'f2', catalogId: 'coffeetable', name: 'Mesa de Centro Roble', x: -2.6, y: -0.35, w: 1.1, d: 0.6, h: 0.42, elevation: 0, rot: 0, color: '#b45309', priceEur: 210 },
        { id: 'f3', catalogId: 'tvstand', name: 'Mueble TV + OLED 65"', x: -0.3, y: -1.5, w: 1.7, d: 0.45, h: 1.25, elevation: 0, rot: -90, color: '#334155', priceEur: 1120 },
        { id: 'f4', catalogId: 'rug', name: 'Alfombra Tejida Berber', x: -2.6, y: -0.95, w: 2.5, d: 1.8, h: 0.02, elevation: 0, rot: 0, color: '#cbd5e1', priceEur: 185 },
        { id: 'f5', catalogId: 'kitchen_counter', name: 'Encimera Fregadero + Inducción', x: -2.1, y: 2.8, w: 2.4, d: 0.62, h: 0.9, elevation: 0, rot: 180, color: '#f8fafc', priceEur: 1850 },
        { id: 'f6', catalogId: 'fridge', name: 'Frigorífico Combi Inox', x: -3.85, y: 2.75, w: 0.72, d: 0.72, h: 1.92, elevation: 0, rot: 180, color: '#94a3b8', priceEur: 820 },
        { id: 'f7', catalogId: 'dining4', name: 'Mesa Comedor 4 Plazas', x: -1.6, y: 1.4, w: 1.45, d: 0.9, h: 0.76, elevation: 0, rot: 0, color: '#92400e', priceEur: 540 },
        { id: 'f8', catalogId: 'bed_double', name: 'Cama King Size 160×200', x: 2.4, y: -2.0, w: 1.65, d: 2.05, h: 0.95, elevation: 0, rot: 0, color: '#e2e8f0', priceEur: 780 },
        { id: 'f9', catalogId: 'nightstand', name: 'Mesita de Noche Flotante', x: 1.25, y: -2.7, w: 0.45, d: 0.42, h: 0.52, elevation: 0, rot: 0, color: '#92400e', priceEur: 115 },
        { id: 'f10', catalogId: 'nightstand', name: 'Mesita de Noche Flotante', x: 3.55, y: -2.7, w: 0.45, d: 0.42, h: 0.52, elevation: 0, rot: 0, color: '#92400e', priceEur: 115 },
        { id: 'f11', catalogId: 'wardrobe', name: 'Armario Empotrado Lacado', x: 3.9, y: -0.6, w: 1.6, d: 0.6, h: 2.25, elevation: 0, rot: -90, color: '#f1f5f9', priceEur: 960 },
        { id: 'f12', catalogId: 'bathtub', name: 'Bañera Exenta Acrílica', x: 3.4, y: 2.6, w: 1.7, d: 0.78, h: 0.58, elevation: 0, rot: 180, color: '#ffffff', priceEur: 890 },
        { id: 'f13', catalogId: 'vanity', name: 'Mueble Lavabo Doble + Espejo LED', x: 1.4, y: 2.85, w: 1.1, d: 0.5, h: 0.86, elevation: 0, rot: 180, color: '#cbd5e1', priceEur: 590 },
        { id: 'f14', catalogId: 'toilet', name: 'Inodoro Suspendido Compacto', x: 4.05, y: 1.35, w: 0.44, d: 0.62, h: 0.78, elevation: 0, rot: -90, color: '#ffffff', priceEur: 360 },
        { id: 'f15', catalogId: 'plant', name: 'Planta Monstera / Ficus XL', x: -4.0, y: -2.7, w: 0.55, d: 0.55, h: 1.35, elevation: 0, rot: 0, color: '#15803d', priceEur: 85 },
      ],
      mep: [
        { id: 'm1', type: 'socket230', label: 'E-TV', x: -0.05, y: -1.5, elevation: 0.35, circuit: 'C2' },
        { id: 'm2', type: 'rj45_tv', label: 'RJ45-TV', x: -0.05, y: -1.15, elevation: 0.35, circuit: 'ICT' },
        { id: 'm3', type: 'socket230', label: 'E-SOFA', x: -4.2, y: -1.8, elevation: 0.3, circuit: 'C2' },
        { id: 'm4', type: 'light_point', label: 'L-SALON', x: -2.2, y: -1.2, elevation: 2.75, circuit: 'C1' },
        { id: 'm5', type: 'light_point', label: 'L-COCINA', x: -2.1, y: 1.8, elevation: 2.75, circuit: 'C1' },
        { id: 'm6', type: 'water_cold_hot', label: 'AF/ACS FREG', x: -2.1, y: 3.0, elevation: 0.55, circuit: 'FONT' },
        { id: 'm7', type: 'drain', label: 'DES-COC', x: -1.8, y: 3.0, elevation: 0.15, circuit: 'SANE' },
        { id: 'm8', type: 'water_cold_hot', label: 'AF/ACS BAÑO', x: 1.4, y: 3.0, elevation: 0.55, circuit: 'FONT' },
        { id: 'm9', type: 'drain', label: 'DES-WC', x: 4.2, y: 1.35, elevation: 0.1, circuit: 'SANE' },
        { id: 'm10', type: 'ac_split', label: 'SPLIT SALÓN', x: -4.3, y: -0.5, elevation: 2.35, circuit: 'C9' },
        { id: 'm11', type: 'ac_split', label: 'SPLIT SUITE', x: 4.3, y: -1.5, elevation: 2.35, circuit: 'C9' },
      ],
    }),
  },

  apt2bed: {
    label: 'Piso 2 Dormitorios (72 m²)',
    subtitle: 'Salón con Isla, 2 Dormitorios, Baño y Distribución Completa',
    create: () => ({
      meta: {
        title: 'APARTAMENTO URBANO 2 DORMITORIOS · 72M²',
        architect: 'Estudio ArquiCAD 3D',
        client: 'Reforma Residencial',
        scaleLabel: '1:50',
        ceilingHeight: 2.8,
      },
      vertices: [
        { id: 'v1', x: -5.4, y: -3.4 },
        { id: 'v2', x: 0.4, y: -3.4 },
        { id: 'v3', x: 5.4, y: -3.4 },
        { id: 'v4', x: -5.4, y: 0.2 },
        { id: 'v5', x: 0.4, y: 0.2 },
        { id: 'v6', x: 5.4, y: 0.2 },
        { id: 'v7', x: -5.4, y: 3.4 },
        { id: 'v8', x: 0.4, y: 3.4 },
        { id: 'v9', x: 2.8, y: 3.4 },
        { id: 'v10', x: 5.4, y: 3.4 },
        { id: 'v11', x: 2.8, y: 0.2 },
      ],
      walls: [
        { id: 'w1', v1: 'v1', v2: 'v2', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w2', v1: 'v2', v2: 'v3', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w3', v1: 'v3', v2: 'v6', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w4', v1: 'v6', v2: 'v10', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w5', v1: 'v10', v2: 'v9', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w6', v1: 'v9', v2: 'v8', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w7', v1: 'v8', v2: 'v7', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w8', v1: 'v7', v2: 'v4', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w9', v1: 'v4', v2: 'v1', thickness: 0.22, height: 2.8, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w10', v1: 'v2', v2: 'v5', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w11', v1: 'v5', v2: 'v8', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w12', v1: 'v5', v2: 'v11', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w13', v1: 'v11', v2: 'v6', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
        { id: 'w14', v1: 'v11', v2: 'v9', thickness: 0.14, height: 2.8, colorInt: '#f8fafc', colorExt: '#f8fafc', phase: 'new' },
      ],
      openings: [
        { id: 'op1', wallId: 'w7', type: 'door', t: 0.25, width: 0.92, height: 2.1, sill: 0, flip: false, openPct: 35 },
        { id: 'op2', wallId: 'w1', type: 'sliding', t: 0.5, width: 2.6, height: 2.2, sill: 0, flip: false, openPct: 40 },
        { id: 'op3', wallId: 'w10', type: 'door', t: 0.72, width: 0.82, height: 2.1, sill: 0, flip: false, openPct: 40 },
        { id: 'op4', wallId: 'w11', type: 'door', t: 0.35, width: 0.75, height: 2.1, sill: 0, flip: true, openPct: 35 },
        { id: 'op5', wallId: 'w13', type: 'door', t: 0.4, width: 0.82, height: 2.1, sill: 0, flip: false, openPct: 40 },
        { id: 'op6', wallId: 'w2', type: 'window', t: 0.5, width: 1.8, height: 1.25, sill: 0.9, flip: false, openPct: 0 },
        { id: 'op7', wallId: 'w4', type: 'window', t: 0.5, width: 1.4, height: 1.25, sill: 0.9, flip: false, openPct: 0 },
      ],
      rooms: [
        { id: 'r1', name: 'Salón - Cocina Abierta', x: -2.5, y: 0, w: 5.8, d: 6.8, texture: 'herringbone', hasLight: true },
        { id: 'r2', name: 'Dormitorio Principal', x: 2.9, y: -1.6, w: 5.0, d: 3.6, texture: 'parquet', hasLight: true },
        { id: 'r3', name: 'Baño Suite', x: 1.6, y: 1.8, w: 2.4, d: 3.2, texture: 'marble', hasLight: true },
        { id: 'r4', name: 'Dormitorio 2 / Estudio', x: 4.1, y: 1.8, w: 2.6, d: 3.2, texture: 'parquet', hasLight: true },
      ],
      stairs: [],
      pillars: [],
      furniture: [
        { id: 'f1', catalogId: 'sofaL', name: 'Sofá Chaise Longue L', x: -3.2, y: -1.8, w: 2.75, d: 1.65, h: 0.82, elevation: 0, rot: 0, color: '#475569' },
        { id: 'f2', catalogId: 'kitchen_island', name: 'Isla Central + 3 Taburetes', x: -2.2, y: 1.4, w: 1.85, d: 0.92, h: 0.92, elevation: 0, rot: 0, color: '#334155' },
        { id: 'f3', catalogId: 'kitchen_counter', name: 'Encimera Fregadero + Inducción', x: -2.2, y: 2.95, w: 2.4, d: 0.62, h: 0.9, elevation: 0, rot: 180, color: '#f8fafc' },
        { id: 'f4', catalogId: 'bed_double', name: 'Cama King Size 160×200', x: 2.9, y: -2.1, w: 1.65, d: 2.05, h: 0.95, elevation: 0, rot: 0, color: '#e2e8f0' },
        { id: 'f5', catalogId: 'bed_single', name: 'Cama Individual 95×195', x: 4.2, y: 2.1, w: 0.98, d: 1.98, h: 0.85, elevation: 0, rot: 180, color: '#cbd5e1' },
        { id: 'f6', catalogId: 'shower', name: 'Plato Ducha Resina + Mampara', x: 1.6, y: 2.75, w: 1.2, d: 0.85, h: 2.05, elevation: 0, rot: 180, color: '#e0f2fe' },
      ],
      mep: [
        { id: 'm1', type: 'light_point', label: 'L-SALÓN', x: -2.5, y: -1.2, elevation: 2.75, circuit: 'C1' },
        { id: 'm2', type: 'light_point', label: 'L-ISLA', x: -2.2, y: 1.4, elevation: 2.75, circuit: 'C1' },
        { id: 'm3', type: 'ac_split', label: 'CLIMA SALÓN', x: -5.2, y: -0.6, elevation: 2.35, circuit: 'C9' },
        { id: 'm4', type: 'water_cold_hot', label: 'AF/ACS COCINA', x: -2.2, y: 3.2, elevation: 0.55, circuit: 'FONT' },
        { id: 'm5', type: 'water_cold_hot', label: 'AF/ACS DUCHA', x: 1.6, y: 3.2, elevation: 0.55, circuit: 'FONT' },
      ],
    }),
  },

  studio: {
    label: 'Estudio Loft Diáfano',
    subtitle: 'Espacio Open-Concept con Isla de Cocina y Zona Noche',
    create: () => ({
      meta: {
        title: 'LOFT DIÁFANO CONTEMPORÁNEO · 42M²',
        architect: 'Estudio ArquiCAD 3D',
        client: 'Loft Urbano',
        scaleLabel: '1:50',
        ceilingHeight: 3.0,
      },
      vertices: [
        { id: 'v1', x: -3.5, y: -3.0 },
        { id: 'v2', x: 3.5, y: -3.0 },
        { id: 'v3', x: 3.5, y: 3.0 },
        { id: 'v4', x: -3.5, y: 3.0 },
      ],
      walls: [
        { id: 'w1', v1: 'v1', v2: 'v2', thickness: 0.22, height: 3.0, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w2', v1: 'v2', v2: 'v3', thickness: 0.22, height: 3.0, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w3', v1: 'v3', v2: 'v4', thickness: 0.22, height: 3.0, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
        { id: 'w4', v1: 'v4', v2: 'v1', thickness: 0.22, height: 3.0, colorInt: '#f8fafc', colorExt: '#cbd5e1', phase: 'existing' },
      ],
      openings: [
        { id: 'op1', wallId: 'w3', type: 'door', t: 0.25, width: 0.92, height: 2.1, sill: 0, flip: false, openPct: 30 },
        { id: 'op2', wallId: 'w1', type: 'sliding', t: 0.5, width: 2.8, height: 2.25, sill: 0, flip: false, openPct: 45 },
      ],
      rooms: [
        { id: 'r1', name: 'Loft Principal', x: 0, y: 0, w: 7.0, d: 6.0, texture: 'microcement', hasLight: true },
      ],
      stairs: [],
      pillars: [],
      furniture: [
        { id: 'f1', catalogId: 'sofa3', name: 'Sofá 3 Plazas Modular', x: -1.5, y: -1.2, w: 2.2, d: 0.92, h: 0.82, elevation: 0, rot: 0, color: '#475569' },
        { id: 'f2', catalogId: 'kitchen_island', name: 'Isla Central + 3 Taburetes', x: -1.5, y: 1.5, w: 1.85, d: 0.92, h: 0.92, elevation: 0, rot: 0, color: '#334155' },
        { id: 'f3', catalogId: 'bed_double', name: 'Cama King Size 160×200', x: 2.0, y: -1.5, w: 1.65, d: 2.05, h: 0.95, elevation: 0, rot: 0, color: '#e2e8f0' },
      ],
      mep: [
        { id: 'm1', type: 'light_point', label: 'L-LOFT-1', x: -1.5, y: 0, elevation: 2.9, circuit: 'C1' },
        { id: 'm2', type: 'light_point', label: 'L-LOFT-2', x: 1.8, y: 0, elevation: 2.9, circuit: 'C1' },
      ],
    }),
  },

  empty: {
    label: 'Lienzo en Blanco (Calcar / Medir)',
    subtitle: 'Empieza desde cero o sube un plano para calibrar su escala con 2 puntos',
    create: () => ({
      meta: {
        title: 'NUEVO PROYECTO ARQUITECTÓNICO',
        architect: 'Estudio ArquiCAD 3D',
        client: 'Cliente',
        scaleLabel: '1:50',
        ceilingHeight: 2.8,
      },
      vertices: [],
      walls: [],
      openings: [],
      rooms: [],
      stairs: [],
      pillars: [],
      furniture: [],
      mep: [],
    }),
  },
};
