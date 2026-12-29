# Google Colab en RiffanTV · Plan de integración

## Decisión y alcance

El VPS de Dokploy mantiene el servicio, los permisos, las colas, las fuentes y los resultados. Colab procesa trabajos temporales iniciados por el propietario sobre material autorizado. Ninguna sesión de reproducción, búsqueda o navegación espera a Google. La integración permanente consiste en código versionado, perfiles de ejecución y resultados recuperables. Cada sesión de cómputo puede terminar.

El primer producto es un Pack Viral verificable. Una sola operación de usuario debe crear tres resúmenes de aproximadamente 55 segundos y tres clips independientes, con marcas de tiempo, descarte de duplicados y previsualización vertical. El número de partes y su duración salen del preset seleccionado. Cada pieza se valida individualmente antes de marcarla como lista.

### Lo probado y lo pendiente

- El prototipo incluye el cuaderno público reproducible en public/colab/RiffanTV-Whisper.ipynb, el panel de CineStudio y la importación de varios SRT/VTT. El enlace directo de la interfaz apunta al archivo en main y requiere que se publique allí. El archivo descargable permite la carga manual.
- Whisper small en CPU transcribió voz sintética en Colab con un desplazamiento de 135 s. Se simuló la entrada de archivo en esa prueba. Quedan por validar la carga interactiva de un archivo real, la descarga, el retorno a producción y CUDA. El VPS no inicia sesiones en Google. El cuaderno puede enviar el SRT al VPS por HTTPS de forma opcional.
- La segunda cuenta confirmó Google AI Pro y permitió seleccionar G4, A100, L4 y T4. La primera solo permitía T4 entre las GPU. Comprobar el plan de Google One en la misma cuenta y región antes de planificar capacidad. Las unidades no equivalen a horas fijas. No habilitar facturación, saldo adicional ni Colab Enterprise.
- El vídeo muestra un cliente MCP. Puede servir para pruebas asistidas por el propietario. No se conectará a usuarios de AIChat ni se concederá permiso para ejecutar código libre en producción.

## Recepción implementada

Después de transcribir, seleccionar «Recibir desde Colab» en CineStudio. Activar la última celda del cuaderno y pegar el código en el campo oculto. La celda envía solo el SRT al dominio de RiffanTV. Pulsar «Comprobar», revisar y aplicar. No guardar el código en la celda.

POST /api/cinestudio/colab/transfer requiere propietario y vincula el envío con la película o episodio. POST /api/cinestudio/colab/return acepta un SRT de Whisper de hasta 512 KiB con un código de un uso de cinco minutos. La entrega se conserva diez minutos o hasta su eliminación. Redis debe estar disponible si se configura. Sin Redis se usa memoria de un único proceso. La carga manual sigue disponible.

## Flujo propuesto

1. CineStudio solicita un análisis al VPS. El servidor comprueba propietario, proyecto, derechos de uso, pista, idioma, duración y perfil. Si hay un SRT válido se omite Whisper salvo solicitud de revisión o huecos concretos.
2. El VPS usa cineStudioV4/selectiveFetch.ts para agrupar ventanas con presupuesto explícito. Para audio exporta mono de 16 kHz comprimido. Para visión crea fotogramas de baja resolución con su tiempo original. Conserva el mapa entre tiempos locales y originales. Si el origen ignora Range o no permite aislar segmentos HLS, se detiene o se pide un clip autorizado. Nunca descargar la película entera como respaldo.
3. En modo manual el propietario descarga un paquete e importa el resultado. En modo asistido, una vez validado, el cuaderno reclama un trabajo concreto mediante código efímero introducido con getpass. El cuaderno solicita datos al VPS por HTTPS y devuelve resultados. No se abren puertos en Colab. No se exponen cookies de proveedores, claves de IA ni credenciales de Dokploy.
4. El VPS valida el manifiesto y los resultados. Convierte a la línea temporal original, conserva el SRT anterior y permite aceptar o deshacer cambios. La IA de guion consume únicamente hechos, citas y tiempos verificados. El montaje final y su control de calidad quedan en el VPS.

