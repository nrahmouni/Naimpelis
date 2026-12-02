import React, { useRef, useState } from 'react';
import { MoveHorizontal, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';

interface EnhancerSplitOverlayProps {
  lang: AppLanguage;
  splitPercent: number;
  shouldRotate90?: boolean;
  onChangePercent: (pct: number) => void;
  onClose: () => void;
}

export const EnhancerSplitOverlay: React.FC<EnhancerSplitOverlayProps> = ({
  lang,
  splitPercent,
  shouldRotate90 = false,
  onChangePercent,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const computePercentFromPointer = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // When the stage is CSS-rotated 90deg clockwise, the stage's local X axis maps to screen Y.
    const ratio = shouldRotate90
      ? (clientY - rect.top) / rect.height
      : (clientX - rect.left) / rect.width;
    const pct = Math.max(8, Math.min(92, Math.round(ratio * 100)));
    onChangePercent(pct);
  };

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-[26] pointer-events-none select-none"
      aria-label={pickLang(lang, {
        es: 'Comparador Antes y Después HDR+',
        ca: 'Comparador Abans i Després HDR+',
        en: 'Before and After HDR+ Split Comparison',
      })}
    >
      {/* Top concise labels */}
      <div className="absolute top-12 sm:top-14 inset-x-3 flex items-center justify-between text-[10px] sm:text-[11px] font-bold tracking-wide pointer-events-none">
        <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-zinc-300">
          {pickLang(lang, { es: 'Original', ca: 'Original', en: 'Original' })}
        </span>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <span className="px-2 py-0.5 rounded bg-black/75 border border-[#A78BFA]/50 text-[#C4B5FD]">
            HDR+
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onClose();
            }}
            aria-label={pickLang(lang, {
              es: 'Cerrar comparador',
              ca: 'Tancar comparador',
              en: 'Close comparison',
            })}
            className="w-7 h-7 rounded-lg bg-black/80 hover:bg-black border border-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Draggable vertical split line & handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={splitPercent}
        aria-label={pickLang(lang, {
          es: 'Deslizar comparación Original frente a HDR+',
          ca: 'Lliscar comparació Original vs HDR+',
          en: 'Slide comparison Original vs HDR+',
        })}
        style={{ left: `${splitPercent}%` }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          triggerHaptic('light');
          computePercentFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          computePercentFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          e.stopPropagation();
          e.currentTarget.releasePointerCapture(e.pointerId);
          setDragging(false);
        }}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onChangePercent(Math.max(8, splitPercent - 4));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onChangePercent(Math.min(92, splitPercent + 4));
          }
        }}
        className="absolute inset-y-0 -translate-x-1/2 w-10 flex items-center justify-center pointer-events-auto cursor-ew-resize touch-none outline-none"
      >
        <div
          className={`w-[2px] h-full transition-colors ${
            dragging ? 'bg-[#A78BFA] shadow-[0_0_12px_rgba(167,139,250,0.9)]' : 'bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.85)]'
          }`}
        />
        <div
          className={`absolute top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/90 border flex items-center justify-center shadow-[0_6px_20px_rgba(0,0,0,0.85)] transition-transform ${
            dragging ? 'scale-110 border-[#A78BFA] text-[#C4B5FD]' : 'border-white/40 text-white'
          }`}
        >
          <MoveHorizontal className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
};
