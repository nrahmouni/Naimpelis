/**
 * Riffan OmniSearch — Sub-millisecond Universal Command Palette & Natural-Language Intent Engine.
 * Interprets Spanish/Catalan/English voice & keyboard intents:
 *   - "Canal 54" / "Dial 54" / "54" -> exact dial match
 *   - "Pon el partido del Madrid" -> football match search for "madrid"
 *   - "Continúa mi serie" / "Seguir viendo" -> resume_series intent
 *   - "Pon música de..." -> music search
 *   - "Jugar Nitro GP" -> game search
 */

export type CommandItemKind =
  | 'channel'
  | 'match'
  | 'movie'
  | 'series'
  | 'game'
  | 'music'
  | 'cinestudio'
  | 'action';

export interface CommandPaletteItem {
  id: string;
  kind: CommandItemKind;
  title: string;
  subtitle?: string;
  dial?: number;
  isLive?: boolean;
  keywords?: ReadonlyArray<string>;
}

export interface ParsedOmniIntent {
  rawQuery: string;
  cleanQuery: string;
  dialNumber: number | null;
  preferredKind: CommandItemKind | null;
  specialAction: 'resume_series' | 'resume_channel' | 'open_multiview' | null;
}

export interface RankedCommandResult {
  item: CommandPaletteItem;
  score: number;
  matchReason: 'exact_dial' | 'intent_match' | 'prefix' | 'live_match' | 'token' | 'default';
}

const STOP_WORDS = new Set([
  'pon', 'ponme', 'abre', 'abrir', 'ver', 'quiero', 'busca', 'buscar', 'play', 'watch', 'open',
  'el', 'la', 'los', 'las', 'de', 'del', 'al', 'un', 'una', 'en', 'mi', 'mis', 'por', 'para',
]);

function normalizeQueryText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseDialQuery(rawQuery: string): number | null {
  const norm = normalizeQueryText(rawQuery);
  const direct = /^(?:(?:pon|ponme|abre|ver|ir\s+al?)\s+)?(?:(?:el\s+)?(?:canal|dial|ch)\s*)?(\d{1,3})$/i.exec(norm);
  if (!direct) return null;
  const num = Number(direct[1]);
  return Number.isInteger(num) && num >= 1 && num <= 999 ? num : null;
}

export function parseOmniIntent(rawQuery: string): ParsedOmniIntent {
  const norm = normalizeQueryText(rawQuery);
  const dialNumber = parseDialQuery(norm);

  if (dialNumber !== null) {
    return {
      rawQuery,
      cleanQuery: String(dialNumber),
      dialNumber,
      preferredKind: 'channel',
      specialAction: null,
    };
  }

  if (/\b(continua|continuar|seguir|reanuda|reanudar|resume)\b.*\b(serie|episodio|capitulo|pelicula|viendo)\b/.test(norm)) {
    return {
      rawQuery,
      cleanQuery: '',
      dialNumber: null,
      preferredKind: 'series',
      specialAction: 'resume_series',
    };
  }

  if (/\b(multiview|multipantalla|mosaico|champions\s*4)\b/.test(norm)) {
    return {
      rawQuery,
      cleanQuery: 'multiview',
      dialNumber: null,
      preferredKind: 'match',
      specialAction: 'open_multiview',
    };
  }

  let preferredKind: CommandItemKind | null = null;
  let stripped = norm;

  if (/\b(partido|futbol|laliga|champions|gol|marcador|match)\b/.test(norm)) {
    preferredKind = 'match';
    stripped = stripped.replace(/\b(partido|futbol|match)\b/g, ' ');
  } else if (/\b(musica|cancion|album|artista|escuchar|playlist|music)\b/.test(norm)) {
    preferredKind = 'music';
    stripped = stripped.replace(/\b(musica|cancion|escuchar|music)\b/g, ' ');
  } else if (/\b(jugar|juego|arcade|partida|game)\b/.test(norm)) {
    preferredKind = 'game';
    stripped = stripped.replace(/\b(jugar|juego|partida|game)\b/g, ' ');
  } else if (/\b(cinestudio|estudio|editar\s+video|timeline|tiktok|reels)\b/.test(norm)) {
    preferredKind = 'cinestudio';
  } else if (/\b(canal|tdt|directo|tv)\b/.test(norm)) {
    preferredKind = 'channel';
    stripped = stripped.replace(/\b(canal|tv)\b/g, ' ');
  } else if (/\b(serie|temporada|episodio)\b/.test(norm)) {
    preferredKind = 'series';
    stripped = stripped.replace(/\b(serie|temporada|episodio)\b/g, ' ');
  } else if (/\b(pelicula|cine|estreno|movie)\b/.test(norm)) {
    preferredKind = 'movie';
    stripped = stripped.replace(/\b(pelicula|cine|movie)\b/g, ' ');
  }

  const meaningfulTokens = stripped
    .split(/\s+/)
    .filter((tk) => tk.length > 0 && !STOP_WORDS.has(tk));

  return {
    rawQuery,
    cleanQuery: meaningfulTokens.join(' '),
    dialNumber: null,
    preferredKind,
    specialAction: null,
  };
}

