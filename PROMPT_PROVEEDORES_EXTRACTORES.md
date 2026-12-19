# PROMPT MAESTRO PARA GOOGLE AI STUDIO: ARQUITECTURA DE STREAMING, EXTRACTORES Y PROVEEDORES MULTI-FUENTE

> **Instrucción de uso en Google AI Studio:**  
> Copia y pega el contenido completo de este documento en el prompt inicial de tu nuevo proyecto para que el agente configure e implemente desde cero el motor unificado de búsqueda, extracción multiorigen, proxies HLS/TS y reproducción de vídeo tolerante a fallos.

---

```markdown
Actúa como un Ingeniero Senior de Software especializado en Streaming de Vídeo, Web Scraping de Alta Disponibilidad y Aplicaciones Full-Stack con React, Node.js, Express y TypeScript.

Construye una plataforma completa de streaming multimedia (películas, series y TV en directo) con un motor de agregación y extracción multiorigen que combine catálogos de proveedores Xtream/Belix, espejos web de streaming (Movidy, GnulaHD, SeriesMetro, BingeTrix) y hosts de vídeo (Vidara, Byse, Fastream, Vidhide, VOE, Filemoon, Streamwish, Embed69).

El sistema debe incluir:
1. Conexión y sincronización con proveedores Xtream Codes y Belix.
2. Extractores web de alta velocidad con reintentos, bypass de bloqueos y circuit-breakers de Cloudflare.
3. Proxy inverso local HLS (.m3u8) y TS (.ts/.m4s) para manipular cabeceras (Referer, Origin, User-Agent) y eliminar restricciones de CORS.
4. Ranking de pistas por idioma y calidad (priorizando Castellano oficial > Latino > VOSE > Inglés > Otros).
5. Motor de failover y watchdog en cliente con Hls.js capaz de saltar en <1.5s a una fuente de respaldo limpia si la actual falla.
```

---

## 1. CATÁLOGO DE PROVEEDORES IPTV / XTREAM / BELIX

### 1.1. Lista de Servidores y URLs Base
| Identificador | Nombre | Protocolo | URL Base / Host | Estado / Notas |
| :--- | :--- | :--- | :--- | :--- |
| `belix` | Belix TV | Belix / Xtream | `http://1.sharkpro.ink:80` | Alta disponibilidad, compatible con Xtream API |
| `shark-pro` | Shark Pro | Xtream | `http://1.sharkpro.ink:80` | Múltiples cuentas activas (hasta 4 en rotación) |
| `vod-4k` | VOD 4K | Xtream | `http://vod4k.cc:80` | Gran catálogo VOD (películas y series) |
| `24tv` | 24TV | Xtream | `http://a1.24tv.tn:2052` | VOD y TV internacional |
| `2m2h` | 2M2H | Xtream | `http://2kzbmq.2m2h.im:80` | Backup alternativo |
| `dana-4k-pro` | Dana 4K Pro | Xtream | `http://dana4kpro.com:8080` | Canales y VOD 4K |
| `octopus-tv` | Octopus TV | Xtream | `http://octopustv.xyz:80` | Señal de respaldo secundaria (penalizada si degrada) |
| `active-cdns` | Active CDNS | Xtream | `http://active.cdns.today:80` | Respaldo bajo demanda |

### 1.2. Especificación de Endpoints Xtream Codes Player API
Todos los proveedores Xtream interactúan mediante HTTP GET a `/player_api.php`:

1. **Autenticación y Perfil:**
   ```http
   GET {baseUrl}/player_api.php?username={username}&password={password}
   ```
   *Respuesta:* JSON con `user_info` (status, exp_date) y `server_info` (url, port, server_protocol).

2. **Categorías:**
   - TV Directo: `/player_api.php?username={u}&password={p}&action=get_live_categories`
   - Películas: `/player_api.php?username={u}&password={p}&action=get_vod_categories`
   - Series: `/player_api.php?username={u}&password={p}&action=get_series_categories`

