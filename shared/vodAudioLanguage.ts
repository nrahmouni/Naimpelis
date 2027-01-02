export type VodAudioLanguage = 'ES' | 'LAT' | 'VOSE' | 'EN';

function normalize(value: string | null | undefined): string {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

/** Identify the audio using the track's own metadata, independently of the UI language. */
export function detectVodAudioLanguage(
  code?: string | null,
  label?: string | null
): VodAudioLanguage | undefined {
  const raw = normalize(code).replace(/_/g, '-');
  const text = normalize(label).replace(/_/g, '-');
  if (
    /^(?:vose|sub|subs|sub-es|es-sub)$/.test(raw) ||
    /\b(?:vose|subtitulad[oa]s?|subtitles?|subs?|sub-es|es-sub|sub\s+espanol)\b/.test(text)
  ) return 'VOSE';
  const latinLocale = /\bes-(?:419|la|mx|ar|bo|cl|co|cr|cu|do|ec|gt|hn|ni|pa|pe|pr|py|sv|uy|ve)\b/;
  if (
    /^(?:lat|la|mx|latam|spa-lat)$/.test(raw) ||
    latinLocale.test(raw) || latinLocale.test(text) ||
    /\b(?:lat|latam|latino(?:american[oa]|america)?|latin (?:american|spanish)|mexic[oa](?:n[oa])?|mx)\b/.test(text) ||
    text.includes('🇲🇽') || raw === '🇲🇽'
  ) return 'LAT';
  if (/^(?:es|esp|spa|es-es|castellano|espanol)$/.test(raw) ||
      /\b(?:castellano|espana|espanol|es-es)\b/.test(text) || text.includes('🇪🇸') || raw === '🇪🇸') return 'ES';
  if (/^(?:en(?:-[a-z]{2})?|eng|vo|english)$/.test(raw) ||
      /\b(?:english|ingles|original|vo)\b/.test(text)) return 'EN';
  return undefined;
}

export function getVodAudioLabel(lang: VodAudioLanguage | 'OTHER'): string {
  return { ES: 'Castellano', LAT: 'Español latino', VOSE: 'Subtitulado VOSE', EN: 'Inglés', OTHER: 'Audio sin identificar' }[lang];
}
