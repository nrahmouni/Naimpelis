export interface SafeJsonResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export async function safeFetchJson<T = unknown>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  try {
    const res = await fetch(input, init);
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text();
    const trimmed = rawText.trim();

    if (!trimmed) {
      return {
        ok: res.ok,
        status: res.status,
        data: null,
        error: res.ok ? undefined : `Error HTTP ${res.status}`,
      };
    }

    if (trimmed.startsWith('<') || (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['))) {
      return {
        ok: false,
        status: res.status || 502,
        data: null,
        error: 'El servicio respondió con HTML en lugar de JSON válido. Reintentando fuente alternativa.',
      };
    }

    try {
      const parsed = JSON.parse(trimmed) as T;
      return {
        ok: res.ok,
        status: res.status,
        data: parsed,
        error:
          !res.ok && parsed && typeof parsed === 'object' && 'error' in parsed
            ? String((parsed as { error?: unknown }).error || `Error HTTP ${res.status}`)
            : !res.ok
            ? `Error HTTP ${res.status}`
            : undefined,
      };
    } catch {
      return {
        ok: false,
        status: res.status || 502,
        data: null,
        error: 'Respuesta JSON incompleta o inválida del servidor.',
      };
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Error de red al conectar con el servidor.',
    };
  }
}
