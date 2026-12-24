/**
 * Editorial text normalization utilities.
 * Ensures hero and detail synopses end cleanly on natural sentence or clause
 * boundaries instead of chopping mid-word or mid-thought with ugly ellipses.
 */

const STRIP_HTML_RE = /<[^>]*>/g;
const COLLAPSE_SPACE_RE = /\s+/g;
const SCRAPER_BOILERPLATE_RE =
  /(?:disponible en reproducci[oó]n directa(?:\s+(?:hd|full\s*hd|4k|hls|m3u8|en\s+vivo))?(?:\s*\([^)]*\))?(?:\s+(?:en\s+)?(?:castellano|espa[nñ]ol(?:\s+latino)?|vose|subtitulado|dual|latino|multiaudio))?(?:\s*(?:,|y)\s*(?:castellano|espa[nñ]ol(?:\s+latino)?|vose|subtitulado|latino))*(?:\s*(?:v[ií]a|por|en)\s+[a-z0-9._-]+)?\.?|(?:ver|reproducir)\s+online\s+(?:gratis\s+)?(?:en\s+)?(?:hd|full\s*hd|4k|castellano|latino|vose)[^.]*\.?|(?:series|pel[ií]culas)?\s*(?:en\s+)?castellano\s*,\s*(?:espa[nñ]ol\s+)?latino\s+y\s+vose(?:\s+v[ií]a\s+[a-z0-9._-]+)?\.?|(?:v[ií]a|desde|fuente:?)\s+(?:gnulahd|seriesmetro|movidy|embed69|bingetrix|cuevana\d*|pelisplus|pelispedia|verhdlink|vidsrc|superembed)\b[^.]*\.?|\b(?:gnulahd|seriesmetro|movidy|embed69|bingetrix|hls\s+directo)\b|\bhls\s*\(\s*[^)]*\)\.?)/gi;
const ONLY_NOISE_SYNOPSIS_RE =
  /^(?:disponible(?:\s+en)?\s+(?:castellano|latino|espa[nñ]ol|vose|hd|4k|hls|reproducci[oó]n\s+directa)|(?:series|pel[ií]culas)?\s*(?:en\s+)?(?:castellano|latino|espa[nñ]ol|vose)(?:[\s,/y·-]+(?:castellano|latino|espa[nñ]ol|vose|hd|4k|hls))*|hls(?:\s*\(\s*\))?|sin\s+sinopsis(?:\s+disponible)?|no\s+hay\s+sinopsis(?:\s+disponible)?|cat[aá]logo\s+(?:hd|4k|disponible))[\s.,·()-]*$/i;

export function stripScraperBoilerplate(rawText: string | null | undefined): string {
  const cleaned = (rawText ?? '')
    .replace(STRIP_HTML_RE, ' ')
    .replace(SCRAPER_BOILERPLATE_RE, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/^[.,;:\s·\-–—()]+/, '')
    .replace(COLLAPSE_SPACE_RE, ' ')
    .trim();

  if (!cleaned || ONLY_NOISE_SYNOPSIS_RE.test(cleaned)) {
    return '';
  }

  return cleaned;
}

export function sanitizeCatalogSynopsis(
  rawText: string | null | undefined,
  fallback: string,
  maxChars = 160,
): string {
  const stripped = stripScraperBoilerplate(rawText);
  return formatCleanSynopsis(stripped, fallback, maxChars);
}

export function formatCleanSynopsis(
  rawText: string | null | undefined,
  fallback: string,
  maxChars = 155,
): string {
  const cleaned = (rawText ?? '')
    .replace(STRIP_HTML_RE, ' ')
    .replace(COLLAPSE_SPACE_RE, ' ')
    .trim();

  if (!cleaned) {
    return fallback;
  }

  if (cleaned.length <= maxChars) {
    return cleaned;
  }

  // Prefer the last complete sentence ending (. ! ? or closing quote/paren after punctuation)
  const slice = cleaned.slice(0, maxChars + 1);
  const sentenceMatches = Array.from(slice.matchAll(/[.!?](?:["”»)\]]+)?(?=\s|$)/g));

  for (let i = sentenceMatches.length - 1; i >= 0; i -= 1) {
    const match = sentenceMatches[i];
    if (match.index === undefined) continue;
    const endIdx = match.index + match[0].length;
    // Accept a complete sentence if it keeps a meaningful portion of the budget (>= 42%)
    if (endIdx >= Math.floor(maxChars * 0.42)) {
      return slice.slice(0, endIdx).trim();
    }
  }

  // Next, try trimming cleanly on a semicolon, em-dash, or comma clause boundary
  const clauseMatches = Array.from(slice.matchAll(/[;—–,](?=\s)/g));
  for (let i = clauseMatches.length - 1; i >= 0; i -= 1) {
    const match = clauseMatches[i];
    if (match.index === undefined) continue;
    if (match.index >= Math.floor(maxChars * 0.48)) {
      return `${slice.slice(0, match.index).trim()}.`;
    }
  }

  // Fallback: trim cleanly on a word boundary and iteratively strip dangling articles/prepositions/conjunctions
  let trimmed = slice.slice(0, maxChars).replace(/\s+\S*$/, '').trim();
  const trailingNoiseRe =
    /(?:[,;:\-–—]+|\s+(?:y|e|o|u|de|del|la|el|los|las|un|una|unos|unas|en|con|por|para|que|a|al|se|le|lo|su|sus|cuando|como|the|and|of|in|to|for|with|a|an))$/i;

  for (let pass = 0; pass < 4; pass += 1) {
    const next = trimmed.replace(trailingNoiseRe, '').trim();
    if (!next || next === trimmed) break;
    trimmed = next;
  }

  return `${trimmed || slice.slice(0, maxChars).trim()}.`;
}