3. **Listado de Contenidos:**
   - Canales en Vivo: `/player_api.php?username={u}&password={p}&action=get_live_streams`
   - Películas: `/player_api.php?username={u}&password={p}&action=get_vod_streams`
   - Series: `/player_api.php?username={u}&password={p}&action=get_series`

4. **Información Detallada de Serie y Temporadas:**
   ```http
   GET {baseUrl}/player_api.php?username={u}&password={p}&action=get_series_info&series_id={seriesId}
   ```
   *Respuesta:* JSON con `seasons` y `episodes` indexados por número de temporada.

5. **Construcción de URLs de Reproducción Directa:**
   - **Live TV:** `{baseUrl}/live/{username}/{password}/{streamId}.m3u8`
   - **VOD Película:** `{baseUrl}/movie/{username}/{password}/{streamId}.{container_extension}` (usualmente `.mp4` o `.mkv`)
   - **VOD Episodio:** `{baseUrl}/series/{username}/{password}/{streamId}.{container_extension}`

---

## 2. ESPEJOS Y EXTRACTORES WEB (VOD NATIVO)

### 2.1. Movidy
- **Espejos Activos:**
  - `https://movidy.work` (Primario)
  - `https://movidy.pw`
  - `https://movidy.cc`
- **Mecanismo de Extracción:**
  1. **Búsqueda:** Petición HTTP a `https://movidy.work/?s={query}` con `User-Agent: Chrome`. Extraer tarjetas con clase `.item` o `.result-item`. Alternativamente probar slug directo: `/ver/{slug}/`.
  2. **Metadatos y Clasificación:** Consultar la página del título. Si contiene selectores de temporadas o episodios (`#seasons`, `.episodios`), clasificar como `mediaType: 'tv'`.
  3. **Extracción de Reproductores:**
     - En series: acceder a la ruta de capítulo `/ver/{slug}-{temporada}x{capitulo}/` o consultar pestañas con atributos `data-server`, `data-link`, `iframe[src]`.
     - Hosts embebidos típicos: Vidara, Byse, Embed69, Fastream, Streamwish.
     - Obtener las URLs de los iframes y enviarlas al desempaquetador correspondiente (ver sección 3).
  4. **Cabecera Referer Requerida:** `Referer: https://movidy.work/`.

### 2.2. GnulaHD
- **Directorio Oficial de Dominios:** `https://dominiosgnulahd.com/`
- **Espejos Activos (por orden de prioridad):**
  1. `https://gnulahd.bid`
  2. `https://gnulahd.nu`
  3. `https://ww3.gnulahd.nu`
  4. `https://gnulahd.click`
  5. `https://ww4.gnulahd.nu`
  6. `https://ww2.gnulahd.nu`
  7. `https://gnula.life`
- **Mecanismo de Extracción:**
  1. **Búsqueda Concurrente:** Lanzar búsqueda en paralelo sobre los primeros 3 espejos: `{mirror}/?s={query}`. Descartar espejos caídos o en cooldown de 3 minutos.
  2. **Acceso al Contenido:** El detalle se encuentra en `/ver/{slug}/`.
  3. **Detección de Idiomas e Iframes:**
     - Parsear bloques de idioma: Castellano (`ES`), Latino (`LAT`), Subtitulado (`VOSE`).
     - Extraer enlaces embebidos en botones o `data-url` correspondientes a servidores:
       - **Vidara (`vidara.to/e/{id}`):** Servidor principal de ultra alta velocidad.
       - **Byse (`bysevepoin.com/e/{id}` / `vidhide`):** Servidor secundario HLS.
       - **VOE (`voe.sx/e/{id}`):** Servidor de respaldo HLS con token base64 en variable `hls` o `sources`.
       - **Filemoon / Streamwish:** Embebed con packer.
  4. **Extracción de Capítulos de Series:** Regex de enlaces: `href="(?:\/[^"']*?-(\d+)x0?(\d+)\/?)"`.
  5. **Cabecera Referer Requerida:** `Referer: https://ww3.gnulahd.nu/`.

