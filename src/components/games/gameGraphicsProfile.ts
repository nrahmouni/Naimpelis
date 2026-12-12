/** Pure platform and backing-buffer policy shared by all graphics entry points. */
export function isTvGraphicsProfile(userAgent: string, pathname: string, search: string): boolean {
  return /Tizen|SMART-TV|SmartTV|Web0S|webOS|NetCast|BRAVIA|AFT|HbbTV|Viera|Android TV|Google TV/i.test(userAgent)
    || /^\/tv(?:\/|$)/i.test(pathname)
    || /(?:^|[?&])platform=(?:googletv|androidtv|tizen|webos)(?:&|$)/i.test(search);
}

export function fitGameCanvas(width: number, height: number): {width: number; height: number} {
  const w = Number.isFinite(width) && width > 0 ? width : 1280;
  const h = Number.isFinite(height) && height > 0 ? height : 720;
  const scale = Math.min(1, 1280 / w, 720 / h);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
