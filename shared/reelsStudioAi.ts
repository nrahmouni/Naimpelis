/**
 * Pure helpers for ReelsStudio "Create from scratch with AI".
 * JSON parsing, fallback scripts, caption wrapping, and scene pacing.
 */

export type ReelAiLanguage = 'es' | 'en' | 'ca';
export type ReelAiStyle = 'viral' | 'educational' | 'story' | 'facts';
export type ReelAiMode = 'prompt' | 'auto';

export interface ReelAiScene {
  id: number;
  durationSec: number;
  narration: string;
  visualPrompt: string;
  onScreenText: string;
}

export interface ReelAiScript {
  topic: string;
  title: string;
  hook: string;
  language: ReelAiLanguage;
  style: ReelAiStyle;
  durationSec: number;
  narration: string;
  scenes: ReelAiScene[];
  hashtags: string[];
}

export interface ReelAiCaptionWord {
  word: string;
  startSec: number;
  endSec: number;
}

export interface ReelAiCaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

export const REEL_AI_MIN_DURATION_SEC = 20;
export const REEL_AI_MAX_DURATION_SEC = 35;
export const REEL_AI_DEFAULT_DURATION_SEC = 28;
export const REEL_AI_MIN_SCENES = 4;
export const REEL_AI_MAX_SCENES = 8;

const AUTO_TOPICS: Record<ReelAiLanguage, string[]> = {
  es: [
    '3 hábitos de 60 segundos que cambian tu energía por la mañana',
    'El error silencioso que arruina tu concentración al estudiar',
    'Por qué tu cerebro odia las listas infinitas y cómo engañarlo',
    'La regla de 2 minutos para dejar de procrastinar hoy',
    'Cómo hablar con seguridad aunque te pongas nervioso',
    'El truco visual que hace que un reel se vea caro',
  ],
  en: [
    '3 sixty-second habits that reset your morning energy',
    'The silent mistake that destroys your study focus',
    'Why your brain hates endless lists and how to beat it',
    'The 2-minute rule that kills procrastination today',
    'How to speak with confidence even when you feel nervous',
    'The visual trick that makes a reel look expensive',
  ],
  ca: [
    '3 hàbits de 60 segons que et canvien l’energia al matí',
    'L’error silenciós que et destrossa la concentració',
    'Per què el cervell odia les llistes infinites',
    'La regla dels 2 minuts per deixar de procrastinar',
    'Com parlar amb seguretat encara que et posis nerviós',
    'El truc visual que fa que un reel sembli car',
  ],
};

export function clampReelDurationSec(raw: unknown, fallback = REEL_AI_DEFAULT_DURATION_SEC): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(REEL_AI_MIN_DURATION_SEC, Math.min(REEL_AI_MAX_DURATION_SEC, Math.round(n)));
}

export function normalizeReelLanguage(raw: unknown): ReelAiLanguage {
  const value = String(raw || 'es').trim().toLowerCase();
  if (value.startsWith('en')) return 'en';
  if (value.startsWith('ca')) return 'ca';
  return 'es';
}

export function normalizeReelStyle(raw: unknown): ReelAiStyle {
  const value = String(raw || 'viral').trim().toLowerCase();
  if (value === 'educational' || value === 'story' || value === 'facts') return value;
  return 'viral';
}

export function pickAutoTopic(language: ReelAiLanguage, seed = Date.now()): string {
  const list = AUTO_TOPICS[language] || AUTO_TOPICS.es;
  const idx = Math.abs(Math.floor(seed)) % list.length;
  return list[idx];
}

export function extractJsonObject(raw: string): unknown {
  const text = String(raw || '').trim();
  if (!text) throw new Error('La IA devolvió una respuesta vacía.');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] || text).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('La IA no devolvió un objeto JSON.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function asCleanString(value: unknown, max = 280): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function sceneCountForDuration(durationSec: number): number {
  if (durationSec <= 22) return 5;
  if (durationSec <= 28) return 6;
  return 7;
}

