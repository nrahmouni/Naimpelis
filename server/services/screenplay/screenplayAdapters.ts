/**
 * @module server/services/screenplay/screenplayAdapters
 * @description Independent, fault-tolerant adapters for public screenplay sources:
 * IMSDb, Script Slug, Scripts on Screen, SimplyScripts, Daily Script, and Scripts.com.
 * Respects provider access controls, timeouts, SSRF guards, and never bypasses CAPTCHAs or auth.
 */

import crypto from 'crypto';
import {
  getDocumentTypeLabel,
  type ScreenplayCandidate,
  type ScreenplayFileFormat,
  type ScreenplayMovieQuery,
  type ScreenplayProviderId,
  type ScreenplayProviderStatus,
} from '../../../shared/screenplayTypes.ts';
import { safeFetchFollowingRedirects } from '../../utils/ssrfGuard.ts';
import { computeTitleSimilarity } from './screenplayParser.ts';

export interface ScreenplayAdapterContext {
  query: ScreenplayMovieQuery;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface ScreenplayAdapterResult {
  status: ScreenplayProviderStatus;
  candidates: ScreenplayCandidate[];
}

export interface ScreenplaySourceAdapter {
  id: ScreenplayProviderId;
  name: string;
  baseUrl: string;
  search: (ctx: ScreenplayAdapterContext) => Promise<ScreenplayAdapterResult>;
}

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (compatible; CineStudioProScreenplayBot/1.0; +metadata-search)',
  Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
};

function makeCandidateId(providerId: ScreenplayProviderId, url: string): string {
  const hash = crypto.createHash('sha1').update(`${providerId}:${url}`).digest('hex').slice(0, 12);
  return `${providerId}_${hash}`;
}

function buildSearchTerms(query: ScreenplayMovieQuery): string[] {
  const raw = [
    query.originalTitle,
    query.title,
    query.translatedTitle,
    ...(query.alternativeTitles || []),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const clean = String(r || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 4);
}

function slugifyHyphen(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function scoreQuickCandidate(
  query: ScreenplayMovieQuery,
  candTitle: string,
  candYear?: string,
  docType: ScreenplayCandidate['documentType'] = 'original_screenplay'
): Pick<ScreenplayCandidate, 'relevanceScore' | 'scoreBreakdown'> {
  const terms = buildSearchTerms(query);
  const bestSim = terms.reduce((best, t) => Math.max(best, computeTitleSimilarity(t, candTitle)), 0);
  const titleMatch = Math.round(bestSim * 30);
  const qYear = String(query.year || '').replace(/\D/g, '').slice(0, 4);
  const cYear = String(candYear || '').replace(/\D/g, '').slice(0, 4);
  const yearMatch = qYear ? (cYear && cYear === qYear ? 15 : cYear ? 0 : 7) : 8;
  const authorMatch = 4;
  const documentTypeScore =
    docType === 'original_screenplay' || docType === 'shooting_script'
      ? 22
      : docType === 'draft_screenplay'
        ? 18
        : docType === 'scene_action_script'
          ? 15
          : 8;
  const completenessScore = 8;
  const qualityScore = 6;
  return {
    relevanceScore: Math.max(
      0,
      Math.min(
        100,
        titleMatch + yearMatch + authorMatch + documentTypeScore + completenessScore + qualityScore
      )
    ),
    scoreBreakdown: {
      titleMatch,
      yearMatch,
      authorMatch,
      documentTypeScore,
      completenessScore,
      qualityScore,
    },
  };
}

function extractAnchorLinks(html: string, baseUrl: string): Array<{ href: string; text: string }> {
  const out: Array<{ href: string; text: string }> = [];
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const rawHref = (m[1] || '').trim();
    const text = (m[2] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!rawHref || !text) continue;
    try {
      const abs = new URL(rawHref, baseUrl).toString();
      out.push({ href: abs, text });
    } catch {
      // ignore invalid URL
    }
  }
  return out;
}

function looksBlockedOrCaptcha(status: number, body: string): boolean {
  if (status === 401 || status === 403 || status === 429) return true;
  const sample = body.slice(0, 3_000).toLowerCase();
  return (
    sample.includes('cf-browser-verification') ||
    sample.includes('captcha') ||
    sample.includes('just a moment...') ||
    sample.includes('access denied') ||
    sample.includes('verify you are human')
  );
}

async function fetchTextWithTimeoutRetry(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
  maxRetries = 1
): Promise<{ status: number; text: string; finalUrl: string; blocked: boolean }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      throw new Error('CANCELLED');
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onParentAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });
    try {
      const { response, finalUrl } = await safeFetchFollowingRedirects(url, {
        method: 'GET',
        headers: DEFAULT_HEADERS,
        signal: ctrl.signal,
      });
      const text = await response.text();
      const blocked = looksBlockedOrCaptcha(response.status, text);
      return { status: response.status, text, finalUrl, blocked };
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw new Error('CANCELLED');
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('fetch_failed');
}

