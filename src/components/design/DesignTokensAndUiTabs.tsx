import React, { useState } from 'react';
import { Check, Palette, Play, Search, Share2, Trophy, Tv, Zap } from 'lucide-react';
import { useThemeStore } from '../../store/useThemeStore';
import type { AppTheme } from '../../types';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Chip,
  CommandPalette,
  Divider,
  EmptyState,
  Input,
  LiveBadge,
  MediaCard,
  Modal,
  PrimaryButton,
  ProgressBar,
  Radio,
  Rail,
  SecondaryButton,
  Segmented,
  Select,
  Switch,
  Tabs,
  Tag,
  toast,
} from '../ui/DesignSystem';
import {
  RIFFAN_GLASS_BOUNDARY_SURFACES,
  RIFFAN_OFFICIAL_COLORS,
  RIFFAN_RADII_SCALE,
} from '../../design-system/catalog';
import { triggerHaptic } from '../../utils/haptics';
import { FlagBadgeSvg, type FlagCode } from '../ui/LanguageBadge';
import * as RiffanIcons from '../ui/RiffanIcons';
import { WORLD_SPECS, WorldEmblemTile, type WorldPortalKind } from '../home/WorldPortalTransition';

const THEME_OPTIONS: Array<{ id: AppTheme; label: string; desc: string }> = [
  { id: 'obsidian', label: 'Obsidian (Oficial)', desc: '#08080C · Electric Violet + Cyan' },
  { id: 'oled', label: 'Obsidian OLED', desc: '#000000 · Variante Negro Puro' },
  { id: 'daylight', label: 'Daylight (Oficial)', desc: '#F7F6F2 · Modo diurno WCAG AA' },
  { id: 'high-contrast', label: 'Alto Contraste (a11y)', desc: '#000000 · Texto ≥7:1 AAA' },
];

