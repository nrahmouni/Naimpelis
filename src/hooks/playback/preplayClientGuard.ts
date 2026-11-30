import { sanitizeClientSignalError } from '../../utils/signalErrorMessages';

export class PreplayTimeoutError extends Error {
  readonly isTimeout = true;

  constructor(message = 'Tiempo de espera agotado al comprobar la señal en origen.') {
    super(message);
    this.name = 'PreplayTimeoutError';
  }
}

export function isPreplayTimeoutError(err: unknown): err is PreplayTimeoutError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      ((err as { isTimeout?: unknown }).isTimeout === true ||
        (err as { name?: unknown }).name === 'PreplayTimeoutError')
  );
}

/**
 * Executes fetch with both a parent cancellation signal and a strict per-call timeout.
 * Distinguishes caller cancellation (aborted parent) from upstream timeout so callers
 * never swallow stalls or remain stuck in an extracting state.
 */
export async function fetchWithHardTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  parentSignal?: AbortSignal,
  timeoutMs = 11_500
): Promise<Response> {
  if (parentSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onParentAbort = () => {
    controller.abort();
  };

  if (parentSignal) {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, Math.max(250, timeoutMs));

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (didTimeout && !parentSignal?.aborted) {
      throw new PreplayTimeoutError();
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export interface PreplayTrackCandidate {
  id?: string;
  label?: string;
  lang?: string;
  sourceUrl: string;
  resolverType?: string;
}

/**
 * Orders candidate tracks with preferredIndex first while selecting diverse hosts
 * up to maxCount for single-round parallel verification.
 */
export function selectBatchCandidatesForPreplay<T extends PreplayTrackCandidate>(
  tracks: readonly T[],
  preferredIndex = 0,
  failedIndices?: ReadonlySet<number>,
  maxCount = 8
): Array<{ origIdx: number; track: T }> {
  const available = tracks
    .map((track, origIdx) => ({ origIdx, track }))
    .filter(({ origIdx, track }) => Boolean(track?.sourceUrl) && !failedIndices?.has(origIdx));

  if (available.length <= 1) {
    return available.slice(0, maxCount);
  }

  const preferred = available.find((item) => item.origIdx === preferredIndex);
  const rest = available.filter((item) => item.origIdx !== preferredIndex);

  const selected: Array<{ origIdx: number; track: T }> = [];
  const seenHosts = new Set<string>();

  const getHostKey = (url: string): string => {
    try {
      return new URL(url, 'http://localhost').host.toLowerCase();
    } catch {
      return url.slice(0, 40).toLowerCase();
    }
  };

  if (preferred) {
    selected.push(preferred);
    seenHosts.add(getHostKey(preferred.track.sourceUrl));
  }

  for (const item of rest) {
    if (selected.length >= maxCount) break;
    const hostKey = getHostKey(item.track.sourceUrl);
    if (!seenHosts.has(hostKey)) {
      selected.push(item);
      seenHosts.add(hostKey);
    }
  }

  for (const item of rest) {
    if (selected.length >= maxCount) break;
    if (!selected.some((s) => s.origIdx === item.origIdx)) {
      selected.push(item);
    }
  }

  return selected;
}

export interface PreplayVerificationSummary {
  signalVerified: boolean;
  signalReason?: string;
  signalLatencyMs?: number;
  langVerified: boolean;
  requestedLang?: string;
  resolvedLang?: string;
  languageFallbackUsed?: boolean;
  epgVerified?: boolean;
  epgMatched?: boolean;
  epgChannelId?: string | null;
  epgChannelName?: string | null;
  epgCurrentProgram?: string | null;
  epgNextProgram?: string | null;
  epgMismatchReason?: string;
  epgSuggestedChannelId?: string | null;
  epgSuggestedChannelName?: string | null;
}

export interface VerifyPreplayOutcome {
  ok: boolean;
  selectedTrackIndex: number;
  resolvedStreamUrl?: string | null;
  backupStreamUrl?: string | null;
  discardedTrackUrls?: string[];
  verification?: PreplayVerificationSummary;
  error?: string;
}

/**
 * Queries /api/verify/preplay under a strict timeout.
 * Never fakes `{ ok: true }` on network/timeout failure.
 */
export async function verifyStreamsBeforePlay(opts: {
  channelId?: string;
  channelName: string;
  preferLang?: string;
  expectedProgram?: string;
  tracks: PreplayTrackCandidate[];
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<VerifyPreplayOutcome> {
  try {
    const res = await fetchWithHardTimeout(
      '/api/verify/preplay',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: opts.channelId,
          channelName: opts.channelName,
          preferLang: opts.preferLang || 'ES',
          expectedProgram: opts.expectedProgram || '',
          tracks: opts.tracks,
        }),
      },
      opts.signal,
      opts.timeoutMs ?? 6_200
    );

    const json = await res.json().catch(() => null);
    const discardedTrackUrls = Array.isArray(json?.discardedTrackUrls)
      ? (json.discardedTrackUrls as string[])
      : [];
    const resolvedStreamUrl =
      typeof json?.resolvedStreamUrl === 'string' && json.resolvedStreamUrl.trim()
        ? json.resolvedStreamUrl.trim()
        : null;
    const backupStreamUrl =
      typeof json?.backupStreamUrl === 'string' && json.backupStreamUrl.trim()
        ? json.backupStreamUrl.trim()
        : null;

    if (!res.ok || !json?.success) {
      return {
        ok: false,
        selectedTrackIndex: 0,
        resolvedStreamUrl: null,
        backupStreamUrl,
        discardedTrackUrls,
        verification: json?.verification,
        error: sanitizeClientSignalError(
          json?.error,
          'La señal no superó la verificación previa.'
        ),
      };
    }

    return {
      ok: true,
      selectedTrackIndex: typeof json.selectedTrackIndex === 'number' ? json.selectedTrackIndex : 0,
      resolvedStreamUrl,
      backupStreamUrl,
      discardedTrackUrls,
      verification: json.verification,
    };
  } catch (err) {
    if (opts.signal?.aborted) {
      throw err;
    }
    return {
      ok: false,
      selectedTrackIndex: 0,
      error: isPreplayTimeoutError(err)
        ? err.message
        : 'No se pudo comprobar la estabilidad de la señal.',
    };
  }
}
