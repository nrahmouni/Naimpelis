/** Bounds concurrent underlying probes, including work that outlives a caller's timeout.
 * No unbounded queue: an overloaded caller receives null and can try again later.
 * This limiter does not claim to abort a provider library which has no cancellation API.
 */
export function createPreplayLimiter(maxConcurrent: number) {
  const capacity = Math.max(1, Math.floor(maxConcurrent));
  let active = 0;
  return {
    async tryRun<T>(work: () => Promise<T>): Promise<T | null> {
      if (active >= capacity) return null;
      active++;
      try { return await work(); }
      finally { active--; }
    },
    get active() { return active; },
  };
}
