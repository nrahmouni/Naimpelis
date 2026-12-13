/** Coordinated request budgets: the UI must outlive the server response budget. */
export const VOD_SERVER_SEARCH_TIMEOUT_MS = 28_000;
export const VOD_CLIENT_SEARCH_TIMEOUT_MS = 35_000;
export const DEFAULT_STREAM_SEARCH_TIMEOUT_MS = 16_000;
export function isVodSearch(mediaType:string,tmdbId:string,rawInput:string,title:string,resolverType:string):boolean{
  return resolverType!=='sports_channel'&&(mediaType==='movie'||mediaType==='tv'||Boolean(tmdbId)||(!rawInput&&Boolean(title)));
}
