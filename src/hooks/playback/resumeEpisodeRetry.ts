import { VOD_CLIENT_SEARCH_TIMEOUT_MS } from '../../../shared/playbackRequestTiming';
import { fetchVodSearchJson, type SafeJsonResult, type SafeJsonOptions } from '../../utils/safeFetchJson';

type EpisodeResponse = { success?: boolean; streamUrl?: string; unreleased?: boolean };
type RequestEpisode<T> = (url: string, init: SafeJsonOptions) => Promise<SafeJsonResult<T>>;

function abortIfNeeded(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
}

function pause(signal: AbortSignal, ms: number): Promise<void> {
  abortIfNeeded(signal);
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

/** A cold catalog lookup can return a temporary empty result. Retry the same
 * request once without changing identity, language, security or saved progress. */
export async function resolveHistoryEpisodeOnceWithRetry<T extends EpisodeResponse>(
  url: string,
  signal: AbortSignal,
  onRetry: () => void,
  request: RequestEpisode<T> = (input, init) => fetchVodSearchJson<T>(input, init),
  retryDelayMs = 700
): Promise<SafeJsonResult<T>> {
  abortIfNeeded(signal);
  const options = { signal, retries: 1, timeoutMs: VOD_CLIENT_SEARCH_TIMEOUT_MS };
  const first = await request(url, options);
  abortIfNeeded(signal);
  if (first.ok && first.data?.success && first.data.streamUrl) return first;
  if (first.data?.unreleased) return first;
  const transient = first.status === 0 || first.status === 404 ||
    first.status === 408 || first.status === 500 || first.status === 502 ||
    first.status === 503 || first.status === 504 ||
    (first.status === 200 && !first.data?.success);
  if (!transient) return first;
  onRetry();
  await pause(signal, retryDelayMs);
  abortIfNeeded(signal);
  const second = await request(url, options);
  abortIfNeeded(signal);
  return second;
}
