import React, { useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import { RiffanBrandLogo } from '../NaimBrandLogo';
import { RiffanIntroLogoSvg } from '../NaimcineIntro';
import * as RiffanIcons from '../ui/RiffanIcons';
import { triggerHaptic } from '../../utils/haptics';

interface DesignLogosTabProps {
  onDownloadLogoSvg: (name: string, svgContent: string) => void;
  onDownloadLogoPng: (elementId: string, filename: string) => void;
}

export const DesignLogosTab: React.FC<DesignLogosTabProps> = ({
  onDownloadLogoSvg,
  onDownloadLogoPng,
}) => {
  const [introReplayKey, setIntroReplayKey] = useState(0);
  const [wordmarkReplayKey, setWordmarkReplayKey] = useState(0);
  const [loaderReplayKey, setLoaderReplayKey] = useState(0);

  return (
    <section className="space-y-6 animate-fade-in">
      <div className="p-5 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 space-y-1">
        <h2 className="text-base sm:text-lg font-display font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#9146FF]" />
          <span>Identidad Animada & Kit de Logos Oficiales</span>
        </h2>
        <p className="text-xs text-zinc-400">
          Logo R animado de bienvenida, Wordmark cinematográfico, Loader perpetuo en bucle y variantes SVG/PNG descargables.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#C084FC]">
                Intro Principal SVG
              </span>
              <h3 className="text-base font-bold text-white mt-0.5">Logo R Animado (Splash)</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIntroReplayKey((k) => k + 1);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RiffanIcons.RiffanRetryIcon size={14} animate="hover" />
              <span>Repetir</span>
            </button>
          </div>

          <div className="py-5 flex items-center justify-center bg-black/60 rounded-[var(--radius-lg)] border border-white/10 min-h-[190px]">
            <div key={introReplayKey} className="w-36 h-36">
              <RiffanIntroLogoSvg />
            </div>
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Placa oscura con bisel metálico animado, trazado secuencial en 3 tiempos, estela cometa en el arco, destello soft-light y brillo diagonal.
          </p>
        </div>

        <div className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">
                Cabecera & Marca
              </span>
              <h3 className="text-base font-bold text-white mt-0.5">RiffanTV Animated Lockup</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setWordmarkReplayKey((k) => k + 1);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RiffanIcons.RiffanRetryIcon size={14} animate="hover" />
              <span>Repetir</span>
            </button>
          </div>

          <div className="py-5 px-4 flex items-center justify-center bg-black/60 rounded-[var(--radius-lg)] border border-white/10 min-h-[190px]">
            <RiffanIcons.RiffanAnimatedLogo key={wordmarkReplayKey} width={260} height={74} animate="always" />
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed">
            SVG compuesto (420×120) con isotipo trazado al vuelo y entrada tipográfica escalonada de RiffanTV · Ultra HD Streaming.
          </p>
        </div>

        <div className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#10B981]">
                Carga en Bucle · 6,8s
              </span>
              <h3 className="text-base font-bold text-white mt-0.5">Loader R Perpetuo</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setLoaderReplayKey((k) => k + 1);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RiffanIcons.RiffanRetryIcon size={14} animate="hover" />
              <span>Reiniciar</span>
            </button>
          </div>

          <div
            key={loaderReplayKey}
            className="py-5 px-4 flex items-center justify-center gap-6 bg-black/60 rounded-[var(--radius-lg)] border border-white/10 min-h-[190px]"
          >
            <div className="flex flex-col items-center gap-2">
              <RiffanIcons.RiffanLoaderR size={78} animate="always" />
              <span className="text-[10px] font-mono text-zinc-400 whitespace-nowrap">78px · Hero</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <RiffanIcons.RiffanLoaderR size={52} animate="always" />
              <span className="text-[10px] font-mono text-zinc-400 whitespace-nowrap">52px · Player</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <RiffanIcons.RiffanLoaderR size={32} animate="always" />
              <span className="text-[10px] font-mono text-zinc-400 whitespace-nowrap">32px · Mini</span>
            </div>
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Traza tallo → arco con cometa → pierna, se vacía por el extremo opuesto y vuelve a llenarse en sentido inverso de forma infinita.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div id="logo-box-full" className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#A78BFA]">Variante Principal</span>
            <h3 className="text-base font-bold text-white mt-1">Logo Completo Horizontal (R + Wordmark)</h3>
          </div>
          <div className="py-6 flex items-center justify-center bg-black/50 rounded-[var(--radius-lg)] border border-white/10">
            <div className="flex items-center gap-3">
              <RiffanBrandLogo size={52} withFrame frameStyle="glass" />
              <div>
                <span className="font-display font-black text-2xl tracking-tight text-white block">
                  Riffan<span className="text-[#9146FF]">TV</span>
                </span>
                <span className="text-[10px] tracking-widest uppercase font-bold text-zinc-400">ULTRA HD STREAMING</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onDownloadLogoSvg(
                  'riffantv-logo-full',
                  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" fill="none"><defs><linearGradient id="bg" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#171A2B"/><stop offset="100%" stop-color="#07080C"/></linearGradient><linearGradient id="st" x1="165" y1="96" x2="145" y2="416" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#A855F7"/><stop offset="100%" stop-color="#4C1D95"/></linearGradient><linearGradient id="lg" x1="215" y1="248" x2="386" y2="416" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7C3AED"/><stop offset="50%" stop-color="#9146FF"/><stop offset="100%" stop-color="#38BDF8"/></linearGradient><linearGradient id="ar" x1="150" y1="96" x2="368" y2="278" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#C4B5FD"/></linearGradient></defs><rect width="420" height="120" rx="20" fill="#08080C"/><g transform="translate(18 16) scale(0.172)"><rect x="12" y="12" width="488" height="488" rx="116" fill="url(#bg)" stroke="rgba(255,255,255,0.16)" stroke-width="8"/><path d="M 156 96 H 214 L 184 416 H 126 C 117 416 112 409 113 399 L 143 111 C 144 102 149 96 156 96 Z" fill="url(#st)"/><path d="M 204 260 L 278 248 L 386 401 C 392 409 387 416 376 416 H 320 C 314 416 310 413 306 407 L 204 260 Z" fill="url(#lg)"/><path d="M 156 96 H 290 C 358 96 396 132 390 189 C 384 246 344 278 272 278 H 197 L 203 220 H 268 C 306 220 326 206 328 186 C 330 165 312 152 276 152 H 138.8 L 143 111 C 144 102 149 96 156 96 Z" fill="url(#ar)"/></g><text x="124" y="68" font-family="Outfit, Plus Jakarta Sans, sans-serif" font-weight="900" font-size="42" letter-spacing="-0.8" fill="#F4F5F8">Riffan<tspan fill="#9146FF">TV</tspan></text><text x="126" y="90" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="11" letter-spacing="3.2" fill="#A1A6B8">ULTRA HD STREAMING</text></svg>`
                )
              }
              className="flex-1 min-h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar SVG</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadLogoPng('logo-box-full', 'riffantv-logo-full')}
              className="flex-1 min-h-10 px-3 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PNG</span>
            </button>
          </div>
        </div>

        <div id="logo-box-mark" className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">Icono de Aplicación</span>
            <h3 className="text-base font-bold text-white mt-1">Isotipo Oficial (Cresta de Cinta 3D)</h3>
          </div>
          <div className="py-6 flex items-center justify-center bg-black/50 rounded-[var(--radius-lg)] border border-white/10">
            <RiffanBrandLogo size={68} withFrame frameStyle="glass" />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onDownloadLogoSvg(
                  'riffantv-mark',
                  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><defs><linearGradient id="bg" x1="60" y1="30" x2="452" y2="482" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#171A2B"/><stop offset="55%" stop-color="#07080C"/><stop offset="100%" stop-color="#020306"/></linearGradient><linearGradient id="st" x1="165" y1="96" x2="145" y2="416" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#A855F7"/><stop offset="48%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#4C1D95"/></linearGradient><linearGradient id="lg" x1="215" y1="248" x2="386" y2="416" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7C3AED"/><stop offset="45%" stop-color="#9146FF"/><stop offset="100%" stop-color="#38BDF8"/></linearGradient><linearGradient id="ar" x1="150" y1="96" x2="368" y2="278" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="58%" stop-color="#F1EDFF"/><stop offset="100%" stop-color="#C4B5FD"/></linearGradient></defs><rect x="12" y="12" width="488" height="488" rx="116" fill="url(#bg)" stroke="rgba(255,255,255,0.16)" stroke-width="8"/><path d="M 156 96 H 214 L 184 416 H 126 C 117 416 112 409 113 399 L 143 111 C 144 102 149 96 156 96 Z" fill="url(#st)"/><path d="M 204 260 L 278 248 L 386 401 C 392 409 387 416 376 416 H 320 C 314 416 310 413 306 407 L 204 260 Z" fill="url(#lg)"/><path d="M 156 96 H 290 C 358 96 396 132 390 189 C 384 246 344 278 272 278 H 197 L 203 220 H 268 C 306 220 326 206 328 186 C 330 165 312 152 276 152 H 138.8 L 143 111 C 144 102 149 96 156 96 Z" fill="url(#ar)"/></svg>`
                )
              }
              className="flex-1 min-h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar SVG</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadLogoPng('logo-box-mark', 'riffantv-mark')}
              className="flex-1 min-h-10 px-3 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PNG</span>
            </button>
          </div>
        </div>

        <div id="logo-box-tv" className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Google TV Edition</span>
            <h3 className="text-base font-bold text-white mt-1">Emblema Google TV & Smart TV 10-Foot</h3>
          </div>
          <div className="py-6 flex items-center justify-center bg-black/50 rounded-[var(--radius-lg)] border border-white/10">
            <div className="flex items-center gap-3 px-5 py-2.5 rounded-[var(--radius-lg)] bg-[#1A1A24] border border-amber-400/30 shadow-[0_0_24px_rgba(251,191,36,0.15)]">
              <RiffanBrandLogo size={42} withFrame frameStyle="glass" />
              <div>
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <span>RIFFANTV</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[9px] font-mono">TV</span>
                </div>
                <p className="text-[10px] text-zinc-400">Leanback Physical Remote</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onDownloadLogoSvg(
                  'riffantv-smart-tv-badge',
                  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 84" fill="none"><rect x="1.5" y="1.5" width="277" height="81" rx="20" fill="#1A1A24" stroke="rgba(251,191,36,0.45)" stroke-width="2"/><g transform="translate(16 14) scale(0.11)"><path d="M 156 96 H 214 L 184 416 H 126 C 117 416 112 409 113 399 L 143 111 C 144 102 149 96 156 96 Z" fill="#9146FF"/><path d="M 204 260 L 278 248 L 386 401 C 392 409 387 416 376 416 H 320 C 314 416 310 413 306 407 L 204 260 Z" fill="#38BDF8"/><path d="M 156 96 H 290 C 358 96 396 132 390 189 C 384 246 344 278 272 278 H 197 L 203 220 H 268 C 306 220 326 206 328 186 C 330 165 312 152 276 152 H 138.8 L 143 111 C 144 102 149 96 156 96 Z" fill="#FFFFFF"/></g><text x="82" y="42" font-family="Outfit, sans-serif" font-weight="900" font-size="22" fill="#F4F5F8">RIFFANTV</text><rect x="202" y="23" width="32" height="22" rx="6" fill="rgba(245,158,11,0.2)"/><text x="218" y="38" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="12" fill="#FCD34D">TV</text><text x="82" y="61" font-family="Plus Jakarta Sans, sans-serif" font-weight="600" font-size="12" fill="#A1A6B8">Leanback Physical Remote</text></svg>`
                )
              }
              className="flex-1 min-h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar SVG</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadLogoPng('logo-box-tv', 'riffantv-smart-tv-badge')}
              className="flex-1 min-h-10 px-3 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PNG</span>
            </button>
          </div>
        </div>

        <div id="logo-box-mono" className="p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Monocromo Puro</span>
            <h3 className="text-base font-bold text-white mt-1">Versión Blanco / Negro Alto Contraste</h3>
          </div>
          <div className="py-6 flex items-center justify-center bg-black/50 rounded-[var(--radius-lg)] border border-white/10">
            <div className="flex items-center gap-3">
              <RiffanBrandLogo size={48} variant="monochrome" withFrame={false} />
              <span className="font-display font-black text-2xl tracking-tight text-white">RIFFANTV</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onDownloadLogoSvg(
                  'riffantv-logo-monochrome',
                  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96" fill="none"><g transform="translate(8 6) scale(0.164)"><path d="M 156 96 H 214 L 184 416 H 126 C 117 416 112 409 113 399 L 143 111 C 144 102 149 96 156 96 Z" fill="#FFFFFF" fill-opacity="0.72"/><path d="M 204 260 L 278 248 L 386 401 C 392 409 387 416 376 416 H 320 C 314 416 310 413 306 407 L 204 260 Z" fill="#FFFFFF" fill-opacity="0.86"/><path d="M 156 96 H 290 C 358 96 396 132 390 189 C 384 246 344 278 272 278 H 197 L 203 220 H 268 C 306 220 326 206 328 186 C 330 165 312 152 276 152 H 138.8 L 143 111 C 144 102 149 96 156 96 Z" fill="#FFFFFF"/></g><text x="96" y="61" font-family="Outfit, Plus Jakarta Sans, sans-serif" font-weight="900" font-size="34" letter-spacing="1.2" fill="#FFFFFF">RIFFANTV</text></svg>`
                )
              }
              className="flex-1 min-h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar SVG</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadLogoPng('logo-box-mono', 'riffantv-logo-monochrome')}
              className="flex-1 min-h-10 px-3 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PNG</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