export function queryUnifiedCommands(
  items: ReadonlyArray<CommandPaletteItem>,
  rawQuery: string,
  options?: {
    kindFilter?: CommandItemKind | 'all';
    limit?: number;
  }
): RankedCommandResult[] {
  const kindFilter = options?.kindFilter ?? 'all';
  const limit = Math.max(1, Math.min(40, options?.limit ?? 12));
  const filtered =
    kindFilter === 'all'
      ? items
      : items.filter((item) => item.kind === kindFilter);

  const normalized = normalizeQueryText(rawQuery);
  if (!normalized) {
    return filtered
      .map<RankedCommandResult>((item) => ({
        item,
        score: (item.dial === 54 ? 200 : 0) + (item.isLive ? 90 : 0),
        matchReason: 'default',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  const intent = parseOmniIntent(rawQuery);
  const queryText = intent.cleanQuery || normalized;
  const tokens = queryText.split(/\s+/).filter(Boolean);
  const ranked: RankedCommandResult[] = [];

  for (const item of filtered) {
    if (intent.dialNumber !== null && item.dial === intent.dialNumber) {
      ranked.push({
        item,
        score: 1000 + (item.isLive ? 50 : 0),
        matchReason: 'exact_dial',
      });
      continue;
    }

    const kindBoost = intent.preferredKind && item.kind === intent.preferredKind ? 180 : 0;

    if (intent.specialAction === 'resume_series' && (item.kind === 'series' || item.kind === 'action')) {
      ranked.push({
        item,
        score: 700 + kindBoost + (item.isLive ? 20 : 0),
        matchReason: 'intent_match',
      });
      continue;
    }

    const titleNorm = normalizeQueryText(item.title);
    const subNorm = normalizeQueryText(item.subtitle ?? '');
    const dialNorm = typeof item.dial === 'number' ? String(item.dial) : '';
    const kwNorm = (item.keywords ?? []).map(normalizeQueryText).join(' ');
    const haystack = `${titleNorm} ${subNorm} ${dialNorm} ${kwNorm}`.trim();

    if (queryText && titleNorm.startsWith(queryText)) {
      ranked.push({
        item,
        score: 620 + kindBoost + (item.isLive ? 60 : 0) + (item.dial === 54 ? 30 : 0),
        matchReason: 'prefix',
      });
      continue;
    }

    let matchedAll = tokens.length > 0;
    let tokenScore = 0;
    for (const tk of tokens) {
      if (titleNorm.includes(tk)) {
        tokenScore += 160;
      } else if (dialNorm === tk) {
        tokenScore += 240;
      } else if (haystack.includes(tk)) {
        tokenScore += 95;
      } else {
        matchedAll = false;
        break;
      }
    }

    if (matchedAll && tokenScore > 0) {
      ranked.push({
        item,
        score: tokenScore + kindBoost + (item.isLive ? 80 : 0),
        matchReason: kindBoost > 0 ? 'intent_match' : item.isLive ? 'live_match' : 'token',
      });
    } else if (!intent.cleanQuery && kindBoost > 0) {
      ranked.push({
        item,
        score: 300 + kindBoost + (item.isLive ? 80 : 0),
        matchReason: 'intent_match',
      });
    }
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.title.localeCompare(b.item.title);
  });

  return ranked.slice(0, limit);
}
