# Riffan Discovery — búsqueda en lenguaje natural y recomendaciones

Riffan Discovery añade búsqueda en lenguaje natural (español e inglés) y recomendaciones personalizadas sobre el catálogo de RiffanTV. El camino rápido es **PostgreSQL primero**: las consultas de género, década, duración y audio se resuelven sin tokens. La capa de IA externa es opcional, 100 % gratuita y está apagada por defecto.

Este documento no contiene claves ni secretos.

## Arquitectura

1. El cliente envía la consulta a `GET /api/v1/discovery/search`.
2. El parser local (`shared/riffanDiscovery.ts`) extrae género, década/año, duración, variante de audio y palabras clave.
3. Si `RIFFAN_DISCOVERY_AI_ENABLED` no está activo, el intent heurístico se consulta directamente en PostgreSQL (`movies` / `series`).
4. Si la IA está activa, se intenta enriquecer el intent con la cascada gratuita (máximo 2 proveedores por consulta) y, si NVIDIA está configurado, un rerank semántico opcional.
5. El historial de visionado excluye títulos ya vistos por defecto y refuerza géneros frecuentes.
6. Resultados y intents se cachean (Redis si está disponible; LRU en memoria si Redis no responde).

La búsqueda universal existente (`/api/v1/search/universal`) y las rutas de catálogo no cambian.

## Variantes de audio

| Consulta | Variante | Criterio |
|---|---|---|
| castellano, España, es-ES | `castellano` | Prioriza pistas de España; no mezcla latino si el metadato lo distingue |
| latino, latinoamericano, es-419, es-MX | `latino` | Prioriza doblaje latino |
| en español / spanish | `spanish` | Acepta castellano o latino |
| VOSE, subtitulado | `vose` | Versión original subtitulada |
| inglés, English, VO | `english` | Audio original en inglés |

## Endpoints

### `GET /api/v1/discovery/parse?q=`

Devuelve el intent parseado. No llama a IA ni a PostgreSQL.

### `GET /api/v1/discovery/search?q=&limit=20&includeWatched=0`

- `includeWatched=1` incluye títulos ya vistos.
- `watchedIds` lista opcional de ids separados por coma (clientes anónimos).
- Si hay cookie/JWT de sesión, se usa el historial del usuario.

Respuesta: `intent`, `path` (`postgres` o `postgres+ai`), `movies`, `series`, `excludeWatched`.

### `GET /api/v1/discovery/recommendations?limit=16`

Recomendaciones según géneros del historial. Excluye vistos salvo `includeWatched=1`.

## Variables de entorno

| Variable | Default | Uso |
|---|---|---|
| `RIFFAN_DISCOVERY_AI_ENABLED` | `false` | Activa enriquecimiento IA y rerank semántico |
| `RIFFAN_DISCOVERY_AI_RPM` | `4` | Tope de peticiones por minuto y proveedor |
| `RIFFAN_DISCOVERY_AI_MAX_ATTEMPTS` | `2` | Máximo de proveedores IA por consulta |
| `GROQ_API_KEY` / `GROQ_AI_MODEL` | `openai/gpt-oss-120b` | Primer eslabón de la cascada |
| `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` | — | Segundo eslabón |
| `NVIDIA_NIM_API_KEY` | — | Tercer eslabón y embeddings |
| `NVIDIA_NIM_MODEL` | `nvidia/nemotron-3.5-super-vl-120b-a12b` | Chat NVIDIA |
| `NVIDIA_NIM_EMBED_MODEL` | `nvidia/nemotron-3.5-embed-8b` | Rerank semántico |
| `KILO_FREE_ENABLED` / `KILO_API_KEY` | — | Cuarto eslabón |
| `OVHCLOUD_ANON_ENABLED` | — | Último recurso anónimo |

No hay fallback de pago.

## Caché

| Dato | TTL |
|---|---|
| Intent parseado por IA (solo si un proveedor respondió) | 24 h |
| Resultados de catálogo / recomendaciones | 10 min |

Si Redis no está listo o falla un comando, se usa el LRU en memoria del proceso.
Si `RIFFAN_DISCOVERY_AI_ENABLED=true` y el enriquecimiento IA falla (`aiProvider: null`), no se guarda el fallo en la caché de 24 h ni se reutiliza el resultado de búsqueda, para reintentar en la siguiente consulta.

## Cascada gratuita

Orden fijo: **Groq → Cloudflare → Kaggle TPU (si está configurado y listo; si el TPU está apagado se omite al instante) → FreeAI.com (`FREEAI_API_KEY`, `auto/chat:free` / `auto/coding:free`) → NVIDIA NIM → Kilo → OVH**. SambaNova queda fuera de la cascada por defecto de Discovery. Groq sigue siendo el primer intento para no frenar la búsqueda.

Protecciones:

- Como máximo 2 intentos de proveedor por consulta.
- Rate limit por proveedor (4 RPM por defecto).
- Caché de 24 h para no repetir el mismo parseo.

## UI

En el buscador de inicio y en Command Search, las consultas estructuradas (`terror cortas de los 90 en español`, `acción menos de 100 minutos en latino`) mezclan resultados de Discovery con la búsqueda por título. Con el overlay vacío se muestra una fila compacta **Para ti** cuando hay recomendaciones.

## CineStudio relacionado

- La descarga de fuente V4 usa el SRT sincronizado para bajar solo las ventanas necesarias cuando el espejo confirma HTTP Range (`206`). Los espejos `200` sin Range se tratan como lectura secuencial.
- La portada ya no se toma siempre en `0.6s`: se extraen 6 fotogramas del MP4 renderizado y se elige con NVIDIA Vision o heurística local.
