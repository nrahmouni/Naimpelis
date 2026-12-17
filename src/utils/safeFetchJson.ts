import { takeWarmCatalog } from './warmCatalog';
import { VOD_CLIENT_SEARCH_TIMEOUT_MS } from '../../shared/playbackRequestTiming';
export interface SafeJsonResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export interface SafeJsonOptions extends RequestInit {
  /** Per-attempt timeout in milliseconds. Defaults to 15000ms for GET/HEAD when omitted. */
  timeoutMs?: number;
  /** Override max attempts (defaults to 3 for GET/HEAD, 1 for mutating methods). */
  retries?: number;
}

function withJitter(baseMs: number): number {
  const jitter = Math.round(baseMs * (0.85 + Math.random() * 0.3));
  return Math.min(7_500, Math.max(150, jitter));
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

function createAttemptSignal(
  externalSignal?: AbortSignal | null,
  timeoutMs?: number
): { signal: AbortSignal | undefined; cleanup: () => void; didTimeout: () => boolean } {
  if (!timeoutMs || timeoutMs <= 0) {
    return { signal: externalSignal ?? undefined, cleanup: () => {}, didTimeout: () => false };
  }
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Request timeout', 'TimeoutError'));
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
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
  init?: SafeJsonOptions
): Promise<SafeJsonResult<T>> {
  const { timeoutMs, retries, ...fetchInit } = init ?? {};
  const request = typeof Request !== 'undefined' && input instanceof Request ? input : undefined;
  const externalSignal = fetchInit.signal === undefined ? request?.signal : fetchInit.signal;
  const method = String(fetchInit.method || request?.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';
  const maxAttempts = canRetry ? Math.max(1, retries ?? 3) : 1;
  const effectiveTimeoutMs = timeoutMs ?? (canRetry ? 15_000 : undefined);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (externalSignal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    const attemptControl = createAttemptSignal(externalSignal, effectiveTimeoutMs);
    try {
      const res = await fetch(input, {
        ...fetchInit,
        signal: attemptControl.signal,
      });
      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text();
      if (externalSignal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      attemptControl.cleanup();
      const trimmed = rawText.trim();

      if (res.status === 429 && attempt + 1 < maxAttempts) {
        const waitMs = parseRetryAfterMs(res, withJitter(1_100 * 2 ** attempt));
        await delayWithSignal(waitMs, externalSignal);
        continue;
      }

      if (!trimmed) {
        if (
          !res.ok &&
          (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) &&
          attempt + 1 < maxAttempts
        ) {
          const waitMs =
            res.status === 429
              ? parseRetryAfterMs(res, withJitter(1_200 * (attempt + 1)))
              : withJitter(280 * (attempt + 1));
          await delayWithSignal(waitMs, externalSignal);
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
        // Permanent HTTP client errors cannot be repaired by repeating the same request.
        if (attempt + 1 < maxAttempts && (res.ok || res.status === 408 || res.status === 429 || res.status >= 500)) {
          const waitMs =
            res.status === 429
              ? parseRetryAfterMs(res, withJitter(1_200 * (attempt + 1)))
              : withJitter(280 * (attempt + 1));
          await delayWithSignal(waitMs, externalSignal);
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
        if (attempt + 1 < maxAttempts && (res.status >= 500 || res.status === 408 || res.status === 429)) {
          await delayWithSignal(withJitter(350 * (attempt + 1)), externalSignal);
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
      attemptControl.cleanup();
      if (externalSignal?.aborted) {
        throw err instanceof Error
          ? err
          : new DOMException('The operation was aborted.', 'AbortError');
      }
      if (attempt + 1 < maxAttempts) {
        await delayWithSignal(withJitter(350 * (attempt + 1)), externalSignal);
        continue;
      }
      if (attemptControl.didTimeout()) {
        return {
          ok: false,
          status: 504,
          data: null,
          error: 'Tiempo de espera agotado al conectar con el servidor.',
        };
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

/** A single VOD lookup can span several short proxy requests. No new search is
 * launched merely because an HTTP connection is slow. Legacy servers can
 * still return a normal final JSON response.
 */
export async function fetchVodSearchJson<T>(input: string, init: SafeJsonOptions = {}): Promise<SafeJsonResult<T>> {
  if (!init.signal?.aborted && !init.headers && !init.method && !init.credentials) {
    const data = takeWarmCatalog<T>(input);
    if (data) return { ok: true, status: 200, data };
  }
  if (!globalThis.crypto?.getRandomValues) return safeFetchJson<T>(input,init);
  const makePollUrl = (forceRetry: boolean) => {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const pollId = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    const sep = input.includes('?') ? '&' : '?';
    const hasForce = /[?&]force=1(?:&|$)/.test(input);
    return `${input}${sep}pollId=${pollId}${forceRetry && !hasForce ? '&force=1' : ''}`;
  };
  let url = makePollUrl(false);
  const deadline = Date.now() + (init.timeoutMs || VOD_CLIENT_SEARCH_TIMEOUT_MS);
  let transientFailures = 0;
  let retryableMisses = 0;
  let last: SafeJsonResult<T> | undefined;
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    // On slow mobile networks repeating the same cutoff can abort every
    // poll before it reaches the proxy. Reuse the job and its global deadline.
    const sliceMs = transientFailures > 0 ? 10_500 : 5_500;
    const response = await safeFetchJson<T>(url, {
      priority: 'high', ...init, cache: 'no-store', retries: 1, timeoutMs: Math.min(sliceMs, remaining),
    });
    last = response;
    const dataObj = response.data as {pending?:boolean;retryAfterMs?:number;retryable?:boolean}|null;
    const pending = response.status===202 && dataObj?.pending===true;
    if (pending) {
      transientFailures=0;
      const wait = Number(dataObj?.retryAfterMs) || 450;
      await delayWithSignal(Math.min(1000, Math.max(250, wait), Math.max(0, deadline - Date.now())), init.signal);
      continue;
    }
    // A proxy's empty/HTML error is not an authoritative search result.
    if (!response.data && [0,408,502,503,504].includes(response.status) && transientFailures++<2) {
      await delayWithSignal(Math.min(400, Math.max(0, deadline - Date.now())),init.signal);
      continue;
    }
    // Automatically retry once on transient server-side SOURCE_UNCONFIRMED / TIMEOUT when budget remains
    if (
      !response.ok &&
      dataObj?.retryable === true &&
      (response.status === 503 || response.status === 504) &&
      retryableMisses < 1 &&
      deadline - Date.now() > 7_500
    ) {
      retryableMisses += 1;
      url = makePollUrl(true);
      await delayWithSignal(350, init.signal);
      continue;
    }
    return response;
  }
  return {ok:false,status:504,data:null,error:last?.status===202?'No se encontró una fuente activa a tiempo. Prueba otro idioma o servidor disponible.':'No se pudo completar la conexión con el servidor.'};
}
