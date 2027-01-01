/** Coordinated request budgets: the UI must outlive the server response budget. */
export const VOD_SERVER_SEARCH_TIMEOUT_MS = 12_000;
export const VOD_CLIENT_SEARCH_TIMEOUT_MS = 17_000;
export const DEFAULT_STREAM_SEARCH_TIMEOUT_MS = 10_000;
/** #11 (auditoría 100 puntos): intentos fallidos de fuentes secundarias acotados
 *  a la franja 2.5–3.5s para que el zapping se sienta por debajo de 2 segundos. */
export const SECONDARY_SOURCE_PROBE_TIMEOUT_MS = 3_500;
export function isVodSearch(mediaType:string,tmdbId:string,rawInput:string,title:string,resolverType:string):boolean{
  return resolverType!=='sports_channel'&&(mediaType==='movie'||mediaType==='tv'||Boolean(tmdbId)||(!rawInput&&Boolean(title)));
}