### 2.3. SeriesMetro
- **Espejos Activos:**
  - `https://www3.seriesmetro.net`
  - `https://www2.seriesmetro.net`
  - `https://seriesmetro.net`
  - `https://magistv24.com`
- **Mecanismo de Extracción:**
  1. **Protección Anti-Bloqueo:** Si un espejo responde HTTP 403 o reto WAF Cloudflare, activar enfriamiento inmediato de 3 minutos sobre ese origen.
  2. **Búsqueda y Slug:** `{mirror}/?s={query}` -> localizar enlace `/serie/{slug}/`.
  3. **Episodios:** Acceder a `{mirror}/capitulo/{slug}-temporada-{S}-capitulo-{E}/`.
  4. **Servidores de Vídeo:** Extraer opciones de reproductor (Fastream, Vidhide, Byse) y resolver el enlace final con cabecera `Referer: https://www3.seriesmetro.net/`.

### 2.4. BingeTrix (VOD Internacional y Multi-Audio)
- **Ruta Canónica de Referencia:**
  - Películas: `https://bingetrix.sc/watch/{tmdbId}`
  - Series: `https://bingetrix.sc/watch/tv/{tmdbId}/{season}/{episode}`
- **Arquitectura de Desempaquetado:**
  1. **Servidor Primario (ScreenFetch):**
     - Petición: `https://screenfetch4.cyou/vs_src.php?type={mediaType}&id={tmdbId}&season={S}&episode={E}`
     - Cabecera: `Referer: https://screenfetch4.cyou/embed/{mediaType}?tmdb={tmdbId}&o=https%3A%2F%2Fbingetrix.sc`
     - Parsear `window.CFG` -> cargar página del reproductor `playerUrl` -> parsear `window.CONFIG`.
     - Obtener `apiToken` y llamar a `{baseStreamApi}&stream_urls&api_token={apiToken}`.
     - Si `stream_urls` está cifrado en base64 junto a `vs.wasm_url`: compilar el módulo WebAssembly en memoria e invocar `alloc` y `decrypt` para obtener las URLs en texto plano.
     - Solicitar token de emisión: `{streamOrigin}/generate.php?api_token={apiToken}` y reemplazar `__TOKEN__` o añadir `?token=...` al archivo `.m3u8`.
  2. **Siblings y Servidores Secundarios en Paralelo:**
     - **VidRock (`vidrock.net`):** Petición a `https://vidrock.net/api/{mediaType}/{tmdbId}` con `Referer: https://vidrock.net/`. Descifrar payload con clave AES-256 predefinida.
     - **VidSrc Buzz (`vidsrc.buzz`):** Scraping de `https://vidsrc.buzz/embed/{mediaType}/{tmdbId}` -> parsear `var Q = {...}` -> extraer lista de variantes HLS.
     - **VidBolt / Ghostflix (`vidbolt.st` / `ghostflix.st`):** Resolver API `/stream` -> parsear manifest maestro HLS inspeccionando etiquetas `#EXT-X-MEDIA:TYPE=AUDIO` para descubrir pistas de Castellano, Latino e Inglés.
     - **2Embed (`www.2embed.cc`):** Extraer iframe `streamsrcs.2embed.cc/swish` -> obtener `framesrc` -> redirigir al desempaquetador Vidhide.

### 2.5. Fuentes Adicionales
- **SeriesKao:** `https://serieskao.top/` (scraping de `/search?s=...` y `/vidurl/...`).
- **Embed69:** `https://embed69.org/` (resolución de tokens temporales `/pass-challenge` y reenvío a Vidhide/Vidara).
- **Vest Mirrors:** Catálogo alternativo de drama y anime (`https://www3.dramasfree.com`, `https://ww20.321moviesfree.com`, `https://es.cuevana4br.com`, `https://flixlat.com`, `https://ver.123pelicula.com`).

