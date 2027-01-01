export async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;

  if (signal?.aborted) {
    const err = new Error('Aborted') as Error & { name: 'AbortError' };
    err.name = 'AbortError';
    throw err;
  }

  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);

    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Aborted') as Error & { name: 'AbortError' };
      err.name = 'AbortError';
      reject(err);
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export interface WithRetryOptions<T> {
  attempts: number;
  baseMs: number;
  maxDelayMs?: number;
  jitter?: boolean;
  retryOn?: (err: unknown) => boolean;
  signal?: AbortSignal;
  onRetry?: (err: unknown, attempt: number) => void;
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: WithRetryOptions<T>
): Promise<T> {
  const {
    attempts,
    baseMs,
    maxDelayMs = baseMs * Math.pow(2, attempts - 1),
    jitter = true,
    retryOn = () => true,
    signal,
    onRetry,
  } = opts;

  if (attempts <= 0) {
    throw new Error('attempts must be positive');
  }

  let lastErr: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (signal?.aborted) {
      const err = new Error('Aborted') as Error & { name: 'AbortError' };
      err.name = 'AbortError';
      throw err;
    }

    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;

      if (!retryOn(err)) {
        throw err;
      }

      if (attempt === attempts) {
        break;
      }

      if (onRetry) {
        onRetry(err, attempt);
      }

      const delay = Math.min(baseMs * Math.pow(2, attempt - 1), maxDelayMs);
      const finalDelay = jitter ? delay * (0.5 + Math.random() * 0.5) : delay;

      await sleep(finalDelay, signal);
    }
  }

  throw lastErr;
}