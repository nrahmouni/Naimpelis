/**
 * Sends a direct MP4 / stream URL to the paired Smart TV receiver in the active room,
 * using the exact `/api/tv/remote` `play_url:` protocol expected by TvReceiverPage.
 */
export async function castMediaUrlToPairedTv(params: {
  roomId?: string;
  url: string;
  title: string;
  senderName?: string;
}): Promise<boolean> {
  const room = String(params.roomId || '').trim().toLowerCase();
  if (!room || !params.url) return false;
  const fullUrl =
    params.url.startsWith('http://') || params.url.startsWith('https://')
      ? params.url
      : `${typeof window !== 'undefined' ? window.location.origin : ''}${params.url}`;
  try {
    const res = await fetch('/api/tv/remote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: room,
        command: `play_url:${fullUrl}|${params.title || 'RiffanTV'}`,
        senderName: params.senderName || 'RiffanTV',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
