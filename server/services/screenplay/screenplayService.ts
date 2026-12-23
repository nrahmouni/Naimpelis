/**
 * @module server/services/screenplay/screenplayService
 * @description Orchestrates screenplay search, safe downloading, manual import,
 * persistent deduplicated caching, SRT alignment, and LightPack bundle assembly.
 * Zero AI calls. Confines all filesystem access strictly inside SCREENPLAY_CACHE_DIR.
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  getDocumentTypeLabel,
  type ScreenplayAlignmentReport,
  type ScreenplayCandidate,
  type ScreenplayDocumentRecord,
  type ScreenplayFileFormat,
  type ScreenplayLightPackBundle,
  type ScreenplayMovieQuery,
  type ScreenplaySearchResult,
  type ScreenplaySummaryView,
} from '../../../shared/screenplayTypes.ts';
import { ENV } from '../../config/env.ts';
import { safeFetchFollowingRedirects } from '../../utils/ssrfGuard.ts';
import { searchScreenplayProviders, type ScreenplaySourceAdapter } from './screenplayAdapters.ts';
import { alignScreenplayWithSrt, buildSceneContextArtifacts } from './screenplayAligner.ts';
import {
  classifyAndScoreScreenplay,
  computeContentHash,
  detectLanguageDeterministic,
  detectScreenplayFormat,
  extractScreenplayTextFromBuffer,
  MAX_SCREENPLAY_FILE_BYTES,
  normalizeUtf8Text,
  parseScreenplayStructure,
} from './screenplayParser.ts';

const SCREENPLAY_CACHE_DIR = process.env.VITEST
  ? path.resolve(os.tmpdir(), 'riffantv-screenplay-cache')
  : path.resolve(ENV.dataDir, 'cinestudio', 'screenplay-cache');

const SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6h
const DOC_ID_RE = /^sp_[a-f0-9]{12,24}$/;
const ALLOWED_MANUAL_FORMATS = new Set<ScreenplayFileFormat>([
  'pdf',
  'html',
  'txt',
  'fdx',
  'fountain',
  'docx',
]);

const activeSearchControllers = new Map<string, AbortController>();
const searchProgressMap = new Map<
  string,
  {
    searchId: string;
    status: 'running' | 'done' | 'cancelled' | 'error';
    completedProviders: number;
    totalProviders: number;
    result?: ScreenplaySearchResult;
    updatedAt: number;
  }
>();

function ensureCacheDirs(): { docsDir: string; searchDir: string; alignDir: string } {
  const docsDir = path.resolve(SCREENPLAY_CACHE_DIR, 'docs');
  const searchDir = path.resolve(SCREENPLAY_CACHE_DIR, 'searches');
  const alignDir = path.resolve(SCREENPLAY_CACHE_DIR, 'alignments');
  fs.mkdirSync(docsDir, { recursive: true });
  fs.mkdirSync(searchDir, { recursive: true });
  fs.mkdirSync(alignDir, { recursive: true });
  return { docsDir, searchDir, alignDir };
}

function resolveConfinedFile(baseDir: string, fileName: string): string | null {
  const safeName = path.basename(fileName);
  if (!safeName || safeName === '.' || safeName === '..') return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedPath = path.resolve(resolvedBase, safeName);
  if (!resolvedPath.startsWith(resolvedBase + path.sep)) return null;
  return resolvedPath;
}

export function buildScreenplayMovieKey(query: ScreenplayMovieQuery): string {
  const raw = `${query.tmdbId || ''}|${query.imdbId || ''}|${query.originalTitle || query.title}|${query.year || ''}`
    .toLowerCase()
    .trim();
  return crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16);
}

export function isValidScreenplayDocId(docId: string): boolean {
  return DOC_ID_RE.test(String(docId || '').trim());
}

export function toScreenplaySummary(doc: ScreenplayDocumentRecord): ScreenplaySummaryView {
  return {
    docId: doc.docId,
    title: doc.title,
    ...(doc.year ? { year: doc.year } : {}),
    ...(doc.author ? { author: doc.author } : {}),
    language: doc.language,
    providerId: doc.providerId,
    providerName: doc.providerName,
    sourceUrl: doc.sourceUrl,
    format: doc.format,
    documentType: doc.documentType,
    documentTypeLabel: doc.documentTypeLabel,
    relevanceScore: doc.relevanceScore,
    downloadAllowed: doc.downloadAllowed,
    redistributionAllowed: doc.redistributionAllowed,
    licenseNote: doc.licenseNote,
    ...(doc.referenceOnly ? { referenceOnly: doc.referenceOnly } : {}),
    ...(doc.ocrUsed ? { ocrUsed: doc.ocrUsed } : {}),
    sceneCount: doc.scenes.length,
    dialogueCount: doc.quality.dialogueCount,
    characterCount: doc.characters.length,
    wordCount: doc.quality.wordCount,
    isIncomplete: doc.quality.isIncomplete,
    warnings: doc.quality.warnings,
    importedAt: doc.importedAt,
  };
}

function readJsonFileSafe<T>(filePath: string | null): T | null {
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonFileSafe(filePath: string | null, data: unknown): void {
  if (!filePath) return;
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function getCachedScreenplayDoc(docId: string): ScreenplayDocumentRecord | null {
  if (!isValidScreenplayDocId(docId)) return null;
  const { docsDir } = ensureCacheDirs();
  return readJsonFileSafe<ScreenplayDocumentRecord>(resolveConfinedFile(docsDir, `${docId}.json`));
}

export function listCachedScreenplaysForMovie(movieKey: string): ScreenplaySummaryView[] {
  if (!/^[a-f0-9]{12,24}$/.test(movieKey)) return [];
  const { docsDir } = ensureCacheDirs();
  const files = fs.readdirSync(docsDir).filter((f) => f.endsWith('.json'));
  const matches: ScreenplaySummaryView[] = [];
  for (const f of files) {
    const doc = readJsonFileSafe<ScreenplayDocumentRecord>(resolveConfinedFile(docsDir, f));
    if (doc && doc.movieKey === movieKey) {
      matches.push(toScreenplaySummary(doc));
    }
  }
  return matches.sort((a, b) => b.relevanceScore - a.relevanceScore);
}

export function saveScreenplayDocDeduped(doc: ScreenplayDocumentRecord): ScreenplayDocumentRecord {
  const { docsDir } = ensureCacheDirs();
  const targetPath = resolveConfinedFile(docsDir, `${doc.docId}.json`);
  // Deduplicate by content hash if non-empty
  if (doc.contentHash && !doc.referenceOnly) {
    const existingFiles = fs.readdirSync(docsDir).filter((f) => f.endsWith('.json'));
    for (const f of existingFiles) {
      const existing = readJsonFileSafe<ScreenplayDocumentRecord>(resolveConfinedFile(docsDir, f));
      if (
        existing &&
        existing.movieKey === doc.movieKey &&
        existing.contentHash === doc.contentHash &&
        !existing.referenceOnly &&
        existing.providerId === doc.providerId &&
        existing.redistributionAllowed === doc.redistributionAllowed
      ) {
        return existing;
      }
    }
  }
  writeJsonFileSafe(targetPath, doc);
  return doc;
}

export function cancelScreenplaySearch(searchId: string): boolean {
  const ctrl = activeSearchControllers.get(searchId);
  if (!ctrl) return false;
  ctrl.abort();
  activeSearchControllers.delete(searchId);
  const entry = searchProgressMap.get(searchId);
  if (entry) {
    entry.status = 'cancelled';
    entry.updatedAt = Date.now();
  }
  return true;
}

export function getScreenplaySearchStatus(searchId: string) {
  return searchProgressMap.get(searchId) || null;
}

export async function searchScreenplays(opts: {
  query: ScreenplayMovieQuery;
  searchId?: string;
  forceRefresh?: boolean;
  adapters?: ScreenplaySourceAdapter[];
  timeoutMs?: number;
  maxConcurrency?: number;
}): Promise<ScreenplaySearchResult> {
  const { searchDir } = ensureCacheDirs();
  const movieKey = buildScreenplayMovieKey(opts.query);
  const cacheFile = resolveConfinedFile(searchDir, `${movieKey}.json`);

  if (!opts.forceRefresh) {
    const cached = readJsonFileSafe<ScreenplaySearchResult>(cacheFile);
    if (
      cached &&
      !cached.cancelled &&
      Date.now() - Date.parse(cached.completedAt || '') < SEARCH_CACHE_TTL_MS
    ) {
      return { ...cached, fromCache: true };
    }
  }

  const searchId = opts.searchId || `sps_${crypto.randomBytes(6).toString('hex')}`;
  const ctrl = new AbortController();
  activeSearchControllers.set(searchId, ctrl);
  const totalProviders = (opts.adapters || []).length || 6;
  searchProgressMap.set(searchId, {
    searchId,
    status: 'running',
    completedProviders: 0,
    totalProviders,
    updatedAt: Date.now(),
  });

  try {
    const { providers, candidates } = await searchScreenplayProviders({
      query: opts.query,
      adapters: opts.adapters,
      maxConcurrency: opts.maxConcurrency ?? 3,
      timeoutMs: opts.timeoutMs ?? 6_500,
      signal: ctrl.signal,
      onProviderDone: () => {
        const entry = searchProgressMap.get(searchId);
        if (entry) {
          entry.completedProviders += 1;
          entry.updatedAt = Date.now();
        }
      },
    });

    const warnings: string[] = [];
    const blockedCount = providers.filter((p) => p.status === 'blocked').length;
    const failedCount = providers.filter((p) => p.status === 'error' || p.status === 'timeout').length;
    if (blockedCount > 0) {
      warnings.push(
        `${blockedCount} proveedor(es) limitaron el acceso automático (protección anti-bot/términos). Puedes importar un guion manualmente.`
      );
    }
    if (failedCount > 0) {
      warnings.push(`${failedCount} proveedor(es) no respondieron a tiempo y fueron omitidos.`);
    }
    if (candidates.length === 0) {
      warnings.push(
        'No se encontraron guiones automáticos descargables. CineStudio funcionará normalmente en Modo C/D (SRT + investigación).'
      );
    }

    const result: ScreenplaySearchResult = {
      searchId,
      movieKey,
      query: opts.query,
      providers,
      candidates,
      completedAt: new Date().toISOString(),
      fromCache: false,
      cancelled: ctrl.signal.aborted,
      warnings,
    };

    if (!result.cancelled) {
      writeJsonFileSafe(cacheFile, result);
    }

    searchProgressMap.set(searchId, {
      searchId,
      status: result.cancelled ? 'cancelled' : 'done',
      completedProviders: providers.length,
      totalProviders: providers.length,
      result,
      updatedAt: Date.now(),
    });
    return result;
  } catch (err) {
    searchProgressMap.set(searchId, {
      searchId,
      status: ctrl.signal.aborted ? 'cancelled' : 'error',
      completedProviders: 0,
      totalProviders,
      updatedAt: Date.now(),
    });
    throw err;
  } finally {
    activeSearchControllers.delete(searchId);
  }
}

function isAllowedScreenplayMime(mime: string, format: ScreenplayFileFormat): boolean {
  const low = mime.toLowerCase();
  if (!low || low === 'application/octet-stream') return true;
  if (format === 'pdf') return low.includes('pdf');
  if (format === 'docx') return low.includes('wordprocessingml') || low.includes('zip');
  if (format === 'html') return low.includes('html') || low.includes('text/');
  if (format === 'fdx') return low.includes('xml') || low.includes('text/');
  return low.startsWith('text/') || low.includes('json') || low.includes('xml');
}

export async function processScreenplayBuffer(opts: {
  buffer: Buffer;
  fileName: string;
  mimeType?: string;
  query: ScreenplayMovieQuery;
  sourceUrl?: string;
  providerId?: ScreenplayDocumentRecord['providerId'];
  providerName?: string;
  author?: string;
  downloadAllowed?: boolean;
  redistributionAllowed?: boolean;
  licenseNote?: string;
  allowLocalOcr?: boolean;
}): Promise<ScreenplayDocumentRecord> {
  if (opts.buffer.length === 0) {
    throw new Error('El archivo de guion está vacío.');
  }
  if (opts.buffer.length > MAX_SCREENPLAY_FILE_BYTES) {
    throw new Error('El archivo excede el tamaño máximo permitido (18 MB).');
  }

  const format = detectScreenplayFormat({
    fileName: opts.fileName,
    mimeType: opts.mimeType,
    buffer: opts.buffer,
    url: opts.sourceUrl,
  });
  if (format === 'unknown' || (opts.providerId === 'manual' && !ALLOWED_MANUAL_FORMATS.has(format) && format !== 'srt')) {
    throw new Error(
      'Formato no soportado. Usa PDF, HTML, TXT, FDX, Fountain o DOCX.'
    );
  }
  if (opts.mimeType && !isAllowedScreenplayMime(opts.mimeType, format)) {
    throw new Error(`Tipo MIME no permitido para ${format.toUpperCase()}: ${opts.mimeType}`);
  }

  const extracted = await extractScreenplayTextFromBuffer({
    buffer: opts.buffer,
    format,
    allowLocalOcr: opts.allowLocalOcr,
  });

  const cleanText = normalizeUtf8Text(extracted.text);
  if (!cleanText || cleanText.length < 40) {
    throw new Error(
      extracted.ocrRecommended
        ? 'El PDF parece escaneado y no contiene texto extraíble sin OCR local (tesseract/pdftoppm).'
        : 'No se pudo extraer texto útil del documento.'
    );
  }

  const parsed = parseScreenplayStructure(cleanText);
  const classified = classifyAndScoreScreenplay({
    text: cleanText,
    format,
    candidateTitle: opts.query.originalTitle || opts.query.title,
    candidateYear: opts.query.year ? String(opts.query.year) : undefined,
    candidateAuthor: opts.author,
    sourceUrl: opts.sourceUrl,
    query: opts.query,
    scenes: parsed.scenes,
  });

  if (extracted.ocrRecommended) {
    classified.quality.ocrRecommended = true;
    classified.quality.warnings.push(
      'Se recomienda OCR local para mejorar la extracción de este PDF escaneado.'
    );
  }

  const contentHash = computeContentHash(cleanText);
  const docId = `sp_${contentHash.slice(0, 16)}`;
  const language = detectLanguageDeterministic(cleanText);
  const movieKey = buildScreenplayMovieKey(opts.query);

  const doc: ScreenplayDocumentRecord = {
    docId,
    contentHash,
    movieKey,
    title: opts.query.title,
    ...(opts.query.originalTitle ? { originalTitle: opts.query.originalTitle } : {}),
    ...(opts.query.year ? { year: String(opts.query.year) } : {}),
    ...(opts.query.tmdbId ? { tmdbId: String(opts.query.tmdbId) } : {}),
    ...(opts.query.imdbId ? { imdbId: opts.query.imdbId } : {}),
    ...(opts.author ? { author: opts.author } : {}),
    language,
    providerId: opts.providerId || 'manual',
    providerName: opts.providerName || 'Importación manual',
    sourceUrl: opts.sourceUrl || `manual://${path.basename(opts.fileName)}`,
    format,
    documentType: classified.documentType,
    documentTypeLabel: classified.documentTypeLabel,
    relevanceScore: classified.relevanceScore,
    downloadAllowed: opts.downloadAllowed !== false,
    redistributionAllowed: Boolean(opts.redistributionAllowed),
    licenseNote:
      opts.licenseNote ||
      (opts.providerId === 'manual'
        ? 'Archivo proporcionado directamente por el usuario.'
        : 'Extraído desde fuente pública autorizada; respetar términos del proveedor.'),
    importedAt: new Date().toISOString(),
    rawText: cleanText,
    cleanMarkdown: parsed.cleanMarkdown,
    scenes: parsed.scenes,
    characters: parsed.characters,
    quality: classified.quality,
    ocrUsed: extracted.ocrUsed,
  };

  return saveScreenplayDocDeduped(doc);
}

export async function selectAndFetchScreenplayCandidate(opts: {
  candidate: ScreenplayCandidate;
  query: ScreenplayMovieQuery;
  allowLocalOcr?: boolean;
}): Promise<ScreenplayDocumentRecord> {
  const { candidate, query } = opts;
  const movieKey = buildScreenplayMovieKey(query);

  // Respect provider download/reuse restrictions: store reference-only metadata!
  if (!candidate.downloadAllowed || !candidate.downloadUrl) {
    const refHash = computeContentHash(`${candidate.providerId}:${candidate.sourceUrl}:${candidate.title}`);
    const refDoc: ScreenplayDocumentRecord = {
      docId: `sp_${refHash.slice(0, 16)}`,
      contentHash: refHash,
      movieKey,
      title: candidate.title || query.title,
      ...(query.originalTitle ? { originalTitle: query.originalTitle } : {}),
      ...(candidate.year || query.year ? { year: String(candidate.year || query.year) } : {}),
      ...(query.tmdbId ? { tmdbId: String(query.tmdbId) } : {}),
      ...(query.imdbId ? { imdbId: query.imdbId } : {}),
      ...(candidate.author ? { author: candidate.author } : {}),
      language: candidate.language || 'en',
      providerId: candidate.providerId,
      providerName: candidate.providerName,
      sourceUrl: candidate.sourceUrl,
      format: candidate.format,
      documentType: candidate.documentType,
      documentTypeLabel: getDocumentTypeLabel(candidate.documentType),
      relevanceScore: candidate.relevanceScore,
      downloadAllowed: false,
      redistributionAllowed: false,
      licenseNote: candidate.licenseNote,
      importedAt: new Date().toISOString(),
      rawText: '',
      cleanMarkdown: '',
      scenes: [],
      characters: [],
      quality: {
        isIncomplete: true,
        hasSluglines: Boolean(candidate.hasSluglines),
        hasActions: Boolean(candidate.hasActionDescriptions),
        hasCharacters: Boolean(candidate.hasCharacterCues),
        hasDialogues: false,
        hasEmotionalCues: false,
        hasNonDialogueBeats: false,
        pageEstimate: 0,
        characterCount: 0,
        wordCount: 0,
        sceneCount: 0,
        dialogueCount: 0,
        warnings: [
          'El proveedor no permite descarga automática directa; se conserva únicamente la referencia y metadatos permitidos.',
        ],
      },
      referenceOnly: true,
    };
    return saveScreenplayDocDeduped(refDoc);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 16_000);
  try {
    const { response, finalUrl } = await safeFetchFollowingRedirects(candidate.downloadUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CineStudioProScreenplayBot/1.0)',
      },
      signal: ctrl.signal,
    });
    if (!response.ok) {
      throw new Error(`El proveedor devolvió HTTP ${response.status} al descargar el guion.`);
    }
    const contentLen = Number(response.headers.get('content-length') || 0);
    if (contentLen > MAX_SCREENPLAY_FILE_BYTES) {
      throw new Error('El guion remoto excede el límite de 18 MB.');
    }
    const arrBuf = await response.arrayBuffer();
    const buf = Buffer.from(arrBuf);
    if (buf.length > MAX_SCREENPLAY_FILE_BYTES) {
      throw new Error('El guion remoto excede el límite de 18 MB.');
    }
    const mimeType = response.headers.get('content-type') || '';
    return processScreenplayBuffer({
      buffer: buf,
      fileName: path.basename(new URL(finalUrl).pathname) || 'screenplay.html',
      mimeType,
      query,
      sourceUrl: candidate.sourceUrl,
      providerId: candidate.providerId,
      providerName: candidate.providerName,
      author: candidate.author,
      downloadAllowed: true,
      redistributionAllowed: candidate.redistributionAllowed,
      licenseNote: candidate.licenseNote,
      allowLocalOcr: opts.allowLocalOcr,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function alignAndCacheScreenplayDoc(opts: {
  docId: string;
  srtText: string;
  bridgeSrtText?: string;
  srtLanguage?: string;
  durationMs?: number;
  force?: boolean;
}): ScreenplayAlignmentReport {
  const doc = getCachedScreenplayDoc(opts.docId);
  if (!doc) {
    throw new Error('Guion no encontrado en caché.');
  }
  const { alignDir } = ensureCacheDirs();
  const srtHash = computeContentHash(`${opts.srtText}|${opts.bridgeSrtText || ''}`).slice(0, 12);
  const alignFile = resolveConfinedFile(alignDir, `${doc.docId}_${srtHash}.json`);
  if (!opts.force) {
    const cached = readJsonFileSafe<ScreenplayAlignmentReport>(alignFile);
    if (cached) return cached;
  }

  const report = alignScreenplayWithSrt({
    doc,
    srtText: opts.srtText,
    bridgeSrtText: opts.bridgeSrtText,
    srtLanguage: opts.srtLanguage,
    durationMs: opts.durationMs,
  });
  writeJsonFileSafe(alignFile, report);
  return report;
}

export function buildScreenplayLightPackBundle(opts: {
  docId?: string | null;
  includeScreenplay?: boolean;
  srtText?: string;
  bridgeSrtText?: string;
  hasVisualRefs?: boolean;
  hasResearchMetadata?: boolean;
  movieKey?: string;
}): ScreenplayLightPackBundle {
  const includeScreenplay = opts.includeScreenplay !== false;
  const doc = includeScreenplay && opts.docId ? getCachedScreenplayDoc(opts.docId) : null;
  const srtText = String(opts.srtText || '').trim();

  let alignment: ScreenplayAlignmentReport | null = null;
  if (doc && !doc.referenceOnly && doc.scenes.length > 0 && srtText) {
    alignment = alignAndCacheScreenplayDoc({
      docId: doc.docId,
      srtText,
      bridgeSrtText: opts.bridgeSrtText,
    });
  }

  const ctx = buildSceneContextArtifacts({
    doc,
    alignment,
    srtText,
    hasVisualRefs: opts.hasVisualRefs,
    hasResearchMetadata: opts.hasResearchMetadata,
  });

  const sourceReferences: ScreenplayLightPackBundle['sourceReferences'] = [];
  if (doc) {
    sourceReferences.push({
      providerId: doc.providerId,
      providerName: doc.providerName,
      url: doc.sourceUrl,
      documentType: doc.documentType,
      licenseNote: doc.licenseNote,
      downloadAllowed: doc.downloadAllowed,
      redistributionAllowed: doc.redistributionAllowed,
      relevanceScore: doc.relevanceScore,
    });
  }

  let providersConsulted: ScreenplayLightPackBundle['providersConsulted'];
  if (opts.movieKey && /^[a-f0-9]{12,24}$/.test(opts.movieKey)) {
    const { searchDir } = ensureCacheDirs();
    const cachedSearch = readJsonFileSafe<ScreenplaySearchResult>(
      resolveConfinedFile(searchDir, `${opts.movieKey}.json`)
    );
    if (cachedSearch) {
      providersConsulted = cachedSearch.providers;
      for (const c of cachedSearch.candidates.slice(0, 5)) {
        if (!sourceReferences.some((s) => s.url === c.sourceUrl)) {
          sourceReferences.push({
            providerId: c.providerId,
            providerName: c.providerName,
            url: c.sourceUrl,
            documentType: c.documentType,
            licenseNote: c.licenseNote,
            downloadAllowed: c.downloadAllowed,
            redistributionAllowed: c.redistributionAllowed,
            relevanceScore: c.relevanceScore,
          });
        }
      }
    }
  }

  return {
    doc,
    alignment,
    sceneContext: ctx.sceneContext,
    characterIndex: ctx.characterIndex,
    narrativeTimeline: ctx.narrativeTimeline,
    sourceReferences,
    qualityReport: ctx.qualityReport,
    ...(providersConsulted ? { providersConsulted } : {}),
  };
}
