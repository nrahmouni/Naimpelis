import { cineStudioFreeCascadeChat, hasAnyFreeCascadeProvider, type FreeCascadeProviderId } from './cineStudioFallbackAi.ts';

export type MovieAssistantMode =
  | 'synopsis'
  | 'postcredits'
  | 'trivia'
  | 'review'
  | 'ending'
  | 'similar'
  | 'cast'
  | 'chat';

export interface MovieAssistantContext {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  overview?: string;
  genres?: string[];
  cast?: string[];
  rating?: string;
  runtime?: string;
  director?: string;
  similarTitles?: string[];
}

export interface MovieAssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface MovieAssistantAnswer {
  reply: string;
  provider: FreeCascadeProviderId | 'local-fallback';
  providerLabel: string;
  spoilerSafe: boolean;
  mode: MovieAssistantMode;
}

const PROVIDER_LABELS: Record<string, string> = {
  'kaggle-tpu': 'Kaggle TPU',
  nvidia: 'NVIDIA NIM',
  freeai: 'FreeAI.com',
  groq: 'Groq',
  cloudflare: 'Cloudflare',
  amd: 'AMD Token Lab',
  'amd-factory': 'AMD Token Factory',
  requesty: 'Requesty',
  openrouter: 'OpenRouter',
  sambanova: 'SambaNova',
  zai: 'Z.ai',
  kilo: 'Kilo',
  vaaya: 'Vaaya',
  ovhcloud: 'OVHcloud',
  custom: 'IA gratuita',
  'local-fallback': 'Ficha local',
};

const MODE_PROMPTS: Record<MovieAssistantMode, string> = {
  synopsis: 'Resume la sinopsis sin spoilers: premisa, tono y por qué puede interesar, sin revelar giros ni el final.',
  postcredits: 'Indica si suele tener escena post-créditos o a mitad de créditos. Si no hay dato fiable, dilo con claridad y no inventes.',
  trivia: 'Cuenta curiosidades del rodaje, producción o estreno. Evita spoilers de trama.',
  review: 'Valora si merece la pena y resume la recepción crítica/del público usando la nota y el tono, sin spoilers.',
  ending: 'Explica el final y los giros principales. Empieza con un aviso claro de spoilers.',
  similar: 'Recomienda títulos parecidos. Prioriza los títulos del catálogo de RiffanTV que se te pasan y explica el parecido sin spoilers.',
  cast: 'Presenta el reparto principal y la trayectoria relevante del director/creador y actores, sin spoilers de esta obra.',
  chat: 'Responde la pregunta del usuario sobre esta obra.',
};

export function movieAssistantProviderLabel(provider: string): string {
  return PROVIDER_LABELS[provider] || provider;
}

export function normalizeMovieAssistantMode(value: unknown): MovieAssistantMode {
  const mode = String(value || 'chat').trim().toLowerCase();
  if (mode in MODE_PROMPTS) return mode as MovieAssistantMode;
  return 'chat';
}

function langLabel(lang?: string): string {
  if (lang === 'en') return 'English';
  if (lang === 'ca') return 'català';
  if (lang === 'zh') return 'Simplified Chinese';
  return 'español';
}

function compactList(values: unknown, limit: number): string[] {
  if (!Array.isArray(values)) return [];
  return values.map((item) => String(item || '').trim()).filter(Boolean).slice(0, limit);
}

export function sanitizeMovieAssistantContext(raw: unknown): MovieAssistantContext | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const title = String(data.title || '').trim().slice(0, 180);
  if (!title) return null;
  return {
    title,
    year: String(data.year || '').trim().slice(0, 8) || undefined,
    mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
    overview: String(data.overview || '').trim().slice(0, 1800) || undefined,
    genres: compactList(data.genres, 8),
    cast: compactList(data.cast, 10),
    rating: String(data.rating || '').trim().slice(0, 12) || undefined,
    runtime: String(data.runtime || '').trim().slice(0, 40) || undefined,
    director: String(data.director || '').trim().slice(0, 120) || undefined,
    similarTitles: compactList(data.similarTitles, 10),
  };
}

