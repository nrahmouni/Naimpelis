import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { ArrowUpRight, Check } from 'lucide-react';
import { COMMISSION_TYPOLOGIES } from '../data/verticeCatalog';

interface FormState {
  name: string;
  email: string;
  typology: string;
  location: string;
  brief: string;
}

const INITIAL_FORM: FormState = {
  name: '',
  email: '',
  typology: COMMISSION_TYPOLOGIES[0],
  location: '',
  brief: '',
};

export const VerticeContactSection: React.FC = () => {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dossierCode, setDossierCode] = useState<string | null>(null);

  // Magnetic spring button physics
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const springX = useSpring(rawX, { stiffness: 260, damping: 20, mass: 0.5 });
  const springY = useSpring(rawY, { stiffness: 260, damping: 20, mass: 0.5 });

  const handleMagneticMove = (event: React.MouseEvent<HTMLButtonElement>) => {
    const el = buttonRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width * 0.5);
    const dy = event.clientY - (rect.top + rect.height * 0.5);
    rawX.set(dx * 0.22);
    rawY.set(dy * 0.28);
  };

  const handleMagneticLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = form.name.trim();
    const cleanEmail = form.email.trim();
    const cleanBrief = form.brief.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Indica tu nombre o institución para abrir el expediente.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Introduce una dirección de correo válida.');
      return;
    }
    if (cleanBrief.length < 12) {
      setErrorMsg('Describe brevemente el espacio, fechas previstas o contexto del proyecto.');
      return;
    }

    setErrorMsg(null);
    const serial = Math.floor(1000 + ((cleanName.length * 379 + cleanBrief.length * 97) % 8999));
    setDossierCode(`VRT-${serial}`);
  };

  return (
    <section
      id="comision"
      className="border-t border-[#232327] bg-[#0B0B0C] pt-20 pb-14 text-[#EFECE6] lg:pt-28"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Left editorial contact column */}
          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <p className="font-mono text-[11px] tracking-[0.2em] text-[#D97706] uppercase">
                05 · Comisiones y dirección
              </p>
              <h2
                className="mt-3 text-3xl font-extrabold tracking-[-0.03em] text-[#EFECE6] sm:text-5xl"
                style={{ fontFamily: 'Manrope, sans-serif' }}
              >
                Abrir un expediente de espacio y luz.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-[#A8A29E]">
                Colaboramos con museos, fundaciones culturales y firmas de arquitectura desde el
                estudio fotométrico inicial hasta la puesta en obra.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-6 border-t border-[#232327] pt-6 font-mono text-xs text-[#A8A29E]">
              <div>
                <div className="text-[10px] text-[#78716C] uppercase">Estudio Barcelona</div>
                <div className="mt-1 text-[#EFECE6]">Carrer de Pujades, 118</div>
                <div>41°23&apos;58&quot;N · 2°11&apos;42&quot;E</div>
              </div>
              <div>
                <div className="text-[10px] text-[#78716C] uppercase">Estudio Zúrich</div>
                <div className="mt-1 text-[#EFECE6]">Limmatstrasse, 214</div>
                <div>47°23&apos;06&quot;N · 8°31&apos;55&quot;E</div>
              </div>
            </div>
          </div>

          {/* Right commission form */}
          <div className="lg:col-span-7">
            <div className="border border-[#26262A] bg-[#111113] p-6 sm:p-8">
              {dossierCode ? (
                <div className="space-y-5 py-6">
                  <div className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.14em] text-[#D97706] uppercase">
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Expediente registrado · {dossierCode}</span>
                  </div>
                  <h3
                    className="text-2xl font-bold text-[#EFECE6]"
                    style={{ fontFamily: 'Manrope, sans-serif' }}
                  >
                    Hemos recibido la memoria inicial de {form.typology.toLowerCase()}.
                  </h3>
                  <p className="text-sm leading-relaxed text-[#A8A29E]">
                    Nuestro equipo en Barcelona y Zúrich responderá a{' '}
                    <span className="text-[#EFECE6]">{form.email}</span> con una propuesta de
                    calendario y estudio lumínico preliminar.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDossierCode(null);
                      setForm(INITIAL_FORM);
                    }}
                    className="border border-[#3F3F46] px-4 py-2 font-mono text-xs text-[#EFECE6] transition-colors hover:border-[#D97706]"
                  >
                    Enviar otra consulta
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-6">
                  <div>
                    <span className="block font-mono text-[11px] tracking-[0.14em] text-[#A8A29E] uppercase">
                      Tipología del encargo
                    </span>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {COMMISSION_TYPOLOGIES.map((type) => {
                        const selected = form.typology === type;
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, typology: type }))}
                            className={`border px-3.5 py-2 font-mono text-xs transition-colors ${
                              selected
                                ? 'border-[#D97706] bg-[#D97706] font-semibold text-[#0B0B0C]'
                                : 'border-[#2B2B30] bg-[#161619] text-[#A8A29E] hover:border-[#52525B] hover:text-[#EFECE6]'
                            }`}
                          >
                            {type}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-mono text-[11px] tracking-[0.12em] text-[#A8A29E] uppercase">
                        Nombre / Institución
                      </span>
                      <input
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                        placeholder="Clara Serra · Fundació"
                        className="mt-2 w-full border border-[#2B2B30] bg-[#0B0B0C] px-3.5 py-2.5 text-sm text-[#EFECE6] placeholder-[#52525B] focus:border-[#D97706] focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="font-mono text-[11px] tracking-[0.12em] text-[#A8A29E] uppercase">
                        Correo profesional
                      </span>
                      <input
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                        placeholder="direccion@institucion.org"
                        className="mt-2 w-full border border-[#2B2B30] bg-[#0B0B0C] px-3.5 py-2.5 text-sm text-[#EFECE6] placeholder-[#52525B] focus:border-[#D97706] focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="font-mono text-[11px] tracking-[0.12em] text-[#A8A29E] uppercase">
                      Emplazamiento y alcance (opcional ciudad / m²)
                    </span>
                    <input
                      type="text"
                      value={form.location}
                      onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
                      placeholder="Madrid · Nave industrial 480 m² · Otoño 2026"
                      className="mt-2 w-full border border-[#2B2B30] bg-[#0B0B0C] px-3.5 py-2.5 text-sm text-[#EFECE6] placeholder-[#52525B] focus:border-[#D97706] focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="font-mono text-[11px] tracking-[0.12em] text-[#A8A29E] uppercase">
                      Memoria breve
                    </span>
                    <textarea
                      rows={3}
                      required
                      value={form.brief}
                      onChange={(e) => setForm((prev) => ({ ...prev, brief: e.target.value }))}
                      placeholder="Describe el programa espacial, restricciones arquitectónicas o intención lumínica."
                      className="mt-2 w-full resize-none border border-[#2B2B30] bg-[#0B0B0C] px-3.5 py-2.5 text-sm text-[#EFECE6] placeholder-[#52525B] focus:border-[#D97706] focus:outline-none"
                    />
                  </label>

                  {errorMsg && (
                    <p role="alert" className="font-mono text-xs text-[#F59E0B]">
                      {errorMsg}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <span className="font-mono text-[11px] text-[#78716C]">
                      Respuesta directa del estudio en 48 h laborables
                    </span>

                    <motion.button
                      ref={buttonRef}
                      type="submit"
                      style={{ x: springX, y: springY }}
                      onMouseMove={handleMagneticMove}
                      onMouseLeave={handleMagneticLeave}
                      whileTap={{ scale: 0.98 }}
                      className="inline-flex items-center gap-2 bg-[#EFECE6] px-6 py-3 font-mono text-xs font-semibold tracking-[0.08em] text-[#0B0B0C] uppercase transition-colors hover:bg-[#D97706]"
                    >
                      <span>Solicitar estudio</span>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </motion.button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Quiet architectural footer */}
        <footer className="mt-20 flex flex-col justify-between gap-4 border-t border-[#232327] pt-8 font-mono text-[11px] text-[#78716C] sm:flex-row sm:items-center">
          <div>ATELIER VÉRTICE · Escenografía, Luz y Espacios Digitales · © 2026</div>
          <div className="flex items-center gap-6">
            <a href="/solido" className="transition-colors hover:text-[#EFECE6]">
              SÓLIDO LAB
            </a>
            <a href="/" className="transition-colors hover:text-[#EFECE6]">
              Volver a RiffanTV
            </a>
          </div>
        </footer>
      </div>
    </section>
  );
};