export const DesignTokensTab: React.FC = () => {
  const theme = useThemeStore((s) => s.theme);
  const density = useThemeStore((s) => s.density);
  const liteMode = useThemeStore((s) => s.liteMode);
  const reducedMotion = useThemeStore((s) => s.reducedMotion);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setDensity = useThemeStore((s) => s.setDensity);
  const setLiteMode = useThemeStore((s) => s.setLiteMode);
  const setReducedMotion = useThemeStore((s) => s.setReducedMotion);

  return (
    <section className="space-y-6 animate-fade-in">
      <div className="p-5 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <Palette className="w-4 h-4 text-[var(--brand-glow)]" />
          <span>Temas Oficiales & Rendimiento</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              className={`p-3.5 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                theme === opt.id
                  ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/15'
                  : 'border-[var(--border-subtle)] bg-white/[0.03] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                <span>{opt.label}</span>
                {theme === opt.id && <Check className="w-4 h-4 text-[var(--brand-glow)]" />}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SecondaryButton
            onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
            active={density === 'compact'}
          >
            <span>Densidad: {density === 'compact' ? 'Compacta' : 'Cómoda'}</span>
          </SecondaryButton>
          <SecondaryButton onClick={() => setLiteMode(!liteMode, true)} active={liteMode}>
            <Zap className="w-4 h-4 text-[var(--semantic-warn)]" />
            <span>Modo Lite GPU: {liteMode ? 'ON' : 'OFF'}</span>
          </SecondaryButton>
          <SecondaryButton onClick={() => setReducedMotion(!reducedMotion)} active={reducedMotion}>
            <span>Movimiento reducido: {reducedMotion ? 'ON' : 'OFF'}</span>
          </SecondaryButton>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Paleta Oficial Obsidian Cinematic
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {RIFFAN_OFFICIAL_COLORS.map(({ token, hex, role }) => (
            <div
              key={token}
              className="p-3 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2"
            >
              <div className="h-14 rounded-[var(--radius-md)] border border-white/15" style={{ backgroundColor: hex }} />
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)] truncate">{token}</p>
                <p className="font-mono text-[11px] text-[var(--brand-glow)]">{hex}</p>
                <p className="text-[10px] text-[var(--text-secondary)] line-clamp-2">{role}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            4 Radios Oficiales (Riffan OS v2)
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {RIFFAN_RADII_SCALE.map((r) => (
              <div
                key={r.token}
                className="p-3 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                style={{ borderRadius: r.px }}
              >
                <div>
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">{r.px}</div>
                  <div className="text-[10px] text-[var(--text-secondary)]">{r.use}</div>
                </div>
                <span className="font-mono text-[10px] text-[var(--accent-cyan)]">{r.token.replace('--radius-', '')}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Superficies Glassmorphism Permitidas (Máx. 4)
          </h3>
          <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
            {RIFFAN_GLASS_BOUNDARY_SURFACES.map((surface) => (
              <li
                key={surface}
                className="px-3 py-2 rounded-[var(--radius-md)] glass-panel text-[var(--text-primary)] font-medium"
              >
                {surface}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

interface DesignComponentsTabProps {
  emblemAnimMode: 'always' | 'hover';
  onChangeEmblemAnimMode: (mode: 'always' | 'hover') => void;
  iconAnimMode: 'always' | 'hover';
  onChangeIconAnimMode: (mode: 'always' | 'hover') => void;
  onTriggerPortalPreview: (kind: WorldPortalKind, e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const DesignComponentsTab: React.FC<DesignComponentsTabProps> = ({
  emblemAnimMode,
  onChangeEmblemAnimMode,
  iconAnimMode,
  onChangeIconAnimMode,
  onTriggerPortalPreview,
}) => {
  const [segValue, setSegValue] = useState<'cine' | 'directo' | 'futbol'>('cine');
  const [tabValue, setTabValue] = useState<'all' | 'live' | '4k'>('all');
  const [switchVal, setSwitchVal] = useState(true);
  const [checkVal, setCheckVal] = useState(true);
  const [radioVal, setRadioVal] = useState<'es' | 'vose'>('es');
  const [selectVal, setSelectVal] = useState('auto');
  const [modalOpen, setModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <section className="space-y-6 animate-fade-in">
      <div className="p-5 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Primitivos Riffan OS v2 (Botones, Badges, Inputs y Estados)
          </h3>
          <LiveBadge viewers={14820} telemetry="60fps" />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton size="md" onClick={() => toast.success('Reproduciendo en Obsidian 4K')}>
            <Play className="w-4 h-4 fill-current" />
            <span>Reproducir en HD</span>
          </PrimaryButton>
          <SecondaryButton onClick={() => setModalOpen(true)}>
            <Share2 className="w-4 h-4" />
            <span>Abrir Modal</span>
          </SecondaryButton>
          <Button variant="glass" onClick={() => setPaletteOpen(true)}>
            <Search className="w-4 h-4" />
            <span>Command Palette (Cmd+K)</span>
          </Button>
          <Button variant="danger" size="sm" onClick={() => toast.warn('Aviso de señal alternativa')}>
            <Trophy className="w-3.5 h-3.5" />
            <span>Alerta Directo</span>
          </Button>
          <Button variant="ghost" size="sm">
            <Tv className="w-3.5 h-3.5" />
            <span>Google TV Mando</span>
          </Button>
        </div>

        <Divider label="Chips, Tags, Badges y Avatar" />

        <div className="flex flex-wrap items-center gap-2.5">
          <Chip active>Estrenos 4K</Chip>
          <Chip>Cine Español</Chip>
          <Tag tone="brand">Obsidian Violet</Tag>
          <Tag tone="cyan">Ultra HD</Tag>
          <Tag tone="live">Directo</Tag>
          <Badge tone="win">Online</Badge>
          <Badge tone="warn">HDR10+</Badge>
          <Avatar name="Naim" size="sm" online />
          <Avatar name="Riffan" size="md" color="#9146FF" online={false} />
        </div>

        <Divider label="Controles y Formularios" />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <Input
              icon={<Search className="w-4 h-4" />}
              placeholder="Buscar películas, canales o salas..."
              label="Búsqueda Global"
            />
            <Select
              label="Calidad de vídeo"
              value={selectVal}
              onChange={(e) => setSelectVal(e.target.value)}
              options={[
                { value: 'auto', label: 'Automática (Direct-Play First)' },
                { value: '4k', label: '4K Ultra HD 60fps' },
                { value: '1080p', label: 'Full HD 1080p' },
              ]}
            />
            <ProgressBar value={68} tone="brand" label="Progreso de reproducción" />
          </div>
          <div className="space-y-3">
            <Segmented
              value={segValue}
              onChange={(v) => setSegValue(v as 'cine' | 'directo' | 'futbol')}
              options={[
                { id: 'cine', label: 'Cine & Series' },
                { id: 'directo', label: 'Directo', badge: 278 },
                { id: 'futbol', label: 'Fútbol' },
              ]}
            />
            <Tabs
              value={tabValue}
              onChange={(v) => setTabValue(v as 'all' | 'live' | '4k')}
              items={[
                { id: 'all', label: 'Todos' },
                { id: 'live', label: 'En vivo', badge: 12 },
                { id: '4k', label: 'Ultra HD' },
              ]}
            />
            <Switch
              checked={switchVal}
              onChange={setSwitchVal}
              label="Precarga predictiva TV"
              description="Negocia manifiesto HLS en foco"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox checked={checkVal} onChange={setCheckVal} label="Subtítulos automáticos" />
              <Radio
                name="demo-audio"
                value={radioVal}
                onChange={(v) => setRadioVal(v as 'es' | 'vose')}
                options={[
                  { value: 'es', label: 'Castellano' },
                  { value: 'vose', label: 'VOSE' },
                ]}
              />
            </div>
          </div>
        </div>

        <Divider label="MediaCard & Rail Horizontal 60fps" />

        <Rail title="Carril de Muestra Obsidian" subtitle="Navegable con flechas izquierda/derecha">
          {(['2/3', '16/9', '1/1'] as const).map((aspect, i) => (
            <div key={aspect} className={aspect === '2/3' ? 'w-36 shrink-0' : aspect === '16/9' ? 'w-60 shrink-0' : 'w-40 shrink-0'}>
              <MediaCard
                aspect={aspect}
                title={`Título Muestra ${i + 1}`}
                subtitle={`Aspect ${aspect} · 4K HDR`}
                badge={i === 1 ? <LiveBadge compact /> : <Tag tone="brand">TOP</Tag>}
                progressPercent={i === 0 ? 55 : undefined}
              />
            </div>
          ))}
        </Rail>

        <EmptyState
          icon={<RiffanIcons.RiffanSearchIcon size={26} />}
          title="Estado Vacío Unificado"
          description="Sin contenido en este filtro todavía. Cambia de categoría o explora todo el catálogo."
          actionLabel="Explorar Cine"
          onAction={() => toast.info('Volviendo al catálogo Cine')}
        />
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Modal Riffan OS v2"
        subtitle="Diálogo accesible con trampa de foco y tecla Escape"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cerrar</Button>
            <Button onClick={() => setModalOpen(false)}>Confirmar</Button>
          </>
        }
      >
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Todos los modales y bottom sheets comparten foco accesible, bloqueo de scroll y soporte nativo de botón Atrás.
        </p>
      </Modal>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={[
          { id: 'home', label: 'Ir a Inicio (Home v2)', group: 'Navegación', shortcut: 'G H', onSelect: () => toast.info('Home') },
          { id: 'cine', label: 'Abrir Mundo Cine & Series', group: 'Mundos', shortcut: 'G C', onSelect: () => toast.info('Cine') },
          { id: 'tv', label: 'Modo 10-Foot TV', group: 'Superficies', shortcut: 'G T', onSelect: () => toast.info('TV Mode') },
        ]}
      />

      <div className="p-5 sm:p-6 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm sm:text-base font-display font-bold text-white">
              Emblemas SVG de Secciones &amp; Transiciones de Entrada
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Monolitos vectoriales con bisel vítreo, halo OLED y barrido óptico. Pulsa cualquier tarjeta para probar su transición real.
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeEmblemAnimMode('always');
              }}
              className={`min-h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                emblemAnimMode === 'always'
                  ? 'bg-[#9146FF] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Siempre vivos
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeEmblemAnimMode('hover');
              }}
              className={`min-h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                emblemAnimMode === 'hover'
                  ? 'rtv-cta-primary'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Al pasar cursor
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {(['cine', 'sala', 'juegos', 'futbol', 'champions', 'tv', 'clipbox', 'rbtv', 'belix', 'hktw', 'china', 'atresplayer', 'movistardazn', 'music', 'server', 'mas'] as WorldPortalKind[]).map((kind) => {
            const spec = WORLD_SPECS[kind];
            return (
              <div
                key={kind}
                className="group relative rounded-[var(--radius-lg)] bg-[#0A0C14] border border-white/[0.09] hover:border-white/25 overflow-hidden flex flex-col justify-between transition-all duration-200"
              >
                <div className="relative pt-7 pb-5 px-4 flex flex-col items-center justify-center overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-75 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
                    style={{
                      background: `radial-gradient(circle at 50% 54%, rgba(${spec.glowRgb},0.22) 0%, rgba(10,12,20,0) 72%)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px pointer-events-none opacity-45 group-hover:opacity-90 transition-opacity"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${spec.accent}70, transparent)`,
                    }}
                  />

                  <WorldEmblemTile
                    kind={kind}
                    animate={emblemAnimMode}
                    className="relative z-10 w-24 h-24 transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </div>

                <div className="px-4 pb-4 space-y-3">
                  <div className="text-center space-y-1">
                    <p className="font-display text-sm font-bold text-white tracking-tight">
                      {spec.title.es}
                    </p>
                    <p className="text-[11px] text-zinc-400 leading-snug min-h-[2rem] flex items-center justify-center">
                      {spec.subtitle.es}
                    </p>
                    <div className="pt-1 flex items-center justify-center gap-2 text-[10px] font-mono text-zinc-400 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: spec.accent }} />
                        {spec.accent}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: spec.secondary }} />
                        {spec.secondary}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => onTriggerPortalPreview(kind, e)}
                    className="w-full min-h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-[#9146FF] border border-white/[0.08] hover:border-transparent text-[11px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Probar transición</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="p-5 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white">Banderas SVG de Idiomas y Regiones</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Vectores nítidos con proporciones oficiales para selector de idioma, ligas y audios.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(
            [
              { code: 'es', label: 'España (ES)' },
              { code: 'rif', label: 'Rif (TMZ)' },
              { code: 'ca', label: 'Catalunya (CAT)' },
              { code: 'en', label: 'English (EN)' },
              { code: 'zh', label: 'China (中文)' },
            ] as Array<{ code: FlagCode; label: string }>
          ).map(({ code, label }) => (
            <div key={code} className="p-3.5 rounded-[var(--radius-lg)] bg-[var(--bg-elevated)] border border-white/10 flex items-center gap-3">
              <FlagBadgeSvg code={code} className="w-9 h-6 shrink-0 shadow-sm" />
              <span className="text-xs font-bold text-zinc-200 truncate">{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="p-5 rounded-[var(--radius-xl)] bg-[var(--bg-surface)] border border-white/10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-white">Kit Completo de Iconos y Animaciones SVG RiffanTV</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Cambia entre modo bucle continuo o reproducción al pasar el cursor para probar cada micro-animación.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeIconAnimMode('always');
              }}
              className={`min-h-9 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                iconAnimMode === 'always'
                  ? 'bg-[#9146FF] text-white'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              Siempre animando
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onChangeIconAnimMode('hover');
              }}
              className={`min-h-9 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                iconAnimMode === 'hover'
                  ? 'bg-[#9146FF] text-white'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              En hover
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
          {[
            { label: 'Loader R', el: <RiffanIcons.RiffanLoaderR size={26} animate="always" /> },
            { label: 'Spinner', el: <RiffanIcons.RiffanSpinner size={24} animate={iconAnimMode} /> },
            { label: 'Dots', el: <RiffanIcons.RiffanDotsLoader size={26} animate={iconAnimMode} /> },
            { label: 'Progress', el: <RiffanIcons.RiffanProgressBar width={42} height={14} animate="always" /> },
            { label: 'Buffering', el: <RiffanIcons.RiffanVideoLoading size={24} animate={iconAnimMode} /> },
            { label: 'Play', el: <RiffanIcons.RiffanPlayIcon size={22} animate={iconAnimMode} /> },
            { label: 'Pause', el: <RiffanIcons.RiffanPauseIcon size={22} animate={iconAnimMode} /> },
            { label: 'Next Ep', el: <RiffanIcons.RiffanNextEpisodeIcon size={22} animate={iconAnimMode} /> },
            { label: 'Fullscreen', el: <RiffanIcons.RiffanFullscreenIcon size={22} animate={iconAnimMode} /> },
            { label: 'Exit FS', el: <RiffanIcons.RiffanExitFullscreenIcon size={22} animate={iconAnimMode} /> },
            { label: 'Volume', el: <RiffanIcons.RiffanVolumeIcon size={22} animate={iconAnimMode} /> },
            { label: 'Subtitles', el: <RiffanIcons.RiffanSubtitlesIcon size={22} animate={iconAnimMode} /> },
            { label: 'Ext Link', el: <RiffanIcons.RiffanExternalLinkIcon size={22} animate={iconAnimMode} /> },
            { label: 'Retry', el: <RiffanIcons.RiffanRetryIcon size={22} animate={iconAnimMode} /> },
            { label: 'Cast TV', el: <RiffanIcons.RiffanCastIcon size={22} animate={iconAnimMode} /> },
            { label: 'Voice', el: <RiffanIcons.RiffanVoiceCallIcon size={22} animate={iconAnimMode} /> },
            { label: 'Chat', el: <RiffanIcons.RiffanChatIcon size={22} animate={iconAnimMode} /> },
            { label: 'Sliders', el: <RiffanIcons.RiffanSlidersIcon size={22} animate={iconAnimMode} /> },
            { label: 'Ch Down', el: <RiffanIcons.RiffanChevronDownIcon size={22} animate={iconAnimMode} /> },
            { label: 'Ch Up', el: <RiffanIcons.RiffanChevronUpIcon size={22} animate={iconAnimMode} /> },
            { label: 'Ch Left', el: <RiffanIcons.RiffanChevronLeftIcon size={22} animate={iconAnimMode} /> },
            { label: 'Ch Right', el: <RiffanIcons.RiffanChevronRightIcon size={22} animate={iconAnimMode} /> },
            { label: 'Back', el: <RiffanIcons.RiffanBackIcon size={22} animate={iconAnimMode} /> },
            { label: 'Movies', el: <RiffanIcons.RiffanMoviesIcon size={22} animate={iconAnimMode} /> },
            { label: 'Series', el: <RiffanIcons.RiffanSeriesIcon size={22} animate={iconAnimMode} /> },
            { label: 'Surprise', el: <RiffanIcons.RiffanSurpriseIcon size={22} animate={iconAnimMode} /> },
            { label: 'Star', el: <RiffanIcons.RiffanStarIcon size={22} animate={iconAnimMode} /> },
            { label: 'Add', el: <RiffanIcons.RiffanAddIcon size={22} animate={iconAnimMode} /> },
            { label: 'Schedule', el: <RiffanIcons.RiffanScheduleIcon size={22} animate={iconAnimMode} /> },
            { label: 'Channels', el: <RiffanIcons.RiffanChannelsIcon size={22} animate={iconAnimMode} /> },
            { label: 'Clock', el: <RiffanIcons.RiffanClockIcon size={22} animate={iconAnimMode} /> },
            { label: 'Live', el: <RiffanIcons.RiffanLiveIcon size={22} animate={iconAnimMode} /> },
            { label: 'Users', el: <RiffanIcons.RiffanUsersIcon size={22} animate={iconAnimMode} /> },
            { label: 'Lang', el: <RiffanIcons.RiffanLanguageIcon size={22} animate={iconAnimMode} /> },
            { label: 'Mobile', el: <RiffanIcons.RiffanMobileIcon size={22} animate={iconAnimMode} /> },
            { label: 'Monitor', el: <RiffanIcons.RiffanMonitorIcon size={22} animate={iconAnimMode} /> },
            { label: 'TV Remote', el: <RiffanIcons.RiffanTvRemoteIcon size={22} animate={iconAnimMode} /> },
            { label: 'Room Key', el: <RiffanIcons.RiffanRoomKeyIcon size={22} animate={iconAnimMode} /> },
            { label: 'Shuffle', el: <RiffanIcons.RiffanShuffleIcon size={22} animate={iconAnimMode} /> },
            { label: 'Share', el: <RiffanIcons.RiffanShareIcon size={22} animate={iconAnimMode} /> },
            { label: 'Logout', el: <RiffanIcons.RiffanLogoutIcon size={22} animate={iconAnimMode} /> },
            { label: 'Sync', el: <RiffanIcons.RiffanSyncIcon size={22} animate={iconAnimMode} /> },
            { label: 'Warning', el: <RiffanIcons.RiffanWarningIcon size={22} animate={iconAnimMode} /> },
            { label: 'Info', el: <RiffanIcons.RiffanInfoIcon size={22} animate={iconAnimMode} /> },
            { label: 'Error', el: <RiffanIcons.RiffanErrorIcon size={22} animate={iconAnimMode} /> },
            { label: 'Unavail', el: <RiffanIcons.RiffanUnavailableIcon size={22} animate={iconAnimMode} /> },
            { label: 'Wi-Fi', el: <RiffanIcons.RiffanWifiIcon size={22} animate={iconAnimMode} /> },
            { label: 'Search', el: <RiffanIcons.RiffanSearchIcon size={22} animate={iconAnimMode} /> },
            { label: 'Menu', el: <RiffanIcons.RiffanMenuIcon size={22} animate={iconAnimMode} /> },
            { label: 'Close', el: <RiffanIcons.RiffanCloseIcon size={22} animate={iconAnimMode} /> },
            { label: 'Home', el: <RiffanIcons.RiffanHomeIcon size={22} animate={iconAnimMode} /> },
            { label: 'User', el: <RiffanIcons.RiffanUserIcon size={22} animate={iconAnimMode} /> },
            { label: 'Mail', el: <RiffanIcons.RiffanMailIcon size={22} animate={iconAnimMode} /> },
            { label: 'Cart', el: <RiffanIcons.RiffanCartIcon size={22} animate={iconAnimMode} /> },
            { label: 'Lock', el: <RiffanIcons.RiffanLockIcon size={22} animate={iconAnimMode} /> },
            { label: 'Check', el: <RiffanIcons.RiffanCheckCircleIcon size={22} animate={iconAnimMode} /> },
            { label: 'Heart', el: <RiffanIcons.RiffanHeartIcon size={22} active animate={iconAnimMode} /> },
            { label: 'Bell', el: <RiffanIcons.RiffanBellIcon size={22} animate={iconAnimMode} /> },
            { label: 'Settings', el: <RiffanIcons.RiffanSettingsGearIcon size={22} animate={iconAnimMode} /> },
            { label: 'Arrow', el: <RiffanIcons.RiffanArrowRightIcon size={22} animate={iconAnimMode} /> },
            { label: 'Download', el: <RiffanIcons.RiffanDownloadIcon size={22} animate={iconAnimMode} /> },
            { label: 'Football', el: <RiffanIcons.RiffanFootballIcon size={22} animate={iconAnimMode} /> },
            { label: 'Trophy', el: <RiffanIcons.RiffanTrophyIcon size={22} animate={iconAnimMode} /> },
            { label: 'Games', el: <RiffanIcons.RiffanGamesIcon size={22} animate={iconAnimMode} /> },
            { label: 'Billiards', el: <RiffanIcons.RiffanBilliardsIcon size={22} animate={iconAnimMode} /> },
            { label: 'Dice', el: <RiffanIcons.RiffanDiceIcon size={22} animate={iconAnimMode} /> },
            { label: 'Cards', el: <RiffanIcons.RiffanCardsIcon size={22} animate={iconAnimMode} /> },
            { label: 'Continue', el: <RiffanIcons.RiffanContinueWatchingIcon size={22} animate={iconAnimMode} /> },
            { label: 'Bookmark', el: <RiffanIcons.RiffanBookmarkIcon size={22} animate={iconAnimMode} /> },
            { label: 'YouTube', el: <RiffanIcons.RiffanYouTubeIcon size={22} animate={iconAnimMode} /> },
            { label: 'Devices', el: <RiffanIcons.RiffanDevicesIcon size={22} animate={iconAnimMode} /> },
            { label: 'Voice Mic', el: <RiffanIcons.RiffanVoiceMicIcon size={22} animate={iconAnimMode} /> },
          ].map((item) => (
            <div
              key={item.label}
              className="group p-2.5 rounded-[var(--radius-lg)] bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <div className="h-7 flex items-center justify-center">{item.el}</div>
              <span className="text-[10px] font-medium text-zinc-300 truncate w-full">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
