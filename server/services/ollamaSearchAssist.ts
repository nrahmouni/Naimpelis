import { LruTtlCache } from '../utils/lruCache.ts';
import { ollamaService } from './ollamaService.ts';
import type { ParsedVoiceIntent, VoiceChatHistoryTurn } from '../routes/voice/types.ts';
import { parseSeriesSeasonAndEpisode } from '../routes/voice/parsers.ts';
import { buildFallbackVoicePlan } from '../routes/voice/fallbackPlanner.ts';

export interface NormalizedSearchAssistResult {
  normalizedQuery: string;
  altTitles: string[];
  suspectedMediaType: 'movie' | 'tv' | 'channel' | 'sports' | 'unknown';
  corrected: boolean;
  usedOllama: boolean;
  durationMs: number;
}

const searchNormalizeCache = new LruTtlCache<string, NormalizedSearchAssistResult>(
  300,
  30 * 60 * 1000
);

const ALLOWED_VOICE_INTENTS = new Set<ParsedVoiceIntent['intent']>([
  'play_channel',
  'play_match',
  'play_movie',
  'play_series',
  'play_music',
  'recommend_movies',
  'recommend_series',
  'browse_channels',
  'sports_info',
  'open_world',
  'player_control',
  'chat',
]);

const ALLOWED_WORLD_TARGETS = new Set(['cine', 'futbol', 'tv', 'musica', 'juegos', 'sala']);
const ALLOWED_PLAYER_CONTROLS = new Set([
  'pause',
  'play',
  'mute',
  'unmute',
  'fullscreen',
  'next_episode',
]);

export async function normalizeCatalogQueryWithOllama(
  rawQuery: string,
  mediaType: 'movie' | 'tv' | 'all' = 'all',
  requestId?: string
): Promise<NormalizedSearchAssistResult> {
  const clean = String(rawQuery || '').trim().slice(0, 120);
  if (clean.length < 3 || !ollamaService.isConfigured()) {
    return {
      normalizedQuery: clean,
      altTitles: [],
      suspectedMediaType: mediaType === 'movie' ? 'movie' : mediaType === 'tv' ? 'tv' : 'unknown',
      corrected: false,
      usedOllama: false,
      durationMs: 0,
    };
  }

  const cacheKey = `${mediaType}:${clean.toLowerCase()}`;
  const cached = searchNormalizeCache.get(cacheKey);
  if (cached) return cached;

  interface OllamaQueryJson {
    normalizedTitle?: string;
    altTitles?: string[];
    suspectedType?: string;
  }

  const res = await ollamaService.generateJson<OllamaQueryJson>({
    purpose: 'catalog_query_normalize',
    requestId,
    maxTokens: 120,
    temperature: 0.1,
    system:
      'Eres un normalizador de búsquedas de cine, series y TV española. Corrige erratas de teclado/fonética y devuelve únicamente JSON válido con las claves normalizedTitle (string), altTitles (array max 3 strings en español/inglés) y suspectedType ("movie"|"tv"|"channel"|"sports"|"unknown"). No inventes explicaciones.',
    prompt: `Consulta usuario: "${clean}"\nFiltro actual: "${mediaType}"`,
  });

  if (!res.ok) {
    const fallback: NormalizedSearchAssistResult = {
      normalizedQuery: clean,
      altTitles: [],
      suspectedMediaType: mediaType === 'movie' ? 'movie' : mediaType === 'tv' ? 'tv' : 'unknown',
      corrected: false,
      usedOllama: false,
      durationMs: res.durationMs,
    };
    return fallback;
  }

  const candidateTitle = String(res.data.normalizedTitle || '').trim().slice(0, 100) || clean;
  const altTitles = Array.isArray(res.data.altTitles)
    ? res.data.altTitles
        .map((t) => String(t || '').trim())
        .filter((t) => t.length >= 2 && t.length <= 100)
        .slice(0, 3)
    : [];

  const rawSuspected = String(res.data.suspectedType || 'unknown').toLowerCase();
  const suspectedMediaType: NormalizedSearchAssistResult['suspectedMediaType'] =
    rawSuspected === 'movie' ||
    rawSuspected === 'tv' ||
    rawSuspected === 'channel' ||
    rawSuspected === 'sports'
      ? rawSuspected
      : 'unknown';

  const result: NormalizedSearchAssistResult = {
    normalizedQuery: candidateTitle,
    altTitles: Array.from(new Set(altTitles)),
    suspectedMediaType,
    corrected: candidateTitle.toLowerCase() !== clean.toLowerCase(),
    usedOllama: true,
    durationMs: res.durationMs,
  };
  searchNormalizeCache.set(cacheKey, result);
  return result;
}