function finishStatus(
  adapter: Pick<ScreenplaySourceAdapter, 'id' | 'name' | 'baseUrl'>,
  startedAt: number,
  candidates: ScreenplayCandidate[],
  status: ScreenplayProviderStatus['status'],
  message?: string
): ScreenplayAdapterResult {
  return {
    status: {
      providerId: adapter.id,
      name: adapter.name,
      baseUrl: adapter.baseUrl,
      status,
      resultsCount: candidates.length,
      latencyMs: Date.now() - startedAt,
      ...(message ? { message } : {}),
    },
    candidates,
  };
}

function detectFormatFromUrl(url: string): ScreenplayFileFormat {
  const low = url.toLowerCase();
  if (/\.pdf(?:$|\?)/.test(low)) return 'pdf';
  if (/\.fdx(?:$|\?)/.test(low)) return 'fdx';
  if (/\.fountain(?:$|\?)/.test(low)) return 'fountain';
  if (/\.txt(?:$|\?)/.test(low)) return 'txt';
  if (/\.docx(?:$|\?)/.test(low)) return 'docx';
  return 'html';
}

function makeAdapterErrorResult(
  adapter: Pick<ScreenplaySourceAdapter, 'id' | 'name' | 'baseUrl'>,
  startedAt: number,
  err: unknown
): ScreenplayAdapterResult {
  const msg = err instanceof Error ? err.message : 'Error consultando proveedor';
  if (msg === 'CANCELLED') {
    return finishStatus(adapter, startedAt, [], 'cancelled', 'Búsqueda cancelada');
  }
  if (/abort|timeout/i.test(msg)) {
    return finishStatus(adapter, startedAt, [], 'timeout', 'Tiempo de espera agotado');
  }
  return finishStatus(adapter, startedAt, [], 'error', msg.slice(0, 140));
}

