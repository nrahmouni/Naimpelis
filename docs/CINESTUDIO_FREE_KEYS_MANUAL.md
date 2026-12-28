# CineStudio & RiffanTV — Manual de Claves API 100% Gratuitas (Dokploy)

> **Seguridad:** Este documento **no contiene ninguna clave real ni contraseña**. Todas las claves activas ya han sido cargadas directamente en la pestaña **Environment** de la aplicación **Riffan** (`riffan-riffan-8hyrnl`, entorno `production`) en Dokploy.

---

## 1. Nuevas claves subidas a Dokploy (verificadas en vivo — HTTP 200)

Se han añadido **11 nuevas variables de entorno** (conservando intactas las 24 variables previas de la aplicación; total actual: 35 variables):

| Variable en Dokploy | Proveedor | Modelo / Valor configurado | Plan / Cuota gratuita | Para qué sirve en CineStudio / RiffanTV |
|---|---|---|---|---|
| `NVIDIA_NIM_API_KEY` | **NVIDIA NIM** (`integrate.api.nvidia.com`) | Clave `nvapi-...` (expira 2027-12-28) | 100% Gratis (sin tarjeta) | **LLM principal rápido (573 ms)** para generar guiones JSON V3/V4, hooks virales, escenas y metadata. |
| `NVIDIA_NIM_MODEL` | NVIDIA NIM | `nvidia/nemotron-3.5-super-vl-120b-a12b` | Gratis | Modelo por defecto usado por la cascada en NVIDIA NIM (razonamiento + multimodal 120B). |
| `SAMBANOVA_API_KEY` | **SambaNova Cloud** (`api.sambanova.ai`) | Clave `cinestudio-free` | 100% Gratis (sin tarjeta) | **LLM ultrarrápido** en la cascada gratuita de guiones JSON y resúmenes largos. |
| `SAMBANOVA_AI_MODEL` | SambaNova Cloud | `gemma-4-31B-it` | Gratis | Modelo configurado por defecto para SambaNova (muy rápido y eficiente en tokens). |
| `GROQ_API_KEY` | **Groq** (`api.groq.com`) | Clave `cinestudio-free` | 100% Gratis (sin tarjeta) | **Doble uso:** (1) **LLM ultrarrápido** de respaldo en la cascada y (2) **STT gratuito** (`whisper-large-v3-turbo`) para transcribir audio y alinear subtítulos. |
| `GROQ_AI_MODEL` | Groq | `openai/gpt-oss-120b` | Gratis | Modelo LLM por defecto en Groq para generación de guiones. |
| `CLOUDFLARE_ACCOUNT_ID` | **Cloudflare Workers AI** | `35fc1a55cc70c54dba9fcdeb585d84a5` | Plan Free ($0) | Identificador de cuenta necesario para las peticiones a Workers AI. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Workers AI | Token Workers AI (`cinestudio-free`) | 10,000 neuronas gratis/día | **LLM de respaldo diario estable** cuando otros proveedores alcancen rate limits. |
| `CLOUDFLARE_AI_MODEL` | Cloudflare Workers AI | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Gratis | Modelo Llama 3.3 70B cuantizado rápido en Cloudflare Workers AI. |
| `SPEECHIFY_API_KEY` | **Speechify API** (`api.sws.speechify.com`) | Clave `cinestudio-free` | $5.00 gratis (~500,000 caracteres) | **TTS (voz en off) neural gratuita** de alta calidad para narraciones de CineStudio (`cineStudioFreeTts.ts`). |
| `FREESOUND_API_KEY` | **Freesound** (`freesound.org`) | App `CineStudio` | 100% Gratis | **Efectos de sonido (SFX) y ambientes** automáticos para enriquecer los vídeos (whooshes, transiciones, golpes cinematográficos) en `cineStudioFreeMedia.ts`. |

---

## 2. Proveedores 100% gratuitos ya integrados que NO necesitan clave

Además de las 11 variables anteriores, el código en `main` (PR #23) ya incluye estos proveedores gratuitos sin configuración adicional:

- **Kilo (`kilo-auto/free`)** — LLM gratuito sin clave (verificado HTTP 200).
- **OVHcloud AI Endpoints anónimo (`Qwen3.8-27B`)** — LLM gratuito sin clave (verificado HTTP 200).
- **Edge TTS / Piper / Kokoro** — Voces TTS gratuitas locales/sin clave como respaldo de Speechify.
- **Wikimedia Commons / Openverse** — Recursos visuales gratuitos sin clave como respaldo de stock media.

---

## 3. Cómo activar y usar estas claves en producción

1. **Aplicar las nuevas variables en Dokploy:**
   - Las 11 variables ya están guardadas en **Riffan → Environment**.
   - Para que el contenedor en ejecución las cargue, entra a la aplicación **Riffan** en Dokploy (`riffan-panel.duckdns.org`) y pulsa **Deploy / Reload** una vez.
2. **Uso automático en CineStudio (cascada 100% gratuita):**
   - `server/services/cineStudioFallbackAi.ts` recorre automáticamente los proveedores LLM configurados (`Kaggle TPU Bridge` si `KAGGLE_TPU_BASE_URL` está definido, con fallback inmediato si el TPU está apagado → `NVIDIA NIM` → `FreeAI.com` (`FREEAI_API_KEY`, ilimitado) → `Groq` → `Cloudflare Workers AI` → `AMD Token Lab` → `AMD Token Factory` si `AMD_TOKEN_FACTORY_API_KEY` está definido). SambaNova queda omitido por defecto. Si uno devuelve error 429 (límite de peticiones) o timeout, pasa al siguiente en milisegundos sin coste alguno.
   - `server/services/cineStudioFreeTts.ts` usa `SPEECHIFY_API_KEY` para narración natural y cae a TTS gratuito sin clave si se agota la cuota.
   - `server/services/cineStudioFreeStt.ts` usa `GROQ_API_KEY` (`whisper-large-v3-turbo`) para transcripción rápida gratuita.
   - `server/services/cineStudioFreeMedia.ts` usa `FREESOUND_API_KEY` para buscar y descargar efectos de sonido (SFX) libres para cada escena.
3. **Nota sobre AMD Token Lab (`AMD_TOKENLAB_API_KEY`):**
   - Al revisar Dokploy, `AMD_TOKENLAB_API_KEY` no estaba presente todavía en la lista de variables de entorno de **Riffan**. Si quieres activar también tus **4.992 / 5 puntos gratuitos** de AMD Token Lab (`Gemma-4-31B-IT` / `Qwen4-35B-A3B`), copia tu clave desde `https://notebooks.amd.com/tokenlab` y añádela en Dokploy como `AMD_TOKENLAB_API_KEY`.

---

## 4. Claves opcionales pendientes (si quieres añadir más en el futuro)

- **OpenRouter (`OPENROUTER_API_KEY`)**, **Requesty (`REQUESTY_API_KEY`)**, **Deepgram (`DEEPGRAM_API_KEY`)**: requieren registro desde IP residencial (bloquean IPs de servidores cloud).
- **Pixabay (`PIXABAY_API_KEY`)**: requiere registro manual en navegador por filtro anti-automatización.
- **Z.ai (`ZAI_API_KEY`)** y **Vaaya (`VAAYA_API_KEY`)**: opcionales adicionales en `.env.example` (ya soportados por el código si decides añadirlos más adelante).
