import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';

interface SolidoContactSectionProps {
  preselectedProduct: string;
}

const EDITION_OPTIONS = [
  'S-01 Field Synthesizer',
  'M-04 Reference Monitor',
  'R-02 Direct Turntable',
  'K-09 Tactile Console',
  'Encargo industrial a medida',
] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const SolidoContactSection: React.FC<SolidoContactSectionProps> = ({
  preselectedProduct,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [edition, setEdition] = useState<string>(EDITION_OPTIONS[0]);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const magX = useMotionValue(0);
  const magY = useMotionValue(0);
  const springX = useSpring(magX, { stiffness: 260, damping: 18, mass: 0.5 });
  const springY = useSpring(magY, { stiffness: 260, damping: 18, mass: 0.5 });

  useEffect(() => {
    if (preselectedProduct && EDITION_OPTIONS.includes(preselectedProduct as (typeof EDITION_OPTIONS)[number])) {
      setEdition(preselectedProduct);
    }
  }, [preselectedProduct]);

  const handleMagneticMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    magX.set(dx * 0.24);
    magY.set(dy * 0.28);
  };

  const handleMagneticLeave = () => {
    magX.set(0);
    magY.set(0);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('Introduce tu nombre o el de tu estudio.');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMsg('Introduce un correo electrónico válido.');
      return;
    }
    setErrorMsg(null);
    const code = `SLD-${String(Math.floor(1000 + Math.random() * 9000))}`;
    setSubmittedRef(code);
  };

  return (
    <section id="contacto" className="bg-[#0E0E0D] text-[#F3F1EC]">
      <div className="mx-auto max-w-[1280px] px-6 py-24 lg:px-10 lg:py-32">
        <div className="grid grid-cols-1 gap-14 lg:grid-cols-12">
          {/* Editorial lead */}
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#F3F1EC]/60">
              05. Producción en serie corta · Madrid / Tokio
            </p>
            <h2
              className="mt-4 text-4xl font-extrabold tracking-tight text-white sm:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              Reserva tu unidad del lote inaugural.
            </h2>
            <p className="mt-5 max-w-md text-base leading-relaxed text-[#F3F1EC]/72">
              Fabricamos cada instrumento bajo pedido con verificación acústica individual. Déjanos tus datos para asignar número de serie y plazo de entrega.
            </p>

            <div className="mt-10 space-y-3 border-t border-white/10 pt-6 text-sm text-[#F3F1EC]/70">
              <div className="flex justify-between">
                <span>Próxima ventana de entrega</span>
                <span className="font-mono tabular-nums text-white">Q2 2027</span>
              </div>
              <div className="flex justify-between">
                <span>Garantía mecánica y electrónica</span>
                <span className="font-mono tabular-nums text-white">5 años</span>
              </div>
              <div className="flex justify-between">
                <span>Taller y calibración</span>
                <span className="text-white">Madrid · Shibuya</span>
              </div>
            </div>
          </div>

          {/* Validated Reservation Form */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/12 bg-[#151514] p-7 sm:p-9">
              {submittedRef ? (
                <div className="py-8">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF4D00]/15 text-[#FF4D00]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h3 className="mt-5 text-2xl font-bold text-white">
                    Solicitud registrada correctamente
                  </h3>
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#F3F1EC]/75">
                    Hemos reservado un turno de asignación para <strong className="text-white">{edition}</strong> a nombre de <strong className="text-white">{name}</strong> ({email}). Referencia de seguimiento:{' '}
                    <span className="font-mono font-semibold text-[#FF4D00] tabular-nums">
                      {submittedRef}
                    </span>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedRef(null);
                      setName('');
                      setEmail('');
                      setNotes('');
                    }}
                    className="mt-7 rounded-lg border border-white/20 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/45 whitespace-nowrap"
                  >
                    Enviar otra solicitud
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-6">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="solido-name" className="block text-xs font-medium text-[#F3F1EC]/75">
                        Nombre o estudio
                      </label>
                      <input
                        id="solido-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Elena Morales"
                        required
                        className="mt-2 w-full rounded-lg border border-white/15 bg-[#0E0E0D] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#FF4D00] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="solido-email" className="block text-xs font-medium text-[#F3F1EC]/75">
                        Correo electrónico
                      </label>
                      <input
                        id="solido-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="elena@estudio.es"
                        required
                        className="mt-2 w-full rounded-lg border border-white/15 bg-[#0E0E0D] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#FF4D00] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="solido-edition" className="block text-xs font-medium text-[#F3F1EC]/75">
                      Instrumento o encargo
                    </label>
                    <select
                      id="solido-edition"
                      value={edition}
                      onChange={(e) => setEdition(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-white/15 bg-[#0E0E0D] px-4 py-3 text-sm text-white focus:border-[#FF4D00] focus:outline-none"
                    >
                      {EDITION_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="solido-notes" className="block text-xs font-medium text-[#F3F1EC]/75">
                      Acabado deseado o notas técnicas (opcional)
                    </label>
                    <textarea
                      id="solido-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Acabado titanio granallado, voltaje europeo 230V..."
                      className="mt-2 w-full resize-none rounded-lg border border-white/15 bg-[#0E0E0D] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#FF4D00] focus:outline-none"
                    />
                  </div>

                  {errorMsg && (
                    <p role="alert" className="text-xs font-medium text-[#FF7A45]">
                      {errorMsg}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <span className="text-xs text-[#F3F1EC]/55">
                      Sin pago inicial · Confirmación directa por ingeniería
                    </span>

                    <motion.button
                      ref={buttonRef}
                      type="submit"
                      style={{ x: springX, y: springY }}
                      onPointerMove={handleMagneticMove}
                      onPointerLeave={handleMagneticLeave}
                      whileTap={{ scale: 0.97 }}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#FF4D00] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#E64500] whitespace-nowrap shrink-0"
                    >
                      <span>Solicitar asignación</span>
                      <ArrowUpRight className="h-4 w-4" />
                    </motion.button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Quiet Editorial Footer */}
        <footer className="mt-24 flex flex-col items-start justify-between gap-6 border-t border-white/10 pt-8 text-xs text-[#F3F1EC]/55 sm:flex-row sm:items-center">
          <div className="font-bold tracking-tight text-[#F3F1EC]">SÓLIDO LAB</div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#ingenieria" className="transition-colors hover:text-white whitespace-nowrap">
              Ingeniería
            </a>
            <a href="#piezas" className="transition-colors hover:text-white whitespace-nowrap">
              Piezas
            </a>
            <a href="#archivo" className="transition-colors hover:text-white whitespace-nowrap">
              Archivo
            </a>
            <a href="#laboratorio" className="transition-colors hover:text-white whitespace-nowrap">
              Laboratorio
            </a>
            <a href="/" className="text-[#F3F1EC]/75 underline underline-offset-4 transition-colors hover:text-white whitespace-nowrap">
              Volver a RiffanTV
            </a>
          </div>
          <div className="font-mono tabular-nums">© 2026 Sólido Lab</div>
        </footer>
      </div>
    </section>
  );
};
