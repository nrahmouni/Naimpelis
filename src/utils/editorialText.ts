/**
 * Editorial text normalization utilities.
 * Ensures hero and detail synopses end cleanly on natural sentence or clause
 * boundaries instead of chopping mid-word or mid-thought with ugly ellipses.
 */

const STRIP_HTML_RE = /<[^>]*>/g;
const COLLAPSE_SPACE_RE = /\s+/g;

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
