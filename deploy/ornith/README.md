# Ornith 1.5 9B para Riffan

Modelo de texto MIT [Q4_K_M oficial](https://huggingface.co/ornith-ai/Ornith-1.5-9B-GGUF), 5,78 GB más memoria de ejecución. Solo selección manual. No incluye una API comercial.

## OpenCode en Colab

Abre public/colab/RiffanTV-OpenCode.ipynb y elige Ornith-1.5-9B en una sesión GPU con al menos 12 000 MiB libres y 12 GiB de disco. Usa únicamente recursos incluidos en tu cuota. Para el puente ya instalado, actualiza bridge.py y lab.ipynb (copia del cuaderno) juntos en /opt/riffan-colab, ejecuta env/bin/python bridge.py install con el usuario propietario de OpenCode y reinicia el puente en la siguiente sesión. No reemplaces key ni el entorno de autenticación. La descarga ocurre al seleccionar el modelo. Google puede limitar o cerrar la sesión.

## AIChat y OpenCode en Docker

El servicio opcional compose.yaml usa CPU. Comprueba antes que quedan memoria y disco suficientes sin perjudicar al streaming. No publica puertos. Configura RIFFAN_PRIVATE_NETWORK y una clave privada aleatoria RIFFAN_ORNITH_API_KEY de al menos 32 caracteres, compartida solo con los clientes. Comprueba /health y /v1/models con autorización desde la red privada antes de activar la variable en Riffan. Para OpenCode integra la entrada de providers de opencode.json sin reemplazar otros proveedores.

Si AIChat comparte el espacio de red del puente Colab, usa RIFFAN_ORNITH_LOCAL=1 y la clave del puente en lugar del servicio Docker. En un contenedor separado localhost no llega al host. Carga primero el modelo en OpenCode para evitar el límite de espera de AIChat. Para desactivarlo retira la variable de AIChat y reinicia ese servicio.
