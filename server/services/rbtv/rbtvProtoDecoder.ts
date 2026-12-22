/**
 * @module server/services/rbtv/rbtvProtoDecoder
 * @description Pure Protobuf wire decoder, ROT47 stream URL decoder, AES-256-CBC
 * session token signer, and RBTV+/FCTV33 match & stream payload parsers.
 */
import crypto from 'crypto';
import { resolveCanonicalMatchState } from '../../../shared/sportsMatchState.ts';

export interface ProtoField {
  field: number;
  wire: number;
  varint?: number;
  bytes?: Buffer;
}

export interface RbtvSportDefinition {
  id: number;
  slug: string;
  labelEs: string;
  labelEn: string;
  labelCa: string;
}

export const RBTV_SPORT_DEFINITIONS: readonly RbtvSportDefinition[] = [
  { id: 0, slug: 'live', labelEs: 'En vivo', labelEn: 'Live', labelCa: 'En directe' },
  { id: 1, slug: 'football', labelEs: 'Fútbol', labelEn: 'Football', labelCa: 'Futbol' },
  { id: 2, slug: 'basketball', labelEs: 'Baloncesto', labelEn: 'Basketball', labelCa: 'Bàsquet' },
  { id: 3, slug: 'tennis', labelEs: 'Tenis', labelEn: 'Tennis', labelCa: 'Tennis' },
  { id: 4, slug: 'baseball', labelEs: 'Béisbol', labelEn: 'Baseball', labelCa: 'Beisbol' },
  { id: 6, slug: 'cricket', labelEs: 'Cricket', labelEn: 'Cricket', labelCa: 'Criquet' },
  { id: 7, slug: 'motorsport', labelEs: 'Motor', labelEn: 'Motorsport', labelCa: 'Motor' },
  { id: 8, slug: 'rugby', labelEs: 'Rugby', labelEn: 'Rugby', labelCa: 'Rugbi' },
  { id: 9, slug: 'american-football', labelEs: 'NFL / Amer.', labelEn: 'Am. Football', labelCa: 'Futbol Amer.' },
  { id: 10, slug: 'aussie-rules', labelEs: 'Fútbol Aus.', labelEn: 'Aussie Rules', labelCa: 'Futbol Aus.' },
  { id: 11, slug: 'hockey', labelEs: 'Hockey', labelEn: 'Hockey', labelCa: 'Hoquei' },
  { id: 12, slug: 'badminton', labelEs: 'Bádminton', labelEn: 'Badminton', labelCa: 'Bàdminton' },
  { id: 13, slug: 'volleyball', labelEs: 'Voleibol', labelEn: 'Volleyball', labelCa: 'Voleibol' },
  { id: 14, slug: 'fighting', labelEs: 'Lucha / MMA', labelEn: 'Fighting', labelCa: 'Lluita / MMA' },
  { id: 15, slug: 'cycling', labelEs: 'Ciclismo', labelEn: 'Cycling', labelCa: 'Ciclisme' },
  { id: 16, slug: 'handball', labelEs: 'Balonmano', labelEn: 'Handball', labelCa: 'Handbol' },
  { id: 90, slug: 'others', labelEs: 'Otros', labelEn: 'Others', labelCa: 'Altres' },
] as const;

export const RBTV_ALLOWED_SPORT_IDS = new Set<number>(
  RBTV_SPORT_DEFINITIONS.map((s) => s.id)
);

export const RBTV_LANGUAGE_CODES: Readonly<Record<string, number>> = {
  en: 0,
  zh: 1,
  zht: 2,
  es: 4,
  ca: 4,
  pt: 5,
  fr: 6,
  de: 7,
  it: 8,
};

export type RbtvMatchPhase = 'live' | 'upcoming' | 'finished';

export interface RbtvTeamInfo {
  id: number;
  name: string;
  logoUrl: string;
}

export interface RbtvLiveMatchItem {
  matchId: number;
  sportType: number;
  sportSlug: string;
  kickoffMs: number;
  statusCode: number;
  phase: RbtvMatchPhase;
  statusLabel: string;
  minuteText: string;
  title: string;
  competitionId: number;
  competitionName: string;
  competitionLogoUrl: string;
  countryName: string;
  countryFlagUrl: string;
  homeTeam: RbtvTeamInfo | null;
  awayTeam: RbtvTeamInfo | null;
  homeScore: number | null;
  awayScore: number | null;
  hasStream: boolean;
  streamCount: number;
  relativePath: string;
}

