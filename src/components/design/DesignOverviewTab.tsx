import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Film,
  Layers,
  Monitor,
  Music,
  Palette,
  ShieldCheck,
  Sparkles,
  Tv,
} from 'lucide-react';
import { RiffanBrandLogo } from '../NaimBrandLogo';
import {
  RIFFAN_BRAND_PILLARS,
  RIFFAN_OFFICIAL_COLORS,
  RIFFAN_RADII_SCALE,
  RIFFAN_SYSTEM_CHANGES,
  RIFFAN_TYPOGRAPHY_SPEC,
} from '../../design-system/catalog';
import { CLIENT_APK_VERSION_CODE, CLIENT_APP_VERSION } from '../../utils/versionSync';
import { triggerHaptic } from '../../utils/haptics';

interface DesignOverviewTabProps {
  onSelectTab: (tab: 'overview' | 'posters' | 'logos' | 'tokens' | 'components') => void;
}

export const DesignOverviewTab: React.FC<DesignOverviewTabProps> = ({ onSelectTab }) => {
  const handleJump = (tab: 'posters' | 'logos' | 'tokens' | 'components') => {
    triggerHaptic('light');
    onSelectTab(tab);
  };

  return (
    <section className="space-y-6 animate-fade-in">
      {/* HERO EXPLICATIVO */}
      <div className="relative overflow-hidden p-6 sm:p-8 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#9146FF]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#38BDF8]/12 blur-3xl"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[#9146FF]/20 border border-[#9146FF]/40 text-[#D8B4FE] text-[11px] font-mono font-bold tracking-wider">
                RIFFANTV v{CLIENT_APP_VERSION} · CODE {CLIENT_APK_VERSION_CODE}
              </span>
              <span className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-[#38BDF8] text-[11px] font-mono font-bold tracking-wider">
                OBSIDIAN 60/30/10
              </span>
            </div>

            <h2 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-white">
              Todo lo aplicado en el Sistema de Marca y Diseño
            </h2>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Este apartado documenta y muestra en vivo cada cambio ejecutado para unificar{' '}
              <strong className="text-white font-semibold">RiffanTV</strong> y{' '}
              <strong className="text-white font-semibold">Riffan Music</strong>: retiro de la marca
              legada <code className="font-mono text-xs text-zinc-300">NAIMCINE</code> en superficies
              públicas, tokens cromáticos Electric Violet <code className="font-mono text-xs text-[#A78BFA]">#9146FF</code>,
              isotipo vectorial 3-Fold Ribbon R, carteles multiidioma, receptor Smart TV ES5 y
              sincronización completa a <code className="font-mono text-xs text-white">v{CLIENT_APP_VERSION}</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleJump('logos')}
              className="min-h-10 px-4 rounded-[var(--radius-md)] bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>Explorar Logos SVG</span>
            </button>
            <button
              type="button"
              onClick={() => handleJump('tokens')}
              className="min-h-10 px-4 rounded-[var(--radius-md)] bg-[var(--bg-elevated)] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Palette className="w-4 h-4 text-[#38BDF8]" />
              <span>Tokens & Temas</span>
            </button>
          </div>
        </div>
      </div>

      {/* ARQUITECTURA DE MARCA (RTV + RM + SMART TV) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {RIFFAN_BRAND_PILLARS.map((pillar) => {
          const Icon =
            pillar.code === 'RM' ? Music : pillar.code === 'RTV-TV' ? Tv : Film;
          const accentClass =
            pillar.code === 'RM'
              ? 'text-[#38BDF8] bg-[#38BDF8]/15 border-[#38BDF8]/30'
              : pillar.code === 'RTV-TV'
              ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
              : 'text-[#D8B4FE] bg-[#9146FF]/20 border-[#9146FF]/35';

          return (
            <div
              key={pillar.code}
              className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-[var(--radius-sm)] border text-[10px] font-mono font-bold tracking-wider ${accentClass}`}
                  >
                    {pillar.code}
                  </span>
                  <Icon className="w-4 h-4 text-zinc-400" />
                </div>
                <h3 className="font-display font-bold text-base text-white">{pillar.name}</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {pillar.scope}
                </p>
              </div>
              <p className="pt-2 border-t border-white/[0.08] font-mono text-[11px] text-zinc-400">
                {pillar.targets}
              </p>
            </div>
          );
        })}
      </div>

      {/* MUESTRA VISUAL EN VIVO: ISOTIPO + PALETA + RADIOS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Identidad Ribbon R en vivo */}
        <div className="lg:col-span-5 p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#A78BFA]">
                Muestra Vectorial
              </span>
              <h3 className="font-display font-bold text-base text-white mt-0.5">
                Isotipo 3-Fold Ribbon R &amp; Lockups
              </h3>
            </div>
            <button
              type="button"
              onClick={() => handleJump('logos')}
              className="text-xs font-semibold text-[#A78BFA] hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Descargar</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-[var(--radius-md)] bg-[#000000] border border-white/10 flex flex-col items-center justify-center gap-2">
              <RiffanBrandLogo size={48} withFrame frameStyle="glass" />
              <span className="font-mono text-[10px] text-zinc-400">Obsidian Glass</span>
            </div>
            <div className="p-3 rounded-[var(--radius-md)] bg-[#000000] border border-white/10 flex flex-col items-center justify-center gap-2">
              <RiffanBrandLogo size={44} withFrame={false} frameStyle="none" />
              <span className="font-mono text-[10px] text-zinc-400">Ribbon Puro</span>
            </div>
            <div className="p-3 rounded-[var(--radius-md)] bg-[#F4F5F8] border border-white/10 flex flex-col items-center justify-center gap-2 text-[#08080C]">
              <RiffanBrandLogo size={42} variant="monochrome" />
              <span className="font-mono text-[10px] text-[#08080C] font-semibold">Monocromo</span>
            </div>
          </div>

          <div className="p-3.5 rounded-[var(--radius-md)] bg-[#000000] border border-white/10 flex items-center justify-between gap-3">
            <RiffanBrandLogo size={36} variant="full" frameStyle="glass" />
            <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-white/[0.06] text-[10px] font-mono text-zinc-300 whitespace-nowrap">
              Riffan Music · RM
            </span>
          </div>
        </div>

        {/* Paleta 60/30/10 + Radios */}
        <div className="lg:col-span-7 p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#38BDF8]">
                Tokens Unificados
              </span>
              <h3 className="font-display font-bold text-base text-white mt-0.5">
                Paleta Obsidian 60/30/10 &amp; Escala de Radios
              </h3>
            </div>
            <button
              type="button"
              onClick={() => handleJump('tokens')}
              className="text-xs font-semibold text-[#A78BFA] hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Ver todos</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {RIFFAN_OFFICIAL_COLORS.slice(0, 5).map(({ token, hex }) => (
              <div
                key={token}
                className="p-2 rounded-[var(--radius-md)] bg-[#08080C] border border-white/10 space-y-1.5"
              >
                <div
                  className="h-8 rounded-[var(--radius-sm)] border border-white/15"
                  style={{ backgroundColor: hex }}
                />
                <p className="font-mono text-[10px] font-bold text-white">{hex}</p>
                <p className="text-[10px] text-zinc-400 truncate">{token.replace('--', '')}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {RIFFAN_RADII_SCALE.map((r) => (
              <div
                key={r.token}
                className="px-3 py-2.5 bg-[var(--bg-elevated)] border border-white/10 flex items-center justify-between gap-2"
                style={{ borderRadius: r.px }}
              >
                <span className="font-mono text-xs font-bold text-white">{r.px}</span>
                <span className="text-[10px] text-zinc-400 truncate">{r.use}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* TIPOGRAFÍA Y EXPERIENCIA SMART TV 10-FOOT */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-white">
              Escala Tipográfica Oficial
            </h3>
            <span className="font-mono text-[10px] text-zinc-400">ES · CA · EN · 中文</span>
          </div>
          <div className="space-y-2.5">
            {RIFFAN_TYPOGRAPHY_SPEC.map((spec) => (
              <div
                key={spec.role}
                className="p-3 rounded-[var(--radius-md)] bg-[#08080C] border border-white/[0.08] space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#A78BFA]">{spec.role}</span>
                  <span className="font-mono text-zinc-400">{spec.family}</span>
                </div>
                <p
                  className={
                    spec.role.includes('Telemetría')
                      ? 'font-mono text-sm text-[#38BDF8] tabular-nums'
                      : spec.role.includes('Display')
                      ? 'font-display font-extrabold text-base text-white tracking-tight'
                      : 'text-sm text-[var(--text-primary)]'
                  }
                >
                  {spec.sample}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">{spec.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-white">
                Superficie Smart TV 10-Foot &amp; Guardarraíl 60fps
              </h3>
              <Monitor className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              La vista de televisor (<code className="font-mono text-white">/tv</code>) unifica el
              encabezado <strong className="text-white">RIFFANTV</strong>, usa scripts ES5 puros para
              Samsung Tizen y LG webOS, y desactiva automáticamente los desenfoques costosos cuando hay
              vídeo reproduciéndose.
            </p>
          </div>

          {/* Mini vista previa 10-foot */}
          <div className="p-4 rounded-[var(--radius-md)] bg-[#000000] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <RiffanBrandLogo size={28} withFrame frameStyle="glass" />
                <div>
                  <span className="font-display font-black text-sm tracking-tight text-white block leading-none">
                    RIFFAN<span className="text-[#9146FF]">TV</span>
                  </span>
                  <span className="text-[9px] font-mono text-zinc-400 tracking-widest">SMART TV</span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-[#38BDF8]/15 text-[#38BDF8] font-mono text-[10px] font-bold">
                v{CLIENT_APP_VERSION}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3.5 py-2 rounded-[var(--radius-md)] bg-[#9146FF] text-white text-xs font-bold ring-2 ring-white shadow-[0_0_18px_rgba(145,70,255,0.5)]">
                Botón Primario (Foco D-Pad)
              </span>
              <span className="px-3 py-2 rounded-[var(--radius-md)] bg-[#111118] border border-white/15 text-xs font-semibold text-zinc-200">
                Blur OFF en vídeo
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08] text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>IDs OTA APK intactos para actualizaciones</span>
            </span>
            <button
              type="button"
              onClick={() => handleJump('components')}
              className="text-xs font-semibold text-[#A78BFA] hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <span>Ver UI Kit</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* DESGLOSE COMPLETO DE TODO LO REALIZADO */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-white">
              Registro Completo de Cambios Implementados
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Cada bloque ejecutado sobre código, manifiestos, gráficos SVG, Smart TV y verificación.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-bold">
            <Layers className="w-3.5 h-3.5" />
            <span>{RIFFAN_SYSTEM_CHANGES.length} bloques completados</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {RIFFAN_SYSTEM_CHANGES.map((item) => (
            <article
              key={item.id}
              className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-white/10 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-[#9146FF]/20 border border-[#9146FF]/35 text-[#D8B4FE] text-[10px] font-mono font-bold">
                    {item.badge}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
                <h4 className="font-display font-bold text-sm sm:text-base text-white">
                  {item.title}
                </h4>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {item.summary}
                </p>
                <ul className="space-y-1.5 pt-1">
                  {item.highlights.map((hl) => (
                    <li
                      key={hl}
                      className="text-[11px] text-zinc-300 flex items-start gap-2 leading-snug"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#38BDF8] shrink-0"
                      />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {item.targetTab && item.targetLabel && (
                <button
                  type="button"
                  onClick={() => handleJump(item.targetTab!)}
                  className="w-full min-h-9 px-3 rounded-[var(--radius-md)] bg-white/[0.06] hover:bg-[#9146FF] border border-white/10 hover:border-transparent text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <span>{item.targetLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
