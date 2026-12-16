/** Short-lived reuse only; never use cached playlists to extend signed URLs. */
export function manifestCacheKey(sourceUrl:string,referer:string,originPrefix:string):string {
  return JSON.stringify([sourceUrl,referer,originPrefix]);
}

export function manifestCacheTtlMs(sourceUrl:string,baseUrl:string,manifest:string):number {
  if(!manifest.trimStart().startsWith('#EXTM3U') || Buffer.byteLength(manifest)>64*1024)return 0;
  try{
    for(const value of [sourceUrl,baseUrl]){
      const url=new URL(value);
      if(url.protocol!=='https:'||url.search||url.username||url.password||url.hash)return 0;
    }
  }catch{return 0;}
  // Exclude encrypted, variable, steering and signed/query-bearing resources.
  if(/^#EXT-X-(?:KEY|SESSION-KEY|DEFINE|CONTENT-STEERING):/mi.test(manifest))return 0;
  const refs:string[]=[];
  for(const raw of manifest.split(/\r?\n/)){
    const line=raw.trim();
    if(!line)continue;
    if(!line.startsWith('#'))refs.push(line);
    else for(const match of line.matchAll(/\bURI="([^"]+)"/gi))refs.push(match[1]);
  }
  if(!refs.length)return 0;
  for(const ref of refs){
    try{
      const url=new URL(ref,baseUrl);
      if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password||ref.includes('{$'))return 0;
    }catch{return 0;}
  }
  if(/^#EXT-X-STREAM-INF:/m.test(manifest))return 2000;
  if(/^#EXT-X-ENDLIST\s*$/m.test(manifest)||/^#EXT-X-PLAYLIST-TYPE:\s*VOD\s*$/mi.test(manifest))return 30_000;
  // A rolling live playlist is not a VOD manifest.
  return 0;
}