export interface RbtvStreamChannelMeta {
  streamId: number;
  matchId: number;
  sportType: number;
  label: string;
  status: number;
  siteType: number;
}

export interface RbtvDecodedStreamPayload {
  streamId: number;
  label: string;
  primaryRawUrl: string;
  backupOrigins: string[];
  signedPrimaryUrl: string;
  signedBackupUrls: string[];
}

const RBTV_TOKEN_KEY_B64 = 'YTc5ODFjYzllYjJmNGQxOWRjZmVhNTdiMTAxZWNkODk=';
const RBTV_TOKEN_IV_B64 = 'ODAxN2QzYThmMTQwMGQyZg==';
const SPORT_SLUG_BY_ID = new Map<number, string>(
  RBTV_SPORT_DEFINITIONS.map((s) => [s.id, s.slug])
);

export function readVarint(buf: Buffer, startPos: number): [number, number] {
  let val = 0n;
  let shift = 0n;
  let pos = startPos;
  let guard = 0;

  while (pos < buf.length && guard < 10) {
    guard += 1;
    const b = buf[pos++];
    val |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7n;
  }

  return [Number(val), pos];
}

export function parseProtoFields(buf: Buffer): ProtoField[] {
  const fields: ProtoField[] = [];
  let pos = 0;

  while (pos < buf.length) {
    const [tag, p1] = readVarint(buf, pos);
    if (p1 <= pos || tag <= 0) break;
    pos = p1;

    const field = tag >>> 3;
    const wire = tag & 7;

    if (wire === 0) {
      const [varint, p2] = readVarint(buf, pos);
      pos = p2;
      fields.push({ field, wire, varint });
    } else if (wire === 2) {
      const [len, p2] = readVarint(buf, pos);
      pos = p2;
      if (len < 0 || pos + len > buf.length) break;
      const bytes = buf.subarray(pos, pos + len);
      pos += len;
      fields.push({ field, wire, bytes });
    } else if (wire === 5) {
      if (pos + 4 > buf.length) break;
      fields.push({ field, wire, bytes: buf.subarray(pos, pos + 4) });
      pos += 4;
    } else if (wire === 1) {
      if (pos + 8 > buf.length) break;
      fields.push({ field, wire, bytes: buf.subarray(pos, pos + 8) });
      pos += 8;
    } else {
      break;
    }
  }

  return fields;
}

export function unwrapProtoEnvelope(buf: Buffer): {
  code: number;
  message: string;
  payload: Buffer | null;
} {
  const fields = parseProtoFields(buf);
  const code = fields.find((f) => f.field === 2 && f.wire === 0)?.varint ?? 0;
  const msgBytes = fields.find((f) => f.field === 3 && f.wire === 2)?.bytes;
  const payload = fields.find((f) => f.field === 10 && f.wire === 2)?.bytes ?? null;
  return {
    code,
    message: msgBytes ? msgBytes.toString('utf8') : '',
    payload,
  };
}

export function decodeRot47(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    if (c >= 33 && c <= 126) {
      out += String.fromCharCode(33 + ((c + 14) % 94));
    } else {
      out += input[i];
    }
  }
  return out;
}

export function decodeRbtvStreamUrl(obfuscated: string): string {
  if (!obfuscated) return '';
  const decoded = decodeRot47(obfuscated);
  return decoded.length > 8 ? decoded.slice(8).trim() : '';
}

export function sanitizeExternalHttpUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (parsed.username || parsed.password) return '';
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

export function signRbtvSessionToken(rbSession: string): string {
  const cleanSession = String(rbSession || '').trim();
  if (!cleanSession) return '';

  const key = Buffer.from(Buffer.from(RBTV_TOKEN_KEY_B64, 'base64').toString('utf8'), 'utf8');
  const iv = Buffer.from(Buffer.from(RBTV_TOKEN_IV_B64, 'base64').toString('utf8'), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(cleanSession, 'utf8'),
    cipher.final(),
  ]).toString('base64');

  if (cleanSession.length >= 36 && cleanSession[14] === '7') {
    const urlSafe = encrypted
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '.');
    return `${encodeURIComponent(urlSafe)}b`;
  }
  return `${encodeURIComponent(encrypted)}a`;
}

