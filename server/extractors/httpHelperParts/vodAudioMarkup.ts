import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage.ts';
import { decodeBasicHtmlEntities } from './titleAndMetadataMatcher.ts';

function attribute(markup: string, names: string): string | undefined {
  return markup.match(new RegExp(`(?:^|\\s)(?:${names})\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1];
}

/** Read the metadata of one player button or one language tab, never of adjacent options. */
export function detectVodAudioFromMarkup(attributes: string, content: string) {
  const code = attribute(attributes, 'data-audio(?:-lang(?:uage)?)?|data-lang(?:uage)?|lang|data-flag');
  const label = [
    attribute(attributes, 'aria-label|title'),
    content.replace(/<[^>]+>/g, ' '),
  ].filter(Boolean).join(' ');
  const explicit = detectVodAudioLanguage(code, decodeBasicHtmlEntities(label));
  if (explicit && (explicit !== 'ES' || /(?:castellano|españa|es[-_]es)/i.test(`${code || ''} ${label}`))) {
    return explicit;
  }

  for (const [image] of content.matchAll(/<img\b[^>]*>/gi)) {
    const imageLabel = attribute(image, 'alt|title');
    const imageLang = detectVodAudioLanguage(imageLabel, imageLabel);
    if (imageLang) return imageLang;
    const source = attribute(image, 'src|data-src|data-lazy-src') || '';
    const flag = source.match(/\/(?:flags?|banderas?)\/(es|mx|lat|latam|castellano|latino|vose)(?:[-_][^/.?#]+)?\.(?:png|svg|webp|gif)(?:[?#]|$)/i)?.[1];
    if (flag) return detectVodAudioLanguage(flag, flag);
  }
  return explicit;
}