export async function planIntentWithOllama(
  query: string,
  userName: string,
  lang: string,
  history: VoiceChatHistoryTurn[] = [],
  activeMediaTitle = '',
  requestId?: string
): Promise<ParsedVoiceIntent> {
  const deterministic = buildFallbackVoicePlan(query, lang);

  // Instant zero-latency fast path for explicit player controls or navigation commands
  if (deterministic.intent === 'player_control' || deterministic.intent === 'open_world') {
    return deterministic;
  }

  if (!ollamaService.isConfigured()) {
    return deterministic;
  }

  const langLabel =
    lang === 'ca'
      ? 'Catalán'
      : lang === 'en'
        ? 'Inglés'
        : lang === 'zh'
          ? 'Chino'
          : 'Español';

  const shortHistory = history
    .slice(-4)
    .map((h) => `${h.role === 'user' ? userName || 'Usuario' : 'Asistente'}: ${h.text.slice(0, 140)}`)
    .join('\n');

  interface OllamaVoiceRaw {
    spokenReply?: string;
    intent?: string;
    actionType?: string;
    actionPayload?: string;
    channelKeywords?: string[];
    categoryHint?: string;
    matchKeywords?: string[];
    titleSearch?: string;
    mediaType?: string;
    targetSeason?: number;
    targetEpisode?: number;
  }

  const res = await ollamaService.generateJson<OllamaVoiceRaw>({
    purpose: 'voice_assistant_intent',
    requestId,
    maxTokens: 220,
    temperature: 0.25,
    system: `Eres el asistente de RiffanTV. Responde SIEMPRE solo JSON válido en ${langLabel}.
Intents permitidos (lista blanca estricta): play_channel, play_match, play_movie, play_series, play_music, recommend_movies, recommend_series, browse_channels, sports_info, open_world, player_control, chat.
Si actionType es open_world usa actionPayload en [cine, futbol, tv, musica, juegos, sala].
Si actionType es player_control usa actionPayload en [pause, play, mute, unmute, fullscreen, next_episode].
Claves JSON: spokenReply, intent, actionType, actionPayload, channelKeywords (array), categoryHint, matchKeywords (array), titleSearch, mediaType ("movie"|"tv"|"multi"), targetSeason, targetEpisode.`,
    prompt: `${shortHistory ? `Historial:\n${shortHistory}\n` : ''}${activeMediaTitle ? `Reproduciendo ahora: "${activeMediaTitle}"\n` : ''}Usuario "${userName || 'amigo'}": "${query}"`,
  });

  if (!res.ok || !res.data || typeof res.data !== 'object') {
    return deterministic;
  }

  const rawIntent = String(res.data.intent || '').trim() as ParsedVoiceIntent['intent'];
  const safeIntent = ALLOWED_VOICE_INTENTS.has(rawIntent) ? rawIntent : deterministic.intent;
  const epFallback = parseSeriesSeasonAndEpisode(query);

  let safeAction: ParsedVoiceIntent['action'] | undefined = deterministic.action;
  if (safeIntent === 'open_world') {
    const payload = String(res.data.actionPayload || '').trim().toLowerCase();
    if (res.data.actionType === 'open_friends') {
      safeAction = { type: 'open_friends' };
    } else if (res.data.actionType === 'surprise_me') {
      safeAction = { type: 'surprise_me' };
    } else if (ALLOWED_WORLD_TARGETS.has(payload)) {
      safeAction = { type: 'open_world', payload };
    }
  } else if (safeIntent === 'player_control') {
    const payload = String(res.data.actionPayload || '').trim().toLowerCase();
    if (ALLOWED_PLAYER_CONTROLS.has(payload)) {
      safeAction = { type: 'player_control', payload };
    }
  }

  const rawMediaType = String(res.data.mediaType || '').toLowerCase();
  const safeMediaType: 'movie' | 'tv' | 'multi' =
    rawMediaType === 'movie' || rawMediaType === 'tv' ? rawMediaType : deterministic.tmdbQuery.mediaType;

  const isChannelIntent = safeIntent === 'play_channel' || safeIntent === 'browse_channels';
  const spokenReply = String(res.data.spokenReply || '').trim().slice(0, 360) || deterministic.spokenReply;

  return {
    spokenReply,
    intent: epFallback.hasEpisodeRequest && safeIntent === 'chat' ? 'play_series' : safeIntent,
    autoPlay: false,
    action: safeAction,
    channelKeywords: isChannelIntent && Array.isArray(res.data.channelKeywords)
      ? res.data.channelKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 5)
      : deterministic.channelKeywords,
    categoryHint: isChannelIntent
      ? String(res.data.categoryHint || deterministic.categoryHint || '').slice(0, 40)
      : '',
    matchKeywords: Array.isArray(res.data.matchKeywords)
      ? res.data.matchKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 6)
      : deterministic.matchKeywords,
    targetSeason:
      typeof res.data.targetSeason === 'number' && res.data.targetSeason > 0
        ? Math.round(res.data.targetSeason)
        : deterministic.targetSeason,
    targetEpisode:
      typeof res.data.targetEpisode === 'number' && res.data.targetEpisode > 0
        ? Math.round(res.data.targetEpisode)
        : deterministic.targetEpisode,
    tmdbQuery: {
      ...deterministic.tmdbQuery,
      mediaType: safeMediaType,
      titleSearch: String(res.data.titleSearch || deterministic.tmdbQuery.titleSearch || '').trim().slice(0, 100),
    },
  };
}
