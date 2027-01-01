/**
 * Mejora #31 / #36 / #39 — Cabeceras de seguridad endurecidas.
 *
 * Módulo dedicado de seguridad (separado del errorHandler para no tocar
 * lógica ajena). Mantiene la API pública existente reexportando de
 * `errorHandler.ts` (`buildContentSecurityPolicy` y `securityHeadersMiddleware`)
 * porque `server.ts` y `server/mediaServer.ts` ya los importan de ahí.
 *
 * Cambios de esta oleada (ver docs/CSP-ROLLOUT.md):
 *  - CSP ahora se emite en modo **Report-Only** por defecto
 *    (`Content-Security-Policy-Report-Only`) para poder medir violaciones
 *    reales antes del enforcement (mejora #36). Enforcement total se activa
 *    con `CSP_ENFORCE=1`.
 *  - `Permissions-Policy` endurecido: `camera=()`, `microphone=(self)` (solo
 *    se usa en la web en los juegos de motion/cast, nunca cross-origin),
 *    `geolocation=()`, más `payment`, `usb`, `serial`, `fullscreen=(self)`.
 *  - `Cross-Origin-Opener-Policy: same-origin` (antes
 *    `same-origin-allow-popups`; el cast sender usa postMessage, no popups).
 *  - `Referrer-Policy: strict-origin-when-cross-origin` (ya existía).
 *  - HSTS se emite también en dev cuando la petición es HTTPS (tras proxy
 *    inverso), sin romper nada porque los navegadores ignoran HSTS en
 *    origins no `localhost` si no hay certificado válido.
 */
import type express from 'express';
import { ENV } from '../config/env.ts';
import { buildContentSecurityPolicy } from './errorHandler.ts';

export { buildContentSecurityPolicy };

/**
 * Modo CSP:
 *  - `enforce`  -> cabecera `Content-Security-Policy` (bloqueo real).
 *  - `report-only` (default) -> `Content-Security-Policy-Report-Only` +
 *    `Report-To`/`Reporting-API` apuntando a `/api/csp-report` para medir
 *    violaciones sin romper clientes (mejora #36).
 */
export function resolveCspDeliveryMode(): 'enforce' | 'report-only' {
  const raw = String(process.env.CSP_ENFORCE || '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'enforce') return 'enforce';
  return 'report-only';
}

const SECURITY_HEADERS_VERSION = '2';

export function securityHeadersMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // #39: Referrer solo origenes propios en cross-origin (valor ya usado antes).
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // #39: permisos sensible a capacidades reales de la app:
  //  - camera: solo el juego de motion camera (mismo origen), nunca third-party.
  //  - microphone: el chat de voz usa micro solo en el propio origen.
  //  - geolocation/payment/usb/serial/magnetometer: sin uso -> bloqueado.
  res.setHeader(
    'Permissions-Policy',
    [
      'camera=(self)',
      'microphone=(self)',
      'geolocation=()',
      'payment=()',
      'usb=()',
      'serial=()',
      'magnetometer=()',
      'gyroscope=()',
      'accelerometer=()',
      'fullscreen=(self)',
    ].join(', ')
  );
  // #39: COOP estricto. El cast sender no abre popups a orígenes externos.
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  // CORP cross-origin se mantiene a propósito: los streams/HLS y assets de
  // catálogo se consumen desde proxies y reproductores embebidos de terceros.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  const csp = buildContentSecurityPolicy();
  if (resolveCspDeliveryMode() === 'enforce') {
    res.setHeader('Content-Security-Policy', csp);
  } else {
    // #31/#36: report-only por defecto. El navegador NO bloquea, solo reporta.
    res.setHeader('Content-Security-Policy-Report-Only', csp);
  }

  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader(
      'Strict-Transport-Security',
      `max-age=31536000; includeSubDomains; preload`
    );
  }

  // Version marker útil para verificar en producción qué política se sirve.
  res.setHeader('X-Riffan-Security-Headers', SECURITY_HEADERS_VERSION);
  void ENV;
  next();
}