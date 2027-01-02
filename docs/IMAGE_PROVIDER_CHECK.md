# Diagnóstico de generación de imágenes

La ruta de chat de Nemotron permite aportar imágenes al mensaje y recibir texto. Para crear una imagen desde un texto, Riffan puede usar el modelo [FLUX.1 Schnell de Cloudflare](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/) a través de Workers AI. MoneyPrinter Turbo ya cuenta con ese adaptador en `server/services/reelsStudioAiCreate.ts`. Su opción secundaria [Stable Diffusion XL Lightning](https://developers.cloudflare.com/workers-ai/models/stable-diffusion-xl-lightning/) figura como retirada en el catálogo consultado.

## Prueba en el servidor

El comando siguiente necesita Node.js 20 o posterior. Usa las variables ya configuradas `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`. Consulta el catálogo sin generar imágenes ni imprimir secretos.

```sh
node scripts/check-cloudflare-image.mjs
```

La prueba de generación requiere confirmar que la cuenta está en Workers Free sin cobro por exceso. El [plan gratuito de Cloudflare](https://developers.cloudflare.com/workers-ai/platform/pricing/) incluye 10.000 neuronas al día compartidas con las demás inferencias. Workers Paid permite facturar los excesos. Comprobar el plan y el uso en el panel antes de ejecutar el comando. La variable de confirmación es una declaración del operador y no consulta ni modifica la facturación.

```sh
CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED=1 node scripts/check-cloudflare-image.mjs --generate /tmp/riffan-dog.jpg
```

Se solicita una única imagen de un perro con cuatro pasos y sin respaldo ni reintentos. El diagnóstico usa ffprobe para identificar el formato y las dimensiones. Si se omite la ruta final, procesa la respuesta en memoria. Si se especifica, guarda un archivo privado sin sobrescribir otro existente. Un HTTP 200 del catálogo solo confirma que el token permite localizar el modelo. Para verificar la generación, el resultado debe indicar la fase `generate`, código 200, formato y dimensiones.

Las pruebas aisladas requieren FFmpeg y ffprobe y no envían peticiones externas.

```sh
node --test scripts/check-cloudflare-image.test.mjs
```
