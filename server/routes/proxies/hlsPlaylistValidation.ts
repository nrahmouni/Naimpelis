const singletonTag = /^#EXT-X-(TARGETDURATION|MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE|VERSION|SKIP|PLAYLIST-TYPE|SERVER-CONTROL|PART-INF|ENDLIST)(?::|$)/;

// Repair repeated identical headers only. Never combine playlists or alter segment tags.
export function normalizeProviderPlaylist(text: string): string {
  const headers = new Set<string>();
  let inMedia = false;
  return text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => {
    const value = line.trim();
    if (/^#(?:EXTINF|EXT-X-(?:PART|STREAM-INF|DISCONTINUITY))(?::|$)/.test(value)) inMedia = true;
    if (inMedia || !singletonTag.test(value)) return true;
    if (headers.has(value)) return false;
    headers.add(value);
    return true;
  }).join('\n');
}

export function inspectHlsPlaylistStructure(text: string): { valid: boolean; reason?: string } {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U') return { valid: false, reason: 'missing_header' };
  if (lines.some(line => /^<(?:!doctype|html|body|head|script|div|\?xml)\b/i.test(line))) {
    return { valid: false, reason: 'non_hls_body' };
  }
  if (lines.indexOf('#EXTM3U', 1) !== -1) return { valid: false, reason: 'joined_playlists' };
  const master = lines.some(line => /^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF):/.test(line));
  if (master) {
    let pending = false;
    for (const line of lines) {
      if (line.startsWith('#EXT-X-STREAM-INF:')) {
        if (pending) return { valid: false, reason: 'missing_variant' };
        pending = true;
      } else if (line.startsWith('#EXT-X-I-FRAME-STREAM-INF:') && !/URI="[^"]+"/.test(line)) {
        return { valid: false, reason: 'missing_variant' };
      } else if (/^#(?:EXTINF|EXT-X-(?:TARGETDURATION|MEDIA-SEQUENCE)):/.test(line)) {
        return { valid: false, reason: 'mixed_playlists' };
      } else if (!line.startsWith('#')) {
        if (!pending) return { valid: false, reason: 'unexpected_variant_uri' };
        pending = false;
      }
    }
    return pending ? { valid: false, reason: 'missing_variant' } : { valid: true };
  }
  const seen = new Set<string>();
  let hasSegment = false;
  for (const line of lines) {
    if (line.startsWith('#EXTINF:') || line.startsWith('#EXT-X-PART:')) hasSegment = true;
    const tag = line.match(singletonTag)?.[1];
    if (!tag) continue;
    if (seen.has(tag)) return { valid: false, reason: 'duplicate_' + tag.toLowerCase() };
    if (hasSegment && tag.endsWith('SEQUENCE')) return { valid: false, reason: 'late_sequence' };
    seen.add(tag);
    if (tag.endsWith('SEQUENCE') && !/:\s*\d+$/.test(line)) return { valid: false, reason: 'invalid_sequence' };
  }
  const target = lines.find(line => line.startsWith('#EXT-X-TARGETDURATION:'));
  if (!target || !/^#EXT-X-TARGETDURATION:\s*\d+$/.test(target) ||
      Number(target.split(':')[1]) <= 0) return { valid: false, reason: 'invalid_target_duration' };
  // LL-HLS delta updates may contain only partial segments.
  const hasParts = lines.some(line => line.startsWith('#EXT-X-PART:') && /URI="[^"]+"/.test(line));
  let pendingDuration = false;
  let segmentCount = 0;
  for (const line of lines) {
    if (/^#EXT-X-(?:MAP|PART):/.test(line) && !/URI="[^"]+"/.test(line)) {
      return { valid: false, reason: 'missing_resource_uri' };
    }
    if (line.startsWith('#EXTINF:')) {
      const match = line.match(/^#EXTINF:\s*(\d+(?:\.\d+)?),/);
      if (pendingDuration || !match || Number(match[1]) <= 0) return { valid: false, reason: 'invalid_segment_duration' };
      pendingDuration = true;
    } else if (!line.startsWith('#')) {
      if (!pendingDuration) return { valid: false, reason: 'segment_without_duration' };
      segmentCount++;
      pendingDuration = false;
    }
  }
  if (pendingDuration) return { valid: false, reason: 'truncated_segment' };
  if (!segmentCount && !hasParts) return { valid: false, reason: 'empty_media_playlist' };
  return { valid: true };
}
