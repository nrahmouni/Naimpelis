import type express from 'express';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { ENV } from '../config/env.ts';
import { logger } from '../utils/logger.ts';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  normalizeReactLabUserCode,
  stripPrototypePollution,
  type ReactLabPersistedState,
} from '../../src/shared/reactLabMerge.ts';
import {
  linkGoogleIdentityToReactLab,
  loadReactLabWorkspace,
  saveAndMergeReactLabWorkspace,
} from '../services/reactLabSyncService.ts';

const MAX_SYNC_PAYLOAD_BYTES = 1536 * 1024;

const LabStateSchema = z.object({
  version: z.number().int().min(1).max(10).default(3),
  userCode: z.string().min(4).max(32),
  deviceId: z.string().max(64).optional(),
  revision: z.number().int().min(0).default(1),
  updatedAt: z.number().nonnegative(),
  googleAccount: z
    .object({
      sub: z.string().min(1),
      email: z.string().email().or(z.string().min(1)),
      name: z.string().min(1),
      picture: z.string().optional(),
    })
    .nullable()
    .optional(),
  challengeProgress: z.record(z.string(), z.unknown()).default({}),
  flashcards: z.record(z.string(), z.unknown()).default({}),
  notes: z.record(z.string(), z.unknown()).default({}),
  playbookProgress: z.record(z.string(), z.unknown()).default({}),
  glossaryTerms: z.record(z.string(), z.unknown()).default({}),
  codeSmellsReviewed: z.record(z.string(), z.number()).default({}),
  dailyWarmupsCompleted: z.record(z.string(), z.number()).default({}),
  simulacroHistory: z.array(z.unknown()).default([]),
  activeSimulacro: z.record(z.string(), z.unknown()).nullable().optional(),
  studyPlan: z
    .object({
      horizonDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(14),
      completedTaskIds: z.array(z.string()).default([]),
      updatedAt: z.number().nonnegative().default(0),
    })
    .default({ horizonDays: 14, completedTaskIds: [], updatedAt: 0 }),
  bootcamp: z.record(z.string(), z.unknown()).optional(),
  stateLab: z.record(z.string(), z.unknown()).optional(),
  architectureLab: z.record(z.string(), z.unknown()).optional(),
  mockInterviews: z.array(z.unknown()).optional(),
  activeMockInterview: z.record(z.string(), z.unknown()).nullable().optional(),
  adaptiveQuiz: z.record(z.string(), z.unknown()).optional(),
  drillProgress: z.record(z.string(), z.unknown()).optional(),
  learningHistory: z.array(z.unknown()).optional(),
  studyTimeByDay: z.record(z.string(), z.number()).optional(),
  challengeStudyTimeSec: z.record(z.string(), z.number()).optional(),
  achievements: z.record(z.string(), z.number()).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  tombstones: z.record(z.string(), z.number()).optional(),
});

const GoogleAuthRequestSchema = z.object({
  credential: z.string().min(20),
  preferredUserCode: z.string().optional(),
  localState: LabStateSchema.optional(),
});

const PutSyncRequestSchema = z.object({
  state: LabStateSchema,
});

const oauthClient = new OAuth2Client();

