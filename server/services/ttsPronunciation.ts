export interface TtsPronunciationOptions {
  language?: string;
  voiceId?: string;
  customDict?: Record<string, string>;
}

const DEFAULT_SPANISH_PRONUNCIATION_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  // Greek/Latin classical double-o names & hiatuses commonly merged in neural TTS
  [/\bAntínoo\b/gi, 'Antíno-o'],
  [/\bAlc[íi]noo\b/gi, 'Alcino-o'],
  [/\bPir[íi]too\b/gi, 'Pirito-o'],
  [/\bAqueloo\b/gi, 'Aquelo-o'],
  [/\bLaocoonte\b/gi, 'La-oco-onte'],
  [/\bBoecio\b/gi, 'Bo-ecio'],
  // Common abbreviations / acronyms spoken smoothly in Spanish
  [/\bEE\.?\s?UU\.?\b/g, 'Estados Unidos'],
  [/\bSr\.\s+/g, 'Señor '],
  [/\bSra\.\s+/g, 'Señora '],
  [/\bDr\.\s+/g, 'Doctor '],
  [/\bDra\.\s+/g, 'Doctora '],
  [/\bCap\.\s+/g, 'Capítulo '],
];

const DEFAULT_ENGLISH_PRONUNCIATION_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bU\.S\.A?\.?\b/g, 'U S A'],
  [/\bMr\.\s+/g, 'Mister '],
  [/\bMrs\.\s+/g, 'Missus '],
  [/\bDr\.\s+/g, 'Doctor '],
];

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitUncommonDoubleVowels(word: string, isSpanish: boolean): string {
  if (!isSpanish) return word;
  // Preserve common Spanish "-oo" words only when stressed on previous syllable ("Antínoo", "zoológico" exception)
  if (/^(?:zoo|cooper|coord|alcoh|microond|moh)/i.test(word)) {
    return word;
  }
  // If a word ends in "oo" (e.g. Antínoo, Pirítoo, Feoo) split the hiatus cleanly for Edge-TTS
  return word.replace(/([íéáóúaeiou])oo\b/gi, '$1o-o');
}

/**
 * Normalizes narration text ONLY for Edge-TTS synthesis (never modifying visual ASS subtitles).
 * Splits tricky hiatuses, expands acronyms/abbreviations, adds gentle micro-pauses on ellipsis/em-dash,
 * and applies user-configured per-project pronunciation overrides.
 */
export function normalizeTextForTts(rawText: string, options: TtsPronunciationOptions = {}): string {
  let text = String(rawText || '').trim();
  if (!text) return '';

  const lang = String(options.language || options.voiceId || 'es').toLowerCase();
  const isSpanish = lang.startsWith('es');

  // 1. Apply custom per-project dictionary first (exact word-boundary match when alphanumeric)
  if (options.customDict && typeof options.customDict === 'object') {
    for (const [sourceTerm, phoneticForm] of Object.entries(options.customDict)) {
      const cleanKey = sourceTerm.trim();
      const cleanVal = String(phoneticForm || '').trim();
      if (!cleanKey || !cleanVal) continue;
      const boundary = /^\w/.test(cleanKey) && /\w$/.test(cleanKey)
        ? new RegExp(`\\b${escapeRegExp(cleanKey)}\\b`, 'gi')
        : new RegExp(escapeRegExp(cleanKey), 'gi');
      text = text.replace(boundary, cleanVal);
    }
  }

  // 2. Apply built-in language maps
  const rules = isSpanish ? DEFAULT_SPANISH_PRONUNCIATION_MAP : DEFAULT_ENGLISH_PRONUNCIATION_MAP;
  for (const [pattern, replacement] of rules) {
    text = text.replace(pattern, replacement);
  }

  // 3. Split trailing double-o hiatuses on proper names & uppercase acronyms
  text = text
    .split(/(\s+)/)
    .map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      // Spell out isolated 2-4 char all-caps acronyms (like CIA, FBI, ADN, ONU) except common Roman numerals / words
      if (/^[A-ZÑ]{2,4}$/.test(token) && !['III', 'II', 'IV', 'VI', 'NO', 'SI', 'EL', 'LA', 'UN', 'YA', 'OK'].includes(token)) {
        return token.split('').join(' ');
      }
      return splitUncommonDoubleVowels(token, isSpanish);
    })
    .join('');

  // 4. Micro-pauses for dramatic punctuation so Edge-TTS breathes naturally
  text = text
    .replace(/\.\.\.|…/g, ', ... ')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return text;
}
