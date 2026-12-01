/**
 * Riffan OS v2 Design System Catalog Metadata
 * Used by /design-system showcase to document official tokens, radii, glass boundaries, and world accents.
 */

export const RIFFAN_OFFICIAL_COLORS = [
  { token: '--bg-obsidian', hex: '#08080C', role: 'Canvas principal Obsidian (60%)' },
  { token: '--bg-oled', hex: '#000000', role: 'Variante OLED Black y stage player' },
  { token: '--bg-surface', hex: '#111118', role: 'Superficies / cards base (30%)' },
  { token: '--bg-elevated', hex: '#1A1A24', role: 'Superficies elevadas / hover / inputs' },
  { token: '--brand-primary', hex: '#9146FF', role: 'Electric Violet (10% CTA primario)' },
  { token: '--brand-glow', hex: '#A78BFA', role: 'Ring focus WCAG & highlights' },
  { token: '--accent-cyan', hex: '#38BDF8', role: 'Telemetría 4K / señales / accent' },
  { token: '--semantic-live', hex: '#EF4444', role: 'LIVE stream & error semántico' },
  { token: '--semantic-win', hex: '#10B981', role: 'En juego / online / éxito' },
  { token: '--semantic-warn', hex: '#F59E0B', role: 'Aviso / 4K / calidad' },
] as const;

export const RIFFAN_RADII_SCALE = [
  { token: '--radius-sm', tailwind: 'rounded-[var(--radius-sm)]', px: '6px', use: 'Tags, kbd, badges' },
  { token: '--radius-md', tailwind: 'rounded-[var(--radius-md)]', px: '12px', use: 'Cards, inputs, buttons' },
  { token: '--radius-lg', tailwind: 'rounded-[var(--radius-lg)]', px: '20px', use: 'Modals, panels, rails' },
  { token: '--radius-xl', tailwind: 'rounded-[var(--radius-xl)]', px: '28px', use: 'Hero, sheets, palettes' },
] as const;

export const RIFFAN_GLASS_BOUNDARY_SURFACES = [
  'WorldSwitcher (floating top selector)',
  'PlayerOSD (overlay controls over hardware video)',
  'InviteSheet (social invite / QR modal)',
  'CommandPalette (Cmd+K / global search)',
] as const;

export const RIFFAN_BRAND_PILLARS = [
  {
    code: 'RTV',
    name: 'RiffanTV',
    scope: 'Cine, Series, TV en Directo, Fútbol, Minijuegos y Salas',
    targets: 'Web · PWA · APK Móvil · Google TV · Tizen · webOS',
  },
  {
    code: 'RM',
    name: 'Riffan Music',
    scope: 'Audio Hi-Fi, letras en vivo y radio 24/7 (/musica)',
    targets: 'Ruta dedicada · Manifiesto PWA propio · APK Audio',
  },
  {
    code: 'RTV-TV',
    name: 'RiffanTV Smart TV',
    scope: 'Experiencia 10-Foot con mando D-pad y emparejamiento móvil (/tv)',
    targets: 'Google TV Leanback · Samsung Tizen · LG webOS',
  },
] as const;

export const RIFFAN_TYPOGRAPHY_SPEC = [
  {
    role: 'Display / Titulares',
    family: 'Outfit + Plus Jakarta Sans',
    sample: 'RiffanTV Directo 1080p · 4K',
    detail: 'Tracking compacto (-0.02em) para cabeceras y héroes',
  },
  {
    role: 'Cuerpo & UI',
    family: 'Plus Jakarta Sans + Noto Sans SC',
    sample: 'Cine, directos y salas sincronizadas sin publicidad invasiva.',
    detail: 'Soporte nativo ES · CA · EN · 中文',
  },
  {
    role: 'Telemetría & Código',
    family: 'JetBrains Mono (tabular-nums)',
    sample: 'v5.0.0 · 1080p60 · 14ms · #9146FF',
    detail: 'Marcadores deportivos, versiones, códigos de sala y tiempo',
  },
] as const;

export interface RiffanChangeRecord {
  id: string;
  title: string;
  badge: string;
  summary: string;
  highlights: readonly string[];
  targetTab?: 'posters' | 'logos' | 'tokens' | 'components';
  targetLabel?: string;
}