export function buildSignedRbtvStreamUrl(rawDecryptedUrl: string, rbSession: string): string {
  const safeUrl = sanitizeExternalHttpUrl(rawDecryptedUrl);
  if (!safeUrl) return '';
  const token = signRbtvSessionToken(rbSession);
  if (!token) return safeUrl;
  const parsed = new URL(safeUrl);
  return `${parsed.origin}/token-${token}${parsed.pathname}${parsed.search}`;
}

function decodeRot13Ascii(input: string): string {
  return input.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

export function decodeRbtvCtuParam(rawValue: string): string {
  const trimmed = String(rawValue || '').trim();
  if (trimmed.length <= 8) return '';
  try {
    const b64 = decodeRot13Ascii(trimmed.slice(8)).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    return Buffer.from(b64 + pad, 'base64').toString('utf8').trim();
  } catch {
    return '';
  }
}

/**
 * Decodes RBTV+ CDN smart-link HLS segment URLs carrying `_ctump` (target CDN host)
 * and `_ctuph` (target media path + query) into the real direct MPEG-TS segment URL.
 */
export function decodeRbtvCtuSegmentUrl(rawSegUrl: string): string | null {
  try {
    const parsed = new URL(rawSegUrl);
    const rawMp = parsed.searchParams.get('_ctump');
    const rawPh = parsed.searchParams.get('_ctuph');
    if (!rawMp || !rawPh) return null;

    const decodedMp = decodeRbtvCtuParam(rawMp);
    const decodedPh = decodeRbtvCtuParam(rawPh);
    if (!decodedMp || !decodedPh) return null;

    if (/^https?:\/\//i.test(decodedPh)) {
      const safeDirect = sanitizeExternalHttpUrl(decodedPh);
      return safeDirect || null;
    }

    const firstCandidate = decodedMp.split(/[,\s|]+/)[0] || '';
    const rawHost = (firstCandidate.includes('@') ? firstCandidate.split('@').pop() : firstCandidate)?.trim() || '';
    if (!rawHost || !/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost) || !rawHost.includes('.')) {
      return null;
    }

    const cleanPath = decodedPh.startsWith('/') ? decodedPh : `/${decodedPh}`;
    const safeUrl = sanitizeExternalHttpUrl(`https://${rawHost}${cleanPath}`);
    return safeUrl || null;
  } catch {
    return null;
  }
}

export function parseBodySignatures(payload: Buffer): Record<number, string> {
  const sigs: Record<number, string> = {};
  for (const entry of parseProtoFields(payload)) {
    if (entry.field !== 1 || entry.wire !== 2 || !entry.bytes) continue;
    const kv = parseProtoFields(entry.bytes);
    const key = kv.find((f) => f.field === 1 && f.wire === 0)?.varint;
    const val = kv.find((f) => f.field === 2 && f.wire === 2)?.bytes?.toString('utf8');
    if (key !== undefined && val) {
      sigs[key] = val;
    }
  }
  return sigs;
}

export function parseMatchCounts(payload: Buffer): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const entry of parseProtoFields(payload)) {
    if (entry.field !== 1 || entry.wire !== 2 || !entry.bytes) continue;
    const kv = parseProtoFields(entry.bytes);
    const sportId = kv.find((f) => f.field === 1 && f.wire === 0)?.varint ?? 0;
    const count = kv.find((f) => f.field === 2 && f.wire === 0)?.varint ?? 0;
    counts[sportId] = count;
  }
  return counts;
}

function readLocalizedText(fields: ProtoField[], fieldNum = 3): string {
  const msg = fields.find((f) => f.field === fieldNum && f.wire === 2)?.bytes;
  if (!msg) return '';
  const sub = parseProtoFields(msg);
  return sub.find((f) => f.field === 2 && f.wire === 2)?.bytes?.toString('utf8').trim() || '';
}

