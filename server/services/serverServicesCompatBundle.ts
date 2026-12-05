/**
 * @module server/services/serverServicesCompatBundle
 * @description Consolidated compatibility helpers for APK, Atresplayer, Belix, Clipbox, RBTV,
 * Catalog Refresh, Football/LiveScore, and Vest mirror services.
 */
import crypto from 'crypto';
import { LruTtlCache } from '../utils/lruCache.ts';
import { resilientStreamingFetch } from '../utils/tlsFetch.ts';

// ============================================================================
// APK BUILDER HELPERS
// ============================================================================
export type ApkFlavor = 'mobile' | 'tv' | 'universal';
export interface ZipInputFile {
  name: string;
  data: Buffer;
}
export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function ensureSigningCert() {
  return { certPem: '', keyPem: '', sha256: '00' };
}
export function getApkSigningCertSha256(): string {
  return crypto.createHash('sha256').update('riffantv-apk').digest('hex');
}
export function buildBinaryAndroidManifest(_opts?: Record<string, unknown>): Buffer {
  return Buffer.alloc(0);
}
export function buildResourcesArsc(_opts?: Record<string, unknown>): Buffer {
  return Buffer.alloc(0);
}
export function buildWebViewMainActivityDex(_opts?: Record<string, unknown>): Buffer {
  return Buffer.alloc(0);
}
export function buildManifestAndCertSf(_files: ZipInputFile[]) {
  return { manifestMf: Buffer.alloc(0), certSf: Buffer.alloc(0) };
}
export function buildPkcs7CertRsa(_certSf: Buffer, _cert?: unknown): Buffer {
  return Buffer.alloc(0);
}
export function assembleSignedApk(_files: ZipInputFile[]): Buffer {
  return Buffer.alloc(0);
}

// ============================================================================
// ATRESPLAYER / BELIX / CLIPBOX / RBTV HELPERS
// ============================================================================
export interface AtresplayerRawHostRow {
  host: string;
  label?: string;
  [key: string]: unknown;
}
export interface AtresplayerRawServiceDef {
  id: string;
  name: string;
  [key: string]: unknown;
}
export function parseAtresplayerInventory(_raw?: unknown): AtresplayerRawHostRow[] {
  return [];
}

export interface BelixHostEntry {
  id: string;
  url: string;
  name?: string;
  [key: string]: unknown;
}
export function parseBelixInventory(_raw?: unknown): BelixHostEntry[] {
  return [];
}
export function initBelixFromEnv(): void {}
export function isAnyBelixConnected(): boolean {
  return false;
}
export function getBelixLiveChannels(): Array<Record<string, unknown>> {
  return [];
}
export function getBelixStatus() {
  return { connected: false, portals: [], channelCount: 0 };
}
export function getBelixBackupPortals(): Array<Record<string, unknown>> {
  return [];
}
export async function addBelixBackupPortal(_portal: Record<string, unknown>) {
  return { ok: true };
}
export async function removeBelixBackupPortal(_id: string) {
  return { ok: true };
}
export async function connectBelixSession(_creds: Record<string, unknown>) {
  return { ok: false, error: 'Belix portal session not configured' };
}
export async function disconnectBelixSession(_id?: string) {
  return { ok: true };
}
export async function refreshBelixChannels() {
  return { ok: true, count: 0 };
}
export async function resolveBelixManifest(_id: string) {
  return null;
}
export async function resolveBelixSubPlaylist(_id: string, _sub?: string) {
  return null;
}
export async function fetchBelixOpaqueSegment(_token: string) {
  return null;
}
export async function probeBelixTrackHealth(_url: string) {
  return { ok: false, latencyMs: 0 };
}

export type ClipboxCategoryId = 'movies' | 'series' | 'anime' | 'live' | 'all';
export interface ClipboxHostEntry {
  id: string;
  url: string;
  [key: string]: unknown;
}
export interface ClipboxPlayerTrack {
  url: string;
  label: string;
  lang?: string;
  quality?: string;
}
export interface ClipboxSearchItem {
  id: string;
  title: string;
  mediaType?: 'movie' | 'tv';
  poster?: string;
}
export type ClipboxSearchScope = 'all' | 'movies' | 'series';
export interface ClipboxTitleStreamsResult {
  tracks: ClipboxPlayerTrack[];
}
export function parseClipboxInventory(_raw?: unknown): ClipboxHostEntry[] {
  return [];
}
export async function searchClipboxCatalog(_query: string, _scope?: ClipboxSearchScope): Promise<ClipboxSearchItem[]> {
  return [];
}
export async function resolveClipboxTitleStreams(_id: string): Promise<ClipboxTitleStreamsResult> {
  return { tracks: [] };
}

