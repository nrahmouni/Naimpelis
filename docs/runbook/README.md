# Runbook — RiffanTV (Naimpelis)

Guía operativa para mantenimiento, incidentes y despliegues. Última revisión: 2027-01-02.

## 1. Arquitectura resumida

- **App**: Express + WS (`server.ts`, bundle `dist-server/server.mjs`) + SPA React/Vite (`dist/`).
- **Proxy**: Traefik (contenedor `dokploy-traefik`, puertos 80/443) → app Riffan.
- **Despliegue**: Dokploy (proyecto **Riffan**, app **Riffan**, `https://riffantv.duckdns.org`).
- **BD/cache**: PostgreSQL + Redis (pool con backoff; ver `server/db/`).
- **Medios**: HLS watchdog, DVB live sessions (`server/services/dvbLiveSessionStore.ts`), TurboStream proxy.

## 2. Comandos de operación rápida

```bash
# Estado general
cd /root/Naimpelis && git status --short && git log --oneline -3

# Logs de producción (vía Dokploy API o docker)
docker logs riffantv --tail 100

# Health check local
curl -sS http://127.0.0.1:3000/api/health | jq '.status, .memory.rssMb'

# Lint + tests
npm run lint
npx vitest run tests/regression   # suite de regresión (mejora 92)
npm run test:coverage             # coverage v8 (mejora 97)
npm run lint:complexity           # auditoría de complejidad (mejora 96)
```

## 3. Despliegue (Dokploy)

1. Commit + push a `main` (Naim confirma antes de push).
2. Dokploy redeploya automáticamente (webhook GitHub) o manualmente:
   ```bash
   curl -sS -X POST -H "x-api-key: $(cat /root/.config/opencode/secrets/dokploy_api_key)" \
     "http://127.0.0.1:3000/api/application.deploy?applicationId=DVloFzkYXs_AMnMkGYgUo"
   ```
3. Verificar: `curl -sS -o /dev/null -w "%{http_code}" https://riffantv.duckdns.org/` → 200.
4. Si falla: mirar logs del contenedor y estado del deployment en Dokploy.

**Rollback**: `application.rollback` en Dokploy API o redeploy del commit anterior.

## 4. Incidentes comunes

### 4.1 App caída (502/503)
1. `docker ps | grep riffantv` — ¿contenedor up?
2. `docker logs riffantv --tail 200` — ¿error de arranque? (ENV fail-fast, puerto ocupado)
3. `docker restart riffantv` — reinicio limpio.
4. Si persiste: revisar Traefik (`docker logs dokploy-traefik --tail 100`).

### 4.2 Streaming HLS falla
1. `curl -sS http://127.0.0.1:3000/api/health | jq '.mediaPlane'` — sesiones DVB activas.
2. Revisar `dvbSessionReaper` en logs (`grep dvb /var/log/...` o docker logs).
3. Limpiar sesiones zombis: el reaper las mata a los 45s sin acceso (mejora 20).

### 4.3 Base de datos / Redis caídos
1. `curl -sS http://127.0.0.1:3000/api/health | jq '.storage'` — `postgres.ready`, `redis.ready`.
2. Si no ready: revisar contenedores `docker ps | grep -E "postgres|redis"`.
3. El server degrada a modo `degraded` pero sigue sirviendo SPA.

### 4.4 Build falla en CI/CD
1. `npm run lint` local primero (tsc --noEmit × 2).
2. `npx vitest run` — ver fallos preexistentes vs nuevos.
3. Si es esbuild: `npm run build:server` local.

## 5. Monitoreo

- `/api/health` — métricas runtime (memoria, disco, PG, Redis, mediaPlane, synthetic).
- `/metrics` — Prometheus (si habilitado).
- `/api/admin/overview` — panel admin (RAM host, event loop, canales, service mesh).
- Dokploy → Deployment → Logs (producción).

## 6. Seguridad

- Secretos en `/root/.config/opencode/secrets/` (dokploy_api_key). **Nunca** commitear.
- CSP, rate limiting, anti-enum: oleada 4 (mejoras 31-40).
- Auditoría: `auditoria-100-mejoras-f1-f11.md`.

## 7. Contactos y owners

- Owner: Naim Rahmouni Allouch.
- Repo: `nrahmouni/Naimpelis` (GitHub).
- VPS: `riffan-panel.duckdns.org` (Contabo).