/**
 * Pure helpers for MoneyPrinter Turbo — script JSON, subtitles, aspect filters, clip pacing.
 */

import {
  extractJsonObject,
  groupWordsIntoTikTokCues,
  normalizeReelLanguage,
  type ReelAiCaptionCue,
  type ReelAiCaptionWord,
  type ReelAiLanguage,
} from './reelsStudioAi.ts';

export type MoneyPrinterAspect = '9:16' | '16:9' | '1:1';
export type MoneyPrinterDurationSec = 15 | 30 | 45 | 60;
export type MoneyPrinterSubtitlePosition = 'bottom' | 'center' | 'top';
export type MoneyPrinterClipPaceSec = 3 | 4 | 5;

export interface MoneyPrinterScript {
  topic: string;
  title: string;
  script: string;
  searchTerms: string[];
  hashtags: string[];
  language: ReelAiLanguage;
}

export interface MoneyPrinterSubtitleStyle {
  position: MoneyPrinterSubtitlePosition;
  fontSize: number;
  primaryColor: string;
  outlineColor: string;
  box: boolean;
}

export interface MoneyPrinterFrameSize {
  width: number;
  height: number;
}

export const MONEY_PRINTER_FPS = 30;

export function frameSizeForAspect(aspect: MoneyPrinterAspect): MoneyPrinterFrameSize {
  switch (aspect) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '1:1':
      return { width: 1080, height: 1080 };
    default:
      return { width: 1080, height: 1920 };
  }
}

export function clampMoneyPrinterDuration(raw: unknown): MoneyPrinterDurationSec {
  const n = Number(raw);
  if (n <= 20) return 15;
  if (n <= 37) return 30;
  if (n <= 52) return 45;
  return 60;
}

export function clampClipPace(raw: unknown): MoneyPrinterClipPaceSec {
  const n = Number(raw);
  if (n <= 3) return 3;
  if (n >= 5) return 5;
  return 4;
}

export function normalizeMoneyPrinterAspect(raw: unknown): MoneyPrinterAspect {
  const v = String(raw || '9:16').trim();
  if (v === '16:9' || v === '1:1') return v;
  return '9:16';
}

function asClean(value: unknown, max = 400): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function asTerms(value: unknown, maxItems = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => asClean(row, 48))
    .filter((row) => row.length >= 2)
    .slice(0, maxItems);
}

export function parseMoneyPrinterScriptPayload(
  raw: unknown,
  opts: { language: ReelAiLanguage; topicHint?: string }
): MoneyPrinterScript {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El guion no es un objeto JSON válido.');
  }
  const data = raw as Record<string, unknown>;
  const topic = asClean(data.topic || data.subject || opts.topicHint, 160);
  const title = asClean(data.title || data.videoTitle || topic, 120);
  const script = asClean(data.script || data.narration || data.voiceover, 4000);
  const searchTerms = asTerms(data.searchTerms || data.keywords || data.stockKeywords);
  const hashtags = asTerms(data.hashtags || data.tags, 16).map((tag) =>
    tag.startsWith('#') ? tag.slice(1) : tag
  );
  if (script.split(/\s+/).length < 12) {
    throw new Error('El guion es demasiado corto para un vídeo corto.');
  }
  if (searchTerms.length < 2) {
    throw new Error('Faltan palabras clave de stock (searchTerms).');
  }
  return {
    topic: topic || title,
    title: title || topic,
    script,
    searchTerms,
    hashtags: hashtags.length ? hashtags : ['shorts', 'viral'],
    language: opts.language,
  };
}

export function parseMoneyPrinterScriptJson(
  rawText: string,
  opts: { language: ReelAiLanguage; topicHint?: string }
): MoneyPrinterScript {
  return parseMoneyPrinterScriptPayload(extractJsonObject(rawText), opts);
}

export function buildMoneyPrinterScriptSystemPrompt(language: ReelAiLanguage): string {
  const langName = language === 'en' ? 'English' : language === 'ca' ? 'Catalan' : 'Spanish';
  return [
    `You write short-form faceless video scripts in ${langName} for stock-footage montages.`,
    'Return ONLY valid JSON, no markdown.',
    'Schema:',
    '{"topic":"","title":"","script":"spoken narration only, no stage directions","searchTerms":["english stock video keyword","..."],"hashtags":["shorts"]}',
    'Rules: script 80-220 words, strong hook in first sentence, searchTerms must be 4-8 concise ENGLISH nouns/phrases suitable for Pexels/Pixabay video search (no people names), no emojis, no hashtags inside script.',
  ].join(' ');
}

