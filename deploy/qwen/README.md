# Qwen3.6 27B para RiffanTV y OpenCode

Este servicio ejecuta el GGUF en el host Docker y funciona independientemente de Colab. Antes de instalar, comprobar que el VPS dispone de al menos 24 GiB de RAM libre adicional y 25 GB de disco libre, con margen para los demás servicios. En CPU la latencia puede ser alta. No activar si el VPS no tiene capacidad. El contenedor descarga 17,8 GB de Hugging Face en el primer inicio.

1. En Dokploy, crear un servicio Compose con compose.yaml y la red privada de Riffan y OpenCode. Configurar RIFFAN_PRIVATE_NETWORK y RIFFAN_QWEN_API_KEY con un secreto aleatorio de al menos 32 caracteres. No publicar puertos ni crear un dominio para el modelo.
2. Esperar la carga y comprobar /health en el puerto interno 8080. Probar /v1/chat/completions con el alias qwen36-27b y autenticación Bearer. Comprobar que /v1/models rechace las peticiones sin clave.
3. Configurar la misma variable de clave en Riffan y OpenCode mediante el gestor de secretos. Incorporar solo providers.riffan de opencode.json a la configuración compatible sin reemplazar los otros proveedores. Reiniciar los servicios afectados. Verificar que ambos ven el mismo alias.
4. Seleccionar el modelo explícitamente en AIChat. No participa en Auto. En OpenCode mantener confirmación para comandos, escritura y herramientas. Comprobar llamadas de herramientas antes de usarlo con un proyecto.
5. Para desactivarlo retirar la variable de Riffan, la entrada de OpenCode y detener el contenedor. Conservar el volumen si se reutilizará.