export function rebalanceSceneDurations(scenes: ReelAiScene[], totalSec: number): ReelAiScene[] {
  if (scenes.length === 0) return scenes;
  const weights = scenes.map((scene, idx) => {
    const base = Math.max(1.8, Number(scene.durationSec) || 3.2);
    if (idx === 0) return base * 0.92;
    if (idx === scenes.length - 1) return base * 1.08;
    return base;
  });
  const sum = weights.reduce((acc, n) => acc + n, 0) || scenes.length;
  let assigned = 0;
  return scenes.map((scene, idx) => {
    const durationSec =
      idx === scenes.length - 1
        ? Math.max(1.6, Math.round((totalSec - assigned) * 10) / 10)
        : Math.max(1.6, Math.round((weights[idx] / sum) * totalSec * 10) / 10);
    assigned += durationSec;
    return { ...scene, durationSec };
  });
}

export function parseReelScriptPayload(
  raw: unknown,
  opts: { language: ReelAiLanguage; style: ReelAiStyle; durationSec: number; topicHint?: string }
): ReelAiScript {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El guion IA no es un objeto JSON.');
  }
  const data = raw as Record<string, unknown>;
  const language = normalizeReelLanguage(data.language || opts.language);
  const style = normalizeReelStyle(data.style || opts.style);
  const durationSec = clampReelDurationSec(data.durationSec ?? opts.durationSec);
  const topic = asCleanString(data.topic || opts.topicHint || data.title, 140);
  const title = asCleanString(data.title || topic, 90);
  const hook = asCleanString(data.hook || title, 160);
  const rawScenes = Array.isArray(data.scenes) ? data.scenes : [];
  const scenes: ReelAiScene[] = rawScenes.slice(0, REEL_AI_MAX_SCENES).flatMap((item, idx) => {
    if (!item || typeof item !== 'object') return [];
    const scene = item as Record<string, unknown>;
    const narration = asCleanString(scene.narration || scene.text || scene.voiceover, 320);
    const visualPrompt = asCleanString(scene.visualPrompt || scene.visual || scene.imagePrompt, 280);
    const onScreenText = asCleanString(scene.onScreenText || scene.caption || scene.title, 48);
    if (!narration && !visualPrompt) return [];
    return [
      {
        id: idx + 1,
        durationSec: Math.max(1.6, Number(scene.durationSec) || 3.4),
        narration: narration || onScreenText || hook,
        visualPrompt:
          visualPrompt ||
          `cinematic vertical photo about ${topic || title}, dramatic lighting, no text, no watermark`,
        onScreenText: onScreenText || title.slice(0, 32),
      },
    ];
  });

  if (scenes.length < REEL_AI_MIN_SCENES) {
    throw new Error(`El guion IA necesita al menos ${REEL_AI_MIN_SCENES} escenas.`);
  }

  const narration =
    asCleanString(data.narration, 1800) ||
    scenes
      .map((scene) => scene.narration)
      .join(' ')
      .trim();
  if (narration.split(/\s+/).length < 18) {
    throw new Error('La narración del guion IA es demasiado corta.');
  }

  const hashtags = Array.isArray(data.hashtags)
    ? data.hashtags.map((tag) => asCleanString(tag, 32).replace(/^#/, '')).filter(Boolean).slice(0, 8)
    : [];

  return {
    topic: topic || title,
    title: title || topic,
    hook: hook || title,
    language,
    style,
    durationSec,
    narration,
    scenes: rebalanceSceneDurations(scenes, durationSec),
    hashtags,
  };
}

export function parseReelScriptJson(
  rawText: string,
  opts: { language: ReelAiLanguage; style: ReelAiStyle; durationSec: number; topicHint?: string }
): ReelAiScript {
  return parseReelScriptPayload(extractJsonObject(rawText), opts);
}

export function parseAutoTopicPayload(raw: unknown, language: ReelAiLanguage): { topic: string; angle: string } {
  if (!raw || typeof raw !== 'object') {
    throw new Error('El auto-tema no es un objeto JSON.');
  }
  const data = raw as Record<string, unknown>;
  const topic = asCleanString(data.topic || data.title || data.idea, 140);
  const angle = asCleanString(data.angle || data.hook || data.whyViral, 180);
  if (topic.length < 8) {
    throw new Error('El auto-tema es demasiado corto.');
  }
  return { topic, angle: angle || topic };
}

function fallbackCopy(language: ReelAiLanguage, topic: string, style: ReelAiStyle): {
  title: string;
  hook: string;
  scenes: Array<{ narration: string; visualPrompt: string; onScreenText: string }>;
  hashtags: string[];
} {
  if (language === 'en') {
    return {
      title: topic.slice(0, 72),
      hook: `Stop scrolling: ${topic}`,
      scenes: [
        {
          narration: `Stop. If this sounds familiar, stay with me for twenty seconds.`,
          visualPrompt: `cinematic close-up portrait, intense eye contact, moody lighting, vertical, no text`,
          onScreenText: 'STOP SCROLLING',
        },
        {
          narration: `Most people fail at ${topic} because they start too big and quit too early.`,
          visualPrompt: `overhead shot of a messy desk turning into a clean focused workspace, cinematic, no text`,
          onScreenText: 'THE REAL MISTAKE',
        },
        {
          narration: `The fix is tiny: one clear action, repeated before your brain can negotiate.`,
          visualPrompt: `hands placing a single sticky note on a laptop, warm light, vertical photo, no text`,
          onScreenText: 'ONE SMALL ACTION',
        },
        {
          narration: `Do it today, not when you feel ready. Ready is a story your fear tells you.`,
          visualPrompt: `person walking forward through a city street at golden hour, cinematic, no text`,
          onScreenText: 'DO IT TODAY',
        },
        {
          narration: `Save this, try it once, and watch how fast the momentum shows up.`,
          visualPrompt: `sunrise over a quiet skyline, hopeful cinematic color grade, vertical, no text`,
          onScreenText: 'SAVE AND TRY',
        },
        {
          narration: `That is the whole game: start smaller than your excuses.`,
          visualPrompt: `minimal cinematic still life with a notebook and coffee, shallow depth, no text`,
          onScreenText: 'START SMALLER',
        },
      ],
      hashtags: ['reels', 'tiktok', style, 'mindset'],
    };
  }

  if (language === 'ca') {
    return {
      title: topic.slice(0, 72),
      hook: `Para el dit: ${topic}`,
      scenes: [
        {
          narration: `Para. Si això et sona, queda’t vint segons amb mi.`,
          visualPrompt: `primer pla cinematogràfic, mirada intensa, llum dramàtica, vertical, sense text`,
          onScreenText: 'PARA EL DIT',
        },
        {
          narration: `La majoria falla amb ${topic} perquè comença massa gran i ho deixa massa aviat.`,
          visualPrompt: `escriptori desordenat que es transforma en un espai net, foto cinematogràfica, sense text`,
          onScreenText: 'L ERROR REAL',
        },
        {
          narration: `La solució és petita: una acció clara, repetida abans que el cervell negociï.`,
          visualPrompt: `mans posant una nota adhesiva al portàtil, llum càlida, vertical, sense text`,
          onScreenText: 'UNA ACCIO PETITA',
        },
        {
          narration: `Fes-ho avui, no quan et sentis a punt. Estar a punt és una història de la por.`,
          visualPrompt: `persona caminant endavant per un carrer a l hora daurada, cinema, sense text`,
          onScreenText: 'FES-HO AVUI',
        },
        {
          narration: `Guarda això, prova-ho una vegada i mira com arriba l impuls.`,
          visualPrompt: `albada sobre una ciutat tranquil·la, color cinematogràfic, vertical, sense text`,
          onScreenText: 'GUARDA I PROVA',
        },
        {
          narration: `Aquest és tot el joc: comença més petit que les teves excuses.`,
          visualPrompt: `natura morta mínima amb llibreta i cafè, poca profunditat, sense text`,
          onScreenText: 'COMENCA PETIT',
        },
      ],
      hashtags: ['reels', 'tiktok', style, 'habits'],
    };
  }

  return {
    title: topic.slice(0, 72),
    hook: `Para el scroll: ${topic}`,
    scenes: [
      {
        narration: `Para. Si esto te suena, quédate veinte segundos conmigo.`,
        visualPrompt: `primer plano cinematográfico, mirada intensa, luz dramática, vertical, sin texto`,
        onScreenText: 'PARA EL SCROLL',
      },
      {
        narration: `La mayoría falla con ${topic} porque empieza demasiado grande y lo deja demasiado pronto.`,
        visualPrompt: `escritorio desordenado que se convierte en un espacio limpio, foto cinematográfica, sin texto`,
        onScreenText: 'EL ERROR REAL',
      },
      {
        narration: `El arreglo es mínimo: una acción clara, repetida antes de que tu cerebro negocie.`,
        visualPrompt: `manos colocando una nota adhesiva en un portátil, luz cálida, vertical, sin texto`,
        onScreenText: 'UNA ACCION MINIMA',
      },
      {
        narration: `Hazlo hoy, no cuando te sientas listo. Estar listo es un cuento que cuenta el miedo.`,
        visualPrompt: `persona avanzando por una calle en hora dorada, cine, sin texto`,
        onScreenText: 'HAZLO HOY',
      },
      {
        narration: `Guarda esto, pruébalo una vez y mira cómo aparece el impulso.`,
        visualPrompt: `amanecer sobre una ciudad tranquila, color cinematográfico, vertical, sin texto`,
        onScreenText: 'GUARDA Y PRUEBA',
      },
      {
        narration: `Ese es todo el juego: empieza más pequeño que tus excusas.`,
        visualPrompt: `bodegón mínimo con libreta y café, poca profundidad de campo, sin texto`,
        onScreenText: 'EMPIEZA PEQUENO',
      },
    ],
    hashtags: ['reels', 'tiktok', style, 'habitos'],
  };
}

export function buildFallbackReelScript(opts: {
  topic?: string;
  language?: ReelAiLanguage;
  style?: ReelAiStyle;
  durationSec?: number;
  autoSeed?: number;
}): ReelAiScript {
  const language = normalizeReelLanguage(opts.language);
  const style = normalizeReelStyle(opts.style);
  const durationSec = clampReelDurationSec(opts.durationSec);
  const topic = asCleanString(opts.topic, 140) || pickAutoTopic(language, opts.autoSeed ?? 1);
  const copy = fallbackCopy(language, topic, style);
  const wanted = sceneCountForDuration(durationSec);
  const scenes = copy.scenes.slice(0, wanted).map((scene, idx) => ({
    id: idx + 1,
    durationSec: durationSec / wanted,
    narration: scene.narration,
    visualPrompt: scene.visualPrompt,
    onScreenText: scene.onScreenText,
  }));
  return {
    topic,
    title: copy.title,
    hook: copy.hook,
    language,
    style,
    durationSec,
    narration: scenes.map((scene) => scene.narration).join(' '),
    scenes: rebalanceSceneDurations(scenes, durationSec),
    hashtags: copy.hashtags,
  };
}

export function wrapTikTokCaption(text: string, maxCharsPerLine = 22, maxLines = 2): string {
  const clean = String(text || '')
    .replace(/[{}\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const pieces = word.length > maxCharsPerLine ? word.match(new RegExp(`.{1,${maxCharsPerLine}}`, 'g')) || [word] : [word];
    for (const piece of pieces) {
      const next = current ? `${current} ${piece}` : piece;
      if (next.length <= maxCharsPerLine) {
        current = next;
      } else {
        if (current) lines.push(current);
        current = piece;
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines).join('\\N');
}

export function resolveCaptionOverlaps(cues: ReelAiCaptionCue[]): ReelAiCaptionCue[] {
  const sorted = [...cues].sort((a, b) => a.startSec - b.startSec);
  return sorted.map((cue, idx) => {
    const next = sorted[idx + 1];
    const maxEnd = next ? Math.max(cue.startSec + 0.18, next.startSec - 0.02) : cue.endSec;
    return {
      ...cue,
      endSec: Math.min(Math.max(cue.endSec, cue.startSec + 0.18), maxEnd),
    };
  }).filter((cue) => cue.endSec > cue.startSec && cue.text.trim());
}

export function groupWordsIntoTikTokCues(
  words: ReelAiCaptionWord[],
  maxWordsPerCue = 3
): ReelAiCaptionCue[] {
  const cues: ReelAiCaptionCue[] = [];
  const safeWords = words.filter((w) => w.word.trim() && w.endSec > w.startSec);
  for (let i = 0; i < safeWords.length; i += maxWordsPerCue) {
    const chunk = safeWords.slice(i, i + maxWordsPerCue);
    const text = wrapTikTokCaption(chunk.map((w) => w.word).join(' '));
    const startSec = chunk[0].startSec;
    const naturalEnd = chunk[chunk.length - 1].endSec;
    const endSec = Math.max(startSec + 0.28, naturalEnd);
    if (text) cues.push({ startSec, endSec, text });
  }
  return resolveCaptionOverlaps(cues);
}

export function buildProportionalCaptionCues(scriptText: string, durationSec: number): ReelAiCaptionCue[] {
  const tokens = String(scriptText || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0 || durationSec <= 0) return [];
  const usable = Math.max(1, durationSec - 0.18);
  const step = usable / tokens.length;
  const words = tokens.map((word, idx) => ({
    word,
    startSec: 0.08 + idx * step,
    endSec: 0.08 + (idx + 1) * step,
  }));
  return groupWordsIntoTikTokCues(words, 3);
}

function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function buildTikTokAssSubtitles(cues: ReelAiCaptionCue[]): string {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ReelCap,DejaVu Sans,68,&H00FFFFFF,&H0000E5FF,&H00000000,&H96000000,-1,0,0,0,100,100,0.6,0,1,6,0,2,96,96,360,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = cues
    .filter((cue) => cue.text.trim() && cue.endSec > cue.startSec)
    .map((cue) => {
      const anim = '{\\fscx88\\fscy88\\t(0,90,\\fscx106\\fscy106)\\t(90,170,\\fscx100\\fscy100)\\bord6\\shad0}';
      return `Dialogue: 0,${formatAssTimestamp(cue.startSec)},${formatAssTimestamp(cue.endSec)},ReelCap,,0,0,0,,${anim}${cue.text}`;
    });
  return `${header}${lines.join('\n')}\n`;
}

export function buildReelScriptSystemPrompt(language: ReelAiLanguage): string {
  const langName = language === 'en' ? 'English' : language === 'ca' ? 'Catalan' : 'Spanish';
  return [
    `You write TikTok/Reels scripts in ${langName}.`,
    'Return ONLY valid JSON, no markdown.',
    'Schema:',
    '{"topic":"","title":"","hook":"","language":"es|en|ca","style":"viral|educational|story|facts","durationSec":28,"narration":"full spoken voiceover","scenes":[{"durationSec":3.5,"narration":"","visualPrompt":"cinematic vertical photo, no text, no watermark","onScreenText":"2-4 words"}],"hashtags":["reels"]}',
    'Rules: 4 to 8 scenes, strong hook in scene 1, spoken narration 55-95 words, no emojis, no hashtags inside narration, visualPrompt must describe a photograph without letters or logos.',
  ].join(' ');
}

export function buildAutoTopicSystemPrompt(language: ReelAiLanguage): string {
  const langName = language === 'en' ? 'English' : language === 'ca' ? 'Catalan' : 'Spanish';
  return `Pick one original viral short-form topic in ${langName}. Return ONLY JSON: {"topic":"","angle":"","whyViral":""}. Topic must be specific, useful, and safe for a general audience.`;
}