---

## 3. DESEMPAQUETADO DE HOSTS DE VÍDEO (VIDEO HOST UNPACKERS)

### 3.1. Vidara (`vidara.to`)
1. Tomar URL del tipo `https://vidara.to/e/{id}` o `/embed/{id}`.
2. Realizar petición HTTP POST a `https://vidara.to/api/stream` enviando `{ id: "{id}" }` en JSON con cabeceras:
   - `Content-Type: application/json`
   - `Referer: https://vidara.to/`
   - `Origin: https://vidara.to`
   - Timeout estricto: 2.800 ms.
3. El JSON de respuesta contiene `stream_url` o un enlace directo HLS maestro `https://s1-s*.97bf1.com/hls/.../master.m3u8?token=...`.
4. Enviar al proxy HLS con `referer=https://vidara.to/`.

### 3.2. Vidhide / Byse / Fastream / Filemoon / Streamwish
1. Cargar el HTML del iframe (`User-Agent: Chrome`, Referer del espejo origen).
2. Buscar bloques empaquetados típicos de Dean Edwards: `eval(function(p,a,c,k,e,d)...)`.
3. Desempaquetar el código ejecutando la función de sustitución léxica en entorno seguro o mediante regex sobre el diccionario `k`.
4. Extraer la propiedad `sources: [{ file: "https://.../master.m3u8" }]` o regex `https?:\/\/[^"']+\.m3u8[^"']*`.
5. Si el servidor implementa token dinámico o cookies de sesión, propagarlas a través de las cabeceras del proxy.

---

## 4. ARQUITECTURA DE PROXY LOCAL HLS Y TS (BYPASS CORS Y CABECERAS)

El reproductor web en el navegador no puede enviar cabeceras arbitrarias como `Referer: https://vidara.to/` debido a la seguridad del navegador. Toda señal protegida debe pasar por dos endpoints en Express:

### 4.1. Endpoint de Manifiestos: `/api/hls-proxy/stream.m3u8`
- **Parámetros:** `url` (URL de origen codificada), `referer` (cabecera referer a suplantar).
- **Proceso:**
  1. Descarga el manifiesto `.m3u8` desde el CDN remoto usando fetch con TLS nativo o curl.
  2. Ajusta las URLs de los sub-manifiestos de calidad y de los fragmentos de audio/vídeo:
     - Si son rutas relativas o absolutas, convertirlas a `/api/hls-proxy/stream.m3u8?url={subUrl}&referer={referer}`.
     - Si son fragmentos de transporte (`.ts`, `.m4s`, `.mp4`), convertirlas a `/api/ts-proxy/segment.ts?url={segUrl}&referer={referer}`.
  3. Establece cabeceras de respuesta:
     - `Content-Type: application/vnd.apple.mpegurl`
     - `Access-Control-Allow-Origin: *`
     - `Cache-Control: public, max-age=4` (para live) o `max-age=3600` (para VOD).

### 4.2. Endpoint de Fragmentos: `/api/ts-proxy/segment.ts`
- **Parámetros:** `url`, `referer`.
- **Proceso:**
  1. Solicita el fragmento de vídeo al host remoto enviando las cabeceras `Referer`, `Origin` y `User-Agent`.
  2. Soporta streaming mediante pipes (`response.body.pipe(res)`) para minimizar consumo de memoria.
  3. Soporta cabeceras HTTP `Range` para permitir avance y rebobinado rápido.
  4. Timeout de descarga: 14.000 ms para VOD y 6.000 ms para Live TV.

---

## 5. SISTEMA DE RANKING Y PRIORIZACIÓN DE PISTAS

Cuando se extraen múltiples pistas para un mismo título, aplicar el siguiente algoritmo estricto de puntuación:

