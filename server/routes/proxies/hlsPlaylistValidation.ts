export function inspectHlsPlaylistStructure(text: string): { valid: boolean; reason?: string } {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U') return { valid: false, reason: 'missing_header' };
  if (lines.some(line => /^<(?:!doctype|html|body|head|script|div|\?xml)\b/i.test(line))) {
    return { valid: false, reason: 'non_hls_body' };
  }
  const master = lines.some(line => /^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF):/.test(line));
  if (master) {
    const hasVariant = lines.some((line, i) => line.startsWith('#EXT-X-STREAM-INF:') &&
      lines[i + 1] && !lines[i + 1].startsWith('#')) ||
      lines.some(line => line.startsWith('#EXT-X-I-FRAME-STREAM-INF:') && /URI="[^"]+"/.test(line));
    return hasVariant ? { valid: true } : { valid: false, reason: 'missing_variant' };
  }
  const target = lines.find(line => line.startsWith('#EXT-X-TARGETDURATION:'));
  if (!target || !/^#EXT-X-TARGETDURATION:\s*\d+$/.test(target) ||
      Number(target.split(':')[1]) <= 0) return { valid: false, reason: 'invalid_target_duration' };
  // LL-HLS delta updates may contain only partial segments.
  const hasParts = lines.some(line => line.startsWith('#EXT-X-PART:') && /URI="[^"]+"/.test(line));
  let pendingDuration = false;
  let segmentCount = 0;
  for (const line of lines) {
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
