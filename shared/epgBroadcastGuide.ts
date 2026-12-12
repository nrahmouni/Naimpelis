/**
 * Riffan Broadcast Guide — Professional EPG Timeline & Reminder Engine.
 * Never fabricates program progress when real start/end timestamps are unavailable.
 */

export interface EpgProgramSlot {
  id: string;
  channelId: string;
  title: string;
  startMs: number;
  endMs: number;
  category?: string;
  supportsTimeshift?: boolean;
}

export interface EpgChannelSummary {
  id: string;
  name: string;
  dial?: number;
  network?: string;
  isFavorite?: boolean;
}

export interface BroadcastGuideRow {
  channel: EpgChannelSummary;
  now: (EpgProgramSlot & { progressPct: number; remainingMin: number }) | null;
  next: EpgProgramSlot | null;
  upcoming: EpgProgramSlot[];
}

export interface ProgramReminder {
  programId: string;
  channelId: string;
  channelName: string;
  programTitle: string;
  startMs: number;
}

export function computeRealProgramProgress(
  startMs: number,
  endMs: number,
  nowMs: number
): { progressPct: number; remainingMin: number } | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(nowMs)) {
    return null;
  }
  const duration = endMs - startMs;
  if (duration <= 0 || nowMs < startMs || nowMs >= endMs) {
    return null;
  }
  const rawPct = ((nowMs - startMs) / duration) * 100;
  const progressPct = Math.max(1, Math.min(100, Math.round(rawPct)));
  const remainingMin = Math.max(1, Math.ceil((endMs - nowMs) / 60_000));
  return { progressPct, remainingMin };
}

export function buildBroadcastGuideRows(params: {
  channels: ReadonlyArray<EpgChannelSummary>;
  programs: ReadonlyArray<EpgProgramSlot>;
  nowMs: number;
  favoritesFirst?: boolean;
  dialOrNameQuery?: string;
}): BroadcastGuideRow[] {
  const { channels, programs, nowMs, favoritesFirst = true, dialOrNameQuery = '' } = params;
  const cleanQuery = dialOrNameQuery.trim().toLowerCase();

  const programsByChannel = new Map<string, EpgProgramSlot[]>();
  for (const p of programs) {
    if (!Number.isFinite(p.startMs) || !Number.isFinite(p.endMs) || p.endMs <= p.startMs) continue;
    const bucket = programsByChannel.get(p.channelId) ?? [];
    bucket.push(p);
    programsByChannel.set(p.channelId, bucket);
  }
  for (const bucket of programsByChannel.values()) {
    bucket.sort((a, b) => a.startMs - b.startMs);
  }

  const filteredChannels = channels.filter((ch) => {
    if (!cleanQuery) return true;
    const dialStr = typeof ch.dial === 'number' ? String(ch.dial) : '';
    return (
      ch.name.toLowerCase().includes(cleanQuery) ||
      (ch.network ?? '').toLowerCase().includes(cleanQuery) ||
      dialStr === cleanQuery
    );
  });

  const sortedChannels = [...filteredChannels].sort((a, b) => {
    if (favoritesFirst && Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
      return a.isFavorite ? -1 : 1;
    }
    const dialA = typeof a.dial === 'number' && a.dial > 0 ? a.dial : 9999;
    const dialB = typeof b.dial === 'number' && b.dial > 0 ? b.dial : 9999;
    if (dialA !== dialB) return dialA - dialB;
    return a.name.localeCompare(b.name);
  });

  return sortedChannels.map((channel) => {
    const slots = programsByChannel.get(channel.id) ?? [];
    let nowSlot: (EpgProgramSlot & { progressPct: number; remainingMin: number }) | null = null;
    const upcoming: EpgProgramSlot[] = [];

    for (const slot of slots) {
      const liveMetrics = computeRealProgramProgress(slot.startMs, slot.endMs, nowMs);
      if (liveMetrics && !nowSlot) {
        nowSlot = { ...slot, ...liveMetrics };
      } else if (slot.startMs >= nowMs) {
        upcoming.push(slot);
      }
    }

    return {
      channel,
      now: nowSlot,
      next: upcoming[0] ?? null,
      upcoming: upcoming.slice(0, 4),
    };
  });
}

export function buildGuideTimeSlots(nowMs: number, slotCount = 6): Array<{ startMs: number; label: string }> {
  const halfHourMs = 30 * 60_000;
  const floored = Math.floor(nowMs / halfHourMs) * halfHourMs;
  const count = Math.max(2, Math.min(12, slotCount));
  const out: Array<{ startMs: number; label: string }> = [];
  for (let i = 0; i < count; i += 1) {
    const ts = floored + i * halfHourMs;
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    out.push({ startMs: ts, label: `${hh}:${mm}` });
  }
  return out;
}

export function toggleProgramReminder(
  reminders: ReadonlyArray<ProgramReminder>,
  candidate: ProgramReminder,
  nowMs: number
): ProgramReminder[] {
  const active = reminders.filter((r) => r.startMs > nowMs);
  const exists = active.some((r) => r.programId === candidate.programId);
  if (exists) {
    return active.filter((r) => r.programId !== candidate.programId);
  }
  if (candidate.startMs <= nowMs) return active;
  return [...active, candidate].sort((a, b) => a.startMs - b.startMs);
}
