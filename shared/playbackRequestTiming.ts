/** Coordinated request budgets: the UI must outlive the server response budget. */
export const VOD_SERVER_SEARCH_TIMEOUT_MS = 12_000;
export const VOD_CLIENT_SEARCH_TIMEOUT_MS = 17_000;
export const DEFAULT_STREAM_SEARCH_TIMEOUT_MS = 10_000;
export function isVodSearch(mediaType:string,tmdbId:string,rawInput:string,title:string,resolverType:string):boolean{
  return resolverType!=='sports_channel'&&(mediaType==='movie'||mediaType==='tv'||Boolean(tmdbId)||(!rawInput&&Boolean(title)));
}

/** Keep the browser deadline outside the server's provider resolution window. */
export const liveBudgetsMs = { probe: 3800, automatic: 6500, manual: 7500 } as const;

export function manifestTimeoutMs(url: string, live: boolean, dvb: boolean) {
  if (!live) return 6500;
  if (/\/api\/providers\/live\//i.test(url)) {
    const manual = /[?&]manual=1(?:&|$)/.test(url);
    return (manual ? liveBudgetsMs.manual : liveBudgetsMs.automatic) + 1500;
  }
  return dvb ? 7500 : 4800;
}
