import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleAuthCodeForProfile,
  getPublicGoogleAuthConfig,
  verifyGoogleIdToken,
  verifySignedOAuthState,
} from '../services/googleAuthService.ts';
import {
  authenticateLocalUser,
  getLocalUserById,
  loadUserSyncDocument,
  registerLocalUser,
  saveUserSyncDocument,
  updateLocalUserProfileMetadata,
  upsertGoogleUser,
  verifyLocalJwt,
  type UserFavoriteCatalogRecord,
  type UserFavoriteChannelRecord,
  type UserFriendRecord,
  type UserSavedRoomRecord,
  type UserWatchHistoryRecord,
  type VerifiedLocalJwt,
} from '../services/localAuthService.ts';
import {
  loadAppKvFromPostgres,
  upsertAppKvInPostgres,
  loadUserRecentChannels,
  loadUserVodResume,
  recordUserRecentChannel,
  upsertUserVodResume,
} from '../db/repositories.ts';
import { triggerPostLoginWarmup } from '../services/streamWarmupService.ts';

const RecentChannelBodySchema = z.object({
  channelId: z.string().trim().min(1).max(160),
  channelName: z.string().trim().min(1).max(200),
  sourceUrl: z.string().trim().min(1).max(2048),
  dial: z.number().int().min(0).max(99999).nullable().optional(),
  logoUrl: z.string().trim().max(2048).nullable().optional(),
});

const VodResumeBodySchema = z.object({
  itemId: z.string().trim().min(1).max(160),
  mediaType: z.enum(['movie', 'tv']).default('movie'),
  tmdbId: z.number().int().min(1).max(999_999_999).nullable().optional(),
  title: z.string().trim().min(1).max(300),
  poster: z.string().trim().max(2048).nullable().optional(),
  backdrop: z.string().trim().max(2048).nullable().optional(),
  season: z.number().int().min(1).max(200).nullable().optional(),
  episode: z.number().int().min(1).max(5000).nullable().optional(),
  resumeTimeSec: z.number().min(0).max(86400),
  durationSec: z.number().min(0).max(86400).default(0),
  deviceKind: z.string().trim().max(20).nullable().optional(),
});

const AUTH_COOKIE_NAME = 'riffan_auth_token';
const COOKIE_MAX_AGE_SEC = 14 * 24 * 60 * 60;

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedLocalJwt;
  authViaCookie?: boolean;
}

function parseCookies(cookieHeader: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function extractRequestToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(String(req.headers.cookie || ''));
  const cookieToken = String(cookies[AUTH_COOKIE_NAME] || '').trim();
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

function isRequestHttps(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') return true;
  if (req.protocol === 'https') return true;
  return ENV.publicBaseUrl.startsWith('https://');
}

function setAuthCookie(req: Request, res: Response, token: string): void {
  const attrs = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${COOKIE_MAX_AGE_SEC}`,
  ];
  if (isRequestHttps(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAuthCookie(req: Request, res: Response): void {
  const attrs = [
    `${AUTH_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isRequestHttps(req)) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  const candidate = originHeader || refererHeader;
  if (!candidate) return true;
  try {
    const candidateHost = new URL(candidate).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const requestHost = forwardedHost || String(req.get('host') || '').trim().toLowerCase();
    if (requestHost && candidateHost === requestHost) return true;
    if (ENV.publicBaseUrl) {
      const configuredHost = new URL(ENV.publicBaseUrl).host.toLowerCase();
      if (candidateHost === configuredHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function requireLocalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
    return;
  }
  if (viaCookie && req.method !== 'GET' && req.method !== 'HEAD' && !isSameOriginMutationAllowed(req)) {
    res.status(403).json({ ok: false, error: 'Origen no autorizado para esta operación.' });
    return;
  }
  const verified = verifyLocalJwt(token);
  if (!verified) {
    res.status(401).json({ ok: false, error: 'Sesión inválida o caducada.' });
    return;
  }
  req.authUser = verified;
  req.authViaCookie = viaCookie;
  next();
}

function clampText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function clampOptionalText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function clampInt(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampOptionalInt(raw: unknown, min: number, max: number): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return n;
}

function sanitizeKey(raw: unknown, maxLen = 96): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, maxLen);
}

function sanitizeHexColor(raw: unknown): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.trim())) {
    return raw.trim();
  }
  return '#9146FF';
}

