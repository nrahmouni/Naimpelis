/** A confirmed top-ranked signal needs no additional evidence from lower-ranked backups.
 * Keep collecting their results in the probe cache. Never shortcut an inconclusive leader. */
type Evidence = { status: string };
export async function collectVisualRound(
  probes: Promise<Evidence | null>[], budgetMs: number
): Promise<(Evidence | null)[] | null> {
  if (!probes.length) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const all = Promise.all(probes);
  const preferred = probes[0].then(result => result?.status === 'live_match' ? [result] : all);
  try {
    return await Promise.race([preferred, new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), budgetMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