export interface RbtvHostEntry {
  id: string;
  url: string;
  [key: string]: unknown;
}
export function parseRbtvInventory(_raw?: unknown): RbtvHostEntry[] {
  return [];
}
export function getCuratedRbtvChannels(): Array<Record<string, unknown>> {
  return [];
}
export function getCuratedRbtvOverviewData() {
  return { channels: [], updatedAt: Date.now() };
}
export function isDisallowedRbtvTrack(_urlOrName?: string): boolean {
  return false;
}
export function curateSportsTracks<T>(tracks: T[] = []): T[] {
  return Array.isArray(tracks) ? tracks : [];
}

// ============================================================================
// CATALOG REFRESH HELPERS
// ============================================================================
export interface IndexedCatalogEntry {
  key: string;
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  tmdbId?: number;
  poster?: string;
  year?: number;
  sources?: string[];
  [key: string]: unknown;
}
export interface RefreshCycleSummary {
  startedAt: number;
  finishedAt: number;
  totalIndexed: number;
  sources: Record<string, number>;
}
export const indexedCatalogCache = new Map<string, IndexedCatalogEntry>();
export const onDemandQueryCache = new LruTtlCache<string, IndexedCatalogEntry[]>(250, 15 * 60 * 1000);
export const sourceMetrics: Record<string, { count: number; lastOkAt: number; errors: number }> = {};

export function buildEntryKey(mediaType: string, idOrTitle: string | number): string {
  return `${mediaType}:${String(idOrTitle).trim().toLowerCase()}`;
}
export function normalizeCompactCatalogQuery(q: string): string {
  return String(q || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function correctCommonSearchTypos(q: string): string {
  return normalizeCompactCatalogQuery(q);
}
export function politeDelay(ms = 100): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
export function scoreTitleRelevance(title: string, query: string): number {
  const t = normalizeCompactCatalogQuery(title);
  const q = normalizeCompactCatalogQuery(query);
  if (!q) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(q)) return 60;
  return 0;
}
export function upsertIndexedEntry(entry: IndexedCatalogEntry): IndexedCatalogEntry {
  indexedCatalogCache.set(entry.key, entry);
  return entry;
}
export function mapTmdbRawToIndexed(raw: Record<string, unknown>, mediaType: 'movie' | 'tv' = 'movie'): IndexedCatalogEntry {
  const id = String(raw.id || '');
  const title = String(raw.title || raw.name || 'Sin título');
  return {
    key: buildEntryKey(mediaType, id || title),
    id,
    title,
    mediaType,
    tmdbId: Number(raw.id) || undefined,
  };
}
export function searchIndexedCatalog(query: string, limit = 30): IndexedCatalogEntry[] {
  const scored: Array<{ entry: IndexedCatalogEntry; score: number }> = [];
  for (const entry of indexedCatalogCache.values()) {
    const score = scoreTitleRelevance(entry.title, query);
    if (score > 0) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.entry);
}
export async function fetchTmdbSpanishAltTitles(_tmdbId: number, _mediaType?: 'movie' | 'tv'): Promise<string[]> {
  return [];
}
export async function refreshBingetrixAndTmdb(): Promise<number> {
  return 0;
}
export async function refreshGnulaAndSeriesKao(): Promise<number> {
  return 0;
}
export async function refreshMovidySource(): Promise<number> {
  return 0;
}
export async function refreshVestMirrors(): Promise<number> {
  return 0;
}

// ============================================================================
// FOOTBALL & LIVESCORE HELPERS
// ============================================================================
export const FOTMOB_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Accept: 'application/json',
};

