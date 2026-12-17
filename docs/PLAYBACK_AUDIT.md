# Continuidad de reproducción · 17 diciembre 2026

Base limpia tras pull de main en d446f7a. Cambios 2184c05 y 5857d58. HLS.js 1.7.4.
Antes de publicar, la API pública devolvía 1.0.0 y firma TV 0dac265f5efc.
El SHA256 de tv-player-core.js servido coincidía con d446f7a (c819fa65…).
La firma TV y el nombre del paquete web no identifican por sí solos un SHA de servidor.

## Evidencia y límites

En la grabación móvil del episodio 1x08 hay diferentes planos hasta 11,33 s,
preparación al 8 % a los 11,67 s y al 42 % a los 13 s. En las capturas del
partido hay imagen y aviso de recuperación. Faltan las trazas originales para
atribuir estos casos a un evento, petición o parser concreto.

En PlayerViewportContent la marca de imagen presentada se borraba en cada
render de VOD. Al activar isBuffering tras el primer fotograma y emitir stalled
se volvía a entrar en la carga inicial aun conservando el vídeo y la instancia
HLS. En la prueba original de episodio móvil el reloj avanzó de 2,81 a 3,41 s.
El cambio conserva la presentación por modo, contenido y URL, confirma una
parada por reloj y conserva los errores terminales. NativeCinemaPlayer ya no
pausa desde el temporizador visual. useLivePresentationGate no fuerza cambio
por color uniforme sin error del elemento.

useHlsPlaybackEngine elimina el doble detach/attach antes de recoverMediaError,
usa políticas de carga actuales, conserva la posición del reintento y limita
la competencia entre temporizadores y cambios pendientes. usePlayerVideoCallbacks
comprueba el avance antes de contar cortes, limita el salto de huecos al directo
y cancela la precarga en cortes y al salir. playerAutoNextGuard rechaza finales
lejanos. useViewportAndShortcuts aplaza actualizaciones incluso en pausa.
observePlayback y playbackDiagnosticTracer registran eventos del elemento,
generación, reloj, rangos y contadores con un historial acotado.

hlsProxyHandler valida antes y después de reescribir y evita descargas y remux
especulativos por cada lista. hlsPlaylistValidation clasifica variantes
truncadas y etiquetas duplicadas. El validador es estructural, no comprueba
que cada URI externa continúe disponible. Se mantienen los límites de memoria
y se restringe el margen según los segmentos existentes, también en tv-player-core.js.
No se ha demostrado el origen del levelParsingError reportado.

## Reproducción local

Con dependencias instaladas, FFmpeg, Python Playwright y Chromium local:

```sh
python scripts/playback-continuity.py
LIVE_SECONDS=90 python scripts/playback-continuity.py
# Prueba extendida pendiente, duración en segundos
LIVE_SECONDS=5400 python scripts/playback-continuity.py
npm run lint
NODE_OPTIONS=--max-old-space-size=1536 npm run build
```

El ensayo ejecuta los hooks React reales, la decisión de presentación del viewport
y HLS.js en Chromium de escritorio y móvil emulado. Intercepta las peticiones
localmente y utiliza vídeo generado. No cubre el catálogo autenticado, el proxy
desplegado ni las fuentes externas. El caso episodio inyecta un HTTP 503 en
segmento, pausa y seek. El directo recibe un 503 en la segunda lista. El
cuarto escenario inyecta un evento fatal de append en HLS. Se ejecutan ocho
páginas concurrentes. TTFF desde montaje a callback del primer fotograma en ms.
p95 por rango más próximo equivale al máximo con ocho muestras.

| Métrica local | d446f7a | 5857d58 |
|---|---:|---:|
| Regresos al arranque tras la inyección | 6/8 | 0/8 |
| TTFF p50 / p95 | 681 / 1167 | 679 / 862 |
| Espera observada entre waiting y playing en los dos errores de append, suma en ms | 262 | 273 |
| Cambio de instancia HLS observado al final | 0 | 0 |

No se deduce una mejora de velocidad estadísticamente significativa. Los seis
VOD llegaron al final de 16 s. En recuperación la diferencia absoluta de reloj
1,2 s después del error fue 0,93 y 1,00 s, que incluye el tiempo reproducido.
No mide precisión de cambio entre servidores. En una segunda prueba con ventana
móvil de 16 s durante 90 **segundos**, ambos directos avanzaron sin rebuffer
observado ni vuelta al arranque. No certifica un partido completo.

