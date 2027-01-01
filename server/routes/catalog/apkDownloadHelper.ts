import type express from 'express';
import fs from 'fs';
import path from 'path';
import { logger } from '../../utils/logger.ts';
import { buildSignedApkBuffer, type ApkFlavor } from '../../services/apkBuilderService.ts';

/**
 * #82 (auditoría 100 puntos): verificación automática de integridad del APK
 * antes de servirlo desde /api/apk/*. Evita entregar binarios corruptos o
 * truncados al dispositivo:
 *  1. Magic ZIP de cabecera local (`PK\x03\x04`).
 *  2. End-of-central-directory (`PK\x05\x06`) presente en el tramo final.
 *  3. Carga DEX `dex\n035\0` presente (APK instalable real).
 */
export function validateApkIntegrity(apk: Buffer): { ok: boolean; reason?: string } {
  if (!apk || apk.length < 120) return { ok: false, reason: 'too_small' };
  if (!(apk[0] === 0x50 && apk[1] === 0x4b && apk[2] === 0x03 && apk[3] === 0x04)) {
    return { ok: false, reason: 'missing_zip_magic' };
  }
  const tailStart = Math.max(0, apk.length - 66_000);
  let hasEocd = false;
  for (let i = apk.length - 22; i >= tailStart; i--) {
    if (
      apk[i] === 0x50 &&
      apk[i + 1] === 0x4b &&
      apk[i + 2] === 0x05 &&
      apk[i + 3] === 0x06
    ) {
      hasEocd = true;
      break;
    }
  }
  if (!hasEocd) return { ok: false, reason: 'missing_eocd' };
  if (apk.indexOf('dex\n035\0') === -1) return { ok: false, reason: 'missing_dex' };
  return { ok: true };
}

/**
 * Variante de bajo coste para ficheros en disco: solo lee cabecera (4 bytes)
 * y cola (≤66 KB) en lugar de cargar el APK entero en memoria.
 */
export function validateApkFileQuick(filePath: string): boolean {
  let fd: number | null = null;
  try {
    const st = fs.statSync(filePath);
    if (st.size < 120) return false;
    fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(4);
    if (fs.readSync(fd, head, 0, 4, 0) !== 4) return false;
    if (!(head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04)) {
      return false;
    }
    const tailLen = Math.min(st.size, 66_000);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, st.size - tailLen);
    for (let i = tail.length - 22; i >= 0; i--) {
      if (
        tail[i] === 0x50 &&
        tail[i + 1] === 0x4b &&
        tail[i + 2] === 0x05 &&
        tail[i + 3] === 0x06
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close race
      }
    }
  }
}

export function sendApkPackageResponse(
  req: express.Request,
  res: express.Response,
  opts: {
    rootDir: string;
    variant: ApkFlavor;
    filename: string;
    candidateFilenames: string[];
    errorMessage: string;
    logKey: string;
    getPublicOrigin: (r: express.Request) => string;
  }
) {
  const candidates: string[] = [];
  for (const name of opts.candidateFilenames) {
    candidates.push(path.resolve(opts.rootDir, 'public', name));
    candidates.push(path.resolve(opts.rootDir, 'dist', name));
  }
  // #82: un fichero en disco corrupto/truncado NO se sirve: se reconstruye un
  // APK firmado nuevo en vez de entregar un binario roto al dispositivo.
  const validTarget = candidates.find((p) => fs.existsSync(p) && validateApkFileQuick(p));
  const corruptTarget = candidates.find(
    (p) => fs.existsSync(p) && !validateApkFileQuick(p)
  );
  if (corruptTarget) {
    logger.warn({ path: corruptTarget, variant: opts.variant }, 'apk_file_failed_integrity_check');
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${opts.filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (validTarget) {
    return res.sendFile(validTarget);
  }
  try {
    const apkBuf = buildSignedApkBuffer(opts.variant, opts.getPublicOrigin(req));
    const integrity = validateApkIntegrity(apkBuf);
    if (!integrity.ok) {
      logger.error({ reason: integrity.reason, variant: opts.variant }, 'apk_build_failed_integrity_check');
      return res.status(500).json({ error: opts.errorMessage });
    }
    res.setHeader('Content-Length', String(apkBuf.length));
    return res.send(apkBuf);
  } catch (err) {
    logger.error({ err }, opts.logKey);
    return res.status(500).json({ error: opts.errorMessage });
  }
}