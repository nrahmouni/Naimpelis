# CSP Rollout — de Report-Only a Enforcement (Mejoras 31/36)

Estado actual: la Content-Security-Policy se sirve como
`Content-Security-Policy-Report-Only` (fase de medición) desde
`server/middleware/securityHeaders.ts`. El enforcement se activa con
`CSP_ENFORCE=1` una vez cerradas las 4 fases.

## Por qué report-only primero

RiffanTV inyecta snippets inline en `index.html` y widgets TV inyectados en
runtime. Pasar a enforcement de golpe rompería esos flujos. La fase de
report-only permite medir violaciones reales sin riesgo de regresión.

## Fases

### Fase 1 — Report-only con recolector (ACTUAL)
- CSP servida como `Content-Security-Policy-Report-Only` con directiva
  `report-to csp-endpoint`.
- Opcional: endpoint recolector `POST /api/csp-report` que registre
  `blockedURI` + `disposition` en los logs estructurados. Mientras no
  exista, las violaciones solo son visibles en DevTools de navegadores
  con soporte de Report-To.
- Duración recomendada: 1–2 semanas reales de tráfico.

### Fase 2 — Whitelist explícita de hosts
- Verificar que `connect-src`/`img-src`/`media-src` cubren todos los hosts
  usados en producción (TMDB, IPTV hosts, CDNs de audio/video).
- Revisar violaciones reportadas y añadir orígenes legítimos que falten;
  nada de comodines `*`.

### Fase 3 — Nonces/hashes para scripts
- Sustituir `unsafe-inline` en `script-src` y `style-src` por nonces
  generados por request (o hashes SRI para los bloques estáticos de
  `index.html`).
- Requiere tocar la plantilla HTML servida por Express (injection del nonce
  en `<script>`/`<style>` inline y propagación a `meta` para widgets).

### Fase 4 — Enforcement
- Activar `CSP_ENFORCE=1` en Dokploy (variable de entorno).
- El middleware pasa a servir `Content-Security-Policy` estricta.
- Rollback inmediato: quitar la variable (vuelve a report-only, sin redeploy
  de código).

## Verificación
- En DevTools → Network, comprobar la cabecera
  `Content-Security-Policy-Report-Only` (fase 1-3) o
  `Content-Security-Policy` (fase 4).
- `curl -sI https://riffantv.duckdns.org | grep -i content-security`
- Probar un flujo TV (pairing por código) y un embed tras cada fase.

## Riesgos conocidos
- `Permissions-Policy` endurecido (mejora 39) podría afectar a popups del
  cast sender: verificado que usa postMessage, riesgo bajo.
- COOP `same-origin` (antes `same-origin-allow-popups`): revisar OAuth
  popup flows al activar enforcement.