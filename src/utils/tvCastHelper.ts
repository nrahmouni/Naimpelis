export interface CastMediaToTvParams {
  roomId: string;
  url: string;
  title: string;
  subtitle?: string;
  isLive?: boolean;
}

export async function castMediaUrlToPairedTv(params: CastMediaToTvParams): Promise<boolean> {
  if (!params.roomId || !params.url) return false;
  try {
    const res = await fetch(`/api/tv/room/${encodeURIComponent(params.roomId)}/cast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: params.url,
        title: params.title,
        subtitle: params.subtitle,
        isLive: Boolean(params.isLive),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
