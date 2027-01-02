/**
 * @module safePath
 * @description MEJORA 37 — helper genérico compartido contra path traversal.
 *
 * Resuelve `userPath` dentro de `baseDir` y garantiza que el resultado queda
 * bajo el directorio base ( tras resolver symlinks con realpath would be
 * ideal, pero resolvemos con path.resolve + verificación de prefijo, que es
 * el mismo patrón ya usado en `localDataStore.resolveDataPath` y
 * `reelsStudioService.resolveSafeFileInFolder`).
 *
 * Rechaza:
 *  - rutas absolutas o con drive letter;
 *  - secuencias `..` que escapen del directorio base;
 *  - rutas que resuelvan fuera del prefijo base.
 */

import path from 'path';

export class UnsafePathError extends Error {
  constructor(public readonly rawPath: string) {
    super(`Ruta no segura rechazada: path traversal detectado`);
    this.name = 'UnsafePathError';
  }
}

/**
 * Resuelve `userPath` de forma segura dentro de `baseDir`.
 * Lanza `UnsafePathError` si la ruta escapa del directorio base.
 */
export function resolveSafePath(baseDir: string, userPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const cleaned = String(userPath ?? '').replace(/\\/g, '/').trim();

  if (!cleaned) throw new UnsafePathError(userPath);
  if (path.isAbsolute(cleaned)) throw new UnsafePathError(userPath);
  // Drive-letter Windows (C:\...) oUNC sin empezar por /.
  if (/^[a-zA-Z]:/.test(cleaned) || cleaned.startsWith('//')) {
    throw new UnsafePathError(userPath);
  }

  const resolved = path.resolve(resolvedBase, cleaned);
  const withSep = resolvedBase.endsWith(path.sep) ? resolvedBase : resolvedBase + path.sep;
  if (resolved !== resolvedBase && !resolved.startsWith(withSep)) {
    throw new UnsafePathError(userPath);
  }
  return resolved;
}

/**
 * Variante no-throw: devuelve `null` en vez de lanzar (para handlers que
 * quieren responder 400 sin try/catch).
 */
export function tryResolveSafePath(baseDir: string, userPath: string): string | null {
  try {
    return resolveSafePath(baseDir, userPath);
  } catch {
    return null;
  }
}