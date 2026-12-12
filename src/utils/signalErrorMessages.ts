export function sanitizeClientSignalError(
  rawError?: unknown,
  fallback = 'No se pudo conectar con esta señal. Probando alternativa...'
): string {
  const text =
    typeof rawError === 'string'
      ? rawError.trim()
      : rawError instanceof Error
      ? rawError.message.trim()
      : '';

  if (!text) return fallback;
  if (/econnrefused|enotfound|etimedout|socket hang up|fetch failed|abort/i.test(text)) {
    return 'La señal tardó demasiado en responder. Intentando respaldo…';
  }
  if (/403|forbidden|unauthorized|401/i.test(text)) {
    return 'Señal restringida por el proveedor de origen. Buscando otra pista…';
  }
  if (/404|not found/i.test(text)) {
    return 'Este enlace ya no está disponible. Cambiando a servidor alternativo…';
  }
  if (/https?:\/\/\S+/i.test(text)) {
    return text.replace(/https?:\/\/\S+/gi, '[origen]').slice(0, 180);
  }
  return text.slice(0, 180);
}