export function classifyMatchPhase(
  statusCode: number,
  kickoffMs = 0,
  nowMs = Date.now()
): RbtvMatchPhase {
  return resolveCanonicalMatchState({
    statusCode,
    kickoffMs,
    nowMs,
  }).statusState;
}

export function computeMatchTiming(
  statusCode: number,
  sportType: number,
  timingMsg: Buffer | undefined,
  nowMs = Date.now()
): { statusLabel: string; minuteText: string } {
  if (statusCode === 0) {
    return { statusLabel: 'Programado', minuteText: '' };
  }
  if (statusCode === 10000) {
    return { statusLabel: 'Final', minuteText: 'FIN' };
  }
  if (statusCode > 10000) {
    return { statusLabel: 'Cancelado / Apl.', minuteText: 'APL' };
  }

  if (sportType === 1) {
    const tf = timingMsg ? parseProtoFields(timingMsg) : [];
    const h1Start = tf.find((f) => f.field === 3 && f.wire === 0)?.varint ?? 0;
    const h2Start = tf.find((f) => f.field === 4 && f.wire === 0)?.varint ?? 0;

    if (statusCode === 101) {
      if (h1Start > 0 && nowMs >= h1Start) {
        const min = Math.max(1, Math.floor((nowMs - h1Start) / 60_000) + 1);
        const txt = min > 45 ? `45+${min - 45}'` : `${min}'`;
        return { statusLabel: '1.ª Parte', minuteText: txt };
      }
      return { statusLabel: '1.ª Parte', minuteText: 'LIVE' };
    }
    if (statusCode === 102) {
      return { statusLabel: 'Descanso', minuteText: 'DESC' };
    }
    if (statusCode === 103) {
      if (h2Start > 0 && nowMs >= h2Start) {
        const min = Math.max(46, 45 + Math.floor((nowMs - h2Start) / 60_000) + 1);
        const txt = min > 90 ? `90+${min - 90}'` : `${min}'`;
        return { statusLabel: '2.ª Parte', minuteText: txt };
      }
      return { statusLabel: '2.ª Parte', minuteText: 'LIVE' };
    }
    if (statusCode === 104) {
      return { statusLabel: 'Prórroga', minuteText: 'PRÓR' };
    }
    if (statusCode === 105) {
      return { statusLabel: 'Penaltis', minuteText: 'PEN' };
    }
  }

  return { statusLabel: 'En vivo', minuteText: 'LIVE' };
}

function parseScoreMessage(scoreContainer: Buffer | undefined, phase: RbtvMatchPhase): {
  homeScore: number | null;
  awayScore: number | null;
} {
  if (!scoreContainer || phase === 'upcoming') {
    return { homeScore: null, awayScore: null };
  }
  const fields = parseProtoFields(scoreContainer);
  const homeMsg = fields.find((f) => f.field === 1 && f.wire === 2)?.bytes;
  const awayMsg = fields.find((f) => f.field === 2 && f.wire === 2)?.bytes;
  if (!homeMsg && !awayMsg) {
    return { homeScore: null, awayScore: null };
  }
  const homeVal = homeMsg
    ? (parseProtoFields(homeMsg).find((f) => f.field === 10 && f.wire === 0)?.varint ?? 0)
    : 0;
  const awayVal = awayMsg
    ? (parseProtoFields(awayMsg).find((f) => f.field === 10 && f.wire === 0)?.varint ?? 0)
    : 0;
  return { homeScore: homeVal, awayScore: awayVal };
}

export function parseLiveMatchesResponse(
  payload: Buffer,
  nowMs = Date.now()
): { matches: RbtvLiveMatchItem[]; streamCountByMatchId: Map<number, number> } {
  const rootFields = parseProtoFields(payload);

  const streamCountByMatchId = new Map<number, number>();
  for (const sf of rootFields) {
    if (sf.field !== 2 || sf.wire !== 2 || !sf.bytes) continue;
    const sub = parseProtoFields(sf.bytes);
    const matchId = sub.find((f) => f.field === 50 && f.wire === 0)?.varint;
    if (matchId) {
      streamCountByMatchId.set(matchId, (streamCountByMatchId.get(matchId) ?? 0) + 1);
    }
  }

  const matches: RbtvLiveMatchItem[] = [];
  for (const mf of rootFields) {
    if (mf.field !== 1 || mf.wire !== 2 || !mf.bytes) continue;
    const item = parseSingleMatch(mf.bytes, streamCountByMatchId, nowMs);
    if (item) matches.push(item);
  }

  return { matches, streamCountByMatchId };
}

