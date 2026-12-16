/** Conservative integrity check for shared MPEG-TS segment reuse.
 * This is packet framing validation, not a decoder or proof of authorization.
 */
export function isCompleteTsSegment(buf:Uint8Array):boolean {
  if(buf.byteLength<376 || buf.byteLength%188!==0)return false;
  for(let offset=0;offset<buf.byteLength;offset+=188){
    if(buf[offset]!==0x47)return false;
  }
  return true;
}

export function canReuseTsResponse(status:number, rangeRequested:boolean, contentRange:string|null, buf:Uint8Array):boolean{
  return status===200 && !rangeRequested && !contentRange && isCompleteTsSegment(buf);
}
