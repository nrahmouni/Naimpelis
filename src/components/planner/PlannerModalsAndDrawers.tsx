import React, { useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Ruler,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { PlannerDocument, RenovationBudgetSummary } from './plannerTypesAndCatalog';
import type { TraceImageState } from './planner2dRenderer';

interface RenovationBudgetModalProps {
  open: boolean;
  onClose: () => void;
  doc: PlannerDocument;
  budget: RenovationBudgetSummary;
}

export const RenovationBudgetModal: React.FC<RenovationBudgetModalProps> = ({
  open,
  onClose,
  doc,
  budget,
}) => {
  if (!open) return null;

  const handleExportCsv = () => {
    const header = 'Codigo;Capitulo;Concepto;Unidad;Cantidad;Precio_Unitario_EUR;Total_EUR\n';
    const rows = budget.lines
      .map(
        (l) =>
          `${l.code};"${l.chapter}";"${l.concept}";${l.unit};${l.quantity};${l.unitPriceEur.toFixed(
            2
          )};${l.totalEur.toFixed(2)}`
      )
      .join('\n');
    const summary = `\n;;SUBTOTAL OBRA CIVIL + MEP + MOBILIARIO;;;;${budget.subtotalBeforeTaxEur.toFixed(
      2
    )}\n;;IVA REDUCIDO REFORMA (10%);;;;${budget.ivaEur.toFixed(
      2
    )}\n;;TOTAL PRESUPUESTO ESTIMADO;;;;${budget.grandTotalEur.toFixed(2)}`;
    const blob = new Blob([header + rows + summary], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `presupuesto_reforma_${doc.meta.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')}.csv`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#0B0F19] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#111827]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Mediciones y Presupuesto Automático de Reforma (BOQ)
              </h2>
              <p className="text-xs text-slate-400">
                {doc.meta.title} · Cálculo en tiempo real por capítulos constructivos (Precios base España)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Exportar Excel / CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 bg-[#0F172A]/60 border-b border-white/10">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Superficie Útil / Const.
            </div>
            <div className="mt-1 text-base font-bold text-white font-mono">
              {budget.totalUsefulAreaM2} m²{' '}
              <span className="text-xs font-normal text-slate-400">
                ({budget.totalBuiltAreaM2} m²)
              </span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-400">
              Tabiquería Demolición
            </div>
            <div className="mt-1 text-base font-bold text-rose-300 font-mono">
              {budget.demolitionWallLengthM} ml
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              Obra Nueva (PYL)
            </div>
            <div className="mt-1 text-base font-bold text-emerald-300 font-mono">
              {budget.newWallLengthM} ml
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              Carpintería / Puntos MEP
            </div>
            <div className="mt-1 text-base font-bold text-sky-300 font-mono">
              {budget.openingsCount} ud / {budget.mepPointsCount} MEP
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
              Mobiliario 3D
            </div>
            <div className="mt-1 text-base font-bold text-amber-300 font-mono">
              {budget.furnitureCount} elementos
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              Total Reforma (IVA incl.)
            </div>
            <div className="mt-1 text-lg font-extrabold text-emerald-300 font-mono">
              {budget.grandTotalEur.toLocaleString('es-ES', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              €
            </div>
          </div>
        </div>

        {/* Itemized Table */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-2">Cód.</th>
                <th className="py-2.5 px-2">Capítulo</th>
                <th className="py-2.5 px-2">Partida / Concepto Técnico</th>
                <th className="py-2.5 px-2 text-right">Medición</th>
                <th className="py-2.5 px-2 text-right">Precio Ud.</th>
                <th className="py-2.5 px-2 text-right">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {budget.lines.map((line) => (
                <tr key={line.code} className="hover:bg-white/[0.03]">
                  <td className="py-2.5 px-2 font-mono text-sky-400 font-semibold">{line.code}</td>
                  <td className="py-2.5 px-2 font-semibold text-slate-300 whitespace-nowrap">
                    {line.chapter}
                  </td>
                  <td className="py-2.5 px-2 text-slate-200">{line.concept}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-200 whitespace-nowrap">
                    {line.quantity} {line.unit}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400 whitespace-nowrap">
                    {line.unitPriceEur.toFixed(2)} €
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-white whitespace-nowrap">
                    {line.totalEur.toLocaleString('es-ES', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    €
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Summary */}
        <div className="px-5 py-4 bg-[#111827] border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span>
              Obra Civil y Acabados:{' '}
              <strong className="text-white font-mono">
                {budget.subtotalCivilEur.toLocaleString('es-ES')} €
              </strong>
            </span>
            <span>
              Instalaciones MEP:{' '}
              <strong className="text-sky-300 font-mono">
                {budget.subtotalMepEur.toLocaleString('es-ES')} €
              </strong>
            </span>
            <span>
              Mobiliario y Equipamiento:{' '}
              <strong className="text-amber-300 font-mono">
                {budget.subtotalFurnitureEur.toLocaleString('es-ES')} €
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-slate-400">
              IVA 10% Reforma:{' '}
              <strong className="text-slate-200 font-mono">
                {budget.ivaEur.toLocaleString('es-ES')} €
              </strong>
            </span>
            <span className="text-sm font-bold text-emerald-300 font-mono">
              TOTAL: {budget.grandTotalEur.toLocaleString('es-ES')} €
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TraceBlueprintModalProps {
  open: boolean;
  onClose: () => void;
  traceImage: TraceImageState;
  onUploadFile: (file: File) => void;
  onChangeTrace: (patch: Partial<TraceImageState>) => void;
  onClearTrace: () => void;
  onStartTwoPointCalibration: () => void;
}

export const TraceBlueprintModal: React.FC<TraceBlueprintModalProps> = ({
  open,
  onClose,
  traceImage,
  onUploadFile,
  onChangeTrace,
  onClearTrace,
  onStartTwoPointCalibration,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0F172A] border border-white/15 rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="w-5 h-5 text-sky-400" />
            <h3 className="text-sm font-bold text-white">
              Calcar Plano Base & Calibrador de Escala 2 Puntos
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Sube una imagen PNG/JPG de un plano catastral, croquis o reforma. Puedes ajustar su escala
          manualmente o usar el <strong>Calibrador de 2 Puntos</strong> marcando una pared conocida
          en el plano.
        </p>

        <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-sky-500/40 hover:border-sky-400 rounded-xl bg-sky-500/5 cursor-pointer transition-colors">
          <Download className="w-5 h-5 text-sky-400 mb-1" />
          <span className="text-xs font-semibold text-sky-200">
            {traceImage.img ? 'Cambiar imagen de plano base' : 'Seleccionar imagen de plano (PNG/JPG)'}
          </span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadFile(f);
            }}
          />
        </label>

        {traceImage.img && (
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartTwoPointCalibration();
              }}
              className="w-full h-10 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Ruler className="w-4 h-4" />
              <span>Calibrar Escala Exacta con 2 Puntos en el Plano</span>
            </button>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Opacidad del plano</span>
                <span className="font-mono text-sky-400">
                  {Math.round(traceImage.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.05}
                value={traceImage.opacity}
                onChange={(e) => onChangeTrace({ opacity: parseFloat(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Escala (metros por píxel)</span>
                <span className="font-mono text-sky-400">
                  {traceImage.scaleMetersPerPx.toFixed(4)} m/px
                </span>
              </div>
              <input
                type="range"
                min={0.002}
                max={0.05}
                step={0.0005}
                value={traceImage.scaleMetersPerPx}
                onChange={(e) => onChangeTrace({ scaleMetersPerPx: parseFloat(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Desplazamiento X (m)</label>
                <input
                  type="number"
                  step={0.2}
                  value={traceImage.offsetX}
                  onChange={(e) => onChangeTrace({ offsetX: parseFloat(e.target.value) || 0 })}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Desplazamiento Y (m)</label>
                <input
                  type="number"
                  step={0.2}
                  value={traceImage.offsetY}
                  onChange={(e) => onChangeTrace({ offsetY: parseFloat(e.target.value) || 0 })}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white font-mono"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onClearTrace}
              className="w-full h-9 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Quitar Plano de Fondo</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const ARQUICAD_30_POINTS: Array<{
  num: number;
  category: string;
  title: string;
  tech: string;
  detail: string;
}> = [
  {
    num: 1,
    category: 'I. Motor CAD 2D & Precisión Geométrica',
    title: 'Grafo Topológico de Nodos y Muros Compartidos',
    tech: 'Graph Adjacency DAG + TypeScript',
    detail: 'Los muros se conectan mediante vértices compartidos (v1, v2): al arrastrar una esquina o un tabique, todos los muros convergentes y sus carpinterías se recalculan automáticamente manteniendo los encuentros limpios.',
  },
  {
    num: 2,
    category: 'I. Motor CAD 2D & Precisión Geométrica',
    title: 'Snapping Magnético Multi-Nivel (Vértice, Arista y Ortogonal 0°/45°/90°)',
    tech: 'Spatial Hash Grid + Vector Projection',
    detail: 'Imantación inteligente a vértices existentes (<24 cm), bloqueo angular ortogonal y a 45°, alineación con ejes X/Y de otros muros y rejilla métrica de 5/10 cm.',
  },
  {
    num: 3,
    category: 'I. Motor CAD 2D & Precisión Geométrica',
    title: 'Calibrador de Escala por 2 Puntos sobre Plano Calcado',
    tech: 'Euclidean Pixel-to-Meter Homography',
    detail: 'Permite subir cualquier foto o PDF/PNG de un plano antiguo, marcar 2 puntos de una cota conocida (ej. 4.50 m) y calibrar automáticamente la relación exacta metros/píxel.',
  },
  {
    num: 4,
    category: 'I. Motor CAD 2D & Precisión Geométrica',
    title: 'Inserción Paramétrica de Huecos en Muro (Puertas, Correderas, Ventanas y Arcos)',
    tech: '1D Linear Wall Coordinate (t ∈ [0.08, 0.92])',
    detail: 'Las puertas y ventanas viven vinculadas paramétricamente al eje del muro (parámetro t), permitiendo deslizarlas, invertir el barrido de hoja (flip) y regular el porcentaje de apertura (0–100%).',
  },
  {
    num: 5,
    category: 'I. Motor CAD 2D & Precisión Geométrica',
    title: 'Acotación Automática Dinámica (Cotas Exteriores e Interiores)',
    tech: 'Canvas 2D Vector Dimensioning Engine',
    detail: 'Líneas de cota arquitectónicas con marcas a 45°, longitud al centímetro en tiempo real, perímetro en metros lineales (ml) y superficie útil en m² por estancia.',
  },
  {
    num: 6,
    category: 'II. Planos Técnicos ISO & Modo Reforma',
    title: 'Modo Plano Técnico ISO 7200 con Cajetín Arquitectónico',
    tech: 'CAD Blueprint Shader & ISO Title Block',
    detail: 'Conmutación instantánea entre vista de diseño a color y Plano Técnico Acotado con rosa de los vientos Norte, códigos de carpintería (P-01, V-01, C-01) y cajetín técnico ISO con escala 1:50.',
  },
  {
    num: 7,
    category: 'II. Planos Técnicos ISO & Modo Reforma',
    title: 'Fases de Reforma: Estado Existente, Demolición y Obra Nueva',
    tech: 'Renovation Phase State Machine',
    detail: 'Cada muro puede etiquetarse como Existente (gris/blanco), Demolición (rojo discontinuo en 2D y fantasma translúcido en 3D) u Obra Nueva PYL (verde esmeralda).',
  },
  {
    num: 8,
    category: 'II. Planos Técnicos ISO & Modo Reforma',
    title: 'Capa Técnica de Instalaciones MEP (Electricidad, Fontanería, ICT y Clima)',
    tech: 'Multi-Layer MEP Symbol Engine',
    detail: 'Colocación en 2D y 3D de enchufes Schuko 230V (C2), interruptores (C1), puntos de luz LED en techo, tomas RJ45/TV, agua fría/ACS, desagües sifónicos, radiadores y splits de aerotermia.',
  },
  {
    num: 9,
    category: 'II. Planos Técnicos ISO & Modo Reforma',
    title: 'Zonificación de Estancias y Cálculo Automático de Superficie Útil / Construida',
    tech: 'Polygon Area & Perimeter Integrator',
    detail: 'Etiquetado automático por habitación con nombre, dimensiones L×W, superficie en m², perímetro de rodapié en ml y tipo de pavimento asignado.',
  },
  {
    num: 10,
    category: 'II. Planos Técnicos ISO & Modo Reforma',
    title: 'Regla Láser de Medición Libre Punto a Punto',
    tech: 'Interactive Vector Distance Probe',
    detail: 'Herramienta de medición rápida para comprobar pasos libres entre muebles, distancias a tomas de agua o anchuras de pasillo cumpliendo normativa de habitabilidad.',
  },
  {
    num: 11,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Sincronización Bidireccional Instantánea Split-View 2D + 3D',
    tech: 'React Reactive State + Three.js Scene Graph',
    detail: 'Dibuja un tabique en 2D o mueve un sofá en 3D y ambos visores se actualizan en el mismo frame sin recargas.',
  },
  {
    num: 12,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Iluminación Basada en Imagen (IBL) con RoomEnvironment PMREM',
    tech: 'THREE.PMREMGenerator + ACESFilmicToneMapping',
    detail: 'Mapa de entorno prefiltrado para reflejos especulares realistas en mármol, cristal, acero inoxidable de electrodomésticos y griferías.',
  },
  {
    num: 13,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Recorte Booleano Segmentado de Muros para Puertas, Ventanas y Arcos',
    tech: 'Parametric Multi-Segment Wall Extrusion',
    detail: 'Generación exacta de dinteles superiores, antepechos de ventana, jambas, hojas abatibles con manilla dorada y acristalamiento translúcido MeshPhysicalMaterial.',
  },
  {
    num: 14,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: '4 Modos de Visualización de Muros (Altos, Corte 1.38m, Bajos 0.45m y Rayos-X)',
    tech: 'Dynamic Material & Section Height Controller',
    detail: 'Permite inspeccionar baños pequeños o pasillos interiores sin que los muros delanteros tapen la cámara (modo muñeca / sección horizontal / transparencia X-Ray).',
  },
  {
    num: 15,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Simulador Solar y Atmosférico (Día, Atardecer Golden Hour y Noche Interior)',
    tech: 'Directional Sun ShadowMap + Interior PointLights',
    detail: 'En modo Noche se atenúa el sol exterior y se encienden automáticamente las luminarias cálidas 3000K de cada habitación con sombras suaves PCFSoftShadowMap.',
  },
  {
    num: 16,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Paseo Virtual en 1ª Persona (Walkthrough WASD a 1.68m de Altura Ocular)',
    tech: 'First-Person Kinematic Camera Controller',
    detail: 'Recorre la vivienda reformada a escala humana con controles WASD/flechas y giro de mirada con ratón para sentir la amplitud real de cada estancia.',
  },
  {
    num: 17,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Texturas PBR Procedurales 4K sin Dependencias Externas',
    tech: 'HTML5 CanvasTexture SRGB Generator',
    detail: 'Generación procedural nítida de parquet de roble, espiga francesa, nogal oscuro, microcemento continuo, mármol Carrara, porcelánico 60×60, terrazo veneciano y tarima exterior.',
  },
  {
    num: 18,
    category: 'III. Motor 3D PBR en Tiempo Real (Three.js r160+)',
    title: 'Manipulación Directa de Mobiliario en el Visor 3D (Raycasting sobre Plano)',
    tech: 'THREE.Raycaster + Ground Plane Intersection',
    detail: 'Selecciona y arrastra cualquier mueble directamente dentro de la escena 3D con anillo indicador y rotación rápida de 15°/45°.',
  },
  {
    num: 19,
    category: 'IV. Catálogo BIM, Cocinas, Baños y Estructuras',
    title: 'Catálogo de 28+ Muebles 3D Multi-Pieza por Estancias',
    tech: 'Hierarchical THREE.Group Procedural Assemblies',
    detail: 'Modelos 3D compuestos por cojines, patas, pantallas OLED, cabeceros, almohadas, encimeras con fregadero e inducción, islas con taburetes, bañeras exentas y mamparas de cristal.',
  },
  {
    num: 20,
    category: 'IV. Catálogo BIM, Cocinas, Baños y Estructuras',
    title: 'Elementos Estructurales: Pilares (Cuadrados/Circulares) y Escaleras 3D',
    tech: 'Parametric Stair & Column Builders',
    detail: 'Soporte para pilares estructurales intocables en reformas y escaleras rectas o en L con peldañeado 3D.',
  },
  {
    num: 21,
    category: 'IV. Catálogo BIM, Cocinas, Baños y Estructuras',
    title: 'Personalización de Pintura Interior/Exterior con Carta RAL y Dimensiones Exactas',
    tech: 'Contextual BIM Property Inspector',
    detail: 'Inspector lateral para editar al milímetro longitud de muro, grosor (tabique 10 cm vs muro carga 25 cm), altura libre, cota de antepecho y colores de pintura.',
  },
  {
    num: 22,
    category: 'V. Presupuestos BOQ, Exportación e Integración',
    title: 'Generador Automático de Mediciones y Presupuesto de Reforma (BOQ)',
    tech: 'Real-Time Construction Cost Engine',
    detail: 'Desglosa automáticamente capítulos de Demolición (m²), Tabiquería PYL (m²), Pavimentos (m²), Pintura (m²), Carpintería (ud), Instalaciones MEP (ud) y Mobiliario con IVA reducido 10%.',
  },
  {
    num: 23,
    category: 'V. Presupuestos BOQ, Exportación e Integración',
    title: 'Exportación de Presupuesto a Excel / CSV para Contratistas',
    tech: 'Blob UTF-8 CSV Generator',
    detail: 'Descarga directa de la tabla de mediciones y precios unitarios compatible con Excel, Google Sheets y software de presupuestos.',
  },
  {
    num: 24,
    category: 'V. Presupuestos BOQ, Exportación e Integración',
    title: 'Exportación de Lámina Técnica 2D en Alta Resolución y Render 3D PNG',
    tech: 'Offscreen High-DPI Canvas + WebGL PreserveDrawingBuffer',
    detail: 'Captura instantánea tanto del plano técnico acotado con cajetín como del render 3D fotorealista.',
  },
  {
    num: 25,
    category: 'V. Presupuestos BOQ, Exportación e Integración',
    title: 'Serialización Completa del Proyecto en JSON + Auto-Guardado Local',
    tech: 'Deterministic JSON Schema + LocalStorage Persistence',
    detail: 'Pila Undo/Redo de 50 estados (Ctrl+Z / Ctrl+Y), guardado automático en navegador e importación/exportación de archivos .json.',
  },
  {
    num: 26,
    category: 'VI. Últimas Tecnologías y Evolución Pro',
    title: 'Detección de WebGL por Software y Degradación Elegante',
    tech: 'WEBGL_debug_renderer_info + Adaptive PixelRatio',
    detail: 'Detecta renderizadores SwiftShader/llvmpipe para ajustar sombras y resolución manteniendo 60 FPS fluidos en cualquier dispositivo.',
  },
  {
    num: 27,
    category: 'VI. Últimas Tecnologías y Evolución Pro',
    title: 'Plantillas Arquitectónicas Listas para Editar',
    tech: 'Parametric Floorplan Presets',
    detail: 'Incluye "Casa 4.5m Reforma Integral", "Piso 2 Dormitorios 72 m²", "Estudio Loft Diáfano" y "Lienzo en Blanco".',
  },
  {
    num: 28,
    category: 'VI. Últimas Tecnologías y Evolución Pro',
    title: 'Atajos de Teclado Profesionales estilo AutoCAD / Revit',
    tech: 'Global Hotkey Dispatcher',
    detail: 'Teclas rápidas para Seleccionar (V), Muro (W), Puerta (D), Ventana (N), Rotar (R), Eliminar (Supr), Deshacer (Ctrl+Z) y Paseo 1ª Persona (WASD).',
  },
  {
    num: 29,
    category: 'VI. Últimas Tecnologías y Evolución Pro',
    title: 'Diseño UI Frosted Obsidian sin Obstrucción Visual',
    tech: 'Tailwind CSS v4 + Semantic DOM HUD Layering',
    detail: 'Paneles flotantes translúcidos, tipografía monoespaciada JetBrains Mono para cotas y controles táctiles/escritorio de alta densidad.',
  },
  {
    num: 30,
    category: 'VI. Últimas Tecnologías y Evolución Pro',
    title: 'Integración Nativa en RiffanTV con Enlace Directo y Modo Sala',
    tech: 'Zustand World Router + Dedicated Route Integration',
    detail: 'Integrado como sección principal ("Planos 3D") en la barra superior, menú lateral y Bento Grid de inicio.',
  },
];

interface Architecture30PointsModalProps {
  open: boolean;
  onClose: () => void;
}

export const Architecture30PointsModal: React.FC<Architecture30PointsModalProps> = ({
  open,
  onClose,
}) => {
  const [filterCat, setFilterCat] = useState<string>('ALL');
  if (!open) return null;

  const categories = Array.from(new Set(ARQUICAD_30_POINTS.map((p) => p.category)));
  const filtered =
    filterCat === 'ALL'
      ? ARQUICAD_30_POINTS
      : ARQUICAD_30_POINTS.filter((p) => p.category === filterCat);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#0B0F19] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#111827]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Arquitectura en 30 Puntos · ArquiCAD 3D & Reformas Pro
              </h2>
              <p className="text-xs text-slate-400">
                Especificación técnica completa: Motor CAD 2D, Planos Técnicos ISO, Reforma/MEP,
                Three.js PBR y Presupuesto BOQ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-2.5 bg-[#0F172A] border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterCat('ALL')}
            className={`h-7 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
              filterCat === 'ALL'
                ? 'bg-sky-500 text-slate-950 font-bold'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Todos (30 Puntos)
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`h-7 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                filterCat === cat
                  ? 'bg-sky-500 text-slate-950 font-bold'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3 custom-scrollbar">
          {filtered.map((pt) => (
            <div
              key={pt.num}
              className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] hover:border-sky-500/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-400">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    PUNTO #{String(pt.num).padStart(2, '0')} · {pt.category.split('.')[1]?.trim() || pt.category}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-mono text-sky-300">
                    {pt.tech}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-white">{pt.title}</h4>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{pt.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