export function buildFallbackMoneyPrinterScript(opts: {
  topic?: string;
  language?: ReelAiLanguage;
}): MoneyPrinterScript {
  const language = normalizeReelLanguage(opts.language);
  const topic =
    asClean(opts.topic, 140) ||
    (language === 'en'
      ? 'How tiny habits beat motivation'
      : language === 'ca'
        ? 'Com els hàbits petits guanyen a la motivació'
        : 'Cómo los hábitos pequeños ganan a la motivación');

  if (language === 'en') {
    return {
      topic,
      title: topic.slice(0, 72),
      script: [
        `Stop waiting for motivation. If ${topic.toLowerCase()} keeps failing you, the problem is not discipline.`,
        'You are aiming too big on day one. Your brain treats that as a threat and negotiates its way out.',
        'Shrink the action until it feels almost silly. One sentence, one minute, one rep.',
        'Do it before you open another tab. Stack the win while the day is still quiet.',
        'Repeat it tomorrow at the same time. Momentum is built from boring consistency, not hype.',
        'Save this and try the smaller version once today.',
      ].join(' '),
      searchTerms: ['sunrise city', 'focused workspace', 'time lapse clouds', 'walking street', 'notebook coffee'],
      hashtags: ['shorts', 'productivity', 'habits'],
      language,
    };
  }

  if (language === 'ca') {
    return {
      topic,
      title: topic.slice(0, 72),
      script: [
        `Deixa de esperar la motivació. Si ${topic.toLowerCase()} et falla, el problema no és la disciplina.`,
        'Estàs començant massa gran el primer dia. El cervell ho percep com una amenaça i negocia.',
        'Redueix l’acció fins que sembli ridícula. Una frase, un minut, una repetició.',
        'Fes-ho abans d’obrir una altra pestanya. Acumula la victòria mentre el dia encara és tranquil.',
        'Repeteix-ho demà a la mateixa hora. El impuls ve de la constància, no del hype.',
        'Guarda això i prova la versió petita avui.',
      ].join(' '),
      searchTerms: ['sunrise city', 'focused workspace', 'time lapse clouds', 'walking street', 'notebook coffee'],
      hashtags: ['shorts', 'hàbits', 'productivitat'],
      language,
    };
  }

  return {
    topic,
    title: topic.slice(0, 72),
    script: [
      `Deja de esperar la motivación. Si ${topic.toLowerCase()} te falla, el problema no es la disciplina.`,
      'Estás empezando demasiado grande el primer día. Tu cerebro lo interpreta como amenaza y negocia.',
      'Reduce la acción hasta que parezca ridícula. Una frase, un minuto, una repetición.',
      'Hazlo antes de abrir otra pestaña. Acumula la victoria mientras el día sigue tranquilo.',
      'Repítelo mañana a la misma hora. El impulso viene de la constancia, no del hype.',
      'Guarda esto y prueba la versión pequeña hoy.',
    ].join(' '),
    searchTerms: ['sunrise city', 'focused workspace', 'time lapse clouds', 'walking street', 'notebook coffee'],
    hashtags: ['shorts', 'habitos', 'productividad'],
    language,
  };
}

export function buildAspectScaleCropFilter(size: MoneyPrinterFrameSize): string {
  const { width, height } = size;
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`;
}

export function planClipSegments(opts: {
  totalDurationSec: number;
  clipPaceSec: MoneyPrinterClipPaceSec;
  minClips?: number;
}): { clipCount: number; clipDurationSec: number } {
  const total = Math.max(6, opts.totalDurationSec);
  const pace = opts.clipPaceSec;
  const minClips = Math.max(2, opts.minClips ?? 3);
  const clipCount = Math.max(minClips, Math.ceil(total / pace));
  const clipDurationSec = Math.max(pace * 0.85, total / clipCount);
  return { clipCount, clipDurationSec };
}

function assAlignment(position: MoneyPrinterSubtitlePosition): number {
  if (position === 'top') return 8;
  if (position === 'center') return 5;
  return 2;
}

function assMarginV(position: MoneyPrinterSubtitlePosition, playResY: number): number {
  if (position === 'top') return Math.round(playResY * 0.08);
  if (position === 'center') return 0;
  return Math.round(playResY * 0.12);
}

function hexToAssBgr(hex: string, fallback = '&H00FFFFFF'): string {
  const raw = String(hex || '').replace('#', '').trim();
  if (raw.length !== 6) return fallback;
  const r = raw.slice(0, 2);
  const g = raw.slice(2, 4);
  const b = raw.slice(4, 6);
  return `&H00${b}${g}${r}`.toUpperCase();
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function buildMoneyPrinterAssSubtitles(opts: {
  cues: ReelAiCaptionCue[];
  frame: MoneyPrinterFrameSize;
  style: MoneyPrinterSubtitleStyle;
}): string {
  const { width, height } = opts.frame;
  const fontSize = Math.max(42, Math.min(92, Math.round(opts.style.fontSize)));
  const primary = hexToAssBgr(opts.style.primaryColor, '&H00FFFFFF');
  const outline = hexToAssBgr(opts.style.outlineColor, '&H00000000');
  const backColour = opts.style.box ? '&H80000000' : '&H00000000';
  const borderStyle = opts.style.box ? 3 : 1;
  const outlineWidth = opts.style.box ? 0 : 5;
  const alignment = assAlignment(opts.style.position);
  const marginV = assMarginV(opts.style.position, height);

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: MptCap,DejaVu Sans,${fontSize},${primary},&H0000E5FF,${outline},${backColour},-1,0,0,0,100,100,0.4,0,${borderStyle},${outlineWidth},0,${alignment},72,72,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const lines = opts.cues
    .filter((cue) => cue.text.trim() && cue.endSec > cue.startSec)
    .map((cue) => {
      const pop = '{\\fscx92\\fscy92\\t(0,80,\\fscx108\\fscy108)\\t(80,160,\\fscx100\\fscy100)}';
      return `Dialogue: 0,${formatAssTimestamp(cue.startSec)},${formatAssTimestamp(cue.endSec)},MptCap,,0,0,0,,${pop}${cue.text}`;
    });

  return `${header}${lines.join('\n')}\n`;
}

export function captionCuesFromWords(words: ReelAiCaptionWord[]): ReelAiCaptionCue[] {
  return groupWordsIntoTikTokCues(words, 3);
}