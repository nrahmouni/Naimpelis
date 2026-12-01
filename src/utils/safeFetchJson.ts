export interface SafeJsonResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

function delayWithSignal(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function safeFetchJson<T = unknown>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  const method = String(init?.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  const maxAttempts = canRetry ? 3 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(input, init);
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text();
      const trimmed = rawText.trim();

      if (!trimmed) {
        if (!res.ok && (res.status === 502 || res.status === 503 || res.status === 504) && attempt + 1 < maxAttempts) {
          await delayWithSignal(350 * (attempt + 1), init?.signal);
          continue;
        }
        return {
          ok: res.ok,
          status: res.status,
          data: null,
          error: res.ok ? undefined : `Error HTTP ${res.status}`,
        };
      }

      const looksLikeHtmlOrNonJson =
        trimmed.startsWith('<') ||
        (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['));

      if (looksLikeHtmlOrNonJson) {
        if (attempt + 1 < maxAttempts) {
          await delayWithSignal(350 * (attempt + 1), init?.signal);
          continue;
        }
        const status = res.status || 502;
        return {
          ok: false,
          status,
          data: null,
          error:
            status === 502 || status === 503 || status === 504
              ? 'El servidor tardó demasiado o respondió con un fallo temporal. Inténtalo de nuevo.'
              : 'El servicio devolvió una respuesta temporalmente no válida. Inténtalo de nuevo.',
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
        if (attempt + 1 < maxAttempts && (res.status >= 500 || !res.ok)) {
          await delayWithSignal(350 * (attempt + 1), init?.signal);
          continue;
        }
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
      if (attempt + 1 < maxAttempts) {
        await delayWithSignal(350 * (attempt + 1), init?.signal);
        continue;
      }
      return {
        ok: false,
        status: 0,
        data: null,
        error: err instanceof Error ? err.message : 'Error de red al conectar con el servidor.',
      };
    }
  }

  return {
    ok: false,
    status: 502,
    data: null,
    error: 'No se pudo obtener respuesta válida del servidor.',
  };
}
