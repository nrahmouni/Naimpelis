/**
 * @module longPressActions
 * @description Pure classification, label extraction, and viewport positioning helpers
 * for the global MaterialGlass long-press contextual action menu.
 */

export const LONG_PRESS_MENU_EVENT = 'rtv:longpress-menu';

export interface LongPressMenuEventDetail {
  target: HTMLElement;
  clientX: number;
  clientY: number;
}

export type LongPressContextKind =
  | 'media-card'
  | 'live-item'
  | 'player-control'
  | 'nav-or-card';

export interface LongPressClassificationInput {
  isInsideMenu: boolean;
  isFormControl: boolean;
  isCloseControl: boolean;
  isOptedOut: boolean;
  isMediaCard: boolean;
  isLiveItem: boolean;
  isPlayerControl: boolean;
  isInteractiveElement: boolean;
}

export interface LongPressDescriptor {
  kind: LongPressContextKind;
  title: string;
  subtitle: string;
  href: string | null;
  saveButton: HTMLButtonElement | null;
  isSaved: boolean;
  hasQuickSettings: boolean;
  hasSearchTrigger: boolean;
}

export function classifyLongPressContext(
  input: LongPressClassificationInput
): LongPressContextKind | null {
  if (
    input.isInsideMenu ||
    input.isFormControl ||
    input.isCloseControl ||
    input.isOptedOut
  ) {
    return null;
  }
  if (input.isMediaCard) return 'media-card';
  if (input.isLiveItem) return 'live-item';
  if (input.isPlayerControl) return 'player-control';
  if (input.isInteractiveElement) return 'nav-or-card';
  return null;
}

