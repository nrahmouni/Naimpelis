import type { AppLanguage } from '../types';
import { pickLang } from './i18n';
import { copyTextSafely } from './inviteShare';

export const APP_SHARE_TOAST_EVENT = 'riffan:share-toast';

export function showAppShareToast(message: string): void {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(new CustomEvent(APP_SHARE_TOAST_EVENT, { detail: { message } }));
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  return copyTextSafely(text);
}

export interface DedicatedLinkTarget {
  kind: string;
  tmdbId?: number;
  title?: string;
  slug?: string;
  id?: string;
  channelId?: string;
  gameId?: string;
  world?: string;
  trackParam?: string;
  [key: string]: unknown;
}

export interface ShareDedicatedLinkOptions {
  target: DedicatedLinkTarget;
  roomId?: string;
  title?: string;
  lang?: AppLanguage;
  url?: string;
}

export function buildDedicatedShareUrl(options: ShareDedicatedLinkOptions): string {
  if (options.url) return options.url;
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.origin);
  const t = options.target;
  if (options.roomId) url.searchParams.set('room', options.roomId);
  url.searchParams.set('open', t.kind);
  if (t.tmdbId) url.searchParams.set('tmdb', String(t.tmdbId));
  if (t.slug) url.searchParams.set('slug', String(t.slug));
  if (t.id) url.searchParams.set('id', String(t.id));
  if (t.channelId) url.searchParams.set('channel', String(t.channelId));
  if (t.gameId) url.searchParams.set('game', String(t.gameId));
  if (t.world) url.searchParams.set('world', String(t.world));
  if (t.trackParam) url.searchParams.set('track', String(t.trackParam));
  return url.toString();
}

export async function shareDedicatedLink(
  options: ShareDedicatedLinkOptions
): Promise<'shared' | 'copied' | 'failed'> {
  const shareUrl = buildDedicatedShareUrl(options);
  const title = options.title || options.target.title || 'RiffanTV';
  const lang = options.lang || 'es';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url: shareUrl });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }

  const copied = await copyTextSafely(shareUrl);
  if (copied) {
    showAppShareToast(
      pickLang(lang, {
        es: 'Enlace copiado al portapapeles',
        ca: 'Enllaç copiat al porta-retalls',
        en: 'Link copied to clipboard',
        zh: '链接已复制到剪贴板',
        rif: 'Yenkopya llyan',
      })
    );
    return 'copied';
  }
  return 'failed';
}