### 5.1. Jerarquía de Idiomas (`getLangScore`):
- **Castellano (`ES`):** 100 puntos (Prioridad 1 en España).
- **Español Latino (`LAT`):** 70 puntos.
- **Versión Original Subtitulada (`VOSE`):** 50 puntos.
- **Inglés (`EN`):** 20 puntos.
- **Otros idiomas (`OTHER`):** 6 puntos (degradados para que nunca reemplacen a una pista en español o inglés).

### 5.2. Jerarquía de Proveedores VOD:
1. **Tier 0 (Nativo HLS España):** Movidy (`+950`), SeriesMetro (`+900`), GnulaHD (`+880`), BingeTrix (`+840`).
2. **Tier 1 (Proveedores Xtream Directos):** Shark Pro (`+750`), VOD 4K (`+700`), 24TV (`+650`), Belix (`+600`).
3. **Tier 2 (Web Embeds Secundarios):** Embeds externos con publicidad o menor tasa de bits (`+200`).

---

## 6. MOTOR DE RESILIENCIA Y RECUPERACIÓN (HLS WATCHDOG)

En el cliente React con `hls.js`:

1. **Detección Rápida de Errores de Manifiesto:**
   - Si la petición HTTP devuelve códigos `404`, `410`, `424`, `502` o `503`, no reintentar indefinidamente: ejecutar cambio a pista de respaldo (`triggerBackupSwitch`) en menos de 1.500 ms.
2. **Control de Errores de Nivel (`levelParsingError`):**
   - Si ocurren 2 o más errores de parseo de nivel en un intervalo de 15 segundos, conmutar inmediatamente de señal.
3. **Política de Timeouts de Carga:**
   - Manifiesto: 9.000 ms con 3 reintentos espaciados 300 ms.
   - Fragmento VOD: 18.000 ms con 3 reintentos para evitar errores prematuros en redes lentas.
4. **Puntuación de Respaldo Limpio:**
   - Penalizar severamente con `-280` puntos señales marcadas como `down` y con `-180` señales pertenecientes al mismo grupo del proveedor que acaba de fallar.

---

## 7. ESTRUCTURA DE CÓDIGO RECOMENDADA PARA EL PROYECTO

```
src/
├── server/
│   ├── config/
│   │   └── defaultProviders.ts           # Configuración y credenciales de servidores Xtream y Belix
│   ├── extractors/
│   │   ├── gnulaHelpers/                 # Espejos y parser de GnulaHD
│   │   ├── bingetrixHelpers/             # Scrapers de BingeTrix, VidRock, VidSrc y Movidy
│   │   ├── vidhideHelpers/               # Unpackers de Vidara, Byse, Vidhide, Embed69
│   │   ├── spanishSeriesExtractor.ts     # Extractor SeriesMetro
│   │   └── httpHelpers.ts                # Fetch con fallback cURL y sanitizador de HTML
│   ├── services/
│   │   ├── providers/
│   │   │   └── xtreamMultiProviderService.ts  # Cliente Player API Xtream/Belix
│   │   ├── universalSearchService.ts          # Búsqueda unificada multiorigen progresiva
│   │   └── trackRankingService.ts             # Puntuación y ordenación de pistas
│   └── routes/
│       ├── proxies/
│       │   ├── hlsProxyHandler.ts        # Reescritor de manifiestos HLS
│       │   └── tsProxyHandler.ts         # Proxy de transporte de segmentos
│       ├── streamExtractRoutes.ts        # Endpoint /api/extract/stream
│       └── iptv.ts                       # Rutas de canales y reproductor TV
└── src/ (Cliente React)
    ├── components/
    │   └── player/
    │       ├── useHlsPlaybackEngine.ts   # Integración Hls.js y auto-recuperación
    │       └── hlsHealthWatchdog.ts      # Monitor de salud, búfer y selección de respaldo
    └── store/
        └── useAppStore.ts                # Estado global de reproducción y modales
```
