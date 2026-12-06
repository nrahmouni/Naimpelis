import React, { useState } from 'react';
import {
  Copy,
  FlipHorizontal,
  Lightbulb,
  Package,
  Plus,
  RotateCw,
  Search,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  FLOOR_TEXTURE_LABELS,
  FURNITURE_CATALOG,
  MEP_CATALOG,
  WALL_COLOR_SWATCHES,
  getWallLength,
  type CatalogFurnitureDef,
  type CatalogMepDef,
  type FloorTextureType,
  type PlannerDocument,
  type WallPhase,
} from './plannerTypesAndCatalog';
import type { SelectedEntity } from './planner2dRenderer';

interface PlannerInspectorPanelProps {
  doc: PlannerDocument;
  selected: SelectedEntity | null;
  onUpdateDoc: (updater: (draft: PlannerDocument) => void, recordHistory?: boolean) => void;
  onDeleteSelected: () => void;
  onDuplicateFurniture: (id: string) => void;
}

export const PlannerInspectorPanel: React.FC<PlannerInspectorPanelProps> = ({
  doc,
  selected,
  onUpdateDoc,
  onDeleteSelected,
  onDuplicateFurniture,
}) => {
  if (!selected) {
    return (
      <div className="p-4 space-y-4 text-xs text-slate-300">
        <div className="flex items-center gap-2 text-sky-400 font-bold uppercase tracking-wider text-[11px]">
          <Sliders className="w-3.5 h-3.5" />
          <span>Propiedades del Proyecto</span>
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Título del Proyecto / Plano</label>
            <input
              type="text"
              value={doc.meta.title}
              onChange={(e) =>
                onUpdateDoc((d) => {
                  d.meta.title = e.target.value;
                }, false)
              }
              className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Autor / Estudio</label>
              <input
                type="text"
                value={doc.meta.architect}
                onChange={(e) =>
                  onUpdateDoc((d) => {
                    d.meta.architect = e.target.value;
                  }, false)
                }
                className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Escala Cajetín</label>
              <select
                value={doc.meta.scaleLabel}
                onChange={(e) =>
                  onUpdateDoc((d) => {
                    d.meta.scaleLabel = e.target.value;
                  }, false)
                }
                className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white"
              >
                <option value="1:50">1:50 (Obra / Reforma)</option>
                <option value="1:75">1:75</option>
                <option value="1:100">1:100 (Anteproyecto)</option>
                <option value="1:20">1:20 (Detalle)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Altura Libre Global de Techo (m)
            </label>
            <input
              type="number"
              step={0.05}
              min={2.2}
              max={5.0}
              value={doc.meta.ceilingHeight}
              onChange={(e) => {
                const h = Math.max(2.2, Math.min(5.0, parseFloat(e.target.value) || 2.8));
                onUpdateDoc((d) => {
                  d.meta.ceilingHeight = h;
                  d.walls.forEach((w) => {
                    w.height = h;
                  });
                }, true);
              }}
              className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white font-mono"
            />
          </div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
          <p className="font-semibold text-slate-200">Guía Rápida de Edición:</p>
          <p>• Haz clic en cualquier muro, habitación, puerta, punto MEP o mueble 3D para editar sus medidas al milímetro.</p>
          <p>• En <strong>Modo Reforma</strong> puedes marcar muros como <em>Demolición</em> (rojo) u <em>Obra Nueva</em> (verde).</p>
          <p>• Arrastra con clic derecho en 2D para desplazar el lienzo y usa la rueda para hacer zoom.</p>
        </div>
      </div>
    );
  }

  // 1. WALL INSPECTOR
  if (selected.type === 'wall') {
    const wall = doc.walls.find((w) => w.id === selected.id);
    if (!wall) return null;
    const curLen = getWallLength(doc, wall);
    const phase: WallPhase = wall.phase || 'existing';

    return (
      <div className="p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            Muro / Tabique ({wall.id})
          </span>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>

        {/* Renovation Phase Selector */}
        <div>
          <label className="block text-[11px] text-slate-400 mb-1.5">
            Estado en Reforma (Existente / Demolición / Nuevo)
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'existing', label: 'Existente', cls: 'border-slate-500/40 text-slate-200 bg-slate-800/70' },
                { id: 'demolition', label: 'Demoler', cls: 'border-rose-500/50 text-rose-300 bg-rose-500/15' },
                { id: 'new', label: 'Obra Nueva', cls: 'border-emerald-500/50 text-emerald-300 bg-emerald-500/15' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateDoc((d) => {
                    const target = d.walls.find((w) => w.id === wall.id);
                    if (target) target.phase = opt.id;
                  }, true)
                }
                className={`h-8 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                  phase === opt.id ? `${opt.cls} ring-2 ring-sky-400/70` : 'border-white/10 bg-white/5 text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Longitud (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.2}
              value={Number(curLen.toFixed(2))}
              onChange={(e) => {
                const newLen = Math.max(0.2, parseFloat(e.target.value) || curLen);
                onUpdateDoc((d) => {
                  const target = d.walls.find((w) => w.id === wall.id);
                  if (!target) return;
                  const v1 = d.vertices.find((v) => v.id === target.v1);
                  const v2 = d.vertices.find((v) => v.id === target.v2);
                  if (!v1 || !v2) return;
                  const ang = Math.atan2(v2.y - v1.y, v2.x - v1.x);
                  v2.x = Number((v1.x + Math.cos(ang) * newLen).toFixed(3));
                  v2.y = Number((v1.y + Math.sin(ang) * newLen).toFixed(3));
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Grosor (m)</label>
            <input
              type="number"
              step={0.02}
              min={0.08}
              max={0.6}
              value={wall.thickness}
              onChange={(e) => {
                const th = Math.max(0.08, Math.min(0.6, parseFloat(e.target.value) || 0.15));
                onUpdateDoc((d) => {
                  const target = d.walls.find((w) => w.id === wall.id);
                  if (target) target.thickness = th;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Altura (m)</label>
            <input
              type="number"
              step={0.1}
              min={1.0}
              max={5.0}
              value={wall.height}
              onChange={(e) => {
                const h = Math.max(1.0, Math.min(5.0, parseFloat(e.target.value) || 2.8));
                onUpdateDoc((d) => {
                  const target = d.walls.find((w) => w.id === wall.id);
                  if (target) target.height = h;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1.5">
            Pintura / Acabado del Muro (Carta RAL)
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {WALL_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.name}
                onClick={() =>
                  onUpdateDoc((d) => {
                    const target = d.walls.find((w) => w.id === wall.id);
                    if (target) target.colorInt = sw.hex;
                  }, true)
                }
                className={`h-7 rounded-lg border cursor-pointer transition-transform ${
                  wall.colorInt === sw.hex
                    ? 'border-sky-400 scale-105 ring-2 ring-sky-400/50'
                    : 'border-white/15 hover:scale-105'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 2. OPENING INSPECTOR (Door, Sliding, Window, Arch)
  if (selected.type === 'opening') {
    const op = doc.openings.find((o) => o.id === selected.id);
    if (!op) return null;

    return (
      <div className="p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            Carpintería / Hueco ({op.type.toUpperCase()})
          </span>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Anchura Paso (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.4}
              max={4.5}
              value={op.width}
              onChange={(e) => {
                const w = Math.max(0.4, Math.min(4.5, parseFloat(e.target.value) || 0.9));
                onUpdateDoc((d) => {
                  const target = d.openings.find((o) => o.id === op.id);
                  if (target) target.width = w;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Altura (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.4}
              max={2.7}
              value={op.height}
              onChange={(e) => {
                const h = Math.max(0.4, Math.min(2.7, parseFloat(e.target.value) || 2.1));
                onUpdateDoc((d) => {
                  const target = d.openings.find((o) => o.id === op.id);
                  if (target) target.height = h;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        </div>

        {op.type === 'window' && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Antepecho / Altura desde suelo (m)
            </label>
            <input
              type="number"
              step={0.05}
              min={0.1}
              max={2.0}
              value={op.sill}
              onChange={(e) => {
                const s = Math.max(0.1, Math.min(2.0, parseFloat(e.target.value) || 0.9));
                onUpdateDoc((d) => {
                  const target = d.openings.find((o) => o.id === op.id);
                  if (target) target.sill = s;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        )}

        <div>
          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
            <span>Posición a lo largo del muro</span>
            <span className="font-mono text-sky-400">{Math.round(op.t * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={0.9}
            step={0.02}
            value={op.t}
            onChange={(e) => {
              const tVal = parseFloat(e.target.value);
              onUpdateDoc((d) => {
                const target = d.openings.find((o) => o.id === op.id);
                if (target) target.t = tVal;
              }, false);
            }}
            className="w-full accent-sky-400"
          />
        </div>

        {(op.type === 'door' || op.type === 'sliding') && (
          <>
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Apertura de hoja en 3D</span>
                <span className="font-mono text-sky-400">{op.openPct || 0}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={op.openPct || 0}
                onChange={(e) => {
                  const pct = parseInt(e.target.value, 10);
                  onUpdateDoc((d) => {
                    const target = d.openings.find((o) => o.id === op.id);
                    if (target) target.openPct = pct;
                  }, false);
                }}
                className="w-full accent-sky-400"
              />
            </div>

            {op.type === 'door' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateDoc((d) => {
                    const target = d.openings.find((o) => o.id === op.id);
                    if (target) target.flip = !target.flip;
                  }, true)
                }
                className="w-full h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FlipHorizontal className="w-3.5 h-3.5 text-sky-400" />
                <span>Invertir Sentido de Apertura (Abatimiento)</span>
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  // 3. ROOM INSPECTOR
  if (selected.type === 'room') {
    const room = doc.rooms.find((r) => r.id === selected.id);
    if (!room) return null;

    return (
      <div className="p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            Habitación / Estancia ({ (room.w * room.d).toFixed(1) } m²)
          </span>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Nombre de la Estancia</label>
          <input
            type="text"
            value={room.name}
            onChange={(e) =>
              onUpdateDoc((d) => {
                const target = d.rooms.find((r) => r.id === room.id);
                if (target) target.name = e.target.value;
              }, false)
            }
            className="w-full h-8 px-2.5 rounded-lg bg-[#090D16] border border-white/10 text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Ancho X (m)</label>
            <input
              type="number"
              step={0.1}
              min={0.5}
              value={room.w}
              onChange={(e) => {
                const w = Math.max(0.5, parseFloat(e.target.value) || 2);
                onUpdateDoc((d) => {
                  const target = d.rooms.find((r) => r.id === room.id);
                  if (target) target.w = w;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Fondo Y (m)</label>
            <input
              type="number"
              step={0.1}
              min={0.5}
              value={room.d}
              onChange={(e) => {
                const dep = Math.max(0.5, parseFloat(e.target.value) || 2);
                onUpdateDoc((d) => {
                  const target = d.rooms.find((r) => r.id === room.id);
                  if (target) target.d = dep;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1.5">
            Pavimento / Material de Suelo (PBR + Presupuesto)
          </label>
          <div className="space-y-1.5">
            {(Object.keys(FLOOR_TEXTURE_LABELS) as FloorTextureType[]).map((texKey) => {
              const info = FLOOR_TEXTURE_LABELS[texKey];
              const isAct = room.texture === texKey;
              return (
                <button
                  key={texKey}
                  type="button"
                  onClick={() =>
                    onUpdateDoc((d) => {
                      const target = d.rooms.find((r) => r.id === room.id);
                      if (target) target.texture = texKey;
                    }, true)
                  }
                  className={`w-full h-8 px-2.5 rounded-lg border flex items-center justify-between text-left cursor-pointer transition-colors ${
                    isAct
                      ? 'bg-sky-500/20 border-sky-400 text-white font-semibold'
                      : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-white/25 shrink-0"
                      style={{ backgroundColor: info.swatch }}
                    />
                    <span className="truncate">{info.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-sky-300 shrink-0">
                    {info.pricePerM2} €/m²
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateDoc((d) => {
              const target = d.rooms.find((r) => r.id === room.id);
              if (target) target.hasLight = !target.hasLight;
            }, true)
          }
          className={`w-full h-8 rounded-lg border flex items-center justify-center gap-1.5 font-semibold cursor-pointer ${
            room.hasLight
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-white/5 border-white/10 text-slate-400'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span>{room.hasLight ? 'Luminaria LED 3000K Activa' : 'Sin Luminaria de Techo'}</span>
        </button>
      </div>
    );
  }

  // 4. FURNITURE INSPECTOR
  if (selected.type === 'furniture') {
    const furn = doc.furniture.find((f) => f.id === selected.id);
    if (!furn) return null;

    return (
      <div className="p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 truncate">
            {furn.name}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDuplicateFurniture(furn.id)}
              title="Duplicar mueble"
              className="h-7 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Clonar</span>
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              className="h-7 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Ancho (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.15}
              value={furn.w}
              onChange={(e) => {
                const w = Math.max(0.15, parseFloat(e.target.value) || 0.5);
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.w = w;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Fondo (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.05}
              value={furn.d}
              onChange={(e) => {
                const dep = Math.max(0.05, parseFloat(e.target.value) || 0.5);
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.d = dep;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Alto (m)</label>
            <input
              type="number"
              step={0.05}
              min={0.02}
              value={furn.h}
              onChange={(e) => {
                const h = Math.max(0.02, parseFloat(e.target.value) || 0.5);
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.h = h;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>Rotación (Orientación)</span>
            <span className="font-mono text-sky-400">{Math.round(furn.rot)}°</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={-180}
              max={180}
              step={15}
              value={furn.rot}
              onChange={(e) => {
                const rot = parseFloat(e.target.value);
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.rot = rot;
                }, false);
              }}
              className="flex-1 accent-sky-400"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.rot = ((t.rot + 90 + 180) % 360) - 180;
                }, true)
              }
              className="h-7 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>+90°</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Elevación Suelo (m)</label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={2.6}
              value={furn.elevation || 0}
              onChange={(e) => {
                const el = Math.max(0, parseFloat(e.target.value) || 0);
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.elevation = el;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Color Acabado</label>
            <input
              type="color"
              value={furn.color || '#64748b'}
              onChange={(e) => {
                const col = e.target.value;
                onUpdateDoc((d) => {
                  const t = d.furniture.find((f) => f.id === furn.id);
                  if (t) t.color = col;
                }, false);
              }}
              className="w-full h-8 rounded-lg bg-[#090D16] border border-white/10 cursor-pointer"
            />
          </div>
        </div>
      </div>
    );
  }

  // 5. MEP INSTALLATION POINT INSPECTOR
  if (selected.type === 'mep') {
    const mep = (doc.mep || []).find((m) => m.id === selected.id);
    if (!mep) return null;
    const def = MEP_CATALOG.find((c) => c.type === mep.type);

    return (
      <div className="p-4 space-y-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            Punto Instalación MEP ({def?.code})
          </span>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-300">{def?.name} — {def?.description}</p>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Etiqueta Plano</label>
            <input
              type="text"
              value={mep.label}
              onChange={(e) =>
                onUpdateDoc((d) => {
                  const t = d.mep?.find((m) => m.id === mep.id);
                  if (t) t.label = e.target.value;
                }, false)
              }
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Altura Cota Z (m)</label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={3.0}
              value={mep.elevation}
              onChange={(e) => {
                const el = parseFloat(e.target.value) || 0.3;
                onUpdateDoc((d) => {
                  const t = d.mep?.find((m) => m.id === mep.id);
                  if (t) t.elevation = el;
                }, true);
              }}
              className="w-full h-8 px-2 rounded-lg bg-[#090D16] border border-white/10 text-white font-mono"
            />
          </div>
        </div>
      </div>
    );
  }

  // Fallback for stair / pillar / vertex
  return (
    <div className="p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
          Elemento ({selected.type.toUpperCase()})
        </span>
        <button
          type="button"
          onClick={onDeleteSelected}
          className="h-7 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Eliminar</span>
        </button>
      </div>
    </div>
  );
};

interface PlannerCatalogDrawerProps {
  onAddFurniture: (def: CatalogFurnitureDef) => void;
  onAddMepPoint: (def: CatalogMepDef) => void;
}

export const PlannerCatalogDrawer: React.FC<PlannerCatalogDrawerProps> = ({
  onAddFurniture,
  onAddMepPoint,
}) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<string>('ALL');

  const tabs = [
    'ALL',
    'Salón',
    'Cocina',
    'Dormitorio',
    'Baño',
    'Comedor',
    'Decoración',
    'MEP',
  ];

  const filteredFurniture = FURNITURE_CATALOG.filter((item) => {
    const matchTab = activeTab === 'ALL' || item.cat === activeTab;
    const matchSearch =
      !search.trim() || item.name.toLowerCase().includes(search.trim().toLowerCase());
    return matchTab && matchSearch;
  });

  const showMep = activeTab === 'ALL' || activeTab === 'MEP';

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5" />
            <span>Catálogo BIM 3D & MEP</span>
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            {FURNITURE_CATALOG.length + MEP_CATALOG.length} items
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar sofá, isla, cama, enchufe..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#090D16] border border-white/10 text-xs text-white"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`h-6 px-2.5 rounded-md text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === tab
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {tab === 'ALL' ? 'Todos' : tab === 'MEP' ? '⚡ Instalaciones MEP' : tab}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
        {activeTab !== 'MEP' && (
          <div className="grid grid-cols-2 gap-2">
            {filteredFurniture.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onAddFurniture(item)}
                className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-sky-500/15 border border-white/[0.08] hover:border-sky-500/40 text-left flex flex-col justify-between gap-1.5 cursor-pointer transition-all group"
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className="w-4 h-4 rounded-md border border-white/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[10px] font-mono text-emerald-400">
                    {item.priceEur} €
                  </span>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-100 group-hover:text-sky-200 line-clamp-1">
                    {item.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {item.w}×{item.d}×{item.h}m
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {showMep && (
          <div className="pt-2 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1">
              <Zap className="w-3 h-3" />
              <span>Puntos Técnicos de Instalación (MEP)</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {MEP_CATALOG.map((m) => (
                <button
                  key={m.type}
                  type="button"
                  onClick={() => onAddMepPoint(m)}
                  className="p-2 rounded-xl bg-white/[0.03] hover:bg-sky-500/15 border border-white/[0.08] hover:border-sky-500/40 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold font-mono text-slate-950 shrink-0"
                      style={{ backgroundColor: m.color }}
                    >
                      {m.code.slice(0, 3)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{m.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{m.description}</div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 shrink-0">
                    <Plus className="w-3 h-3" />
                    {m.unitPriceEur}€
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
