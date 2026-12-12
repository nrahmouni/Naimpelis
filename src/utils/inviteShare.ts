import type { AppLanguage } from '../types';
import { pickLang } from './i18n';

export interface InviteMessageParams {
  lang: AppLanguage;
  roomName: string;
  inviteUrl?: string;
  userName?: string;
  activeMediaTitle?: string;
  activeMediaIsLive?: boolean;
  activeSportsMatch?: unknown;
  activeMovie?: unknown;
  activeChannel?: unknown;
  activeMediaPoster?: string;
}

export function buildLocalizedInviteMessage(params: InviteMessageParams): string {
  const host = (params.userName || '').trim() || 'RiffanTV';
  const room = (params.roomName || '').trim() || 'RiffanTV';
  const media = (params.activeMediaTitle || '').trim();

  if (media) {
    return pickLang(params.lang, {
      es: `${host} te invita a ver «${media}» en directo en ${room} (RiffanTV):`,
      ca: `${host} et convida a veure «${media}» en directe a ${room} (RiffanTV):`,
      en: `${host} invited you to watch "${media}" together in ${room} (RiffanTV):`,
      zh: `${host} 邀请你在 ${room} (RiffanTV) 一起观看《${media}》：`,
      rif: `${host} yeɛreḍ-ik ad txzared «${media}» di ${room} (RiffanTV):`,
    });
  }

  return pickLang(params.lang, {
    es: `${host} te invita a unirte a la sala «${room}» en RiffanTV:`,
    ca: `${host} et convida a unir-te a la sala «${room}» a RiffanTV:`,
    en: `${host} invited you to join "${room}" on RiffanTV:`,
    zh: `${host} 邀请你加入 RiffanTV 放映室「${room}」：`,
    rif: `${host} yeɛreḍ-ik ɣer texxamt «${room}» di RiffanTV:`,
  });
}

export function buildWhatsAppShareUrl(params: InviteMessageParams): string {
  const msg = buildLocalizedInviteMessage(params);
  const combined = params.inviteUrl ? `${msg}\n${params.inviteUrl}` : msg;
  return `https://wa.me/?text=${encodeURIComponent(combined)}`;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof window === 'undefined' || !text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function shareOrCopyInvite(params: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title,
        text: params.text,
        url: params.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'failed';
      }
    }
  }
  const copied = await copyTextSafely(`${params.text}\n${params.url}`);
  return copied ? 'copied' : 'failed';
}
