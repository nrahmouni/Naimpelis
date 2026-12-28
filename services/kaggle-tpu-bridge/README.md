# Kaggle TPU Bridge (`kaggle-tpu-lab`)

Self-contained Docker sidecar that starts a **100% free** Kaggle TPU v5e-8 session
(`glm53-flash` or `qwen38-27b`) and exposes a stable OpenAI/Anthropic-compatible
endpoint on the Dokploy internal network:

`http://kaggle-tpu-bridge:8080/v1`

No paid model, paid API, or paid fallback is used. Kaggle credentials are read
only from environment variables and are never written into this repository.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| `KAGGLE_USERNAME` | yes, to start a TPU | Kaggle account name |
| `KAGGLE_KEY` | yes, to start a TPU | Kaggle API token |
| `BRIDGE_ADMIN_TOKEN` | recommended | Protects `/status`, `/start`, `/stop` |
| `BRIDGE_DEFAULT_MODEL` | no | `glm53-flash` (default) or `qwen38-27b` |

On startup the bridge writes `/root/.kaggle/kaggle.json` with mode `600` when
both Kaggle variables are set.

## Dokploy deployment

1. In Dokploy create a **Compose** service from this directory
   (`services/kaggle-tpu-bridge`).
2. Confirm the compose file joins the external `dokploy-network`.
3. Set `KAGGLE_USERNAME`, `KAGGLE_KEY`, and `BRIDGE_ADMIN_TOKEN` in the Compose
   environment. Do not commit those values.
4. Deploy. The container name / DNS name is `kaggle-tpu-bridge`. Port `8080`
   stays internal; do not publish it unless you need a temporary debug tunnel.
5. In the existing Riffan app (`riffan-riffan-8hyrnl`) add:

```
KAGGLE_TPU_BASE_URL=http://kaggle-tpu-bridge:8080/v1
KAGGLE_TPU_MODEL=glm-5.3-flash
```

`KAGGLE_TPU_API_KEY` is optional: the bridge injects the live session key.

6. Redeploy Riffan so CineStudio and Reels Studio pick up the new variable.
7. Start a TPU session (from any container on `dokploy-network`):

```
curl -sS -X POST http://kaggle-tpu-bridge:8080/start \
  -H "Authorization: Bearer $BRIDGE_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model":"glm53-flash"}'
```

Startup usually takes several minutes. Poll `GET /health` until
`"state":"ready"` and `"upstreamReady":true`.

8. Stop the session to keep the free ~20 h/week quota:

```
curl -sS -X POST http://kaggle-tpu-bridge:8080/stop \
  -H "Authorization: Bearer $BRIDGE_ADMIN_TOKEN"
```

When the session is idle or still starting, `/v1/*` returns HTTP 503
`tpu_inactive` immediately so Riffan falls through to NVIDIA NIM → Groq →
Cloudflare.

## Management API

- `GET /health` — `{ ok, state, model, upstreamReady, startedAt }`
- `GET /status` — launch status plus current upstream (secrets redacted)
- `POST /start` — optional JSON `{ "model": "glm53-flash" | "qwen38-27b" }`
- `POST /stop` — `launch.py stop`

`/status`, `/start`, and `/stop` require `Authorization: Bearer $BRIDGE_ADMIN_TOKEN`
when that variable is set.

## Reverse proxy

`/v1/chat/completions`, `/v1/models`, `/v1/messages`, and other `/v1/*` routes
are forwarded to the live Cloudflare tunnel. SSE streams are passed through.
The bridge injects `Authorization: Bearer <session_key>` and, for Anthropic
routes, `x-api-key`.