## Entregas por prioridad

| Fase | Entrega y módulos | Condición de aceptación |
|---|---|---|
| 0 · Verificar capacidad | Revisar Google One, cuota visible, disponibilidad y restricciones. Probar un clip propio de un minuto en CPU y, si está disponible gratis, T4. | Medir segundos de proceso por minuto de audio, transferencia, RAM, VRAM y errores. Cero compras. |
| 1 · Subtítulos | Terminar el flujo manual actual. Exportar ventanas desde selectiveFetch.ts y servirlas bajo autorización. Importar SRT o VTT, mantener desplazamiento, idioma y pista. | Probar fragmentos desordenados, silencios, duplicados, corte de conexión y un proyecto con subtítulos existentes. |
| 2 · Puente de trabajos | Ampliar cineStudioV4/queue.ts y cineStudioV4Routes.ts con estado persistente, canje efímero, reanudación, cancelación y caché. Activación restringida al propietario. | Reiniciar el VPS y cerrar Colab a mitad de trabajo. Recuperar solo ventanas pendientes sin duplicar renders. |
| 3 · Montaje y calidad | En Colab detectar cortes, caras y zonas de interés con herramientas locales. Pasar candidatos a director.ts, timeline.ts, renderFraming.ts, coverSelect.ts y qa.ts. | Cada frase tiene evidencia y una toma válida. El MP4 final satisface el preset y el encuadre conserva a los protagonistas. |
| 4 · Reels Studio y MoneyPrinter | Reutilizar subtítulos, selección de tomas y miniaturas mediante reelsStudioService.ts y moneyPrinterTurbo.ts. Procesar lotes de recursos propios o con licencia. | Exportar tres variantes con gancho diferente, misma cronología y atribución cuando proceda. |
| 5 · Catálogo y búsqueda | Precalcular embeddings multilingües y etiquetas sin spoilers por lotes. Mantener el índice en el VPS. Usar historial local del usuario solo para ordenar resultados. | Buscar por idioma, duración, género y década con Colab desconectado. Excluir títulos vistos y respetar los filtros exactos. |
| 6 · Experimentos | Comparar generación de imágenes y mejora de audio en clips cortos con modelos de licencia compatible. Evaluar NVENC con un render de 55 s si el entorno lo ofrece. | Adoptar solo si mejora calidad o tiempo total incluyendo arranque y transferencia. Mantener FFmpeg local y descartar modelos de pago. |

## Protocolo del puente propuesto

- POST /api/cinestudio/v4/projects/:id/analysis crea un trabajo idempotente. El navegador recibe su identificador y puede consultar el progreso o cancelar con autenticación normal.
- POST /api/cinestudio/v4/analysis/:jobId/pair emite un secreto aleatorio de un solo uso, con cinco minutos de validez. Solo el propietario puede pedirlo. El VPS almacena únicamente su hash. Nunca incluirlo en enlaces, registros o salidas del cuaderno.
- POST /api/colab/claim canjea el secreto atómicamente por una autorización limitada a ese trabajo durante quince minutos. GET /api/colab/windows/:id entrega únicamente una ventana del manifiesto. PUT /api/colab/results/:id acepta JSON o SRT acotado y confirma la recepción. Autorización en cabecera, revocable y limitada por ventana. No aceptar rutas, código, comandos ni URLs arbitrarias.
- Cada ventana lleva versión de esquema, huella del contenido, pista, idioma, tiempos en milisegundos, perfil de modelo, revisión y hash del archivo. Cada resultado declara tiempos locales, confianza y evidencia. Rechazar tiempos fuera de rango, artefactos excesivos y formatos inesperados. No sumar dos veces el desplazamiento del modo manual.
- Estados persistidos en PostgreSQL o en el almacenamiento duradero ya usado por la cola. Propuesta de transición: pendiente → preparado → asignado → procesando → validando → completado. Si expira la reserva, liberar solo las ventanas sin confirmar. Cancelar revoca el acceso inmediatamente. Redis sirve para exclusión y límites temporales.
- Habilitar primero en un despliegue de pruebas. Separar las rutas del cuaderno de las rutas administrativas. Probar acceso cruzado, repetición de peticiones, expiración y ausencia de secretos en logs.