export function parseSingleMatch(
  matchBuf: Buffer,
  streamCountByMatchId: ReadonlyMap<number, number>,
  nowMs = Date.now()
): RbtvLiveMatchItem | null {
  const f = parseProtoFields(matchBuf);
  const matchId = f.find((x) => x.field === 1 && x.wire === 0)?.varint ?? 0;
  if (!matchId) return null;

  const sportType = f.find((x) => x.field === 2 && x.wire === 0)?.varint ?? 1;
  const kickoffMs = f.find((x) => x.field === 3 && x.wire === 0)?.varint ?? 0;
  const statusCode = f.find((x) => x.field === 4 && x.wire === 0)?.varint ?? 0;
  const phase = classifyMatchPhase(statusCode, kickoffMs, nowMs);
  const timingMsg = f.find((x) => x.field === 150 && x.wire === 2)?.bytes;
  const effectiveStatusCode = phase === 'upcoming' ? 0 : phase === 'finished' && statusCode < 10000 ? 10000 : statusCode;
  const { statusLabel, minuteText } = computeMatchTiming(effectiveStatusCode, sportType, timingMsg, nowMs);

  // Competition & country metadata (field 10)
  let competitionId = 0;
  let competitionName = '';
  let competitionLogoUrl = '';
  let countryName = '';
  let countryFlagUrl = '';
  const compBytes = f.find((x) => x.field === 10 && x.wire === 2)?.bytes;
  if (compBytes) {
    const cf = parseProtoFields(compBytes);
    competitionId = cf.find((x) => x.field === 1 && x.wire === 0)?.varint ?? 0;
    competitionName = readLocalizedText(cf, 3);
    competitionLogoUrl = sanitizeExternalHttpUrl(
      cf.find((x) => x.field === 4 && x.wire === 2)?.bytes?.toString('utf8') || ''
    );
    const countryBytes = cf.find((x) => x.field === 80 && x.wire === 2)?.bytes;
    if (countryBytes) {
      const ctry = parseProtoFields(countryBytes);
      countryName = readLocalizedText(ctry, 3);
      countryFlagUrl = sanitizeExternalHttpUrl(
        ctry.find((x) => x.field === 4 && x.wire === 2)?.bytes?.toString('utf8') || ''
      );
    }
  }

  // Title + Home / Away teams (repeated field 30)
  let title = '';
  const teams: RbtvTeamInfo[] = [];
  for (const entry of f) {
    if (entry.field !== 30 || entry.wire !== 2 || !entry.bytes) continue;
    const tf = parseProtoFields(entry.bytes);
    const maybeTitle = tf.find((x) => x.field === 2 && x.wire === 2)?.bytes?.toString('utf8')?.trim();
    if (maybeTitle && !title) {
      title = maybeTitle;
    }
    const teamMsg = tf.find((x) => x.field === 10 && x.wire === 2)?.bytes;
    if (teamMsg) {
      const teamFields = parseProtoFields(teamMsg);
      const id = teamFields.find((x) => x.field === 1 && x.wire === 0)?.varint ?? 0;
      const name = readLocalizedText(teamFields, 3);
      const logoUrl = sanitizeExternalHttpUrl(
        teamFields.find((x) => x.field === 4 && x.wire === 2)?.bytes?.toString('utf8') || ''
      );
      if (name) {
        teams.push({ id, name, logoUrl });
      }
    }
  }

  const homeTeam = teams[0] ?? null;
  const awayTeam = teams[1] ?? null;
  if (!title) {
    if (homeTeam && awayTeam) title = `${homeTeam.name} vs ${awayTeam.name}`;
    else if (homeTeam) title = homeTeam.name;
    else title = competitionName || `Partido #${matchId}`;
  }

  const scoreBytes = f.find((x) => x.field === 100 && x.wire === 2)?.bytes;
  const { homeScore, awayScore } = parseScoreMessage(scoreBytes, phase);

  const relativePath =
    f.find((x) => x.field === 85 && x.wire === 2)?.bytes?.toString('utf8')?.trim() || '';
  const streamCount = streamCountByMatchId.get(matchId) ?? 0;

  return {
    matchId,
    sportType,
    sportSlug: SPORT_SLUG_BY_ID.get(sportType) || 'others',
    kickoffMs,
    statusCode,
    phase,
    statusLabel,
    minuteText,
    title,
    competitionId,
    competitionName: competitionName || countryName || 'Competición',
    competitionLogoUrl,
    countryName,
    countryFlagUrl,
    homeTeam,
    awayTeam,
    homeScore,
    awayScore,
    hasStream: streamCount > 0,
    streamCount,
    relativePath,
  };
}