export function cleanLabelText(
  raw: string | null | undefined,
  maxLen = 54
): string {
  if (!raw) return '';
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function computePopoverPosition(
  anchorX: number,
  anchorY: number,
  viewportW: number,
  viewportH: number,
  menuW: number,
  menuH: number,
  margin = 12
): { left: number; top: number } {
  const maxLeft = Math.max(margin, viewportW - menuW - margin);
  const maxTop = Math.max(margin, viewportH - menuH - margin);
  const preferredLeft = anchorX - menuW * 0.5;
  const fitsBelow = anchorY + 14 + menuH + margin <= viewportH;
  const preferredTop = fitsBelow ? anchorY + 14 : anchorY - menuH - 14;

  return {
    left: Math.round(Math.min(Math.max(preferredLeft, margin), maxLeft)),
    top: Math.round(Math.min(Math.max(preferredTop, margin), maxTop)),
  };
}

function getClassificationInput(el: HTMLElement): LongPressClassificationInput {
  const ariaLabel = el.getAttribute('aria-label') || '';
  const isCloseControl =
    el.hasAttribute('data-tv-close') ||
    el.closest('[data-tv-close="true"]') !== null ||
    /cerrar|close|replegar|ocultar/i.test(ariaLabel);

  const isMediaCard = Boolean(
    el.closest('.rtv-poster-tile, .rtv-continue-rail > button, .rtv-search-poster, .cs-movie-tile') ||
      el.matches('a[href^="/pelicula/"], a[href^="/serie/"]')
  );

  const isLiveItem = Boolean(
    el.closest('.rtv-channel-row, .rtv-home-channel-item, .rtv-match-card, .rtv-home-match-item, .rtv-timeline-program')
  );

  const isPlayerControl = Boolean(
    el.closest('.rtv-player-control-dock, .rtv-player-osd-actions, .rtv-center-transport, .rtv-player-stage')
  );

  const isInteractiveElement = Boolean(
    el.matches(
      'button, a[href], [role="tab"], [role="button"], [role="menuitem"], .rtv-home-world-card, .rtv-world-tile, .rtv-track-row, .nc-game-card, .rtv-episode-card'
    )
  );

  return {
    isInsideMenu: el.closest('[data-longpress-menu="true"]') !== null,
    isFormControl: el.matches('input, select, textarea, [contenteditable="true"]'),
    isCloseControl,
    isOptedOut: el.closest('[data-no-longpress-menu="true"]') !== null,
    isMediaCard,
    isLiveItem,
    isPlayerControl,
    isInteractiveElement,
  };
}

export function isLongPressMenuEligible(el: HTMLElement): boolean {
  return classifyLongPressContext(getClassificationInput(el)) !== null;
}

function resolveAnchorHref(el: HTMLElement): string | null {
  const anchor = el.closest<HTMLAnchorElement>('a[href]') || el.querySelector<HTMLAnchorElement>('a[href]');
  const href = anchor?.getAttribute('href');
  if (!href || href === '#' || href.startsWith('javascript:')) return null;
  try {
    return new URL(href, window.location.origin).toString();
  } catch {
    return null;
  }
}

function extractElementTitle(el: HTMLElement, kind: LongPressContextKind): string {
  const scope =
    (kind === 'media-card' ? el.closest<HTMLElement>('.rtv-poster-tile, .rtv-continue-rail > button, .rtv-search-poster') : null) ||
    (kind === 'live-item' ? el.closest<HTMLElement>('.rtv-channel-row, .rtv-home-channel-item, .rtv-match-card, .rtv-home-match-item') : null) ||
    el;

  const imgAlt = scope.querySelector<HTMLImageElement>('img[alt]')?.alt;
  const heading = scope.querySelector<HTMLElement>('h1, h2, h3, h4, strong')?.textContent;
  const aria = el.getAttribute('aria-label') || scope.getAttribute('aria-label');
  const titleAttr = el.getAttribute('title') || scope.getAttribute('title');
  const rawText = scope.textContent;

  const candidates =
    kind === 'media-card'
      ? [imgAlt, heading, aria, titleAttr, rawText]
      : [heading, aria, titleAttr, imgAlt, rawText];

  for (const candidate of candidates) {
    const cleaned = cleanLabelText(candidate, 52);
    if (cleaned.length >= 2) return cleaned;
  }

  switch (kind) {
    case 'media-card':
      return 'Contenido seleccionado';
    case 'live-item':
      return 'Emisión en directo';
    case 'player-control':
      return 'Control de reproducción';
    default:
      return 'Acción rápida';
  }
}

function getKindSubtitle(kind: LongPressContextKind): string {
  switch (kind) {
    case 'media-card':
      return 'Catálogo · Opciones rápidas';
    case 'live-item':
      return 'En directo · Opciones rápidas';
    case 'player-control':
      return 'Reproductor · Opciones rápidas';
    default:
      return 'Acceso rápido';
  }
}

export function findGlobalSearchTrigger(): HTMLButtonElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLButtonElement>(
    'header button[aria-label*="Buscar" i], header button[aria-label*="Search" i], .rtv-premium-header button[aria-label*="Buscar" i]'
  );
}

export function findQuickSettingsTrigger(): HTMLButtonElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLButtonElement>(
    '.rtv-player-control-dock [data-pro-settings-trigger="true"]'
  );
}

export function inspectLongPressTarget(el: HTMLElement): LongPressDescriptor | null {
  const kind = classifyLongPressContext(getClassificationInput(el));
  if (!kind) return null;

  const tileRoot = el.closest<HTMLElement>('.rtv-poster-tile');
  const saveButton =
    tileRoot?.querySelector<HTMLButtonElement>('.rtv-poster-save') ||
    (el.matches('.rtv-poster-save') ? (el as HTMLButtonElement) : null);

  const saveAria = saveButton?.getAttribute('aria-label') || '';
  const isSaved = Boolean(
    saveButton &&
      (saveButton.getAttribute('aria-pressed') === 'true' ||
        /quitar|guardad|saved|remove/i.test(saveAria))
  );

  return {
    kind,
    title: extractElementTitle(el, kind),
    subtitle: getKindSubtitle(kind),
    href: resolveAnchorHref(el),
    saveButton,
    isSaved,
    hasQuickSettings: findQuickSettingsTrigger() !== null,
    hasSearchTrigger: findGlobalSearchTrigger() !== null,
  };
}