Lint y build pasaron. 56 pruebas de 11 suites específicas pasaron. TV ES5
verificado con Acorn y navegación Chromium con fixtures en 720×405, 960×540,
1280×720 y 1920×1080. La suite general intermedia tuvo 1119 pruebas aprobadas,
74 fallidas y 10 errores de suite. De estas incidencias, 72 pruebas y 10 errores
también fallaron al ejecutar los archivos afectados en d446f7a. Las dos nuevas
comprobaciones de margen fallidas se corrigieron y pasaron al repetirlas sin
modificar sus tests. La suite global no está verde.

## Verificación operativa y vuelta atrás

En el VPS, ajustar el intervalo UTC al incidente y contrastar el ID de petición
con las trazas del cliente. No compartir respuestas completas, tokens, cookies
ni enlaces de origen. El filtro siguiente solo imprime campos permitidos.

```sh
docker service ls --format '{{.Name}} {{.Replicas}}'
svc=riffan-riffan-8hyrnl
docker service inspect "$svc" --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'
docker service logs --raw --since 15m "$svc" 2>&1 | jq -Rc 'fromjson? | select(.msg=="hls_playlist_invalid") | {time,reqId,stage,reason,bytes}'
docker service logs --raw --since 15m dokploy-traefik 2>&1 | jq -Rc 'fromjson? | {StartUTC,DownstreamStatus,OriginStatus,Duration}'
curl -fsS https://riffantv.duckdns.org/api/version | jq '{version,build}'
curl -fsS https://riffantv.duckdns.org/tv/tv-player-core.js | sha256sum
```

Si Traefik funciona como contenedor, usar docker logs del contenedor identificado
con docker ps. La ausencia de salida filtrada no prueba ausencia de cortes.
Reversión mediante git revert --no-commit 5857d58 2184c05 en main actualizado,
validación y commit de reversión seguido de push normal. Sin migraciones.

Pendiente verificar sesiones reales, duración 90–120 min, dispositivos físicos,
renovación firmada, pistas, Range/206 y persistencia de progreso en producción.
Los eventos registrados no cubren todos los motores nativos ni garantizan
correlación de extremo a extremo. No hay certificación de estabilidad externa.

## Segunda comprobación de arranque

La revisión 307dbb3 se desplegó en Dokploy con firma pública 526e9eba4aca.
Las cuatro acciones de GitHub pasaron. Entre 22:34 y 22:49 UTC se observaron
38 eventos channel_track_down, 13 provider_live_resolve_failed y 115 errores
HTTP 401 de metadatos. Incluyen comprobaciones automáticas y no representan
38 cortes observados por espectadores. No se encontró TMDB_API_KEY en la
configuración de la aplicación. Se omiten llamadas sin clave. La recuperación de
los metadatos requiere configurar una clave válida en Dokploy.

Al devolver 503 en las primeras tres peticiones de lista VOD en 307dbb3,
ambos navegadores quedaron sin primer fotograma y solo se vieron tres peticiones.
startLoad no solicita una lista inicial ausente. El reproductor ahora vuelve a
pedir la lista una vez para una fuente única tras fallos transitorios. En la
prueba aislada el primer fotograma llegó a los 2942 y 2951 ms. Con un 404
definitivo y sin alternativas se hizo una petición y se mostró el error.
La prueba ampliada de 14 escenarios pasó, junto con 85 pruebas específicas,
lint y build con 1536 MB. Las cifras de ocho casos anteriores pertenecen al
ensayo original. La prueba larga iniciada sobre 307dbb3 no valida esta revisión.

## Comprobación de cortes durante reproducción

Sobre 9e951d8, con vídeo HLS en marcha, un bufferStalledError no fatal
y dos rangos inyectados (1 s disponible y siguiente tramo a 2 s), se observó
un salto inmediato. Se eliminó la segunda ruta de salto. El temporizador DOM
mantiene la comprobación del reloj y de la reserva. En el ensayo corregido la
actualización del marcador y el evento no cambiaron la instancia ni saltaron
la imagen. La prueba usa un evento de fallo inyectado y no un partido real.

En MP4 local con Range/206 y fallo inyectado a 8,7 s se solicitaba remux sin
posición. Tras corregirlo, las dos solicitudes llevan t=8, según la precisión
del servicio. Se comprobó el parámetro solicitado al servidor, no el resultado
de FFmpeg de un proveedor externo. El motor cancela el cuerpo de la sonda
y descarta la recuperación si el reloj ha vuelto a avanzar durante la consulta.
