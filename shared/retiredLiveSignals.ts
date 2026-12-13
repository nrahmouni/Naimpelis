/** Permanent editorial exclusion. The provider ID is also used for other channel names,
 * so match the channel context rather than disabling the entire provider. */
export function isRetiredMovistarLaLigaOctopusSignal(
  track: { id?: string; label?: string; sourceUrl?: string },
  channelId?: string
): boolean {
  const id = String(track.id || '').toLowerCase();
  const label = String(track.label || '');
  if (/(?:^|-)mlaliga-octopus(?:-|$)/.test(id)) return true;
  if (/(?:m\+|movistar)\s*laliga\b/i.test(label) && /octopus\s*tv/i.test(label)) return true;
  return channelId === 'mplus-laliga' &&
    /\/api\/providers\/(?:live|stream)\/octopus-tv\/729724(?:\.m3u8)?(?:[?#]|$)/i.test(String(track.sourceUrl || ''));
}
