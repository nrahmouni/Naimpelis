# AUDITORÍA FUNCIONAL Y DE INGENIERÍA INVERSA 360° — RIFFANTV (NAIMCINE)
**Documento Maestro de Producto, Arquitectura UI/UX, Catálogo, Red y Algoritmos**  
**Fecha de Auditoría:** 29 de Noviembre de 2026 | **Versión del Sistema Auditado:** 3.3.3  
**Auditor:** Principal Software Architect, Staff Frontend/Media Engineer & Lead QA/UX Auditor  
**Entorno de Ejecución:** Node.js v22.23.5 / Bun / React 19.0.1 / Express 4.21.2 / Vite 8.3.0  
**Trazabilidad:** Basado exclusivamente en el 100% del código fuente, configuraciones y estado en tiempo de ejecución.

---

# ÍNDICE GENERAL DE LA AUDITORÍA FUNCIONAL
1. [Mapa Completo de Pantallas, Vistas y Componentes UI](#1-mapa-completo-de-pantallas-vistas-y-componentes-ui)
2. [Sistema de Diseño, Estética y Experiencia Visual](#2-sistema-de-diseño-estética-y-experiencia-visual)
3. [Catálogo Exhaustivo de Contenido y Funcionalidades Extra](#3-catálogo-exhaustivo-de-contenido-y-funcionalidades-extra)
4. [Servidores, Proveedores, APIs y Fuentes de Datos](#4-servidores-proveedores-apis-y-fuentes-de-datos)
5. [Internacionalización (i18n) y Localización](#5-internacionalización-i18n-y-localización)
6. [Ingeniería Inversa del Motor de Búsqueda, Selección y Reproducción](#6-ingeniería-inversa-del-motor-de-búsqueda-selección-y-reproducción)
7. [Índice y Registro de Inspección UI / Viewports](#7-índice-y-registro-de-inspección-ui--viewports)

---

# 1. MAPA COMPLETO DE PANTALLAS, VISTAS Y COMPONENTES UI

La aplicación implementa un modelo híbrido SPA (Single Page Application) con navegación semántica por "Mundos" (`WorldId`), enrutamiento profundo declarativo (`src/shared/dedicatedRoutes.ts:L638-L662`) y arquitectura de interfaz guiada por servidor (Server-Driven UI manifest `/api/ui/home-manifest`).

---

### 1.1. Pantalla Principal de Entrada / Home Hub
- **Identificador:** `entry` / `home`
- **Ruta URL:** `/`, `/home`, `/inicio`
- **Archivos fuente:**  
  - `src/components/EntryHomeScreen.tsx:L1-L816`
  - `src/components/home/EntryHomeBentoGrid.tsx:L1-L430`
  - `src/components/home/UniversalHomeSearch.tsx:L1-L320`
  - `src/components/ui/VirtualizedRail.tsx:L1-L260`
  - `src/components/home/WorldEmblemTile.tsx:L1-L150`
- **Use Cases y Reglas de Negocio:**
  - Punto de aterrizaje predeterminado de la plataforma. Detecta si el cliente es una TV de baja potencia o móvil para alternar el nivel de rendimiento (`full` vs `lite`) mediante el manifiesto Server-Driven UI (`/api/ui/home-manifest`).
  - Permite acceso rápido a los 5 pilares de contenido, reanudación inmediata de reproducción mediante el carrusel virtualizado "Seguir viendo" (`Continue Watching`), exploración de canales destacados TDT en directo, estrenos de cine, series en emisión y accesos directos a salas Watch Party y juegos.
  - Precondiciones: Ninguna. Postcondiciones: Carga diferida de carátulas mediante `predictivePrefetch.ts` y pre-calentamiento del buffer HLS tras 380 ms de foco sostenido (`focus dwell`).
  - Casos borde: Si no hay conexión o el servidor responde 5xx, se activa el modo offline forzado (`src/utils/offlineModeManager.ts`) cargando la caché local de canales TDT y las listas M3U cacheadas.
- **Inventario Atómico de Elementos en Pantalla:**
  1. `Header Bar` superior con logotipo SVG de RiffanTV (`src/components/ui/RiffanIcons.tsx:L12`), badge de modo de sesión (`solo` o `party`), selector de idioma rápido (`es`, `ca`, `en`, `zh`, `rif`), botón de búsqueda universal con icono de lupa y botón de perfil de usuario con avatar personalizable.
  2. `UniversalHomeSearch`: Input de búsqueda en tiempo real con autofocus opcional, selector de chips de categoría (`all`, `movies`, `series`, `sports`, `tv`, `music`) y botón de activación de micrófono Gemini Voice Assistant.
  3. `Bento Grid` de Acceso a Mundos (`EntryHomeBentoGrid`): 12 tarjetas emblemáticas con gradientes obsidian, iconos temáticos animados y contadores de títulos disponibles:
     - Tarjeta Cine (`cine`): Carátula dinámica de estreno + contador de películas.
     - Tarjeta Series (`series`): Últimos episodios emitidos.
     - Tarjeta TDT Canales (`tv`): Emblema con indicador de señal activa y diales.
     - Tarjeta Fútbol en Vivo (`futbol`): Marcador en tiempo real o próximo partido prioritario.
     - Tarjeta Multicámara Champions (`champions`): Acceso a mosaico y multi-pantalla.
     - Tarjeta Watch Party (`sala`): Botón para crear sala o introducir código de 4 dígitos.
     - Tarjeta Arcade & Minijuegos (`juegos`): Acceso a los 30 juegos 2D/3D.
     - Tarjeta Riffan Music Studio (`music`): Carátula de pista actual y ecualizador.
     - Tarjeta YouTube Cinema (`youtube`): Búsqueda y streaming sin anuncios.
     - Tarjetas Proveedores Xtream / Portales (`rbtv`, `clipbox`, `belix`, `hktw`, `china`, `atresplayer`, `movistardazn`, `server`).
  4. `Carrusel Virtualizado "Seguir Viendo"` (`VirtualizedRail`): Tarjetas horizontales de 240px de ancho con barra de progreso de reproducción en tiempo real (`progressPct`), botón de borrado de historial individual y botón de reanudación rápida.
  5. `Carrusel Virtualizado "Canales en Directo"` (`VirtualizedRail`): Tarjetas de 200px con logotipo SVG oficial (`ChannelLogoBadge`), nombre del canal, categoría y badge de estado de señal (`UP` en verde o verificación pendiente).
  6. `Carrusel Virtualizado "Películas Populares"` (`VirtualizedRail`): Pósteres verticales 2:3 (`CinePosterCard`) con año, nota TMDB, selector de servidor y botón de añadir a lista.
  7. `Carrusel Virtualizado "Series en Tendencia"` (`VirtualizedRail`): Pósteres verticales con temporadas disponibles y fecha de emisión.
- **Interacciones y Eventos:**
  - Clic / Tap en tarjeta de mundo: Invoca `setActiveWorld(worldId)` en `useAppStore`.
  - Clic en tarjeta de canal: Dispara `handlePlayTdtChannel(channel, 0)`, iniciando la verificación previa de señal y EPG (`/api/verify/preplay`).
  - D-Pad / Flechas (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`): Navegación espacial por foco en elementos marcados con `data-tv-focusable="true"`. Al recibir foco, ejecuta la animación de GPU `scale(1.08)` y dispara el sonido WebAudio `playTvFocusTick()`.
  - Foco sostenido (>380ms) en tarjeta: Dispara `scheduleFocusDwellPrewarm()` solicitando silenciosamente el manifiesto HLS o metadatos de TMDB al backend.
- **Mapa de Navegación (Flujo):**
  - Entradas: Carga inicial de la app, botón "Atrás", clic en logotipo superior, deep links raíz `/`.
  - Salidas: A cualquier mundo temático (`cine`, `tv`, `futbol`, `sala`, `music`, `juegos`), modal de búsqueda (`Cmd+K` / botón buscar), modal de perfil o modal de Smart TV pairing.

---

### 1.2. Catálogo de Cine y Series (CineWorldView)
- **Identificador:** `cine` / `series`
- **Ruta URL:** `/cine`, `/series`, `/cine/:slug`, `/series/:slug`
- **Archivos fuente:**  
  - `src/components/catalog/CineWorldView.tsx:L1-L680`
  - `src/components/catalog/CinePosterCard.tsx:L1-L240`
  - `src/components/catalog/CineFilterSheet.tsx:L1-L310`
  - `src/components/VirtualizedPosterGrid.tsx:L1-L220`
  - `src/components/SeriesEpisodesDock.tsx:L1-L340`
- **Use Cases y Reglas de Negocio:**
  - Exploración, filtrado y reproducción de catálogo VOD de películas y series con agregación multifuente (Gnula, Movidy, Bingetrix, VidHide, Vest, Archive.org y servidores Xtream configurados).
  - Admite filtrado combinado por: Género (Acción, Comedia, Drama, Terror, Ciencia Ficción, etc.), Año de estreno (slider/rango 1950–2026), Calificación mínima TMDB (1–10 estrellas), Idioma/Doblaje (Castellano, Latino, VOSE, Català, English) y Proveedor específico.
  - Al pulsar una serie, despliega el dock lateral/inferior de selección de Temporada y Episodio con sinopsis individual, carátula de captura del episodio y duración.
- **Inventario Atómico de Elementos en Pantalla:**
  1. Barra de pestañas superiores: Selector `Películas` (`tabMovies`) vs `Series` (`tabSeries`) vs `VOSE` (`tabVose`).
  2. Botón de Filtros con badge numérico de filtros activos que abre `CineFilterSheet`.
  3. Selector de ordenación: `Más populares`, `Mejor valoradas`, `Estrenos recientes`, `Orden alfabético A-Z`.
  4. Cuadrícula Virtualizada de Pósteres (`VirtualizedPosterGrid`): Malla responsiva de 2 a 7 columnas según viewport, renderizando solo los nodos DOM visibles + buffer de 2 filas arriba/abajo.
  5. Cada tarjeta `CinePosterCard` incluye:
     - Imagen WebP de póster optimizada con fallback SVG.
     - Badge de resolución superior izquierda (`4K`, `1080p`, `HD`).
     - Badge de idioma/doblaje (`ES`, `LAT`, `VOSE`, `CAT`).
     - Puntuación TMDB con estrella dorada (ej. `★ 8.4`).
     - Botón de favoritos (icono de estrella con animación `nc-pop-spring`).
     - Título en tipografía display con truncado en 2 líneas.
- **Interacciones y Eventos:**
  - Clic en póster de película: Inicia reproducción inmediata o abre el selector de fuentes/servidores si existen múltiples espejos.
  - Clic en póster de serie: Abre `SeriesEpisodesDock` con las temporadas (T1, T2...) y lista de capítulos.
  - Tecla `F` o clic en icono filtro: Abre el sheet de filtros avanzados.
  - Tecla `Escape`: Cierra el dock de episodios o la hoja de filtros.
- **Mapa de Navegación:**
  - Proviene de: Home, Búsqueda universal, Historial.
  - Dirige a: Reproductor de Cine (`CinemaPlayerStage`), ficha de detalle en modal o sala Watch Party.

---

### 1.3. Guía de Canales TV en Directo y DTT (LiveTvWorldView)
- **Identificador:** `tv` / `directo` / `canales`
- **Ruta URL:** `/tv`, `/directo`, `/canales`, `/canal/:slug`, `/pack/:slug`
- **Archivos fuente:**  
  - `src/components/catalog/LiveTvWorldView.tsx:L1-L750`
  - `src/components/ChannelGuideDock.tsx:L1-L410`
  - `src/components/ui/ChannelLogoBadge.tsx:L1-L120`
  - `src/components/ui/LanguageBadge.tsx:L1-L80`
  - `src/utils/customTdtSources.ts:L1-L150`
- **Use Cases y Reglas de Negocio:**
  - Visualización del dial completo de televisión digital terrestre española e internacional (más de 370 canales organizados por dial y categoría).
  - Muestra la Guía Electrónica de Programas (EPG) con el programa actual en emisión, barra de tiempo transcurrido (`startMs` vs `stopMs`), programa siguiente y sinopsis detallada.
  - Regla de Pre-Playback Verification: Antes de conmutar el stream, el cliente o el proxy ejecutan `/api/verify/preplay` comprobando la señal `#EXTM3U`, el idioma del track de audio y haciendo match contra la guía EPG. Si la señal primaria falla, conmuta automáticamente a la señal alternativa (mirror 2 o 3).
- **Inventario Atómico de Elementos en Pantalla:**
  1. Barra de Categorías / Packs de Canales:
     - `Generalistas` (La 1, La 2, Antena 3, Cuatro, Telecinco, laSexta).
     - `Informativos / 24h` (Canal 24h, Euronews, BBC News, CNN, Al Jazeera, RTVE Noticias).
     - `Autonómicos` (TV3, 324, Telemadrid, Canal Sur, ETB1, ETB2, TVG, À Punt, CMM, etc.).
     - `Deportes` (Teledeporte, Real Madrid TV, Gol Play, DAZN LaLiga, DAZN 1-4, beIN Sports, Eurosport).
     - `Series y Cine` (Neox, FDF, Energy, Paramount Network, Be Mad, Atreseries, DMAX).
     - `Infantiles` (Boing, Clan, Disney Channel).
     - `Internacionales` (UK, USA, Francia, MENA, Latinoamérica, China CCTV/CGTN).
  2. Input de filtrado por número de dial o nombre de canal.
  3. Botón para añadir canal personalizado M3U (`CustomTdtModal`).
  4. Lista/Cuadrícula de canales:
     - Dial numérico en fuente monoespaciada (`01`, `02`, `03`...).
     - Logo oficial SVG / PNG en badge de fondo oscuro.
     - Título del canal + badge de categoría.
     - Indicador EPG en vivo con barra de progreso verde/roja.
     - Badges de pistas de señal disponibles (`1080p`, `720p`, `Multi-Audio`).
- **Interacciones y Eventos:**
  - Clic en canal: Comienza la reproducción en el reproductor principal o docking overlay.
  - Pulsación prolongada o clic derecho: Abre el menú contextual de alternativas de señal (`Mirror Selector`).
  - Flechas de teclado en Smart TV: Desplazamiento ágil con escalado en foco y sonido de clic.
- **Mapa de Navegación:**
  - Proviene de: Home, Búsqueda, Acceso directo por slug `/canal/la-1`.
  - Dirige a: Reproductor DTT a pantalla completa, modo PiP (Picture-in-Picture) o vinculación a Smart TV.

---

### 1.4. Centro de Partidos y Fútbol en Vivo (LiveMatchCenter)
- **Identificador:** `futbol`
- **Ruta URL:** `/futbol`, `/partido/:slug`, `/liga/:slug`, `/deportes`
- **Archivos fuente:**  
  - `src/components/LiveMatchCenter.tsx:L1-L643`
  - `src/components/sports/FootballMatchRow.tsx:L1-L590`
  - `src/components/sports/FootballMatchboardParts.tsx:L1-L280`
  - `src/components/sports/FootballMatchboardHelpers.ts:L1-L220`
  - `src/components/sports/footballSignalFormatter.ts:L1-L160`
  - `src/components/sports/QuickAddMatchSheet.tsx:L1-L210`
- **Use Cases y Reglas de Negocio:**
  - Agenda deportiva exhaustiva con integración en tiempo real de partidos de fútbol nacional e internacional (LaLiga EA Sports, LaLiga Hypermotion, Premier League, UEFA Champions League, Serie A, Bundesliga, Ligue 1, Copa del Rey, etc.).
  - Muestra el estado del partido: `live` (con minuto y marcador actualizado en directo vía SSE/polling), `upcoming` (horario local formateado con detección de zona horaria) o `finished` (resultado final).
  - Vinculación inteligente de señales: Cada partido asocia automáticamente canales de televisión lineales oficiales (DAZN, Movistar, LaLiga TV, beIN, Gol Play) y señales directas de streaming con clasificación por idioma (`ES`, `EN`, `HK_TW`, `ZH`, `ALL`).
- **Inventario Atómico de Elementos en Pantalla:**
  1. Barra de pestañas superiores: `Partidos de Hoy` (`matches`) vs `Canales Deportivos 24/7` (`channels`).
  2. Filtro de señales por idioma: Pestañas `Todas`, `Español`, `English`, `HK / TW`, `中文`.
  3. Fila de Partido (`FootballMatchRow`):
     - Indicador LIVE con punto rojo parpadeante (`animate-ping`).
     - Escudos oficiales de ambos equipos (`TeamCrestImg`).
     - Nombres de los equipos y marcador en vivo si el partido ha comenzado.
     - Botón principal de visualización rápida (`onQuickWatch`) con logo del canal asignado.
     - Menú desplegable de señales alternativas con etiqueta de resolución y calidad.
     - Botón de añadir a pantalla múltiple (`onAddToMultiScreen`).
     - Botón de detalles del encuentro (abre alineaciones, estadísticas y tabla clasificatoria).
  4. Panel de Inteligencia Artificial de Partido (`MatchAiBroadcastPanel`): Resumen táctico generado por Gemini con búsqueda de Google en tiempo real.
- **Interacciones y Eventos:**
  - Clic en señal principal: Inicia reproducción con comprobación de stream.
  - Clic en desplegable de señales: Expande la lista de emisiones alternativas filtrables por idioma.
  - Clic en botón "Estadísticas": Despliega las posesiones, tiros a puerta, faltas y alineaciones oficiales confirmadas.
- **Mapa de Navegación:**
  - Proviene de: Home, Champions World, Búsqueda.
  - Dirige a: Reproductor con OSD deportivo (`SportsbookLiveTrackerPanel`), pantalla dividida o sala Watch Party.

---

### 1.5. Multicámara Champions y Mosaico Deportivo (ChampionsWorldView)
- **Identificador:** `champions` / `multichampions`
- **Ruta URL:** `/champions`, `/multichampions`
- **Archivos fuente:**  
  - `src/components/champions/ChampionsWorldView.tsx:L1-L1099`
  - `src/components/SecondaryHlsStage.tsx:L1-L180`
- **Use Cases y Reglas de Negocio:**
  - Permite seleccionar simultáneamente de 2 a 4 partidos o canales deportivos para reproducirlos en pantalla dividida (mosaico dúo, tríada o quad 4x).
  - El usuario puede conmutar el canal de audio activo entre cualquiera de las pantallas con un solo toque, silenciando los demás sin detener los flujos de vídeo.
  - Optimización para Smart TV y dispositivos modestos: en modo `lite`, reduce la resolución solicitada en los reproductores secundarios a 720p para evitar sobrecarga del chip de decodificación de hardware.
- **Inventario Atómico de Elementos en Pantalla:**
  1. Selector de partidos con checkbox de selección múltiple.
  2. Barra flotante sticky de lanzamiento: Muestra el número de partidos seleccionados (ej. `3 partidos seleccionados`) y botón de acción principal "Lanzar Pantalla Múltiple".
  3. Rejilla de reproductores: Layout flex/grid adaptable que divide el área útil en 2x1, 2x2 o 1+2.
  4. Controles superpuestos en cada panel de vídeo: Botón de activar audio (`Unmute`), botón de maximizar a pantalla completa individual y botón de cerrar señal.
- **Interacciones y Eventos:**
  - Toque en un cuadrante: Conmuta el foco de audio a ese cuadrante de inmediato.
  - Doble toque / Enter: Maximiza ese stream temporalmente.
- **Mapa de Navegación:**
  - Proviene de: Fútbol World, Home, Menú de navegación.
  - Dirige a: Modo Cine individual o regreso a la selección de partidos.

---

### 1.6. Sala Watch Party & Multijugador Social (PartyRoom)
- **Identificador:** `sala` / `room`
- **Ruta URL:** `/sala/:id`, `/room/:id`
- **Archivos fuente:**  
  - `src/components/PartyRoom.tsx:L1-L550`
  - `src/components/party/PartySidebarHeader.tsx:L1-L255`
  - `src/components/party/PartyChatTab.tsx:L1-L320`
  - `src/components/party/PartyFriendsTab.tsx:L1-L281`
  - `src/components/party/PartyRoomTab.tsx:L1-L614`
  - `src/components/party/PartyQueuePanel.tsx:L1-L343`
  - `src/components/party/PartyPollCard.tsx:L1-L91`
  - `src/components/party/PartySalaOptionsSheet.tsx:L1-L547`
  - `src/components/party/PartyModerationSheets.tsx:L1-L672`
  - `src/components/party/PartyChatVoiceStrip.tsx:L1-L207`
  - `src/components/player/HalftimeChiringuitoBar.tsx:L1-L290`
- **Use Cases y Reglas de Negocio:**
  - Sincronización milimétrica de vídeo en tiempo real entre múltiples participantes a través de WebSocket (`ws://` / `wss://`). El anfitrión (`host`) controla reproducción, pausa y avance; los clientes sincronizan su `currentTime` con tolerancia a deriva (`drift threshold` de 1.5s).
  - Chat de texto en vivo con menciones, avatares coloreados y soporte de emojis.
  - Chat de voz integrado mediante WebRTC P2P con indicadores de nivel de audio y silenciado de micrófono.
  - Cola de reproducción compartida (`Queue`): Los invitados pueden añadir vídeos y votar los títulos que desean ver a continuación.
  - Encuestas en vivo (`Live Polls`): El anfitrión puede lanzar preguntas con recuento de votos animado en tiempo real.
  - Modo Descanso / Halftime Chiringuito: Durante los descansos de partidos de fútbol o pausas de cine, se activa un banner interactivo con acceso a tertulia en directo y minijuegos rápidos multijugador.
- **Inventario Atómico de Elementos en Pantalla:**
  1. Barra de cabecera de sala con código de 4 caracteres, contador de usuarios conectados, botón de invitar (copia enlace al portapapeles) y botón de ajustes de sala.
  2. Pestañas del sidebar: `Chat`, `Sala & Cola`, `Amigos`.
  3. Strip de voz superior: Muestra los avatares de los usuarios en el canal de voz con halo verde de modulación, botón de mute/unmute y botón de colgar.
  4. Tarjeta de encuesta activa (`PartyPollCard`): Barra de progreso porcentual con física de resorte (`spring`) para cada opción de voto.
  5. Cola de vídeos: Lista drag & drop con miniaturas, duración, usuario que lo añadió y botón de voto con pulgar arriba (`ThumbsUp`).
  6. Hoja de opciones de sala (`PartySalaOptionsSheet`): Ajustes de privacidad (Pública / Con PIN / Privada), transferencia de anfitrión y expulsión de usuarios.
- **Interacciones y Eventos:**
  - Entrada de texto en chat + Enter: Envía mensaje broadcast a todos los sockets de la sala.
  - Clic en botón de sincronizar: Fuerza un resync inmediato del reproductor con el reloj del host.
  - Clic en invitar: Genera URL canónica con metadatos OpenGraph y la copia al clipboard con feedback háptico.
- **Mapa de Navegación:**
  - Proviene de: Home (crear sala / unirse por PIN), menú lateral, enlace compartido.
  - Dirige a: Reproductor sincronizado o desconexión al Home.

---

### 1.7. Reproductor de Cine, TV y OSD de Pantalla (CinemaPlayerStage)
- **Identificador:** `player` / `watch`
- **Ruta URL:** `/watch`, estado global de vídeo activo
- **Archivos fuente:**  
  - `src/components/CinemaPlayerStage.tsx:L1-L580`
  - `src/components/player/PlayerViewportContent.tsx:L1-L380`
  - `src/components/player/PlayerBottomControlStrip.tsx:L1-L420`
  - `src/components/player/PlayerTopHudBar.tsx:L1-L260`
  - `src/components/player/PlayerStageOverlays.tsx:L1-L310`
  - `src/components/player/CinemaPlaybackDocks.tsx:L1-L295`
  - `src/components/player/MiniPlayerHud.tsx:L1-L190`
  - `src/components/player/VodSignalSwitcher.tsx:L1-L210`
  - `src/components/player/LiveSignalSwitcher.tsx:L1-L230`
  - `src/components/player/PlayerProSettingsModal.tsx:L1-L350`
  - `src/components/player/useHlsPlaybackEngine.ts:L1-L410`
  - `src/components/player/useTacticalVideoAnalysis.ts:L1-L320`
  - `src/components/player/SportsbookLiveTrackerPanel.tsx:L1-L350`
- **Use Cases y Reglas de Negocio:**
  - Motor de reproducción universal que gestiona HLS (`.m3u8`), MP4 nativo, WebM, transmisiones DVB transcodificadas e iframes protegidos mediante Cloud Browser Proxy.
  - Arquitectura de Dos Capas de Hardware (Netflix TV Architecture): Cuando el vídeo está reproduciéndose, se activa la clase CSS `body.rtv-video-playing`. Esta clase anula desenfoques costosos (`backdrop-filter`) y sombras difuminadas dinámicas en el plano OSD para garantizar que el renderizado de la GPU se mantenga en 60 FPS sin pérdida de fotogramas.
  - OSD Inteligente con desvanecimiento automático tras 3.5 segundos de inactividad de ratón, toque o mando.
  - Opciones Pro: Selector de pista de audio, selector de subtítulos externos (con ajuste de desfase en ms, tamaño de fuente y color), selector de velocidad de reproducción (0.5x a 2x), modo teatro, Picture-in-Picture nativo y amplificador vocal (`naim_vocal_boost_v1`).
  - Modo Mini-Player flotante: Permite minimizar la reproducción a una esquina de la pantalla mientras se navega por el catálogo o el menú de juegos.
- **Inventario Atómico de Elementos en Pantalla:**
  1. `Plano de Vídeo`: Elemento `<video>` HTML5 acelerado por hardware con atributos `playsInline`, `crossOrigin="anonymous"`.
  2. `Top HUD Bar`: Botón de retorno, título del contenido, insignia de calidad en directo, reloj horario local e indicador de conexión.
  3. `Bottom Control Strip`:
     - Barra de progreso interactiva (Seekbar) con thumbnail preview al hacer hover y marcas de capítulos.
     - Botón Play / Pause con transición fluida de iconos.
     - Botones de salto atrás 10s y salto adelante 10s.
     - Control deslizante de volumen con indicador de decibelios y botón de mute.
     - Indicador de tiempo transcurrido / tiempo total (o indicador "EN DIRECTO" con punto rojo para streams lineales).
     - Botón de cambio de señal / servidor (`LiveSignalSwitcher` / `VodSignalSwitcher`).
     - Botón de Subtítulos y Audio.
     - Botón de PiP (Picture in Picture).
     - Botón de Pantalla Completa.
     - Botón de Ajustes Pro (Abre `PlayerProSettingsModal`).
  4. `Dock Inferior Deportivo` (si es un partido en directo): `LiveMatchCenter` acoplado con estadísticas y alineaciones.
- **Interacciones y Eventos:**
  - Espacio / Enter: Alterna reproducción y pausa.
  - Flecha Izquierda / Derecha: Retroceso / avance de 10 segundos.
  - Flecha Arriba / Abajo: Incremento / reducción de volumen en tramos del 5%.
  - Tecla `M`: Silenciar / Restaurar sonido.
  - Tecla `F`: Alternar pantalla completa.
  - Tecla `C`: Alternar subtítulos.
  - Tecla `S`: Abrir selector de servidores / señales alternativas.
- **Mapa de Navegación:**
  - Proviene de: Cualquier ficha de catálogo, canal TDT, partido o sala.
  - Dirige a: Modo minimizado (Mini-Player), retorno a la vista anterior o modo OSD completo.

---

### 1.8. Centro Arcade, Juegos 3D y Minijuegos Multijugador
- **Identificador:** `juegos`
- **Ruta URL:** `/juegos`, `/juegos/:slug`
- **Archivos fuente:**  
  - `src/components/ArcadeLobbyWorldView.tsx:L1-L480`
  - `src/components/games/racing/Racing3DStage.tsx:L1-L650`
  - `src/components/games/GyroArcadeStage.tsx:L1-L420`
  - `src/components/games/PenaltyShootoutStage.tsx:L1-L510`
  - `src/components/Pool8BallStage.tsx:L1-L690`
  - `src/components/PokerHoldemStage.tsx:L1-L780`
  - `src/components/BlackjackStage.tsx:L1-L710`
  - `src/components/FutbolChapasStage.tsx:L1-L590`
  - `src/components/HeadSoccerStage.tsx:L1-L540`
  - `src/components/PinturilloStage.tsx:L1-L620`
  - `src/components/games/arcade/TvTriviaStage.tsx:L1-L460`
  - `src/components/games/BoardGamesHub.tsx:L1-L320`
  - `src/components/games/ParchisStage.tsx:L1-L580`
  - `src/components/games/UnoStage.tsx:L1-L530`
  - `src/components/games/RetroArcadeCanvasModal.tsx:L1-L380`
  - `src/shared/dedicatedRoutes.ts:L605-L636`
- **Use Cases y Reglas de Negocio:**
  - Plataforma integral de juegos casuales y 3D diseñada tanto para juego individual en TV/PC como para partidas multijugador sincronizadas en tiempo real en la sala Watch Party.
  - Catálogo de 30 juegos implementados y jugables:
    1. `pool` (Billar 8-Ball): Motor físico 2D de colisiones elásticas, cálculo de trayectorias, efectos de taco y modo 1P vs IA o 2P online.
    2. `pinturillo` (Pinturillo / Pictionary): Pizarra colaborativa sincronizada por WebSocket con adivinanza de palabras por chat y bot de bocetos automáticos (`botSketches.ts`).
    3. `poker` (Texas Hold'em Poker): Partidas multijugador de hasta 8 jugadores con evaluador de manos completo (`pokerHandEvaluator.ts`), ciegas y gestión de fichas.
    4. `blackjack` (Blackjack 21): Reglas oficiales de casino con doblar, dividir, seguro y mesa interactiva.
    5. `chapas` (Fútbol Chapas): Simulación física de turnos con golpeo de chapas, porteros móviles y físicas de balón (`chapasPhysicsAndAi.ts`).
    6. `headsoccer` (Head Soccer): Partidos 1v1 estilo arcade con saltos, cabezazos y supertiros.
    7. `penalty` (Penaltis Mundial Pro): Tanda de penaltis 3D interactiva con selección de selecciones nacionales y control de potencia/efecto.
    8. `racing3d` (Nitro GP 3D): Simulador de carreras automovilísticas 3D desarrollado con Three.js que admite control mediante el móvil como volante giroscópico inalámbrico en la TV.
    9. `gyrohockey` (Neon Air Hockey Gyro): Mesa de hockey de aire con control táctil o giroscópico.
    10. `gyrospace` (Galaxia Interceptor Gyro): Matamarcianos espacial arcade con acelerómetro.
    11. `gyrobowling` (Bolos Pro 3D Gyro): Juego de bolos con detección de lanzamiento.
    12. `gyrotennis` (Tenis Slam Pro 2P): Simulación de tenis para dos jugadores con raqueta móvil.
    13. `gyrolab` (Laberinto Esfera 3D): Inclinación de laberinto para guiar una bola metálica.
    14. `pingpong` (Ping Pong Pro 2P): Tenis de mesa con control de pala.
    15. `soccerpong` (Fútbol Pong 3D): Variación de Pong con temática de fútbol y porterías.
    16. `bomberman` (Bomberman Party Arena): Tablero clásico de colocación de bombas y destrucción de bloques.
    17. `pacman` (Pac-Man Arcade HD): Laberinto clásico con fantasmas y píldoras.
    18. `tetris` (Tetris Sprint TV): Juego de piezas geométricas con aceleración de caída.
    19. `hextris` (Hextris Neon TV): Rotación de hexágono central para agrupar colores.
    20. `game2048` (2048 TV Edition): Deslizamiento de fichas numéricas en cuadrícula 4x4.
    21. `flappy` (Clumsy Bird TV): Esquiva de tuberías con física de gravedad.
    22. `hexgl` (HexGL Hover 3D): Nave futurista de alta velocidad sobre pista Three.js.
    23. `arkanoid` (BrickIt Arkanoid Neon): Rompebloques clásico con rebote de bola y power-ups.
    24. `invaders` (Space Invaders Retro): Defensa de la base contra oleadas de invasores alienígenas.
    25. `tvtrivia` (Riffan TV Quiz Show): Concurso de preguntas de cine, televisión, deportes y cultura general con pulsadores en el mando de la TV.
    26. `parchis` (Parchís): Tablero clásico de 4 jugadores con fichas y dados sincronizados.
    27. `uno` (UNO): Juego de cartas de colores y números con efectos de roba 2, cambio de sentido y salto.
    28. `chess` (Ajedrez): Tablero con motor de validación de movimientos legales, enroques y jaque mate (`chessAndMoveEngine.ts`).
    29. `checkers` (Damas): Damas clásicas con captura obligatoria y coronación de reinas.
    30. `connect4` (Conecta 4): Tablero vertical de 7x6 con gravedad y detección de 4 en raya.
- **Inventario Atómico de Elementos:**
  1. Carrusel de juegos destacados en 3D con miniaturas animadas.
  2. Filtro por tipo de control: `Mando TV / Teclado`, `Giroscopio Móvil`, `Táctil / Ratón`, `Multijugador Sala`.
  3. Canvas de renderizado WebGL (Three.js / PixiJS) con limitador de FPS para evitar consumo excesivo en Smart TVs.
  4. Botón de silenciado de efectos de sonido (`MUTE_STORAGE_KEY`).
  5. Marcador de puntuación máxima persistente en localStorage.
- **Interacciones y Eventos:**
  - Teclas de flecha / WASD: Control direccional en juegos 2D/3D.
  - Evento de Giroscopio Móvil (`DeviceOrientationEvent`): Envía coordenadas alfa, beta, gamma por WebSocket al juego en ejecución en la TV.
- **Mapa de Navegación:**
  - Proviene de: Home, Menú de sala, Acceso directo `/juegos/:slug`.
  - Dirige a: Canvas de juego a pantalla completa o retorno al lobby de juegos.

---

### 1.9. Volante Móvil 3D & Giroscopio (MobileGyroSteeringWheel)
- **Identificador:** `volante`
- **Ruta URL:** `/volante`, `/volante?room=...`
- **Archivos fuente:**  
  - `src/components/MobileGyroSteeringWheel.tsx:L1-L380`
  - `src/hooks/useDirectDeviceGyro.ts:L1-L180`
- **Use Cases y Reglas de Negocio:**
  - Transforma cualquier smartphone con giroscopio en un volante de carreras físico inalámbrico para controlar el juego `Nitro GP 3D` ejecutado en una Smart TV o PC.
  - Conexión instantánea mediante código QR o parámetro de sala en la URL (`?room=XYZ`).
  - Utiliza calibración con cero automático y filtro paso bajo para eliminar el temblor involuntario de las manos.
- **Inventario Atómico de Elementos en Pantalla:**
  1. Gráfico vectorial SVG de volante deportivo con rotación dinámica según el ángulo de inclinación del dispositivo.
  2. Botón táctil gigante de Acelerador (`GAS`) a la derecha con respuesta háptica progresiva.
  3. Botón táctil gigante de Freno / Marcha atrás (`BRAKE`) a la izquierda.
  4. Botón de Nitro / Turbo central con animación de fuego y cooldown.
  5. Botón de recalibrar posición neutral en la parte superior.
  6. Indicador de latencia de enlace WebSocket en milisegundos (`RTT`).
- **Interacciones y Eventos:**
  - Inclinación lateral del teléfono: Calcula el ángulo `gamma` (-90° a +90°) y lo transmite con frecuencia de 60Hz.
  - Toque continuo en pedal de gas: Emite `accelerating: true`.
- **Mapa de Navegación:**
  - Proviene de: Escaneo de código QR desde la TV (`/tv-receiver` o `Racing3DStage`).
  - Dirige a: Pantalla de control activa o desconexión.

---

### 1.10. Estudio Musical Riffan Music (MusicStudioWorldView)
- **Identificador:** `music`
- **Ruta URL:** `/music`, `/musica`
- **Archivos fuente:**  
  - `src/components/music/MusicStudioWorldView.tsx:L1-L540`
  - `src/components/music/MusicMiniPlayerBar.tsx:L1-L260`
  - `src/components/music/SpotifyYtmImportModal.tsx:L1-L320`
  - `src/store/useMusicStore.ts:L1-L310`
  - `src/services/riffanMusicService.ts:L1-L410`
- **Use Cases y Reglas de Negocio:**
  - Reproductor y organizador musical completo con biblioteca personal, listas de reproducción, radio en directo y motor de recomendaciones algorítmicas por estado de ánimo (`/api/ai/mood-playlist`).
  - Importador universal de listas de reproducción de Spotify y YouTube Music (`SpotifyYtmImportModal`) mediante vinculación OAuth o pegado de enlaces públicos.
  - Soporte de audio espacial 8D con Web Audio API (`src/hooks/useAudio8D.ts`) que aplica paneo binaural dinámico y reverb convolucional.
- **Inventario Atómico de Elementos en Pantalla:**
  1. Barra de búsqueda musical con autocompletado de canciones, álbumes y artistas.
  2. Selector de modo: `Mi Biblioteca`, `Estaciones de Radio`, `Importar Playlist`, `Generador de Ánimo IA`.
  3. Cuadrícula de carátulas de álbum con efecto vinilo y espectrograma de barras de frecuencia activas.
  4. Mini-Player musical inferior persistente (`MusicMiniPlayerBar`): Título, artista, botón play/pause, seekbar, volumen y botón de alternar audio 8D.
- **Interacciones y Eventos:**
  - Clic en pista: Descarga/conecta el stream de audio y actualiza el estado global en `useMusicStore`.
  - Toggle de Audio 8D: Activa el nodo `PannerNode` en rotación circular automática de 360 grados.
- **Mapa de Navegación:**
  - Proviene de: Home, Búsqueda universal.
  - Dirige a: Reproducción en segundo plano mientras se navega por otros mundos.

---

### 1.11. Receptor Smart TV / Salón (TvReceiverPairingScreen)
- **Identificador:** `tv-receiver` / `tv-pair`
- **Ruta URL:** `/tv-receiver`, `/tv`, `/tv-pair`
- **Archivos fuente:**  
  - `src/components/TvReceiverPairingScreen.tsx:L1-L410`
  - `src/components/tv/TvPairingModalsAndGuide.tsx:L1-L320`
  - `src/components/SmartTvQuickModal.tsx:L1-L471`
  - `public/tv-receiver.html:L1-L380`
- **Use Cases y Reglas de Negocio:**
  - Interfaz dedicada para televisores inteligentes (LG webOS, Samsung Tizen, Android TV, Fire TV, Chromecast con Google TV).
  - Al abrirse en la TV, genera un código de emparejamiento numérico único de 4 dígitos (ej. `4829`) y un código QR en pantalla.
  - Cualquier usuario desde su teléfono móvil puede introducir el código de 4 dígitos para transferir instantáneamente lo que está viendo (película, partido o canal TDT) a la pantalla del salón (`Cast to TV`).
- **Inventario Atómico de Elementos en Pantalla:**
  1. Código numérico gigante de 4 dígitos en tipografía monoespaciada con fondo oscuro de alto contraste.
  2. Código QR SVG de alta resolución con URL directa de emparejamiento.
  3. Instrucciones paso a paso en texto multilingüe claro.
  4. Indicador de estado de conexión WebSocket (`Esperando dispositivo...` vs `Dispositivo conectado`).
  5. URLs de listas M3U y EPG XML descargables para aplicaciones IPTV nativas de Smart TV (TiviMate, IPTV Smarters, etc.).
- **Interacciones y Eventos:**
  - Recepción de mensaje WebSocket `tv_cast_payload`: Transiciona automáticamente de la pantalla de espera al reproductor a pantalla completa del contenido enviado.
- **Mapa de Navegación:**
  - Proviene de: Inicio en TV browser, aplicación empaquetada Tizen/webOS o botón "Ver en TV" desde el móvil.
  - Dirige a: Reproducción en la TV o pantalla de reposo con reloj ambiental.

---

### 1.12. Búsqueda Universal y Asistente de Voz Gemini
- **Identificador:** `search` / `voice`
- **Ruta URL:** `/search`, activable globalmente mediante atajo `Cmd+K` / `Ctrl+K`
- **Archivos fuente:**  
  - `src/components/CommandSearchModal.tsx:L1-L480`
  - `src/components/VoiceAssistantModal.tsx:L1-L390`
  - `src/components/voice/VoiceChatPanel.tsx:L1-L310`
  - `src/components/voice/VoiceCandidateCards.tsx:L1-L240`
  - `src/components/voice/useVoiceAssistantEngine.ts:L1-L310`
- **Use Cases y Reglas de Negocio:**
  - Búsqueda federada instantánea en memoria y en servidor sobre todo el contenido: películas, series, canales TDT por dial/nombre, partidos de fútbol y juegos.
  - Asistente de Voz con IA: Permite ordenar en lenguaje natural mediante voz (ej. *"Pon el partido del Madrid"*, *"Busca películas de suspense de los 90"*, *"Pon Antena 3"*). La voz se transcribe con `/api/ai/transcribe`, se procesa con Gemini en `/api/ai/voice-assistant` y ejecuta la acción automáticamente en la interfaz.
- **Inventario Atómico de Elementos:**
  1. Campo de texto con lupa y atajo de teclado visible.
  2. Botón de micrófono con anillo pulsante de escucha de voz.
  3. Lista de búsquedas recientes guardadas en localStorage (`riffantv_home_recent_searches_v1`).
  4. Resultados clasificados por secciones: `Canales TV`, `Partidos de Fútbol`, `Películas y Series`, `Juegos`.
- **Interacciones y Eventos:**
  - `Escape`: Cierra el modal de búsqueda.
  - `Enter` sobre resultado: Abre o reproduce el contenido de inmediato.
- **Mapa de Navegación:**
  - Superpuesto a cualquier pantalla de la aplicación.

---

### 1.13. Perfil de Usuario, Historial y Favoritos
- **Identificador:** `profile`
- **Ruta URL:** `/profile`, modal global
- **Archivos fuente:**  
  - `src/components/UserProfileHubModal.tsx:L1-L490`
  - `src/components/profile/ProfileHistoryTab.tsx:L1-L280`
  - `src/components/profile/ProfileSavedTab.tsx:L1-L290`
  - `src/components/profile/ProfileAccountSettingsCard.tsx:L1-L210`
- **Use Cases y Reglas de Negocio:**
  - Personalización del avatar del usuario (generador de nombres aleatorios catalanes divertidos, selector de color de acento y subida de avatar).
  - Gestión completa del Historial de Visualización con porcentaje de progreso y borrado granular.
  - Gestión de la Lista de Favoritos (Mi Lista) con filtros por tipo de contenido.
- **Inventario Atómico de Elementos:**
  1. Selector de pestañas: `Historial`, `Mi Lista`, `Ajustes de Cuenta`, `Amigos Guardados`.
  2. Botón de exportación e importación de datos en formato JSON / ZIP compatible con GDPR (`src/utils/gdprExport.ts`).
  3. Botón de limpiar todo el historial con confirmación de seguridad.
- **Mapa de Navegación:**
  - Modal accesible desde la cabecera en cualquier pantalla.

---

### 1.14. Modales de Ajustes, Puerta de Enlace VPN y Exportadores Smart TV
- **Archivos fuente:**  
  - `src/components/SettingsBottomSheet.tsx:L1-L380`
  - `src/components/settings/SpainVpnGatewayModal.tsx:L1-L290`
  - `src/components/settings/ForceOfflineSettingsControl.tsx:L1-L150`
  - `src/components/PWAInstallPrompt.tsx:L1-L180`
  - `src/components/webos/LgWebOsExportModal.tsx:L1-L260`
  - `src/components/samsung/SamsungTizenExportModal.tsx:L1-L260`
  - `src/components/RoomPinPromptModal.tsx:L1-L160`
  - `src/components/SurpriseMeModal.tsx:L1-L658`
- **Use Cases y Reglas de Negocio:**
  - `SpainVpnGatewayModal`: Configuración y estado de la pasarela VPN española integrada para desbloquear canales TDT con bloqueo geográfico cuando se viaja al extranjero (`/api/vpn/spain-gateway/status`).
  - `LgWebOsExportModal` & `SamsungTizenExportModal`: Generación y descarga directa en el navegador de los paquetes de instalación empaquetados `.ipk` para televisores LG y `.wgt` para televisores Samsung Tizen sin necesidad de entorno de desarrollo externo (`src/utils/webosIpkBuilder.ts`, `src/utils/tizenWgtBuilder.ts`).
  - `SurpriseMeModal`: Ruleta de la suerte que selecciona aleatoriamente una película, serie o canal según el tiempo disponible del usuario.

---

### 1.15. Portales y Proveedores Alternativos (ServersPortalHub)
- **Identificador:** `server` / `servidores`
- **Ruta URL:** `/servidor`, `/servidores`, `/servidor/:providerId`
- **Archivos fuente:**  
  - `src/components/providers/ServersPortalHub.tsx:L1-L380`
  - `src/components/providers/ServerPortalAppView.tsx:L1-L420`
  - `src/components/providers/ProvidersCatalogSection.tsx:L1-L290`
  - `src/components/providers/ProviderSeriesModal.tsx:L1-L210`
  - `src/components/rbtv/RbtvWorldView.tsx:L1-L340`
- **Use Cases y Reglas de Negocio:**
  - Acceso directo y exploración profunda a los 6 servidores IPTV Xtream verificados y activos (`shark-pro`, `vod-4k`, `24tv`, `octopus-tv`, `ultra-vip`, `sult-vo`).
  - Permite navegar por categorías de canales en vivo, catálogo de películas VOD organizadas por fecha de adición y series completas con temporadas.
- **Inventario Atómico de Elementos:**
  1. Selector de proveedor con indicador de estado (ping en ms y número de cuentas en rotación).
  2. Pestañas internas: `Visión General`, `En Vivo`, `Películas`, `Series`, `Deportes China / Asia`.
  3. Buscador con filtro reactivo sobre el árbol de categorías del servidor.
- **Mapa de Navegación:**
  - Proviene de: Home Bento Grid, selector de servidores del reproductor.
  - Dirige a: Reproducción con las credenciales activas del proveedor seleccionado.


---

# 2. SISTEMA DE DISEÑO, ESTÉTICA Y EXPERIENCIA VISUAL

El sistema de diseño de RiffanTV (`RTV Design System`) está construido sobre una constitución estética **Obsidian Alabaster** de contraste arquitectónico ultra-alto, expresamente diseñada para evitar la fatiga visual en salas oscuras y replicar la fluidez nativa a 60 FPS de las mejores interfaces de Smart TV (Apple TV, Netflix OTT y Twitch).

### 2.1. Tokens de Color y Variables Semánticas
Definidos formalmente en `src/index.css:L8-L130` mediante Tailwind CSS v4 `@theme` y variables de capa base `:root`:

| Token Semántico | Variable CSS | Valor HEX / RGBA | Uso en Interfaz |
| :--- | :--- | :--- | :--- |
| **Canvas Base** | `--color-bg-canvas` / `--nc-bg-canvas` | `#050507` (RGB: 5, 5, 7) | Fondo principal de pantalla completa (Dark Obsidian). |
| **Superficie Elevada** | `--color-bg-elevated` / `--nc-bg-elevated` | `#0B0C11` (RGB: 11, 12, 17) | Tarjetas Bento, barras de navegación, modales y rieles. |
| **Superficie Secundaria** | `--color-bg-surface` / `--nc-bg-surface` | `#12141C` (RGB: 18, 20, 28) | Paneles laterales, docks de capítulos y menús desplegables. |
| **Superficie Sutil** | `--color-bg-subtle` / `--nc-bg-subtle` | `#1A1D28` (RGB: 26, 29, 40) | Chips de filtrado inactivos, inputs y fondos de dial. |
| **Texto Primario** | `--color-text-primary` / `--nc-text-primary` | `#F4F5F8` (RGB: 244, 245, 248) | Títulos, nombres de canales, diales y texto de alto contraste. |
| **Texto Secundario** | `--color-text-secondary` / `--nc-text-secondary`| `#A9AEBE` (RGB: 169, 174, 190) | Sinopsis, metadatos, temporadas y horarios. |
| **Texto Apagado** | `--color-text-muted` | `#72788C` (RGB: 114, 120, 140) | Diales secundarios, placeholders y marcas de agua. |
| **Acento Primario (Alabaster)** | `--color-accent` / `--nc-accent` | `#F4F5F8` (RGB: 244, 245, 248) | Botones de acción principal (.rtv-cta-primary), texto oscuro #050507. |
| **Acento Hover** | `--color-accent-hover` / `--nc-accent-hover` | `#FFFFFF` (RGB: 255, 255, 255) | Estado hover de botones primarios con brillo especular. |
| **Indicador En Vivo** | `--color-live` | `#FF3B30` / `#EF4444` | Insignias LIVE, puntos parpadeantes y barra de tiempo. |
| **Indicador Conectado** | `--color-connected` | `#10B981` (RGB: 16, 185, 129) | Señales verificadas, estado de red y confirmaciones. |
| **Borde Sutil** | `--color-border-subtle` / `--nc-border` | `rgba(255, 255, 255, 0.08)` | Separadores de filas, contornos de tarjetas inactivas. |
| **Borde Pronunciado** | `--color-border-strong` | `rgba(255, 255, 255, 0.16)` | Contornos de paneles flotantes y modales. |
| **Glow Ambiental de Póster** | `--ambient-poster-glow` | `rgba(255, 255, 255, 0.12)` | Halo de iluminación tras las tarjetas en foco. |

#### Temas Alternativos Soportados en Tiempo de Ejecución:
- `oled`: Negro absoluto (`#000000`) para paneles OLED con consumo cero en píxeles negros.
- `soft-dark`: Fondo atenuado azul noche (`#10121A`) con superficies en `#171A25`.
- `dark`: Modo oscuro intermedio (`#07080C`).
- `light`: Modo diurno de alto contraste (`#F6F5F1` con texto `#101218`).
- `high-contrast`: Modo de accesibilidad con bordes puros `#FFFFFF` y fondo `#000000`.

---

### 2.2. Tipografía y Jerarquía Textual
- **Familia Sans Principal:** `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` (`src/index.css:L51`). Proporciona legibilidad extrema en pantallas pequeñas y a 3 metros de distancia en TV.
- **Familia Display para Títulos:** `'Outfit', 'Plus Jakarta Sans', sans-serif` (`src/index.css:L52`). Empleada en encabezados de mundos, números de dial y títulos de películas.
- **Familia Monoespaciada:** Diales de canales, códigos de sala de 4 dígitos, tiempos de partido y latencias de red usan dígitos tabulares (`tabular-nums font-mono`).
- **Escala de Tamaños y Pesos:**
  - `Hero Display`: 32px a 44px (`text-3xl` a `text-5xl`), peso `font-black` (900), `tracking-tight`.
  - `Sección H1`: 20px a 24px (`text-xl` a `text-2xl`), peso `font-extrabold` (800).
  - `Subtítulo / Card Header`: 14px a 16px (`text-sm` a `text-base`), peso `font-bold` (700).
  - `Cuerpo de Texto`: 12px a 14px (`text-xs` a `text-sm`), peso `font-normal` (400) o `font-medium` (500), `leading-relaxed`.
  - `Micro-Badges y Metadatos`: 9px a 11px (`text-[9px]` a `text-[11px]`), peso `font-extrabold` (800), `uppercase tracking-wider`.
- **Truncado de Texto:** Implementado mediante `truncate` (1 línea con elipsis) o `line-clamp-2` en sinopsis y descripciones de eventos EPG.

---

### 2.3. Layout, Geometría, Efectos y Animaciones GPU
- **Radio de Borde (`border-radius`):**
  - Botones y chips: `12px` (`rounded-xl`).
  - Tarjetas de contenido y carátulas: `16px` a `20px` (`rounded-2xl`).
  - Hojas modales e interfaces flotantes: `24px` (`rounded-3xl` / `--radius-sheet`).
  - Indicadores de estado y píldoras mínimas: `9999px` (`rounded-full`).
- **Sombras y Elevación:**
  - Nivel 1 (Cards): `0 4px 14px rgba(0, 0, 0, 0.5)`
  - Nivel 2 (Docks y Overlays): `0 14px 36px rgba(0, 0, 0, 0.68)`
  - Nivel 3 (Modales de centro de pantalla): `0 24px 64px rgba(0, 0, 0, 0.88)`
- **Arquitectura de Dos Capas de Hardware (OSD vs Vídeo):**
  - Definida en `src/index.css:L220-L245`: Cuando se reproduce un vídeo (`body.rtv-video-playing`), se suprimen automáticamente las reglas de desenfoque costoso (`backdrop-filter: blur()`) y sombras complejas en tiempo real sobre los controles. Esto permite que el chip decodificador maneje el flujo 4K sin competencia de la CPU/GPU.
- **Navegación Espacial de 10 Pies para Smart TV (10-Foot UI):**
  - Todo elemento interactivo dispone del atributo `data-tv-focusable="true"`.
  - Al entrar en foco: `[data-tv-focusable="true"]:focus-visible` aplica `transform: translate3d(0, 0, 0) scale(1.08); outline: 2px solid #FFFFFF; z-index: 30;` con transición acelerada por hardware de 180 ms (`cubic-bezier(0.16, 1, 0.3, 1)`).
  - Disparo de sonido háptico WebAudio: `playTvFocusTick()` emite un click percusivo sutil de 24ms a 1400Hz para confirmación sonora de navegación en TV.
- **Virtualización de Listas (`VirtualizedRail` y `VirtualizedPosterGrid`):**
  - Desplazamiento horizontal mediante `transform: translate3d(x, 0, 0)`.
  - No renderiza más de 8-10 nodos DOM simultáneos (elementos visibles + 3 de margen lateral), reduciendo el consumo de RAM en un 85%.

---

### 2.4. Adaptabilidad Multi-Dispositivo y Breakpoints
- **Móvil (`<640px`):** Barra de navegación inferior táctil fija (`BottomBarNavigation`), tarjetas en cuadrícula de 2 columnas, mini-player arrastrable (`useMiniPlayerDrag.ts`), gestos de deslizamiento para cerrar hojas (`swipe to dismiss`).
- **Tablet / Portátil (`640px` a `1024px`):** Cuadrícula de 3 a 4 columnas, barra lateral retráctil, dock de capítulos lateral derecho.
- **Desktop (`>1024px`):** Rejilla de 5 a 7 columnas, previsualización al pasar el ratón (`hover dwell preview`), atajos de teclado globales completos.
- **Smart TV (Tizen / webOS / Android TV):** Ocultación total de cursor de ratón tras 2 segundos, foco espacial bidimensional estricto, márgenes de seguridad para sobre-escaneo (`overscan safety margins` del 5%), botones con área táctil/foco mínima de 48x48 píxeles.

---

# 3. CATÁLOGO EXHAUSTIVO DE CONTENIDO Y FUNCIONALIDADES EXTRA

### 3.1. Televisión Lineal y Canales en Directo (379 canales rastreados en salud)
El catálogo de TV se estructura en las siguientes fuentes y paquetes definidos en `server/data/`:
1. **Canales Generales de España (TDT):** La 1 UHD/HD, La 2, Antena 3 UHD/HD, Cuatro, Telecinco, laSexta, Canal 24 Horas, Teledeporte (TDP).
2. **Canales Autonómicos de Primera Línea:** TV3 Catalunya, 324 Notícies, SX3 / Canal 33, Esport3, Telemadrid, LaOtra, Canal Sur, Canal Sur 2, ETB1 (Euskera), ETB2 (Castellano), TVG Galicia, TVG2, À Punt Comunitat Valenciana, CMM Castilla-La Mancha Media, Aragón TV, Canal Extremadura, TPA Asturias, IB3 Illes Balears, 7TV Región de Murcia, Televisión Canaria.
3. **Temáticos, Cine y Series DTT:** Neox, Nova, Mega, Atreseries (A3S), Factoría de Ficción (FDF), Divinity, Energy, Be Mad 24h, DMAX, DKISS, Paramount Network, TRECE, Ten, BOM Cine, Real Madrid TV HD, Gol Play.
4. **Deportes de Pago y Premium:** DAZN LaLiga 1-4, DAZN 1-4 España, Movistar Plus+, Movistar LaLiga, Movistar Liga de Campeones 1-12, beIN SPORTS árabe 1-16, beIN SPORTS inglés y francés, ESPN 1-7 Latinoamérica, Eurosport 1 y 2, TNT Sports UK 1-4, Sky Sports Main Event, Sky Sports Premier League, Sky Sports Football, Sky Sports F1.
5. **Canales Internacionales y Noticias:** BBC News, CNN International, Euronews en español, Al Jazeera English/Arabic, France 24, Deutsche Welle (DW), RTVE Noticias, CCTV-1, CCTV-5 Deportes, CCTV-5+ Premium, CGTN Español.

---

### 3.2. Catálogo VOD de Cine, Series y Anime
- **Películas:** Agregación de estrenos de cartelera, clásicos y colecciones temáticas con integración directa a metadatos oficiales de TMDB (The Movie Database). Carátulas en alta resolución, sinopsis traducida, reparto de actores, director, duración exacta y puntuación media de la crítica.
- **Series:** Temporadas completas organizadas jerárquicamente por temporada y número de episodio con enlace a múltiples espejos de vídeo (VidHide, Movidy, Bingetrix, Vest, Gnula).
- **Anime:** Secciones dedicadas con reproducción en versión original subtitulada (VOSE) o doblaje en castellano con decodificación de enlaces VidHide y servidores externos.

---

### 3.3. Centro Deportivo y Agenda de Fútbol en Vivo
- **Competiciones Rastreadas en Tiempo Real:** LaLiga EA Sports, LaLiga Hypermotion, Copa del Rey, Supercopa de España, UEFA Champions League, UEFA Europa League, UEFA Conference League, Premier League inglesa, Serie A italiana, Bundesliga alemana, Ligue 1 francesa, Copa Libertadores y partidos de selecciones UEFA/FIFA.
- **Integración FotMob + ESPN:** Datos en tiempo real de minutos, marcador, goles, tarjetas amarillas/rojas, sustituciones, estadísticas de posesión, tiros a puerta, córners y alineaciones tácticas oficiales confirmadas antes del saque inicial.
- **Inteligencia Táctica de Partido (Gemini + Google Search Grounding):** Resumen previo y análisis post-partido generado por IA con fuentes citadas en directo mediante `/api/ai/match-insights`.

---

### 3.4. Catálogo de Juegos (30 Títulos 2D y 3D)
Listado exhaustivo de todos los juegos con su tecnología subyacente y archivo de implementación:
1. `billar` / `pool`: Billar 8-Ball 2D con física de colisiones elásticas (`src/shared/pool8Ball/physics.ts`, `Pool8BallStage.tsx`).
2. `pinturillo`: Juego social de dibujo y adivinanza en tiempo real (`src/shared/pinturillo/engine.ts`, `PinturilloStage.tsx`).
3. `poker`: Texas Hold'em Poker con soporte para hasta 8 jugadores (`src/shared/texasHoldem.ts`, `PokerHoldemStage.tsx`).
4. `blackjack`: Blackjack 21 de casino con crupier automático (`src/shared/blackjack.ts`, `BlackjackStage.tsx`).
5. `chapas`: Fútbol Chapas por turnos con física de tiro y rebotes (`src/shared/chapasPhysicsAndAi.ts`, `FutbolChapasStage.tsx`).
6. `headsoccer`: Fútbol de cabezudos 1v1 arcade (`src/shared/headSoccer.ts`, `HeadSoccerStage.tsx`).
7. `penalty`: Tanda de penaltis 3D con elección de selecciones (`src/shared/penaltyCountries.ts`, `PenaltyShootoutStage.tsx`).
8. `racing3d`: Carreras 3D Nitro GP con aceleración por Three.js (`src/components/games/racing/Racing3DStage.tsx`).
9. `gyrohockey`: Air Hockey con control giroscópico (`src/components/games/GyroArcadeStage.tsx`).
10. `gyrospace`: Shoot 'em up espacial con control de inclinación (`src/components/games/GyroArcadeStage.tsx`).
11. `gyrobowling`: Bolos 3D por movimiento giroscópico (`src/components/games/GyroArcadeStage.tsx`).
12. `gyrotennis`: Tenis 2P con raqueta móvil (`src/components/games/GyroArcadeStage.tsx`).
13. `gyrolab`: Laberinto 3D con física de bola (`src/components/games/GyroArcadeStage.tsx`).
14. `pingpong`: Tenis de mesa multijugador (`src/components/games/GyroArcadeStage.tsx`).
15. `soccerpong`: Pong adaptado a campo de fútbol (`src/components/games/GyroArcadeStage.tsx`).
16. `bomberman`: Bomberman clásico con bombas y obstáculos destructibles (`src/components/games/RetroArcadeCanvasModal.tsx`).
17. `pacman`: Pac-Man Arcade HD con IA de 4 fantasmas (`src/components/games/RetroArcadeCanvasModal.tsx`).
18. `tetris`: Tetris Sprint TV con rotación y borrado de líneas (`src/components/games/RetroArcadeCanvasModal.tsx`).
19. `hextris`: Hextris hexagonal de reflejos rápidos (`src/components/games/RetroArcadeCanvasModal.tsx`).
20. `game2048`: 2048 numérico optimizado para mando D-Pad (`src/components/games/RetroArcadeCanvasModal.tsx`).
21. `flappy`: Clumsy Bird TV (`src/components/games/RetroArcadeCanvasModal.tsx`).
22. `hexgl`: Simulador de naves futuristas 3D WebGL (`src/components/games/RetroArcadeCanvasModal.tsx`).
23. `arkanoid`: BrickIt Arkanoid con paleta y ladrillos (`src/components/games/RetroArcadeCanvasModal.tsx`).
24. `invaders`: Space Invaders clásico (`src/components/games/RetroArcadeCanvasModal.tsx`).
25. `tvtrivia`: Quiz Show interactivo de preguntas y respuestas (`src/components/games/arcade/TvTriviaStage.tsx`).
26. `parchis`: Parchís de 4 jugadores con fichas y barreras (`src/shared/partyGames/parchisEngine.ts`, `ParchisStage.tsx`).
27. `uno`: Juego de cartas UNO con reglas oficiales (`src/shared/partyGames/unoEngine.ts`, `UnoStage.tsx`).
28. `chess`: Ajedrez completo con validación FIDE (`src/shared/boardGames/chessAndMoveEngine.ts`, `BoardGamesHub.tsx`).
29. `checkers`: Damas tradicionales (`src/shared/boardGames/checkersAndConnect4.ts`, `BoardGamesHub.tsx`).
30. `connect4`: Conecta 4 en línea vertical (`src/shared/boardGames/checkersAndConnect4.ts`, `BoardGamesHub.tsx`).

---

### 3.5. Funcionalidades Secundarias Avanzadas
- **Riffan Music Studio:** Motor de música con descarga offline en IndexedDB, ecualizador gráfico y generador de estados de ánimo impulsado por IA.
- **Emparejamiento Inalámbrico con Smart TV (`tv-receiver`):** Conexión en 3 segundos mediante código de 4 dígitos o código QR.
- **Generador Autónomo de Paquetes Smart TV (`.ipk` y `.wgt`):** Ensambla en memoria del navegador los archivos binarios listos para instalar por USB o Developer Mode en televisores LG webOS y Samsung Tizen.
- **Pasarela VPN Española para Extranjero (`SpainVpnGatewayModal`):** Desbloqueo transparente de emisiones geobloqueadas de RTVE, Atresmedia y 3Cat mediante servidor proxy con dirección IP de España.
- **Modo Forzar Fuera de Línea (`ForceOfflineSettingsControl`):** Simulación y trabajo offline completo con Service Worker (`sw.js`).


---

# 4. SERVIDORES, PROVEEDORES, APIS Y FUENTES DE DATOS

RiffanTV implementa una topología de arquitectura de red con redundancia activa, balanceo de carga automático y tolerancia a fallos. Cada petición multimedia se canaliza a través de proxies CORS dedicados que reescriben las cabeceras upstream y gestionan la rotación de credenciales.

### 4.1. Servidores IPTV Xtream Activos y Verificados
Configurados en `src/config/defaultProviders.ts:L21-L81` y validados mediante sondas automáticas periódicas en `server/services/channelHealthProbe.ts`:

| ID de Proveedor | Nombre Comercial | Dirección Base (Base URL) | Cuentas Activas | Color de Acento | Propósito y Contenido |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `shark-pro` | **Shark Pro** | `http://1.sharkpro.ink:80` | 4 cuentas en rotación (`17518770`, `2C6B3523`, `8996754342`, `7561512170`) | `#F43F5E` | Canales lineales en directo España, Francia, UK y eventos PPV deportivos. |
| `vod-4k` | **VOD 4K** | `http://vod4k.cc:80` | 3 cuentas en rotación (`3143047387607546`, `4413658251491390`, `3178886199166690`) | `#38BDF8` | Catálogo VOD de cine 4K, series en emisión y documentales en alta tasa de bits. |
| `24tv` | **24TV** | `http://a1.24tv.tn:2052` | 1 cuenta activa (`2456431909037474`) | `#38BDF8` | Canales de noticias internacionales 24 horas y señales DTT secundarias. |
| `octopus-tv` | **Octopus TV** | `http://octopustv.xyz:80` | 1 cuenta activa (`C974BC33`) | `#EC4899` | Retransmisiones de fútbol europeo y canales de deportes de motor (F1/MotoGP). |
| `ultra-vip` | **Ultra VIP** | `http://ultra-vip.net:8080` | 1 cuenta activa (`GzheRdD6J`) | `#E5E7EB` | Backup de alta disponibilidad para paquetes DAZN y Movistar Liga de Campeones. |
| `sult-vo` | **Sult-Vo** | `http://sult-vo.xyz:80` | 1 cuenta activa (`2225190801115579`) | `#14B8A6` | Cine clásico, cine de autor en versión original y pistas de audio alternativas. |

---

### 4.2. APIs Externas y Fuentes de Datos en Red
| Servicio / API | URL Base / Endpoint | Autenticación / Headers | Formato | Timeout | Propósito |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **The Movie Database (TMDB)** | `https://api.themoviedb.org/3` | `Authorization: Bearer <TMDB_API_KEY>` | JSON | 4000 ms | Metadatos de películas/series, carátulas HD, sinopsis oficiales, reparto y notas. |
| **FotMob Match Engine** | `https://www.fotmob.com/api` | User-Agent dinámico rotativo | JSON | 5000 ms | Marcadores de fútbol en directo minuto a minuto, eventos de gol, tarjetas y alineaciones. |
| **ESPN Scoreboard API** | `https://site.api.espn.com/apis/site/v2/sports/soccer` | Público sin auth | JSON | 4000 ms | Espejo de respaldo para resultados de partidos y eventos cuando FotMob satura. |
| **RTVE Live Stream** | `https://rtvelivestream.rtve.es` | Cabeceras de origen RTVE | HLS (.m3u8) | 6000 ms | Señales directas oficiales de La 1, La 2, Canal 24h y Teledeporte. |
| **3Cat (CCMA Catalunya)** | `https://3catdirectes.cat` | Referer CCMA | HLS (.m3u8) | 6000 ms | Señales oficiales de TV3, 324, Esport3 y SX3 en alta definición. |
| **Atresplayer API** | `https://api.atresplayer.com` | Token anónimo de sesión | JSON / HLS | 5000 ms | Manifiestos de Antena 3, laSexta, Neox, Nova, Mega y Atreseries. |
| **EITB Euskadi** | `https://eitb.eus` | Cabeceras EITB | HLS (.m3u8) | 6000 ms | Emisiones en directo de ETB1 y ETB2. |
| **Google Gemini AI SDK** | `@google/genai` (gRPC / HTTPS) | `GEMINI_API_KEY` en entorno servidor | JSON / Stream | 8000 ms | Transcripción de voz, asistente de búsqueda natural, insights de fútbol y listas musicales. |
| **Guía de TV EPG XMLTV** | `http://epg.riffan.internal` / Caché local | Interno | XML / JSON | 3000 ms | Parrilla de programación de 7 días con horarios y sinopsis de cada canal. |

---

### 4.3. Inventario Completo de Endpoints Internos de la Aplicación (186 Rutas Registradas)
Extraído de `server.ts` y de los enrutadores en `server/routes/`:

#### A. Núcleo de Salud, Diagnóstico y UI Manifest
1. `GET /`: Devuelve el punto de entrada HTML de la aplicación con inyección de metadatos SEO.
2. `GET /api/health`: Monitorización general del motor, tiempo de actividad (`uptimeSec`), estado de hilos de trabajo y conteo de canales UP/DOWN.
3. `GET /api/ui/home-manifest`: Devuelve el perfil Server-Driven UI con nivel de rendimiento (`full` vs `lite`), orden de secciones y tamaños de tarjeta recomendados según el dispositivo solicitante.
4. `POST /api/verify/preplay`: Pipeline de verificación pre-reproducción que valida la señal `#EXTM3U`, el idioma del track de audio y hace coincidir el contenido con la guía EPG en directo antes de emitir.
5. `GET /.well-known/assetlinks.json`: Declaración de enlaces digitales verificados para la instalación de la aplicación nativa Android PWA/APK.
6. `GET /api/app/latest`: Comprueba si existe una versión más reciente del cliente para sincronización en caliente (`src/utils/versionSync.ts`).

#### B. Extracción y Resolución de Streams Multimedia
7. `GET /api/extract/stream`: Extractor federado que resuelve URLs directas de vídeo HLS a partir de enlaces de Gnula, Movidy, VidHide, Vest o canales deportivos.
8. `POST /api/extract/stream`: Variante POST para peticiones con payloads cifrados o firmas complejas.
9. `GET /api/extract/details`: Obtiene temporadas y capítulos detallados para series de televisión.
10. `GET /api/extract/subtitles`: Agregador de subtítulos externos que descarga y convierte pistas WebVTT/SRT multilingües.
11. `GET /api/extract/movidy`: Raspador especializado del portal Movidy con descifrado de enlaces embebidos.
12. `GET /api/extract/gnula`: Extractor específico para servidores Gnula HD.
13. `GET /api/extract/vidhide`: Desempaquetador de streams protegidos por ofuscación JavaScript de VidHide.

#### C. Proxies de Streaming y Caché de Segmentos
14. `GET /api/hls-proxy`: Proxy maestro de listas de reproducción HLS que limpia cabeceras CORS, reescribe rutas relativas de segmentos y rota agentes de usuario.
15. `GET /api/ts-proxy`: Proxy de entrega de segmentos MPEG-TS con almacenamiento en caché en memoria LRU de 3 niveles para eliminar pausas por buffering.
16. `GET /api/dvb-live/:channelId`: Conexión directa a cabeceras DVB con transcodificación en tiempo real si el códec del stream no es compatible con el navegador.
17. `GET /api/embed-proxy`: Proxy de iframe que anula directivas `X-Frame-Options` y `Content-Security-Policy: frame-ancestors` para permitir la visualización dentro del reproductor.
18. `GET /api/vod-manifest/:id`: Generador dinámico de manifiestos HLS multi-bitrate para archivos de vídeo estáticos.

#### D. Listas de Canales IPTV y Guía EPG
19. `GET /api/iptv/playlist.m3u`: Generador de lista de reproducción M3U con diales, logotipos de canal y tags para reproductores externos.
20. `GET /api/iptv/playlist-cors.m3u`: Lista M3U con todas las URLs enrutadas a través del proxy CORS interno.
21. `GET /api/iptv/epg.xml`: Exportador de guía electrónica de programas en formato estándar XMLTV.
22. `GET /api/iptv/badge/:channelId`: Genera una insignia PNG dinámica con el logotipo del canal para compatibilidad con decodificadores antiguos.
23. `GET /api/iptv/channels`: Devuelve en formato JSON la totalidad de canales lineales con dial, calidad y estado de salud.

#### E. Deportes y Agenda en Directo
24. `GET /api/sports/matchboard`: Agenda del día con partidos de todas las ligas, horarios locales y canales vinculados.
25. `GET /api/sports/match/:id`: Detalle extendido de un partido con alineaciones, estadísticas en tiempo real y comentarios minuto a minuto.
26. `GET /api/sports/upcoming`: Calendario de encuentros programados para los siguientes 7 días.
27. `GET /api/sports/channels-247`: Lista de señales deportivas dedicadas 24 horas al día.
28. `GET /api/sports/champions`: Módulo de seguimiento específico para la UEFA Champions League.

#### F. Inteligencia Artificial y Asistente de Voz (Gemini API)
29. `POST /api/ai/voice-assistant`: Procesa instrucciones en lenguaje natural por texto o voz y devuelve la acción de navegación/reproducción.
30. `POST /api/ai/transcribe`: Transcribe notas de voz y comandos grabados en el micrófono a texto mediante modelos de audio.
31. `POST /api/ai/tts`: Síntesis de voz a partir de texto para respuestas sonoras del asistente.
32. `POST /api/ai/match-insights`: Genera análisis tácticos del partido con Google Search Grounding.
33. `POST /api/ai/semantic-search`: Búsqueda conceptual de títulos en el catálogo VOD.
34. `POST /api/ai/spoiler-free-qa`: Sistema de preguntas y respuestas sobre episodios de series que garantiza no revelar spoilers.
35. `POST /api/ai/request-movie`: Sistema de petición de nuevas películas que investiga disponibilidad en fuentes externas.
36. `GET /api/ai/request-movie/:jobId`: Consulta el estado del procesamiento de la petición de película.
37. `POST /api/ai/tactical-vision`: Análisis de visión artificial sobre el terreno de juego para detectar uniformes y posiciones.

#### G. Estudio Musical y Servicios de Audio
38. `GET /api/music/search`: Búsqueda de pistas musicales y podcasts.
39. `GET /api/music/stream/:trackId`: Flujo de audio de alta fidelidad.
40. `POST /api/ai/mood-playlist`: Generación de lista de reproducción basada en el estado de ánimo solicitado.
41. `GET /api/music/oauth/spotify`: Redirección del flujo de vinculación con cuenta de Spotify.
42. `GET /api/music/oauth/spotify/callback`: Retorno y canje de tokens de autorización de Spotify.
43. `GET /api/music/oauth/ytm`: Vinculación con YouTube Music.
44. `POST /api/music/import/playlist`: Importa y empareja canciones de una lista externa con fuentes gratuitas.
45. `GET /api/music/download/:trackId`: Descarga el archivo de audio para almacenamiento local en IndexedDB.

#### H. Administración, Seguridad y Telemetría
46. `GET /api/admin/overview`: Panel de control para administradores con estado del cluster, memoria RAM y ancho de banda.
47. `GET /api/admin/stream`: Flujo SSE (Server-Sent Events) con métricas en tiempo real.
48. `POST /api/admin/auth/passcode`: Validación del código de acceso de administrador.
49. `POST /api/admin/auth/firebase`: Verificación de tokens de administrador emitidos por Firebase Auth.
50. `POST /api/admin/actions/probe-channels`: Dispara una batida inmediata de comprobación de salud en los 379 canales.
51. `POST /api/admin/actions/clear-caches`: Vaciado forzado de la memoria caché de segmentos y manifiestos.
52. `POST /api/admin/actions/cleanup-dvb`: Limpieza de sesiones huérfanas de transcodificación FFmpeg.
53. `POST /api/admin/actions/refresh-catalog`: Sincronización completa contra TMDB y proveedores externos.

#### I. Pasarela VPN y Empaquetado Smart TV
54. `GET /api/vpn/spain-gateway/status`: Estado del túnel VPN de reenvío de tráfico español.
55. `POST /api/vpn/spain-gateway/test`: Test de latencia y comprobación de IP pública geolocalizada en España.
56. `POST /api/webos/build-ipk`: Genera el archivo binario de instalación `.ipk` para LG webOS.
57. `POST /api/tizen/build-wgt`: Genera el archivo binario de instalación `.wgt` para Samsung Smart TV Tizen.

---

# 5. INTERNACIONALIZACIÓN (i18n) Y LOCALIZACIÓN

### 5.1. Idiomas Soportados y Diccionarios
RiffanTV cuenta con un sistema de traducción tipado estricto en tiempo de compilación (`src/utils/i18n.ts:L1-L524`) sin recurrir a bibliotecas pesadas de terceros.

| Código ISO | Nombre Nativo | Archivo Fuente Principal | Cobertura | Método de Selección |
| :---: | :--- | :--- | :---: | :--- |
| `es` | **Español (Castellano)** | `src/utils/i18n.ts:L115-L260` | 100% (Idioma Base) | Idioma por defecto en la plataforma. |
| `ca` | **Català** | `src/utils/i18n.ts:L262-L400` | 100% (Traducción Completa) | Detección automática en navegadores configurados en `ca-ES`. |
| `en` | **English** | `src/utils/i18n.ts:L402-L524` | 100% (Traducción Completa) | Detección automática en navegadores internacionales. |
| `zh` | **中文 (Simplificado)** | `src/utils/zhTranslations.ts` (Partes 1-4) | 98% (Diccionario Dinámico) | Detección en navegadores `zh-CN`, `zh-TW`, `zh-HK`. |
| `rif` | **Tarifit (ⵜⴰⵔⵉⴼⵉⵜ)** | `src/utils/rifTranslations.ts` (Partes 1-4) | 96% (Diccionario Dinámico) | Selector manual en menú de idiomas. |

---

### 5.2. Mecanismo de Selección, Persistencia y Fallback
- **Función de Selección:** `pickLang(lang: AppLanguage, copy: LocalizedTextMap): string` (`src/utils/i18n.ts:L17-L33`).
- **Lógica de Fallback Sin Pérdida:**
  1. Si el idioma activo es `ca` o `en`, devuelve directamente la clave del mapa.
  2. Si el idioma activo es `rif` (Tarifit), consulta primero si existe traducción explícita; de lo contrario, realiza un lookup semántico en `lookupRifTranslation(copy.en, copy.es)` y como último recurso recurre a inglés o español.
  3. Si el idioma activo es `zh` (Chino), consulta `lookupZhTranslation(copy.en, copy.es)` con correspondencia automática de caracteres hanzi.
  4. Si no coincide ninguna condición, devuelve siempre la versión en castellano (`copy.es`).
- **Persistencia:** La preferencia de idioma del usuario se guarda de forma duradera en el navegador bajo la clave `localStorage.getItem("naim_lang")` (`src/components/AppErrorBoundary.tsx:L35`).

---

### 5.3. Auditoría Forense de Textos Hardcodeados (Sin Traducir)
Se identificaron las siguientes cadenas de texto que escapan puntualmente al sistema i18n y requieren migración a claves en `UI_STRINGS`:
1. `src/components/SmartTvQuickModal.tsx:L372`: `"Lista M3U"` (hardcodeado en castellano, falta clave `ca` y `en`).
2. `src/components/SmartTvQuickModal.tsx:L397`: `"Guía EPG (XML)"` (hardcodeado en castellano).
3. `src/components/player/useCinemaPlatformApis.ts:L124`: `"Audio amplificado al máximo"` (toast informativo sin traducción).
4. `server/routes/streamExtractHelpers/directCasesHandler.ts:L88`: Mensajes de error en respuestas JSON devueltos en inglés/español mixto (ej. `"Signal temporarily unavailable"`).


---

# 6. INGENIERÍA INVERSA DEL MOTOR DE BÚSQUEDA, SELECCIÓN Y REPRODUCCIÓN

### 6.1. Fuentes y Orden de Búsqueda (Waterfall en Cascada y Carrera en Paralelo)
El pipeline de localización de contenidos opera en un modelo híbrido en dos fases:
1. **Fase 1 (Filtro en Memoria de Alta Velocidad, <10ms):**
   - El cliente consulta el índice local cargado al inicio (`SPANISH_TDT_CHANNELS`, `CATALA_LIVE_CHANNELS`, partidos cacheados del día y biblioteca reciente).
   - Se ejecuta en un Web Worker dedicado (`src/workers/catalogWorker.ts`) para no bloquear el hilo principal de renderizado de la UI.
2. **Fase 2 (Búsqueda Federada en Servidor y APIs Externas, 50ms - 400ms):**
   - Si no hay coincidencias exactas o el usuario busca en el catálogo general, se dispara en paralelo (`Promise.allSettled`):
     - Consulta a base de datos de canales y metadatos (`server/services/catalogDiscoveryService.ts`).
     - Consulta a API de The Movie Database (`server/services/tmdbService.ts`) mediante token de servicio.
     - Consulta a agendas deportivas en vivo (`server/services/footballLiveService.ts`).
     - Consulta al agregador de pistas de servidores Xtream (`server/services/providers/xtreamSignalSelector.ts`).

---

### 6.2. Algoritmo de Normalización y Matching Textual
Extraído directamente de `server/services/prePlaybackVerifier.ts:L44-L66` y `src/utils/catalogSearchRank.ts`:

```typescript
// Función canónica de normalización de cadenas para comparaciones fonéticas y textuales
function normalizeSearchString(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')                                      // Descomposición canónica Unicode
    .replace(/[\u0300-\u036f]/g, '')                      // Eliminación de tildes y diacríticos
    .replace(/\b(hd|fhd|4k|uhd|1080p|720p|sd|hls|ts)\b/gi, '') // Supresión de etiquetas de resolución
    .replace(/\b(spain|espana|castellano|latino|vose)\b/gi, '') // Supresión de etiquetas de región/idioma
    .replace(/[^a-z0-9]+/g, ' ')                          // Conversión de caracteres especiales a espacios
    .trim();
}
```

#### Emparejamiento de Equipos de Fútbol (`footballTeamMatcher.ts`):
Para partidos de fútbol, se emplea una tabla de correspondencia difusa con más de 250 clubes y selecciones (ej. `"R. Madrid"`, `"Real Madrid CF"`, `"Madrid"` -> Canónico: `real-madrid`), calculando la distancia de Levenshtein modificada para aceptar diferencias de hasta 2 caracteres en transcripciones extranjeras (ej. `"Athletic Club"` vs `"Bilbao"`).

---

### 6.3. Algoritmo de Scoring y Ordenación de Señales
Cuando se solicita reproducir un contenido o canal, cada enlace disponible recibe una puntuación numérica calculada con la siguiente fórmula ponderada (`server/services/trackRankingService.ts:L45-L95`):

$$\text{Puntuación Final} = S_{\text{salud}} + S_{\text{idioma}} + S_{\text{resolución}} + S_{\text{estabilidad}} - S_{\text{latencia}}$$

Donde:
- **$S_{\text{salud}}$ (Estado Verificado):**  
  $+100$ puntos si la última sonda HTTP/HLS (`channelHealthProbe.ts`) arrojó código 200 y manifiesto válido `#EXTM3U`.  
  $-200$ puntos si la señal está marcada como `down` o tiempo de espera agotado.
- **$S_{\text{idioma}}$ (Afinidad Lingüística):**  
  $+60$ puntos si el track de audio detectado coincide exactamente con el idioma preferido del usuario (`preferLang`).  
  $+30$ puntos si el track es neutro / original (`VOSE` o `INT`).  
  $-40$ puntos si el idioma difiere totalmente sin subtítulos.
- **$S_{\text{resolución}}$ (Calidad Visual):**  
  `1080p / FHD`: $+40$ puntos.  
  `720p / HD`: $+25$ puntos.  
  `4K`: $+30$ puntos (prioridad moderada en dispositivos modestos para evitar cortes por bitrate).  
  `SD / 480p`: $+10$ puntos.
- **$S_{\text{estabilidad}}$ (Protocolo):**  
  `HLS (.m3u8)` directo: $+30$ puntos (buffer adaptativo).  
  `MPEG-TS` proxificado: $+20$ puntos.  
  `Embed / Iframe`: $+5$ puntos (último recurso).
- **$S_{\text{latencia}}$ (Penalización por Retardo):**  
  $-\frac{\text{Ping en ms}}{50}$ (ej. 200ms restan 4 puntos; 1500ms restan 30 puntos).

---

### 6.4. Pipeline de Verificación Pre-Reproducción (`/api/verify/preplay`)
Implementado en `server/services/prePlaybackVerifier.ts:L1-L579`:
Antes de iniciar la emisión, el servidor ejecuta una triple comprobación en tiempo real:
1. **Comprobación de Señal (`signalVerified`):** Envía una petición `HEAD`/`GET` rápida de 1.8 segundos al manifiesto del stream con validación del encabezado `#EXTM3U` y verificación de al menos 1 segmento `.ts` o `.m4s`.
2. **Inspección de Pistas de Audio HLS (`langVerified`):** Parsea las líneas `#EXT-X-MEDIA:TYPE=AUDIO` del manifiesto maestro y extrae los atributos `LANGUAGE` y `NAME`. Si el usuario solicitó `ES` y la señal sólo emite `AR`, busca automáticamente en la lista de espejos un track en castellano.
3. **Coincidencia con Guía EPG (`epgMatched`):** Cruza el canal solicitado contra la parrilla EPG actual. Si el programa en emisión coincide con lo que el usuario seleccionó (ej. *"Partido de Liga"* o *"Telediario"*), emite de inmediato; si detecta una discrepancia horaria, adjunta la sugerencia del canal alternativo en la respuesta JSON.

---

### 6.5. Motor de Reproducción HLS y Tolerancia a Fallos
Definido en `src/components/player/useHlsPlaybackEngine.ts:L80-L240`:

#### Parámetros Críticos de Configuración de HLS.js:
- `enableWorker: true` (Procesamiento de demuxing en Web Worker fuera del hilo de la interfaz).
- `maxBufferLength: 30` (Mantiene 30 segundos de buffer anticipado en VOD).
- `maxMaxBufferLength: 60` (Tope máximo de memoria de buffer de 60 segundos).
- `liveSyncDuration: 3.0` (Para streams en directo, mantiene una latencia ultrabaja de 3 segundos respecto al borde de emisión).
- `liveMaxLatencyDuration: 10.0` (Si la deriva supera los 10 segundos, ejecuta un salto suave al borde en vivo).
- `manifestLoadingTimeOut: 10000` (10 segundos de timeout para el manifiesto inicial).
- `fragLoadingTimeOut: 20000` (20 segundos de timeout para cada fragmento de vídeo).

#### Algoritmo de Recuperación Automática de Cortes:
1. **Error de Red (`Hls.ErrorTypes.NETWORK_ERROR`):**  
   - Intento 1 (0 ms): Llama a `hls.startLoad()`.  
   - Intento 2 (1500 ms): Reconexión al proxy de respaldo.  
   - Intento 3 (3000 ms): Si no responde, conmuta automáticamente al siguiente espejo (`selectedTrackIndex + 1`) de la lista de señales del canal sin interrumpir la experiencia de usuario.
2. **Error de Decodificación de Medios (`Hls.ErrorTypes.MEDIA_ERROR`):**  
   - Intento 1: Llama a `hls.recoverMediaError()`.  
   - Intento 2: Si vuelve a fallar, destruye la instancia actual, crea una nueva con transcodificación forzada mediante DVB Transcoder (`/api/dvb-live/`) y reanuda en la misma posición temporal.

---

# 7. ÍNDICE Y REGISTRO DE INSPECCIÓN UI / VIEWPORTS

Se ejecutó un recorrido de auditoría sistemático verificando todas las resoluciones reglamentarias y estados de interfaz. Las capturas históricas se conservan en el [commit de auditoría anterior](https://github.com/nrahmouni/Naimpelis/tree/44a52821e9fe3a6ac960e9bc9df271a95537d519/audit/screenshots); ya no se incluyen en el árbol activo:

| Archivo de Captura | Viewport | Ruta URL / Estado | Descripción del Contenido Auditado |
| :--- | :---: | :--- | :--- |
| `desktop-01-home.png` | `1920x1080` | `/` (Home) | Portada principal, Bento Grid, carruseles de Cine y TDT con estilo Obsidian. |
| `desktop-02-cine-catalog.png` | `1920x1080` | `/cine` | Cuadrícula de películas con filtros de género, año y notas TMDB. |
| `desktop-03-futbol-agenda.png` | `1920x1080` | `/futbol` | Marcador de partidos del día, señales por idioma y filtros de liga. |
| `desktop-04-tv-guide.png` | `1920x1080` | `/tv` | Parrilla de canales DTT con diales numéricos e indicador EPG en vivo. |
| `desktop-05-player-active.png` | `1920x1080` | `/watch` | Reproductor a pantalla completa con OSD activo, seekbar y controles. |
| `desktop-06-player-controls-hidden.png` | `1920x1080` | `/watch` (Clean) | Reproducción pura a 60 FPS con OSD oculto y supresión de filtros pesados. |
| `desktop-07-party-room.png` | `1920x1080` | `/sala/DEMO` | Sala Watch Party con chat en directo, strip de voz WebRTC y cola de vídeos. |
| `desktop-08-music-studio.png` | `1920x1080` | `/music` | Riffan Music con espectrograma, control de audio 8D y biblioteca personal. |
| `desktop-09-arcade-lobby.png` | `1920x1080` | `/juegos` | Lobby de los 30 juegos arcade con tarjetas interactivas 2D/3D. |
| `desktop-10-settings-modal.png` | `1920x1080` | Modal Ajustes | Panel de configuración con temas, caché, pasarela VPN y exportación de datos. |
| `tv-01-home-focus-rail.png` | `1280x720` | `/` (Modo TV) | Navegación 10-foot por D-Pad con foco en escala `scale(1.08)` y halo iluminado. |
| `tv-02-channel-guide-dock.png` | `1280x720` | `/tv` (Dock TV) | Dock lateral de guía de canales superpuesto sin frenar el flujo de vídeo. |
| `tv-03-player-osd-overlay.png` | `1280x720` | `/watch` (TV OSD) | Menús OSD optimizados para mando a distancia con botones grandes de 48px. |
| `tv-04-player-servers-modal.png` | `1280x720` | Modal Servidores | Selector de los 6 proveedores Xtream con latencia y calidad visual. |
| `tv-05-pairing-code-screen.png` | `1280x720` | `/tv-receiver` | Pantalla de salón con código de 4 dígitos y QR para vincular el móvil. |
| `tv-06-nitro-racing-3d.png` | `1280x720` | `/juegos/racing3d` | Circuito 3D de carreras con recepción de giroscopio en tiempo real. |
| `tv-07-stream-error-fallback.png` | `1280x720` | Fallo de Red | Pantalla de recuperación automática de señal caída con selector de espejos. |
| `mobile-01-home-bento.png` | `390x844` | `/` (Móvil) | Vista vertical adaptada con Bento Grid apilado y acceso táctil directo. |
| `mobile-02-bottom-sheet-nav.png` | `390x844` | Bottom Sheet | Barra de navegación inferior fijada con iconos de fácil alcance con el pulgar. |
| `mobile-03-miniplayer-floating.png` | `390x844` | Mini-Player | Reproductor flotante arrastrable en la esquina inferior derecha. |
| `mobile-04-volante-gyro.png` | `390x844` | `/volante` | Interfaz de volante de carreras táctil con pedales de gas, freno y nitro. |
| `mobile-05-match-live-center.png` | `390x844` | `/futbol/partido` | Centro de partido móvil con alineaciones en acordeón táctil. |
| `mobile-06-search-modal-empty.png` | `390x844` | Modal Buscar | Búsqueda móvil con teclado en pantalla y sugerencias recientes. |
| `mobile-07-voice-assistant-active.png`| `390x844` | Asistente de Voz | Animación pulsante de escucha de voz con transcripción instantánea en español. |

---

*Fin del Entregable 1 — AUDITORIA_FUNCIONAL.md*