export function parseMatchDetailStreams(payload: Buffer): RbtvStreamChannelMeta[] {
  const streams: RbtvStreamChannelMeta[] = [];
  const seen = new Set<string>();

  for (const f of parseProtoFields(payload)) {
    if (f.field !== 2 || f.wire !== 2 || !f.bytes) continue;
    const sf = parseProtoFields(f.bytes);
    const streamId = sf.find((x) => x.field === 1 && x.wire === 0)?.varint ?? 0;
    const sportType = sf.find((x) => x.field === 2 && x.wire === 0)?.varint ?? 1;
    const label =
      sf.find((x) => x.field === 3 && x.wire === 2)?.bytes?.toString('utf8')?.trim() ||
      `Canal ${streams.length + 1}`;
    const status = sf.find((x) => x.field === 5 && x.wire === 0)?.varint ?? 0;
    const siteType = sf.find((x) => x.field === 9 && x.wire === 0)?.varint ?? 2001;
    const matchId = sf.find((x) => x.field === 50 && x.wire === 0)?.varint ?? 0;

    if (!streamId) continue;
    const dedupeKey = `${streamId}:${siteType}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    streams.push({
      streamId,
      matchId,
      sportType,
      label,
      status,
      siteType,
    });
  }

  return streams;
}

export function parseStreamDetailPayload(
  payload: Buffer,
  rbSession: string
): RbtvDecodedStreamPayload | null {
  const root = parseProtoFields(payload);
  const streamMsg = root.find((f) => f.field === 2 && f.wire === 2)?.bytes;
  if (!streamMsg) return null;

  const sf = parseProtoFields(streamMsg);
  const streamId = sf.find((x) => x.field === 1 && x.wire === 0)?.varint ?? 0;
  const label = sf.find((x) => x.field === 3 && x.wire === 2)?.bytes?.toString('utf8')?.trim() || 'RBTV+';
  const rawUrlEnc = sf.find((x) => x.field === 4 && x.wire === 2)?.bytes?.toString('utf8') || '';
  const primaryRawUrl = sanitizeExternalHttpUrl(decodeRbtvStreamUrl(rawUrlEnc));
  if (!primaryRawUrl) return null;

  const primaryParsed = new URL(primaryRawUrl);
  const backupOrigins: string[] = [];
  for (const bf of sf) {
    if (bf.field !== 12 || bf.wire !== 2 || !bf.bytes) continue;
    const decodedOrigin = sanitizeExternalHttpUrl(decodeRbtvStreamUrl(bf.bytes.toString('utf8')));
    if (decodedOrigin) {
      const originOnly = new URL(decodedOrigin).origin;
      if (originOnly !== primaryParsed.origin && !backupOrigins.includes(originOnly)) {
        backupOrigins.push(originOnly);
      }
    }
  }

  const signedPrimaryUrl = buildSignedRbtvStreamUrl(primaryRawUrl, rbSession);
  const signedBackupUrls = backupOrigins
    .map((origin) =>
      buildSignedRbtvStreamUrl(`${origin}${primaryParsed.pathname}${primaryParsed.search}`, rbSession)
    )
    .filter(Boolean);

  return {
    streamId,
    label,
    primaryRawUrl,
    backupOrigins,
    signedPrimaryUrl,
    signedBackupUrls,
  };
}