export function buildMovieAssistantLocalFallback(
  context: MovieAssistantContext,
  mode: MovieAssistantMode,
  spoilerSafe: boolean,
  lang?: string,
): string {
  const kind = context.mediaType === 'tv' ? 'serie' : 'película';
  const meta = [context.year, context.runtime, context.rating ? `★ ${context.rating}` : '', (context.genres || []).slice(0, 3).join(', ')]
    .filter(Boolean)
    .join(' · ');
  const cast = (context.cast || []).slice(0, 5).join(', ');
  const similar = (context.similarTitles || []).slice(0, 5).join(', ');
  const modeNoteEs: Record<MovieAssistantMode, string> = {
    synopsis: context.overview || 'No hay sinopsis oficial en la ficha.',
    postcredits: 'No hay un dato confirmado de escena post-créditos en la ficha de RiffanTV.',
    trivia: 'Sin un modelo activo solo puedo usar la ficha: no invento curiosidades de rodaje.',
    review: context.rating ? `La nota disponible en la ficha es ★ ${context.rating}.` : 'No hay nota de crítica en la ficha.',
    ending: spoilerSafe
      ? 'El final no se explica mientras el modo sin spoilers esté activo.'
      : 'Sin un modelo activo no puedo reconstruir el final con seguridad.',
    similar: similar ? `Títulos parecidos en RiffanTV: ${similar}` : 'No hay títulos parecidos cargados en esta ficha.',
    cast: [context.director ? `Dirección: ${context.director}` : '', cast ? `Reparto principal: ${cast}` : '']
      .filter(Boolean)
      .join('. ') || 'No hay reparto cargado en esta ficha.',
    chat: context.overview || 'Puedo usar la ficha de esta obra mientras la IA gratuita no esté disponible.',
  };
  if (lang === 'en') {
    return [
      `${context.title}${meta ? ` (${meta})` : ''}`,
      mode === 'cast' && cast ? `Cast: ${cast}` : '',
      mode === 'similar' && similar ? `Similar titles in RiffanTV: ${similar}` : context.overview || '',
      spoilerSafe ? 'Spoiler-safe mode is on. Open the full details below for more.' : '',
    ].filter(Boolean).join('\n\n');
  }
  return [
    `${context.title}${meta ? ` (${meta})` : ''} — ${kind}`,
    modeNoteEs[mode],
    spoilerSafe ? 'Modo sin spoilers activo. Si quieres el final, desactiva el interruptor y vuelve a preguntar.' : '',
  ].filter(Boolean).join('\n\n');
}

function buildSystemPrompt(
  context: MovieAssistantContext,
  mode: MovieAssistantMode,
  spoilerSafe: boolean,
  lang?: string,
): string {
  const kind = context.mediaType === 'tv' ? 'serie' : 'película';
  const spoilerRule = spoilerSafe || mode !== 'ending'
    ? 'MODO SIN SPOILERS: no reveles el final, muertes clave, identidades ocultas ni giros. Si la pregunta pide el final, avisa y ofrece desactivar el modo sin spoilers.'
    : 'El usuario desactivó el modo sin spoilers y pidió el final: puedes explicar desenlace y giros, empezando con un aviso de spoilers.';
  return [
    `Eres el asistente de cine de RiffanTV. Responde en ${langLabel(lang)}, claro, breve y útil (máximo ~140 palabras).`,
    `Obra: ${kind} "${context.title}"${context.year ? ` (${context.year})` : ''}.`,
    context.overview ? `Sinopsis oficial: ${context.overview}` : 'Sinopsis oficial no disponible.',
    context.genres?.length ? `Géneros: ${context.genres.join(', ')}.` : '',
    context.rating ? `Nota: ${context.rating}.` : '',
    context.runtime ? `Duración: ${context.runtime}.` : '',
    context.director ? `Dirección/creación: ${context.director}.` : '',
    context.cast?.length ? `Reparto: ${context.cast.join(', ')}.` : '',
    context.similarTitles?.length ? `Títulos parecidos ya presentes en el catálogo de RiffanTV: ${context.similarTitles.join(', ')}.` : '',
    MODE_PROMPTS[mode],
    spoilerRule,
    'Usa solo hechos respaldados por estos metadatos o conocimiento cinematográfico general ampliamente conocido. Si no sabes un dato concreto (por ejemplo post-créditos), dilo. No inventes citas ni premios.',
  ].filter(Boolean).join(' ');
}

export async function answerMovieAssistant(opts: {
  context: MovieAssistantContext;
  question: string;
  mode?: MovieAssistantMode;
  spoilerSafe?: boolean;
  lang?: string;
  history?: MovieAssistantTurn[];
  signal?: AbortSignal;
}): Promise<MovieAssistantAnswer> {
  const mode = opts.mode || 'chat';
  const effectiveSpoilerSafe = !(mode === 'ending' && opts.spoilerSafe === false);
  const question = opts.question.trim().slice(0, 600);
  const history = (opts.history || [])
    .filter((turn) => turn.text.trim())
    .slice(-8)
    .map((turn) => ({
      role: turn.role === 'assistant' ? 'assistant' as const : 'user' as const,
      content: turn.text.trim().slice(0, 800),
    }));

  if (!hasAnyFreeCascadeProvider()) {
    return {
      reply: buildMovieAssistantLocalFallback(opts.context, mode, effectiveSpoilerSafe, opts.lang),
      provider: 'local-fallback',
      providerLabel: movieAssistantProviderLabel('local-fallback'),
      spoilerSafe: effectiveSpoilerSafe,
      mode,
    };
  }

  try {
    const result = await cineStudioFreeCascadeChat({
      messages: [
        { role: 'system', content: buildSystemPrompt(opts.context, mode, effectiveSpoilerSafe, opts.lang) },
        ...history,
        { role: 'user', content: question || MODE_PROMPTS[mode] },
      ],
      maxTokens: 700,
      timeoutMs: 28_000,
      signal: opts.signal,
    });
    return {
      reply: result.text,
      provider: result.provider,
      providerLabel: movieAssistantProviderLabel(result.provider),
      spoilerSafe: effectiveSpoilerSafe,
      mode,
    };
  } catch {
    return {
      reply: buildMovieAssistantLocalFallback(opts.context, mode, effectiveSpoilerSafe, opts.lang),
      provider: 'local-fallback',
      providerLabel: movieAssistantProviderLabel('local-fallback'),
      spoilerSafe: effectiveSpoilerSafe,
      mode,
    };
  }
}
