// Start verification as soon as a preferred source and a spare are available.
// All jobs continue for the second pass, even if a provider rejects.
export function discoveryGate(jobs: Promise<unknown>[], ready: () => boolean) {
  let settled = false;
  let wake!: () => void;
  const early = new Promise<void>(resolve => { wake = resolve; });
  const all = Promise.allSettled(jobs).then(() => { settled = true; wake(); });
  for (const job of jobs) {
    void job.then(() => {
      if (!settled && ready()) {
        settled = true;
        wake();
      }
    }).catch(() => { /* a failed provider cannot end discovery */ });
  }
  return { early, all };
}