## Cómputo gratuito y continuidad

- CPU por defecto con Whisper small INT8. T4 con FP16 solo si Google la asigna gratuitamente. No exigir G4. Si hay memoria suficiente, comparar modelos mayores en una muestra antes de usarlos en lotes. No solicitar GPU para consultas de texto ni reproducción.
- En el VPS mantener cineStudioFreeStt.ts, cineStudioFallbackAi.ts y cineStudioFreeTts.ts con una lista explícita de proveedores que tengan un límite gratuito efectivo. Si el coste es incierto, omitir el proveedor. Respetar Retry-After y pausar al recibir 429. Si no queda capacidad, devolver el trabajo a espera o continuar con CPU local si tiene margen.
- Presupuesto inicial propuesto de una sesión y un trabajo de análisis concurrente por propietario. Fragmentos de 2 a 5 minutos con límite de bytes. Caché segregada por propietario y huella de contenido, pista, idioma, ventana, versión y parámetros. Archivos temporales hasta 6 h y resultados hasta 30 días salvo guardado explícito. Purgar temporales antes de aceptar nuevos trabajos con poco espacio.
- Alertas sobre latencia, tasa de aciertos de caché, reintentos, consumo y espacio libre. Mostrar en la app el proveedor real, la fase, el avance por fragmentos y el motivo de cualquier cambio de motor. Distinguir cuota desconocida de saldo cero.
- La API oficial y el MCP requieren comprobar permisos OAuth, compatibilidad del tipo de cuenta, límites, facturación y condiciones de uso para el caso concreto. Si no es posible garantizar coste cero, conservar únicamente el flujo interactivo. Nunca usar un cuaderno para ofrecer streaming, alojar un proxy o mantener un servicio persistente.

## Prueba de aceptación de CineStudio

1. Usar material autorizado en castellano, latino, inglés y una pista sin voz. Comparar CPU, T4 si se asigna y el flujo actual sobre el mismo conjunto. Reservar un título para evaluación sin ajustar el sistema con él.
2. Generar primero un borrador de baja resolución. Para Pack Viral de 55 s se propone aceptar entre 53 y 57 s por resumen, medidos con ffprobe. Regenerar solo la pieza fallida. No rellenar con negro, silencios ni planos repetidos. Verificar audio y vídeo, deriva de hasta 120 ms y legibilidad de subtítulos.
3. Probar composición 1080 × 1920 con imagen contenida en un rectángulo, fondo suavizado y subtítulos fuera de controles. Alternar a recorte dinámico solo si la detección conserva a los sujetos. Validar en móvil.
4. Revisar que los clips tengan contexto, conflicto y desenlace propio. Registrar tras publicación autorizada retención inicial, tiempo visto y finalización. Ninguna puntuación previa garantiza viralidad.
5. Desactivar la integración y confirmar que reproducción, búsqueda, subtítulos existentes y proyectos anteriores siguen funcionando.

## Referencias

- [Condiciones, disponibilidad y límites de Colab](https://research.google.com/colaboratory/faq.html)
- [Beneficios de Google AI Pro](https://support.google.com/googleone/answer/14534406?hl=en)
- [API oficial para crear entornos](https://developers.google.com/colab/api/reference/rest/v1beta/runtimes/create)
- [Herramienta oficial de Colab para MCP](https://developers.google.com/colab/api/reference/mcp/tools_list/create_runtime)
