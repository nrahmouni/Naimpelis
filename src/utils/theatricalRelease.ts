/**
 * @module theatricalRelease
 * @description Detects movies that are unreleased or newly released in theaters (within 21 days)
 * without a known HD stream, so posters show the release date badge ("En cines · 15/12/2026")
 * and tapping them shows the theatrical notice instead of triggering wasted stream extraction.
 */
import type { AppLanguage, CatalogMovie } from '../types';
import { pickLang } from './i18n';

export interface TheatricalReleaseState {
  isTheatricalOnly: boolean;
  isUpcoming: boolean;
  releaseDateIso: string;
  formattedDate: string;
  shortDate: string;
  badgeText: string;
  noticeText: string;
}

const THEATRICAL_WINDOW_DAYS = 21;

function formatIsoDateEs(iso: string): { full: string; short: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const [, yyyy, mm, dd] = m;
  return { full: `${dd}/${mm}/${yyyy}`, short: `${dd}/${mm}` };
}

export function getTheatricalReleaseState(
  item: Pick<
    CatalogMovie,
    'mediaType' | 'releaseDate' | 'movidyUrl' | 'gnulaUrl' | 'vestUrl' | 'directPlaybackUrl'
  > | null | undefined,
  lang: AppLanguage = 'es',
  opts?: { availableLanguages?: string[] | null; now?: Date }
): TheatricalReleaseState | null {
  if (!item || item.mediaType === 'tv') return null;

  // If the movie already has a confirmed direct/scraped stream or probed audio languages, it is playable!
  if (item.directPlaybackUrl || item.movidyUrl || item.gnulaUrl || item.vestUrl) {
    return null;
  }
  if (Array.isArray(opts?.availableLanguages) && opts.availableLanguages.length > 0) {
    return null;
  }

  const rawIso = String(item.releaseDate || '').trim();
  const formatted = formatIsoDateEs(rawIso);
  if (!formatted) return null;

  const releaseTs = Date.parse(`${rawIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(releaseTs)) return null;

  const nowDate = opts?.now || new Date();
  const todayUtcTs = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  const ageDays = Math.floor((todayUtcTs - releaseTs) / (24 * 60 * 60 * 1000));

  if (ageDays > THEATRICAL_WINDOW_DAYS) {
    return null;
  }

  const isUpcoming = ageDays < 0;
  const badgeText = isUpcoming
    ? pickLang(lang, {
        es: `Estreno · ${formatted.full}`,
        ca: `Estrena · ${formatted.full}`,
        en: `Release · ${formatted.full}`,
        zh: `即将上映 · ${formatted.full}`,
        rif: `Adfeg · ${formatted.full}`,
      })
    : pickLang(lang, {
        es: `En cines · ${formatted.full}`,
        ca: `Als cinemes · ${formatted.full}`,
        en: `In theaters · ${formatted.full}`,
        zh: `院线热映 · ${formatted.full}`,
        rif: `Di ssinima · ${formatted.full}`,
      });

  const noticeText = isUpcoming
    ? pickLang(lang, {
        es: `Estreno en cines el ${formatted.full}. Aún no tiene enlace HD disponible.`,
        ca: `Estrena als cinemes el ${formatted.full}. Encara no té enllaç HD disponible.`,
        en: `Releasing in theaters on ${formatted.full}. No HD stream available yet.`,
        zh: `将于 ${formatted.full} 院线上映，暂未提供高清播放源。`,
        rif: `Ad teffeɣ di ssinima ass n ${formatted.full}. War tella ɛad tɣuni HD.`,
      })
    : pickLang(lang, {
        es: `Esta película acaba de estrenarse en cines (${formatted.full}) y aún no tiene enlace HD disponible.`,
        ca: `Aquesta pel·lícula acaba d’estrenar-se als cinemes (${formatted.full}) i encara no té enllaç HD disponible.`,
        en: `This movie just premiered in theaters (${formatted.full}) and does not have an HD stream available yet.`,
        zh: `本片刚于 ${formatted.full} 院线上映，暂未提供高清播放源。`,
        rif: `Lfilm-a yeffeɣ-d ɛad di ssinima (${formatted.full}) u war tella ɛad tɣuni HD.`,
      });

  return {
    isTheatricalOnly: true,
    isUpcoming,
    releaseDateIso: rawIso.slice(0, 10),
    formattedDate: formatted.full,
    shortDate: formatted.short,
    badgeText,
    noticeText,
  };
}