/** 1. IMSDb Adapter */
const imsdbAdapter: ScreenplaySourceAdapter = {
  id: 'imsdb',
  name: 'IMSDb',
  baseUrl: 'https://imsdb.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;
      for (const term of terms.slice(0, 2)) {
        const searchUrl = `https://imsdb.com/search.php?search_query=${encodeURIComponent(term)}`;
        const res = await fetchTextWithTimeoutRetry(searchUrl, ctx.timeoutMs, ctx.signal);
        if (res.blocked) {
          hadBlocked = true;
          continue;
        }
        if (res.status !== 200) continue;
        const links = extractAnchorLinks(res.text, res.finalUrl);
        for (const l of links) {
          if (!/imsdb\.com\/Movie Scripts\/.+\.html/i.test(l.href)) continue;
          const cleanTitle = l.text.replace(/\s*Script$/i, '').trim();
          const sim = terms.reduce(
            (best, t) => Math.max(best, computeTitleSimilarity(t, cleanTitle)),
            0
          );
          if (sim < 0.45) continue;
          const slug = cleanTitle.replace(/\s+/g, '-');
          const scriptUrl = `https://imsdb.com/scripts/${encodeURIComponent(slug)}.html`;
          const score = scoreQuickCandidate(ctx.query, cleanTitle, undefined, 'original_screenplay');
          candidates.push({
            candidateId: makeCandidateId('imsdb', scriptUrl),
            providerId: 'imsdb',
            providerName: 'IMSDb',
            title: cleanTitle,
            matchedTitle: term,
            language: 'en',
            documentType: 'original_screenplay',
            documentTypeLabel: getDocumentTypeLabel('original_screenplay'),
            format: 'html',
            sourceUrl: l.href,
            downloadUrl: scriptUrl,
            downloadAllowed: true,
            redistributionAllowed: false,
            licenseNote:
              'Consulta pública en IMSDb; se conserva referencia y extracción local sin redistribuir el documento original.',
            hasSluglines: true,
            hasActionDescriptions: true,
            hasCharacterCues: true,
            ...score,
          });
        }
      }
      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso limitado o verificación anti-bot detectada en IMSDb.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

/** 2. Script Slug Adapter */
const scriptSlugAdapter: ScreenplaySourceAdapter = {
  id: 'scriptslug',
  name: 'Script Slug',
  baseUrl: 'https://www.scriptslug.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const qYear = String(ctx.query.year || '').replace(/\D/g, '').slice(0, 4);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;

      // Probe canonical slug directly when year is known (fast & respectful single request)
      for (const term of terms.slice(0, 2)) {
        const slugBase = slugifyHyphen(term);
        if (!slugBase) continue;
        const guessUrls = qYear
          ? [`https://www.scriptslug.com/script/${slugBase}-${qYear}`]
          : [`https://www.scriptslug.com/script/${slugBase}`];
        for (const url of guessUrls) {
          const res = await fetchTextWithTimeoutRetry(url, ctx.timeoutMs, ctx.signal, 0);
          if (res.blocked) {
            hadBlocked = true;
            continue;
          }
          if (res.status !== 200) continue;
          const pdfMatch = res.text.match(/https?:\/\/assets\.scriptslug\.com\/live\/pdf\/scripts\/[^"'\\\s]+\.pdf/i);
          const authorMatch = res.text.match(/written by\s+([^<|"\n]{3,60})/i);
          const titleFromPage =
            res.text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.replace(/[-|–]\s*Script Slug.*$/i, '').trim() ||
            term;
          const score = scoreQuickCandidate(ctx.query, titleFromPage, qYear, 'original_screenplay');
          candidates.push({
            candidateId: makeCandidateId('scriptslug', res.finalUrl),
            providerId: 'scriptslug',
            providerName: 'Script Slug',
            title: titleFromPage,
            matchedTitle: term,
            ...(qYear ? { year: qYear } : {}),
            ...(authorMatch ? { author: authorMatch[1].trim() } : {}),
            language: 'en',
            documentType: 'original_screenplay',
            documentTypeLabel: getDocumentTypeLabel('original_screenplay'),
            format: pdfMatch ? 'pdf' : 'html',
            sourceUrl: res.finalUrl,
            ...(pdfMatch ? { downloadUrl: pdfMatch[0] } : {}),
            downloadAllowed: Boolean(pdfMatch),
            redistributionAllowed: false,
            licenseNote:
              'Script Slug permite consulta educativa de PDFs públicos; no se redistribuyen archivos originales sin permiso.',
            hasSluglines: true,
            hasActionDescriptions: true,
            hasCharacterCues: true,
            ...score,
          });
        }
      }

      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso protegido o rate-limit en Script Slug.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

/** 3. Scripts on Screen Adapter */
const scriptsOnScreenAdapter: ScreenplaySourceAdapter = {
  id: 'scriptsonscreen',
  name: 'Scripts on Screen',
  baseUrl: 'https://scripts-onscreen.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;
      for (const term of terms.slice(0, 2)) {
        const searchUrl = `https://scripts-onscreen.com/?s=${encodeURIComponent(term)}`;
        const res = await fetchTextWithTimeoutRetry(searchUrl, ctx.timeoutMs, ctx.signal);
        if (res.blocked) {
          hadBlocked = true;
          continue;
        }
        if (res.status !== 200) continue;
        const links = extractAnchorLinks(res.text, res.finalUrl);
        for (const l of links) {
          if (!/scripts-onscreen\.com\/.+\-script-links\/?/i.test(l.href)) continue;
          const cleanTitle = l.text.replace(/\s*script\s*(?:links)?\s*$/i, '').trim();
          const sim = terms.reduce(
            (best, t) => Math.max(best, computeTitleSimilarity(t, cleanTitle)),
            0
          );
          if (sim < 0.45) continue;
          const score = scoreQuickCandidate(ctx.query, cleanTitle, undefined, 'original_screenplay');
          candidates.push({
            candidateId: makeCandidateId('scriptsonscreen', l.href),
            providerId: 'scriptsonscreen',
            providerName: 'Scripts on Screen',
            title: cleanTitle,
            matchedTitle: term,
            language: 'en',
            documentType: 'original_screenplay',
            documentTypeLabel: getDocumentTypeLabel('original_screenplay'),
            format: 'html',
            sourceUrl: l.href,
            downloadAllowed: false,
            redistributionAllowed: false,
            licenseNote:
              'Directorio de referencias externas. Solo se conservan metadatos y URL original.',
            ...score,
          });
        }
      }
      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso protegido en Scripts on Screen.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

/** 4. SimplyScripts Adapter */
const simplyScriptsAdapter: ScreenplaySourceAdapter = {
  id: 'simplyscripts',
  name: 'SimplyScripts',
  baseUrl: 'https://www.simplyscripts.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;
      const firstLetter = slugifyHyphen(terms[0] || '').charAt(0).toUpperCase();
      const indexUrl =
        firstLetter && /[A-Z]/.test(firstLetter)
          ? `https://www.simplyscripts.com/${firstLetter}.html`
          : 'https://www.simplyscripts.com/movie-scripts.html';
      const res = await fetchTextWithTimeoutRetry(indexUrl, ctx.timeoutMs, ctx.signal);
      if (res.blocked) {
        hadBlocked = true;
      } else if (res.status === 200) {
        const links = extractAnchorLinks(res.text, res.finalUrl);
        for (const l of links) {
          if (/^javascript:/i.test(l.href)) continue;
          const sim = terms.reduce(
            (best, t) => Math.max(best, computeTitleSimilarity(t, l.text)),
            0
          );
          if (sim < 0.62) continue;
          const fmt = detectFormatFromUrl(l.href);
          const isTranscript = /transcript/i.test(`${l.href} ${l.text}`);
          const docType = isTranscript ? 'dialogue_transcript' : 'draft_screenplay';
          const score = scoreQuickCandidate(ctx.query, l.text, undefined, docType);
          candidates.push({
            candidateId: makeCandidateId('simplyscripts', l.href),
            providerId: 'simplyscripts',
            providerName: 'SimplyScripts',
            title: l.text.slice(0, 100),
            matchedTitle: terms[0],
            language: 'en',
            documentType: docType,
            documentTypeLabel: getDocumentTypeLabel(docType),
            format: fmt,
            sourceUrl: l.href,
            downloadUrl: fmt === 'pdf' || fmt === 'txt' ? l.href : undefined,
            downloadAllowed: fmt === 'pdf' || fmt === 'txt',
            redistributionAllowed: false,
            licenseNote:
              'Índice público de SimplyScripts; respetar condiciones del sitio destino y no redistribuir originales.',
            ...score,
          });
        }
      }
      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso protegido en SimplyScripts.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

/** 5. Daily Script Adapter */
const dailyScriptAdapter: ScreenplaySourceAdapter = {
  id: 'dailyscript',
  name: 'Daily Script',
  baseUrl: 'https://www.dailyscript.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;
      const indexUrl = 'https://www.dailyscript.com/movie.html';
      const res = await fetchTextWithTimeoutRetry(indexUrl, ctx.timeoutMs, ctx.signal);
      if (res.blocked) {
        hadBlocked = true;
      } else if (res.status === 200) {
        const links = extractAnchorLinks(res.text, res.finalUrl);
        for (const l of links) {
          if (!/dailyscript\.com\/scripts\//i.test(l.href)) continue;
          const sim = terms.reduce(
            (best, t) => Math.max(best, computeTitleSimilarity(t, l.text)),
            0
          );
          if (sim < 0.6) continue;
          const fmt = detectFormatFromUrl(l.href);
          const score = scoreQuickCandidate(ctx.query, l.text, undefined, 'draft_screenplay');
          candidates.push({
            candidateId: makeCandidateId('dailyscript', l.href),
            providerId: 'dailyscript',
            providerName: 'Daily Script',
            title: l.text.slice(0, 100),
            matchedTitle: terms[0],
            language: 'en',
            documentType: 'draft_screenplay',
            documentTypeLabel: getDocumentTypeLabel('draft_screenplay'),
            format: fmt,
            sourceUrl: l.href,
            downloadUrl: l.href,
            downloadAllowed: true,
            redistributionAllowed: false,
            licenseNote:
              'Archivo público de lectura en Daily Script; se conserva referencia sin redistribuir el archivo.',
            ...score,
          });
        }
      }
      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso protegido en Daily Script.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

/** 6. Scripts.com Adapter (primarily transcripts/dialogue scripts — strictly classified!) */
const scriptsComAdapter: ScreenplaySourceAdapter = {
  id: 'scriptscom',
  name: 'Scripts.com',
  baseUrl: 'https://www.scripts.com/',
  async search(ctx) {
    const startedAt = Date.now();
    try {
      const terms = buildSearchTerms(ctx.query);
      const candidates: ScreenplayCandidate[] = [];
      let hadBlocked = false;
      for (const term of terms.slice(0, 2)) {
        const searchUrl = `https://www.scripts.com/serp.php?st=${encodeURIComponent(term)}`;
        const res = await fetchTextWithTimeoutRetry(searchUrl, ctx.timeoutMs, ctx.signal);
        if (res.blocked) {
          hadBlocked = true;
          continue;
        }
        if (res.status !== 200) continue;
        const links = extractAnchorLinks(res.text, res.finalUrl);
        for (const l of links) {
          if (!/scripts\.com\/script\//i.test(l.href)) continue;
          const sim = terms.reduce(
            (best, t) => Math.max(best, computeTitleSimilarity(t, l.text)),
            0
          );
          if (sim < 0.55) continue;
          // Scripts.com commonly hosts dialogue transcripts — never classify as original screenplay blindly!
          const score = scoreQuickCandidate(ctx.query, l.text, undefined, 'dialogue_transcript');
          candidates.push({
            candidateId: makeCandidateId('scriptscom', l.href),
            providerId: 'scriptscom',
            providerName: 'Scripts.com',
            title: l.text.slice(0, 100),
            matchedTitle: term,
            language: 'en',
            documentType: 'dialogue_transcript',
            documentTypeLabel: getDocumentTypeLabel('dialogue_transcript'),
            format: 'html',
            sourceUrl: l.href,
            downloadAllowed: false,
            redistributionAllowed: false,
            licenseNote:
              'Scripts.com suele alojar transcripciones de diálogos; solo se conserva enlace y metadatos respetando sus términos.',
            ...score,
          });
        }
      }
      const dedup = deduplicateCandidatesByUrl(candidates);
      if (hadBlocked && dedup.length === 0) {
        return finishStatus(
          this,
          startedAt,
          [],
          'blocked',
          'Acceso protegido o verificación anti-bot en Scripts.com.'
        );
      }
      return finishStatus(this, startedAt, dedup, dedup.length > 0 ? 'ok' : 'empty');
    } catch (err) {
      return makeAdapterErrorResult(this, startedAt, err);
    }
  },
};

export const SCREENPLAY_ADAPTERS: ScreenplaySourceAdapter[] = [
  imsdbAdapter,
  scriptSlugAdapter,
  scriptsOnScreenAdapter,
  simplyScriptsAdapter,
  dailyScriptAdapter,
  scriptsComAdapter,
];

function deduplicateCandidatesByUrl(list: ScreenplayCandidate[]): ScreenplayCandidate[] {
  const seen = new Set<string>();
  const out: ScreenplayCandidate[] = [];
  for (const item of list) {
    const key = item.sourceUrl.trim().toLowerCase().replace(/\/+$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 12);
}

/**
 * Searches all adapters in parallel with bounded concurrency and cancellation.
 * A failing/blocked provider never interrupts the remaining providers.
 */
export async function searchScreenplayProviders(opts: {
  query: ScreenplayMovieQuery;
  adapters?: ScreenplaySourceAdapter[];
  maxConcurrency?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProviderDone?: (res: ScreenplayAdapterResult) => void;
}): Promise<{
  providers: ScreenplayProviderStatus[];
  candidates: ScreenplayCandidate[];
}> {
  const list = opts.adapters || SCREENPLAY_ADAPTERS;
  const maxConcurrency = Math.max(1, Math.min(4, Math.round(opts.maxConcurrency || 3)));
  const timeoutMs = Math.max(2_500, Math.min(12_000, opts.timeoutMs || 6_500));

  const providers: ScreenplayProviderStatus[] = new Array(list.length);
  const allCandidates: ScreenplayCandidate[] = [];
  let cursor = 0;

  const workers = Array.from({ length: Math.min(maxConcurrency, list.length) }, async () => {
    while (cursor < list.length) {
      if (opts.signal?.aborted) break;
      const idx = cursor++;
      const adapter = list[idx];
      try {
        const res = await adapter.search({
          query: opts.query,
          timeoutMs,
          signal: opts.signal,
        });
        providers[idx] = res.status;
        allCandidates.push(...res.candidates);
        opts.onProviderDone?.(res);
      } catch (err) {
        const fallback = makeAdapterErrorResult(adapter, Date.now(), err);
        providers[idx] = fallback.status;
        opts.onProviderDone?.(fallback);
      }
    }
  });

  await Promise.all(workers);

  const filledProviders = providers.map((p, idx) =>
    p || {
      providerId: list[idx].id,
      name: list[idx].name,
      baseUrl: list[idx].baseUrl,
      status: 'cancelled' as const,
      resultsCount: 0,
      latencyMs: 0,
      message: 'Búsqueda cancelada',
    }
  );

  return {
    providers: filledProviders,
    candidates: deduplicateCandidatesByUrl(allCandidates).slice(0, 30),
  };
}