export function registerReactLabRoutes(app: express.Express): void {
  const ipRateLimit = createSlidingWindowRateLimiter({
    maxRequests: 120,
    windowMs: 60_000,
    keyPrefix: 'react-lab-sync-ip',
  });

  const codeBuckets = new Map<string, number[]>();
  const userCodeRateLimit: express.RequestHandler = (req, res, next) => {
    const code = normalizeReactLabUserCode(String(req.params.userCode || '')) || 'anonymous';
    const key = `${code}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const recent = (codeBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 60) {
      res.status(429).json({
        success: false,
        error: 'Demasiadas peticiones para este código. Espera unos segundos.',
      });
      return;
    }
    recent.push(now);
    codeBuckets.set(key, recent);
    if (codeBuckets.size > 2000) {
      for (const [k, list] of codeBuckets.entries()) {
        if (list.every((ts) => now - ts >= 60_000)) codeBuckets.delete(k);
      }
    }
    next();
  };

  app.use('/api/react-lab', ipRateLimit);

  app.post('/api/react-lab/auth/google', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const cleanBody = stripPrototypePollution(req.body);
    const parsed = GoogleAuthRequestSchema.safeParse(cleanBody);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Token ID de Google inválido o incompleto.',
      });
    }

    if (!ENV.googleClientId) {
      return res.status(503).json({
        success: false,
        error:
          'Falta configurar GOOGLE_CLIENT_ID / VITE_GOOGLE_CLIENT_ID en el servidor para verificar tokens de Google.',
      });
    }

    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken: parsed.data.credential,
        audience: ENV.googleClientId,
      });
      const payload = ticket.getPayload();
      if (!payload || !payload.sub) {
        return res.status(401).json({
          success: false,
          error: 'No se pudo verificar el claim sub del token JWT.',
        });
      }

      const workspace = await linkGoogleIdentityToReactLab({
        googleAccount: {
          sub: payload.sub,
          email: payload.email || `${payload.sub}@google.local`,
          name: payload.name || payload.email || 'Estudiante',
          picture: payload.picture,
        },
        preferredUserCode: parsed.data.preferredUserCode,
        localState: parsed.data.localState as unknown as ReactLabPersistedState | undefined,
      });

      return res.status(200).json({
        success: true,
        userCode: workspace.userCode,
        revision: workspace.revision,
        googleAccount: workspace.googleAccount,
        state: workspace.state,
        driver: workspace.driver,
        issuedWriteSecret: workspace.issuedWriteSecret,
      });
    } catch (err) {
      logger.warn({ err }, 'react_lab_google_verify_failed');
      return res.status(401).json({
        success: false,
        error: 'Verificación JWT de Google rechazada o token expirado.',
      });
    }
  });

  app.get('/api/react-lab/sync/:userCode', userCodeRateLimit, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userCode = normalizeReactLabUserCode(String(req.params.userCode || ''));
    if (!userCode) {
      return res.status(400).json({
        success: false,
        error: 'Código de usuario inválido. Formato esperado: RTV-XXXX-XXXX.',
      });
    }

    try {
      const workspace = await loadReactLabWorkspace(userCode);
      if (!workspace) {
        return res.status(400).json({
          success: false,
          error: 'Código de usuario inválido.',
        });
      }
      return res.status(200).json({
        success: true,
        found: workspace.found,
        userCode: workspace.userCode,
        revision: workspace.revision,
        state: workspace.state,
        googleAccount: workspace.googleAccount,
        driver: workspace.driver,
      });
    } catch (err) {
      logger.error({ err, userCode }, 'react_lab_sync_get_failed');
      return res.status(500).json({
        success: false,
        error: 'Error leyendo el progreso sincronizado.',
      });
    }
  });

  app.put('/api/react-lab/sync/:userCode', userCodeRateLimit, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawSize = Buffer.byteLength(JSON.stringify(req.body || {}), 'utf8');
    if (rawSize > MAX_SYNC_PAYLOAD_BYTES) {
      return res.status(413).json({
        success: false,
        error: 'El estado sincronizado supera el límite de 1.5 MB.',
      });
    }

    const userCode = normalizeReactLabUserCode(String(req.params.userCode || ''));
    if (!userCode) {
      return res.status(400).json({
        success: false,
        error: 'Código de usuario inválido. Formato esperado: RTV-XXXX-XXXX.',
      });
    }

    const cleanBody = stripPrototypePollution(req.body);
    const parsed = PutSyncRequestSchema.safeParse(cleanBody);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Payload de estado inválido.',
      });
    }

    const writeSecret = String(req.headers['x-lab-write-secret'] || '').trim() || undefined;

    try {
      const result = await saveAndMergeReactLabWorkspace({
        rawUserCode: userCode,
        incomingState: parsed.data.state as unknown as ReactLabPersistedState,
        writeSecret,
      });
      if (!result) {
        return res.status(400).json({ success: false, error: 'Código inválido.' });
      }
      if (result.forbidden) {
        return res.status(403).json({
          success: false,
          error: 'Escritura denegada: este código ya tiene propietario. Proporciona su clave de escritura o inicia sesión con Google.',
        });
      }
      return res.status(200).json({
        success: true,
        merged: true,
        userCode: result.userCode,
        revision: result.revision,
        state: result.state,
        googleAccount: result.googleAccount,
        driver: result.driver,
        issuedWriteSecret: result.issuedWriteSecret,
      });
    } catch (err) {
      logger.error({ err, userCode }, 'react_lab_sync_put_failed');
      return res.status(500).json({
        success: false,
        error: 'Error guardando el progreso en la nube.',
      });
    }
  });
}