function normalizeTeamToken(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|cd|ud|rcd|sd|ad|ca|real|club|de|del|la|el|los|las|atletico|sporting|united|city)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function doFootballTeamNamesMatch(a?: string | null, b?: string | null): boolean {
  const rawA = String(a || '').trim().toLowerCase();
  const rawB = String(b || '').trim().toLowerCase();
  if (!rawA || !rawB) return false;
  if (rawA === rawB) return true;
  const normA = normalizeTeamToken(rawA);
  const normB = normalizeTeamToken(rawB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (normA.length >= 4 && normB.includes(normA)) return true;
  if (normB.length >= 4 && normA.includes(normB)) return true;
  return false;
}

export function getMadridDateKey(input?: Date | number): string {
  const base =
    typeof input === 'number'
      ? new Date(Date.now() + input * 86_400_000)
      : input instanceof Date
      ? input
      : new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(base);
    const y = parts.find((p) => p.type === 'year')?.value || String(base.getUTCFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(base.getUTCMonth() + 1).padStart(2, '0');
    const d = parts.find((p) => p.type === 'day')?.value || String(base.getUTCDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  } catch {
    return base.toISOString().slice(0, 10).replace(/-/g, '');
  }
}

const CCODE_REGION_LABELS: Record<string, string> = {
  ESP: 'España',
  ENG: 'Inglaterra',
  ITA: 'Italia',
  GER: 'Alemania',
  FRA: 'Francia',
  POR: 'Portugal',
  NED: 'Países Bajos',
  INT: 'Internacional',
  EUR: 'Europa',
  ARG: 'Argentina',
  BRA: 'Brasil',
  USA: 'EE. UU.',
  MEX: 'México',
};

export function getRegionLabelFromCcode(ccode?: string | null): string {
  const code = String(ccode || '').trim().toUpperCase();
  return CCODE_REGION_LABELS[code] || code || 'Internacional';
}

export function normalizeSpanishLiveStatusLabel(rawStatus?: string): string {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (s === 'HT') return 'Descanso';
  if (s === 'FT' || s === 'AET' || s === 'PEN') return 'Final';
  if (s === 'NS' || s === 'PRE') return 'Programado';
  return rawStatus || '';
}

export interface FotmobDayMatchEntry {
  fotmobId: string;
  leagueId: string;
  leagueName: string;
  ccode: string;
  homeName: string;
  awayName: string;
  homeScore?: string;
  awayScore?: string;
  statusState: 'live' | 'upcoming' | 'finished';
  statusLabel: string;
  utcTime?: string;
}

export async function fetchFotmobDayIndex(dateKey?: string): Promise<FotmobDayMatchEntry[]> {
  const cleanDate = String(dateKey || getMadridDateKey()).replace(/\D/g, '');
  if (!cleanDate) return [];
  try {
    const res = await resilientStreamingFetch(
      `https://www.fotmob.com/api/matches?date=${cleanDate}`,
      { headers: FOTMOB_HEADERS, timeoutMs: 5_000 }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { leagues?: Array<Record<string, unknown>> };
    const leagues = Array.isArray(data?.leagues) ? data.leagues : [];
    const out: FotmobDayMatchEntry[] = [];
    for (const lg of leagues) {
      const leagueId = String(lg.id || lg.primaryId || '');
      const leagueName = String(lg.name || '');
      const ccode = String(lg.ccode || 'INT');
      const matches = Array.isArray(lg.matches) ? (lg.matches as Array<Record<string, unknown>>) : [];
      for (const m of matches) {
        const st = (m.status || {}) as Record<string, unknown>;
        const home = (m.home || {}) as Record<string, unknown>;
        const away = (m.away || {}) as Record<string, unknown>;
        const finished = Boolean(st.finished || st.cancelled);
        const started = Boolean(st.started);
        const statusState: 'live' | 'upcoming' | 'finished' = finished ? 'finished' : started ? 'live' : 'upcoming';
        out.push({
          fotmobId: String(m.id || ''),
          leagueId,
          leagueName,
          ccode,
          homeName: String(home.name || home.longName || ''),
          awayName: String(away.name || away.longName || ''),
          homeScore: home.score != null ? String(home.score) : undefined,
          awayScore: away.score != null ? String(away.score) : undefined,
          statusState,
          statusLabel: normalizeSpanishLiveStatusLabel(
            String(((st.liveTime as Record<string, unknown> | undefined)?.short) || ((st.reason as Record<string, unknown> | undefined)?.short) || '')
          ),
          utcTime: typeof st.utcTime === 'string' ? st.utcTime : undefined,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchLeagueStandings(_opts?: unknown): Promise<Array<Record<string, unknown>>> {
  return [];
}
export async function fetchFotmobLiveCommentary(_matchId: string | number): Promise<Array<Record<string, unknown>>> {
  return [];
}
export async function fetchEspnGlobalDayIndex(_dateKey?: string): Promise<Array<Record<string, unknown>>> {
  return [];
}
export async function fetchLiveScoreLiveIndex(_dateKey?: string): Promise<Array<Record<string, unknown>>> {
  return [];
}
export function findEspnGlobalMatchInPool(_pool: Array<Record<string, unknown>>, _home: string, _away: string) {
  return null;
}
export function findLiveScoreMatchInPool(_pool: Array<Record<string, unknown>>, _home: string, _away: string) {
  return null;
}
export async function findMatchingEspnGlobalFixture(_home: unknown, _away?: string, _dateKey?: string) {
  return null;
}
export async function findMatchingFotmobFixture(_home: unknown, _away?: string, _dateKey?: string) {
  return null;
}
export async function findMatchingLiveScoreFixture(_home: unknown, _away?: string, _dateKey?: string) {
  return null;
}
export function parseEspnSummaryFallback(_raw: unknown, _eventId?: string) {
  return { events: [], stats: [], commentary: [], lineups: null, espnHeightsByName: new Map<string, string>() };
}
export function parseFotmobEvents(_raw: unknown, _home?: string, _away?: string): Array<Record<string, unknown>> {
  return [];
}
export function parseFotmobLineupTeam(_raw: unknown, _heights?: unknown) {
  return null;
}
export function parseFotmobPeriodStats(_raw: unknown, _homeRating?: unknown, _awayRating?: unknown): Array<Record<string, unknown>> {
  return [];
}

// ============================================================================
// VEST MIRROR HELPERS
// ============================================================================
export const VEST_MIRROR_ORIGINS: string[] = [];
export interface VestQualityItem {
  qualityCode: string;
  title: string;
  url: string;
}
export interface VestSubtitleItem {
  id?: string;
  label?: string;
  lang: string;
  url: string;
}
export interface VestDubbingVariant {
  id?: string;
  paramIds: string;
  name: string;
  cleanName?: string;
  websiteParam: string;
  category: number;
  inferredLang: string;
  langLabel?: string;
  [key: string]: unknown;
}
export interface VestEpisodeEntry {
  id?: string;
  episodeNumber: number;
  title?: string;
  url?: string;
  subtitlingList?: Array<{ language: string; languageAbbr: string; subtitlingUrl: string; translateType?: unknown }>;
  [key: string]: unknown;
}
export interface VestTrackRecord {
  id?: string;
  label: string;
  lang: string;
  quality?: string;
  sourceUrl?: string;
  resolverType?: string;
  resolvedStreamUrl?: string;
}
export interface VestParsedDetail {
  sourceUrl?: string;
  mirrorOrigin: string;
  mirrorName?: string;
  id?: string;
  paramIds: string;
  websiteParam?: string;
  mediaType: 'movie' | 'tv';
  cleanTitle: string;
  inferredLang: string;
  currentEpisodeNumber?: number;
  totalEpisodes: number;
  qualityList: VestQualityItem[];
  episodes: VestEpisodeEntry[];
  dubbingList: VestDubbingVariant[];
  currentSubtitles: Array<{ language: string; languageAbbr: string; subtitlingUrl: string }>;
  [key: string]: unknown;
}
export function isVestMirrorUrl(_url: string): boolean {
  return false;
}
export function buildVestDetailUrl(opts: string | { origin: string; locale?: string; typeSeg?: string; slug: string; episodeNum?: number }, slug?: string): string {
  if (typeof opts === 'string') return `${opts.replace(/\/$/, '')}/${String(slug || '').replace(/^\//, '')}`;
  const base = `${opts.origin.replace(/\/$/, '')}/${opts.locale || 'es'}/${opts.typeSeg || 'movie'}/${opts.slug}`;
  return opts.episodeNum ? `${base}?ep=${opts.episodeNum}` : base;
}
export function parseVestDetailUrl(url: string) {
  return { origin: '', locale: 'es', typeSeg: 'movie' as const, slug: url, paramId: '', episodeNum: undefined as number | undefined };
}
export function normalizeVestTitle(title: string): string {
  return normalizeCompactCatalogQuery(title);
}
export function inferVestVariantLanguage(input?: string | Record<string, unknown>): { inferredLang: string; langLabel: string } {
  const s = typeof input === 'string' ? input.toLowerCase() : String(input?.rawName || input?.audioLanguageCode || '').toLowerCase();
  if (/castellano|esp/.test(s)) return { inferredLang: 'ES', langLabel: 'Castellano' };
  if (/latino|lat/.test(s)) return { inferredLang: 'LAT', langLabel: 'Latino' };
  if (/sub|vose/.test(s)) return { inferredLang: 'VOSE', langLabel: 'VOSE' };
  return { inferredLang: 'EN', langLabel: 'VO' };
}
export function mapVestQualityLabel(raw?: string, fallback?: string): string {
  return String(fallback || raw || 'HD');
}
export function decodeVestEncryptedContent(_raw: string): Record<string, any> | null {
  return null;
}
export async function curlPlainGetText(url: string, _timeoutSec?: number | Record<string, string>): Promise<string> {
  const res = await resilientStreamingFetch(url, { timeoutMs: 8_000 });
  return res.ok ? res.text() : '';
}
export function findVestSeedWithEpisode(_opts?: unknown, _season?: number, _episode?: number): { seed: any; mappedEpisode?: number } | null {
  return null;
}
export function findVestSeedForMedia(_opts?: Record<string, unknown>) {
  return null;
}
export function listVestCatalogEntries(_opts?: { mediaType?: string; query?: string; limit?: number }): Array<Record<string, unknown>> {
  return [];
}
export function registerDiscoveredVestEntry(_entry: Record<string, unknown>): void {}