export function registerAuthRoutes(app: Express): void {
  const authRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 25,
    windowMs: 60_000,
    keyPrefix: 'local-auth',
  });

  app.post('/api/auth/register', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await registerLocalUser({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      avatar: typeof req.body?.avatar === 'string' ? req.body.avatar : undefined,
      color: typeof req.body?.color === 'string' ? req.body.color : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    setAuthCookie(req, res, result.token);
    triggerPostLoginWarmup(result.user.uid);
    res.status(201).json({ ok: true, user: result.user, token: result.token });
  }));

  app.post('/api/auth/login', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await authenticateLocalUser({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    setAuthCookie(req, res, result.token);
    triggerPostLoginWarmup(result.user.uid);
    res.json({ ok: true, user: result.user, token: result.token });
  }));

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginMutationAllowed(req)) {
      res.status(403).json({ ok: false, error: 'Origen no autorizado.' });
      return;
    }
    clearAuthCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { token } = extractRequestToken(req);
    if (!token) {
      res.json({ ok: true, authenticated: false, user: null });
      return;
    }
    const verified = verifyLocalJwt(token);
    if (!verified) {
      clearAuthCookie(req, res);
      res.json({ ok: true, authenticated: false, user: null });
      return;
    }
    const user = getLocalUserById(verified.uid);
    if (!user) {
      clearAuthCookie(req, res);
      res.json({ ok: true, authenticated: false, user: null });
      return;
    }
    triggerPostLoginWarmup(user.uid);
    res.json({ ok: true, authenticated: true, user, token });
  });

  const resolveRequestOrigin = (req: Request): string => {
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim();
    const host = forwardedHost || String(req.get('host') || '').trim();
    const proto = isRequestHttps(req) ? 'https' : 'http';
    if (host) return `${proto}://${host}`;
    return ENV.publicBaseUrl || '';
  };

  app.get('/api/auth/google/config', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getPublicGoogleAuthConfig(resolveRequestOrigin(req));
    res.json({ ok: true, ...cfg });
  });

  app.get('/api/auth/google/start', authRateLimit, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : '/';
    const built = buildGoogleAuthorizationUrl({
      originFallback: resolveRequestOrigin(req),
      returnTo,
    });
    if (!built) {
      res.status(503).json({ ok: false, error: 'Google OAuth no está configurado en el servidor.' });
      return;
    }
    res.redirect(302, built.url);
  });

  app.get('/api/auth/google/callback', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const stateStr = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateResult = verifySignedOAuthState(stateStr);
    if (!stateResult.valid || !code) {
      res.redirect(302, '/?auth_error=google_state_invalid');
      return;
    }
    const profile = await exchangeGoogleAuthCodeForProfile({
      code,
      originFallback: resolveRequestOrigin(req),
    });
    if (!profile) {
      res.redirect(302, '/?auth_error=google_exchange_failed');
      return;
    }
    const authRes = await upsertGoogleUser(profile);
    setAuthCookie(req, res, authRes.token);
    triggerPostLoginWarmup(authRes.user.uid);
    res.redirect(302, stateResult.returnTo);
  }));

  app.post('/api/auth/google', authRateLimit, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const idToken = String(req.body?.idToken || req.body?.credential || '').trim();
    if (!idToken) {
      res.status(400).json({ ok: false, error: 'Token de Google requerido.' });
      return;
    }
    const profile = await verifyGoogleIdToken(idToken);
    if (!profile) {
      res.status(401).json({ ok: false, error: 'Token de Google inválido o expirado.' });
      return;
    }
    const authRes = await upsertGoogleUser(profile);
    setAuthCookie(req, res, authRes.token);
    triggerPostLoginWarmup(authRes.user.uid);
    res.json({ ok: true, user: authRes.user, token: authRes.token });
  }));

  // ============================================================================
  // USER SYNC ROUTES (PostgreSQL + Redis cache + local-disk fallback)
  // ============================================================================
  // Independent taste document: do not rewrite playback history or user sync state.
  app.get('/api/user/cine-taste', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest,res:Response)=>{
    res.setHeader('Cache-Control','no-store, private');
    const taste=await loadAppKvFromPostgres('cine-taste:v1:'+req.authUser!.uid);
    res.json({ok:true,taste});
  }));
  app.put('/api/user/cine-taste', requireLocalAuth, asyncHandler(async(req:AuthenticatedRequest,res:Response)=>{
    res.setHeader('Cache-Control','no-store, private');
    const raw=req.body||{};
    const strings=(v:unknown,max:number)=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string').map(x=>x.trim().slice(0,100)).filter(Boolean))].slice(0,max):[];
    const feedback:Record<string,string>=Object.create(null);
    if(raw.feedback&&typeof raw.feedback==='object')for(const [k,v] of Object.entries(raw.feedback).slice(-200)){if(/^(movie|tv):[^\r\n]{1,140}$/.test(k)&&['like','love','hide','seen'].includes(String(v)))feedback[k]=String(v);}
    const taste={enabled:raw.enabled!==false,genres:strings(raw.genres,30),follows:strings(raw.follows,50),exploration:Math.max(0,Math.min(100,Number.isFinite(Number(raw.exploration))?Number(raw.exploration):35)),feedback};
    const ok=await upsertAppKvInPostgres('cine-taste:v1:'+req.authUser!.uid,taste);
    res.status(ok?200:503).json({ok});
  }));
  app.get('/api/user/sync', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const doc = await loadUserSyncDocument(req.authUser!.uid);
    res.json({ ok: true, data: doc });
  }));

  app.put('/api/user/profile', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser!.uid;
    const displayName = clampText(req.body?.displayName ?? req.body?.name, 40, 'Cineasta');
    const avatar = clampText(req.body?.avatar, 16, '🍿');
    const color = sanitizeHexColor(req.body?.color);

    const [updatedUser, syncDoc] = await Promise.all([
      updateLocalUserProfileMetadata(uid, { displayName, avatar, color }),
      loadUserSyncDocument(uid),
    ]);
    syncDoc.profile = {
      displayName,
      avatar,
      color,
      updatedAt: Date.now(),
    };
    await saveUserSyncDocument(syncDoc);
    res.json({ ok: true, user: updatedUser, profile: syncDoc.profile });
  }));

  app.put('/api/user/watch-history', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser!.uid;
    const itemId = sanitizeKey(req.body?.id ?? req.body?.itemId, 120);
    if (!itemId) {
      res.status(400).json({ ok: false, error: 'itemId requerido.' });
      return;
    }
    const rawLang = String(req.body?.preferLang || 'ES').toUpperCase().trim();
    const preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN' =
      rawLang === 'EN' || rawLang === 'LAT' || rawLang === 'VOSE' ? rawLang : 'ES';

    const record: UserWatchHistoryRecord = {
      id: itemId,
      mediaType: req.body?.mediaType === 'tv' ? 'tv' : 'movie',
      tmdbId: clampOptionalInt(req.body?.tmdbId, 1, 999_999_999),
      title: clampText(req.body?.title, 200, 'RiffanTV'),
      subtitle: clampOptionalText(req.body?.subtitle, 240),
      poster: clampText(req.body?.poster, 600, '/icon.svg'),
      backdrop: clampOptionalText(req.body?.backdrop, 600),
      year: clampOptionalText(req.body?.year, 16),
      season: clampOptionalInt(req.body?.season, 1, 200),
      episode: clampOptionalInt(req.body?.episode, 1, 5000),
      episodeTitle: clampOptionalText(req.body?.episodeTitle, 200),
      preferLang,
      bingetrixUrl: clampOptionalText(req.body?.bingetrixUrl, 600),
      movidyUrl: clampOptionalText(req.body?.movidyUrl, 600),
      resumeTimeSec: clampInt(req.body?.resumeTimeSec, 0, 86400, 0),
      durationSec: clampInt(req.body?.durationSec, 0, 86400, 0),
      watchedAt: Date.now(),
    };

    const doc = await loadUserSyncDocument(uid);
    doc.watchHistory = [record, ...doc.watchHistory.filter((item) => item.id !== itemId)].slice(0, 80);
    await saveUserSyncDocument(doc);
    res.json({ ok: true, item: record });
  }));

  app.patch(
    '/api/user/watch-history/:itemId/progress',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const itemId = sanitizeKey(req.params.itemId, 120);
      const doc = await loadUserSyncDocument(uid);
      const idx = doc.watchHistory.findIndex((item) => item.id === itemId);
      if (idx === -1) {
        res.status(404).json({ ok: false, error: 'Elemento no encontrado en historial.' });
        return;
      }
      const safeDuration = clampInt(req.body?.durationSec, 0, 86400, doc.watchHistory[idx].durationSec);
      const safeResume = clampInt(req.body?.resumeTimeSec, 0, 86400, doc.watchHistory[idx].resumeTimeSec);
      const finalResume = safeDuration > 120 && safeResume / safeDuration >= 0.96 ? 0 : safeResume;
      doc.watchHistory[idx] = {
        ...doc.watchHistory[idx],
        resumeTimeSec: finalResume,
        durationSec: safeDuration,
        watchedAt: Date.now(),
      };
      await saveUserSyncDocument(doc);
      res.json({ ok: true, item: doc.watchHistory[idx] });
    })
  );

  app.delete(
    '/api/user/watch-history/:itemId',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const itemId = sanitizeKey(req.params.itemId, 120);
      const doc = await loadUserSyncDocument(uid);
      doc.watchHistory = doc.watchHistory.filter((item) => item.id !== itemId);
      await saveUserSyncDocument(doc);
      res.json({ ok: true });
    })
  );

  app.delete('/api/user/watch-history', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const doc = await loadUserSyncDocument(req.authUser!.uid);
    doc.watchHistory = [];
    await saveUserSyncDocument(doc);
    res.json({ ok: true });
  }));

  app.put(
    '/api/user/favorites/catalog',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const favId = sanitizeKey(req.body?.favId ?? req.body?.id, 120);
      if (!favId) {
        res.status(400).json({ ok: false, error: 'favId requerido.' });
        return;
      }
      const record: UserFavoriteCatalogRecord = {
        favId,
        id: clampText(req.body?.id, 120, favId),
        tmdbId: clampOptionalInt(req.body?.tmdbId, 1, 999_999_999),
        mediaType: req.body?.mediaType === 'tv' ? 'tv' : 'movie',
        title: clampText(req.body?.title, 200, 'Favorito'),
        year: clampText(req.body?.year, 16, 'HD'),
        rating: clampText(req.body?.rating, 16, ''),
        overview: clampText(req.body?.overview, 400, ''),
        poster: clampText(req.body?.poster, 600, '/icon.svg'),
        backdrop: clampText(req.body?.backdrop ?? req.body?.poster, 600, '/icon.svg'),
        movidyUrl: clampOptionalText(req.body?.movidyUrl, 600),
        bingetrixUrl: clampOptionalText(req.body?.bingetrixUrl, 600),
        languages: Array.isArray(req.body?.languages)
          ? req.body.languages.filter((x: unknown): x is string => typeof x === 'string').slice(0, 6)
          : ['Castellano', 'Latino', 'EN'],
        addedAt: Date.now(),
      };

      const doc = await loadUserSyncDocument(uid);
      doc.watchlist = [
        record,
        ...doc.watchlist.filter((item) => item.favId !== favId && item.id !== record.id),
      ].slice(0, 150);
      await saveUserSyncDocument(doc);
      res.json({ ok: true, item: record });
    })
  );

  app.put(
    '/api/user/favorites/channel',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const favId = sanitizeKey(req.body?.favId, 120);
      if (!favId) {
        res.status(400).json({ ok: false, error: 'favId requerido.' });
        return;
      }
      const rawSport = String(req.body?.sport || 'soccer');
      const sport: UserFavoriteChannelRecord['sport'] =
        rawSport === 'motor' || rawSport === 'basketball' || rawSport === 'tennis' || rawSport === 'other'
          ? rawSport
          : 'soccer';
      const record: UserFavoriteChannelRecord = {
        favId,
        title: clampText(req.body?.title, 200, 'Canal en Directo'),
        channelLabel: clampText(req.body?.channelLabel, 120, 'Señal HD'),
        channelUrl: clampText(req.body?.channelUrl, 600, ''),
        competition: clampText(req.body?.competition, 120, 'Directo'),
        sport,
        poster: clampOptionalText(req.body?.poster, 600),
        addedAt: Date.now(),
      };
      const doc = await loadUserSyncDocument(uid);
      doc.favoriteChannels = [
        record,
        ...doc.favoriteChannels.filter((ch) => ch.favId !== favId),
      ].slice(0, 100);
      await saveUserSyncDocument(doc);
      res.json({ ok: true, item: record });
    })
  );

  app.delete(
    '/api/user/favorites/:favId',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const favId = sanitizeKey(req.params.favId, 120);
      const doc = await loadUserSyncDocument(uid);
      doc.watchlist = doc.watchlist.filter((item) => item.favId !== favId && item.id !== favId);
      doc.favoriteChannels = doc.favoriteChannels.filter((ch) => ch.favId !== favId);
      await saveUserSyncDocument(doc);
      res.json({ ok: true });
    })
  );

  app.put(
    '/api/user/saved-rooms',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const roomCode = String(req.body?.roomCode || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 32);
      if (roomCode.length < 2) {
        res.status(400).json({ ok: false, error: 'roomCode inválido.' });
        return;
      }
      const validPin =
        req.body?.hasPin && typeof req.body?.pinCode === 'string' && /^[0-9]{4}$/.test(req.body.pinCode)
          ? req.body.pinCode
          : undefined;
      const rawQueue = Array.isArray(req.body?.queueItems) ? req.body.queueItems : [];
      const queueItems = rawQueue
        .filter((entry: unknown): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
        .slice(0, 12);

      const record: UserSavedRoomRecord = {
        roomCode,
        roomName: clampText(req.body?.roomName, 60, `Sala ${roomCode.toUpperCase()}`),
        hasPin: Boolean(validPin),
        pinCode: validPin,
        hostOnlyControl: Boolean(req.body?.hostOnlyControl),
        lastActiveTitle: clampOptionalText(req.body?.lastActiveTitle, 200),
        queueItems,
        updatedAt: Date.now(),
      };
      const doc = await loadUserSyncDocument(uid);
      doc.savedRooms = [record, ...doc.savedRooms.filter((r) => r.roomCode !== roomCode)].slice(0, 40);
      await saveUserSyncDocument(doc);
      res.json({ ok: true, room: record });
    })
  );

  app.delete(
    '/api/user/saved-rooms/:roomCode',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const roomCode = String(req.params.roomCode || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 32);
      const doc = await loadUserSyncDocument(uid);
      doc.savedRooms = doc.savedRooms.filter((r) => r.roomCode !== roomCode);
      await saveUserSyncDocument(doc);
      res.json({ ok: true });
    })
  );

  app.put('/api/user/friends', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser!.uid;
    const friendId = sanitizeKey(req.body?.friendId, 80);
    if (!friendId || friendId === uid) {
      res.status(400).json({ ok: false, error: 'friendId inválido.' });
      return;
    }
    const record: UserFriendRecord = {
      friendId,
      name: clampText(req.body?.name, 40, 'Amigo'),
      avatar: clampText(req.body?.avatar, 16, '🍿'),
      color: sanitizeHexColor(req.body?.color),
      friendCode: clampText(req.body?.friendCode, 24, friendId.slice(0, 8).toUpperCase()),
      addedAt: Date.now(),
    };
    const doc = await loadUserSyncDocument(uid);
    doc.friends = [record, ...doc.friends.filter((f) => f.friendId !== friendId)].slice(0, 100);
    await saveUserSyncDocument(doc);
    res.json({ ok: true, friend: record });
  }));

  app.delete(
    '/api/user/friends/:friendId',
    requireLocalAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const uid = req.authUser!.uid;
      const friendId = sanitizeKey(req.params.friendId, 80);
      const doc = await loadUserSyncDocument(uid);
      doc.friends = doc.friends.filter((f) => f.friendId !== friendId);
      await saveUserSyncDocument(doc);
      res.json({ ok: true });
    })
  );

  app.get('/api/user/music-library', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const doc = await loadUserSyncDocument(req.authUser!.uid);
    res.json({ ok: true, musicLibrary: doc.musicLibrary });
  }));

  app.put('/api/user/music-library', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ ok: false, error: 'Payload de biblioteca inválido.' });
      return;
    }
    const doc = await loadUserSyncDocument(req.authUser!.uid);
    doc.musicLibrary = req.body as Record<string, unknown>;
    await saveUserSyncDocument(doc);
    res.json({ ok: true });
  }));

  // ============================================================================
  // USER RECENT LIVE CHANNELS & VOD RESUME (PostgreSQL + Redis + LRU fallback)
  // ============================================================================
  app.get('/api/user/recent-channels', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }
    const limit = clampInt(req.query.limit, 1, 50, 12);
    const channels = await loadUserRecentChannels(uid, limit);
    res.json({ ok: true, channels });
  }));

  app.post('/api/user/recent-channels', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }
    const parsed = RecentChannelBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Datos de canal reciente inválidos.' });
      return;
    }
    const saved = await recordUserRecentChannel(uid, {
      channelId: parsed.data.channelId,
      channelName: parsed.data.channelName,
      sourceUrl: parsed.data.sourceUrl,
      dial: parsed.data.dial ?? null,
      logoUrl: parsed.data.logoUrl ?? null,
    });
    res.status(201).json({ ok: true, channel: saved });
  }));

  app.get('/api/user/vod-resume', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }
    const limit = clampInt(req.query.limit, 1, 60, 24);
    const items = await loadUserVodResume(uid, limit);
    res.json({ ok: true, items });
  }));

  app.post('/api/user/vod-resume', requireLocalAuth, asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }
    const parsed = VodResumeBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Datos de progreso VOD inválidos.' });
      return;
    }
    const saved = await upsertUserVodResume(uid, {
      itemId: parsed.data.itemId,
      mediaType: parsed.data.mediaType,
      tmdbId: parsed.data.tmdbId ?? null,
      title: parsed.data.title,
      poster: parsed.data.poster ?? null,
      backdrop: parsed.data.backdrop ?? null,
      season: parsed.data.season ?? null,
      episode: parsed.data.episode ?? null,
      resumeTimeSec: Math.floor(parsed.data.resumeTimeSec),
      durationSec: Math.floor(parsed.data.durationSec),
      deviceKind: parsed.data.deviceKind ?? 'web',
    });
    res.status(201).json({ ok: true, item: saved });
  }));
}
