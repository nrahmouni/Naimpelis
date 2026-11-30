/**
 * Riffan OS v2 Design System Catalog Metadata
 * Used by /design-system showcase to document official tokens, radii, glass boundaries, and world accents.
 */

export const RIFFAN_OFFICIAL_COLORS = [
  { token: '--bg-obsidian', hex: '#08080C', role: 'Canvas principal Obsidian (60%)' },
  { token: '--bg-oled', hex: '#000000', role: 'Variante OLED Black y stage player' },
  { token: '--bg-surface', hex: '#111118', role: 'Superficies / cards base (30%)' },
  { token: '--bg-elevated', hex: '#1A1A24', role: 'Superficies elevadas / hover / inputs' },
  { token: '--brand-primary', hex: '#7C3AED', role: 'Electric Violet (10% CTA primario)' },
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