export const RIFFAN_SYSTEM_CHANGES: readonly RiffanChangeRecord[] = [
  {
    id: 'architecture',
    title: 'Identidad & Constitución de Marca',
    badge: 'RTV + RM',
    summary:
      'Consolidación completa bajo RiffanTV (RTV) y Riffan Music (RM), retirando la marca heredada NAIMCINE de toda interfaz visible, metadatos y copias legales.',
    highlights: [
      'Origen canónico fijado en https://tvriffan.ai.studio/',
      'Documentación normativa completa en BRANDING.md',
      'IDs técnicos de firma APK (com.naimcine.*) preservados para OTA sin pérdida de sesión',
    ],
  },
  {
    id: 'tokens',
    title: 'Arquitectura 60/30/10 Obsidian & Radios',
    badge: '#9146FF',
    summary:
      'Unificación de variables CSS y catálogo visual en torno al negro OLED (#000000), Obsidian (#08080C) y acento Electric Violet (#9146FF / hover #7C3AED).',
    highlights: [
      'Telemetría y señales 4K/TV unificadas a Cyan #38BDF8',
      '4 radios oficiales estrictos: 6px (sm) · 12px (md) · 20px (lg) · 28px (xl)',
      'Desactivación automática de blur glassmorphism durante vídeo activo (60fps reales)',
    ],
    targetTab: 'tokens',
    targetLabel: 'Ver Paleta & Tokens',
  },
  {
    id: 'logos',
    title: 'Isotipo 3-Fold Ribbon R & Wordmarks SVG',
    badge: 'VECTORIAL',
    summary:
      'Sustitución de textos fallback en exportaciones por trazados vectoriales reales de la cinta plegada R en 3 capas con gradientes oficiales.',
    highlights: [
      'Variantes Horizontal, Isotipo Glass, Google TV 10-Foot y Monocromo Blanco/Negro',
      'Loader R perpetuo (78px Hero · 52px Player · 32px Mini) y splash animado',
      'Descarga directa en SVG puro y PNG Ultra-HD 3x',
    ],
    targetTab: 'logos',
    targetLabel: 'Abrir Kit de Logos',
  },
  {
    id: 'posters',
    title: 'Carteles Multiidioma & QR Oficial',
    badge: 'ES · EN · 中文',
    summary:
      'Alineación de los carteles promocionales (4:5, 9:16 y 16:9) con los nuevos colores oficiales, tipografía contrastada y código QR a tvriffan.ai.studio.',
    highlights: [
      'Etiqueta DIRECTO 1080P · 4K en una línea nítida sobre Cyan #38BDF8',
      'Botón principal #9146FF con texto blanco de alto contraste WCAG',
      'Exportación instantánea en PNG alta resolución',
    ],
    targetTab: 'posters',
    targetLabel: 'Ver Carteles',
  },
  {
    id: 'versions',
    title: 'Sincronización Multiplataforma v5.0.0',
    badge: 'CODE 500',
    summary:
      'Alineación simultánea de versión 5.0.0 (código 500) en web, servidor, PWA, Samsung Tizen, LG webOS y paquetes Android.',
    highlights: [
      'Manifiestos actualizados: metadata.json, package.json, config.xml y appinfo.json',
      'Atajo PWA directo a Fútbol en Directo sustituyendo rutas obsoletas',
      'Pie de versión unificado en Home y receptor Smart TV',
    ],
  },
  {
    id: 'tv',
    title: 'Smart TV 10-Foot (/tv) & UI Primitivos',
    badge: 'ES5 · D-PAD',
    summary:
      'Adaptación de la interfaz de televisor (/tv) a alto contraste con foco D-pad blanco + halo violeta y compatibilidad estricta ES5 para Tizen y webOS.',
    highlights: [
      'Botón primario TV en #9146FF con foco de alto contraste para lectura a 3 metros',
      'Firma sonora Eadd9 sutil mediante Web Audio al vincular',
      'Más de 70 iconos SVG animados y primitivos accesibles verificados en navegador',
    ],
    targetTab: 'components',
    targetLabel: 'Explorar UI Kit',
  },
] as const;

