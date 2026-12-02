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

function parseRetryAfterMs(res: Response, fallbackMs: number): number {
  const raw = res.headers?.get?.('retry-after');
  if (!raw) return fallbackMs;
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(6_000, Math.max(1_000, Math.round(sec * 1_000)));
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(6_000, Math.max(1_000, dateMs - Date.now()));
  }
  return fallbackMs;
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

      if (res.status === 429 && attempt + 1 < maxAttempts) {
        const waitMs = parseRetryAfterMs(res, Math.min(6_000, 1_100 * 2 ** attempt));
        await delayWithSignal(waitMs, init?.signal);
        continue;
      }

      if (!trimmed) {
        if (!res.ok && (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt + 1 < maxAttempts) {
          const waitMs = res.status === 429 ? parseRetryAfterMs(res, 1_200 * (attempt + 1)) : 250;
          await delayWithSignal(waitMs, init?.signal);
          continue;
        }
        return {
          ok: res.ok,
          status: res.status,
          data: null,
          error: res.ok
            ? undefined
            : res.status === 429
            ? 'Demasiadas peticiones seguidas. Espera unos segundos e inténtalo de nuevo.'
            : `Error HTTP ${res.status}`,
        };
      }

      const looksLikeHtmlOrNonJson =
        trimmed.startsWith('<') ||
        (!contentType.includes('json') && !trimmed.startsWith('{') && !trimmed.startsWith('['));

      if (looksLikeHtmlOrNonJson) {
        if (attempt + 1 < maxAttempts) {
          const waitMs = res.status === 429 ? parseRetryAfterMs(res, 1_200 * (attempt + 1)) : 250;
          await delayWithSignal(waitMs, init?.signal);
          continue;
        }
        const status = res.status || 502;
        return {
          ok: false,
          status,
          data: null,
          error:
            status === 429
              ? 'Demasiadas peticiones seguidas. Espera unos segundos e inténtalo de nuevo.'
              : status === 502 || status === 503 || status === 504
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
