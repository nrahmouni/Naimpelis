import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { PROTOTYPE_ARCHIVE, type PrototypeProject } from '../data/solidoCatalog';

interface SolidoPrototypeGalleryProps {
  onSelectForReserve: (projectTitle: string) => void;
}

export const SolidoPrototypeGallery: React.FC<SolidoPrototypeGalleryProps> = ({
  onSelectForReserve,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [inspected, setInspected] = useState<PrototypeProject | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const total = PROTOTYPE_ARCHIVE.length;
  const activeItem = PROTOTYPE_ARCHIVE[activeIndex];

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + total) % total);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % total);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -55 || info.velocity.x < -300) {
      goNext();
    } else if (info.offset.x > 55 || info.velocity.x > 300) {
      goPrev();
    }
  };

  useEffect(() => {
    if (!inspected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspected]);

  return (
    <div>
      {/* Controls & numeric index */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3 text-sm text-[#F3F1EC]/70">
          <span className="font-mono font-semibold tabular-nums text-[#FF4D00]">
            0{activeIndex + 1}
          </span>
          <span aria-hidden="true">/</span>
          <span className="font-mono tabular-nums">0{total}</span>
          <span aria-hidden="true">·</span>
          <span>Arrastra lateralmente o selecciona una pieza del archivo</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Prototipo anterior"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#161615] text-[#F3F1EC] transition-colors hover:border-white/40 hover:bg-[#1E1E1C]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Prototipo siguiente"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#161615] text-[#F3F1EC] transition-colors hover:border-white/40 hover:bg-[#1E1E1C]"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Tactile Showcase Stage */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-8">
          <motion.div
            key={activeItem.id}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={handleDragEnd}
            initial={{ opacity: 0.3, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="group relative aspect-[16/10] w-full cursor-grab overflow-hidden rounded-2xl border border-white/12 bg-[#161615] active:cursor-grabbing"
          >
            {!failedImages[activeItem.id] ? (
              <img
                src={activeItem.imageSrc}
                alt={activeItem.imageAlt}
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [activeItem.id]: true }))
                }
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[#1A1A18] p-8 text-center">
                <span className="font-mono text-2xl font-bold text-[#FF4D00]">
                  {activeItem.code}
                </span>
                <span className="mt-2 text-lg font-semibold text-[#F3F1EC]">
                  {activeItem.title}
                </span>
              </div>
            )}

            {/* Measured bottom contrast scrim */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6 pt-16">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#F3F1EC]/75">
                    <span className="font-mono text-[#FF4D00]">{activeItem.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeItem.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{activeItem.year}</span>
                  </div>
                  <h3 className="mt-1 text-2xl font-bold tracking-tight text-white">
                    {activeItem.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspected(activeItem)}
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg bg-[#F3F1EC] px-4 py-2 text-xs font-semibold text-[#0E0E0D] transition-colors hover:bg-white whitespace-nowrap shrink-0"
                >
                  <span>Ficha técnica</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Adjacent Proof & Index Selector */}
        <div className="flex flex-col justify-between gap-6 lg:col-span-4">
          <div className="rounded-2xl border border-white/10 bg-[#151514] p-6">
            <p className="text-xs text-[#F3F1EC]/60">{activeItem.edition}</p>
            <p className="mt-3 text-sm leading-relaxed text-[#F3F1EC]/85">
              {activeItem.summary}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/10 pt-5">
              <div>
                <div className="text-xs text-[#F3F1EC]/55">Rendimiento</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                  {activeItem.metricPrimary}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#F3F1EC]/55">Calibración</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#FF4D00]">
                  {activeItem.metricSecondary}
                </div>
              </div>
            </div>
          </div>

          {/* Archive selector list */}
          <div className="divide-y divide-white/10 border-y border-white/10">
            {PROTOTYPE_ARCHIVE.map((item, idx) => {
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors ${
                    isCurrent ? 'text-white' : 'text-[#F3F1EC]/55 hover:text-[#F3F1EC]/85'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isCurrent ? 'text-[#FF4D00]' : 'text-[#F3F1EC]/40'
                      }`}
                    >
                      {item.code}
                    </span>
                    <span className="truncate text-sm font-semibold">{item.title}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums shrink-0">{item.year}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Specification Inspection Modal */}
      <AnimatePresence>
        {inspected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setInspected(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="solido-proto-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#141413] text-[#F3F1EC] shadow-2xl"
            >
              <div className="relative aspect-[16/9] w-full bg-[#0E0E0D]">
                <img
                  src={inspected.imageSrc}
                  alt={inspected.imageAlt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setInspected(null)}
                  aria-label="Cerrar ficha técnica"
                  className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-black/75 text-white transition-colors hover:bg-black"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-6 sm:p-8">
                <div className="flex items-center gap-2 text-xs text-[#F3F1EC]/65">
                  <span className="font-mono text-[#FF4D00]">{inspected.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{inspected.edition}</span>
                </div>
                <h4 id="solido-proto-modal-title" className="mt-2 text-2xl font-bold text-white">
                  {inspected.title}
                </h4>
                <p className="mt-3 text-sm leading-relaxed text-[#F3F1EC]/80">
                  {inspected.summary}
                </p>
                <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-white/10 pt-5 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-[#F3F1EC]/55">Materiales</dt>
                    <dd className="mt-1 text-[#F3F1EC]">{inspected.materials}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#F3F1EC]/55">Dimensiones</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#F3F1EC]">
                      {inspected.dimensions}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#F3F1EC]/55">Peso</dt>
                    <dd className="mt-1 font-mono tabular-nums text-[#F3F1EC]">
                      {inspected.weight}
                    </dd>
                  </div>
                </dl>
                <div className="mt-7 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setInspected(null)}
                    className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#F3F1EC] hover:border-white/35 whitespace-nowrap shrink-0"
                  >
                    Cerrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const title = inspected.title;
                      setInspected(null);
                      onSelectForReserve(title);
                    }}
                    className="rounded-lg bg-[#FF4D00] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#E64500] whitespace-nowrap shrink-0"
                  >
                    Solicitar reserva
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
