import { isValidHttpUrl } from './urlSafety.ts';
import type { CleanVodResourceKind } from './sessionStore.ts';

export interface RewriteManifestInput {
  manifestText: string;
  baseUrl: string;
  registerUrl: (
    absoluteUrl: string,
    kind: CleanVodResourceKind,
    meta?: { isTagUri?: boolean }
  ) => string | null;
}

export interface RewriteManifestResult {
  rewritten: string;
  isMaster: boolean;
  isVod: boolean;
  segmentCount: number;
  variantCount: number;
}

function resolveAbsoluteUri(rawUri: string, baseUrl: string): string | null {
  const clean = String(rawUri || '').trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('javascript:')) return null;
  try {
    const resolved = new URL(clean, baseUrl).toString();
    return isValidHttpUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function rewriteQuotedUriAttribute(
  line: string,
  baseUrl: string,
  kind: CleanVodResourceKind,
  registerUrl: RewriteManifestInput['registerUrl']
): string {
  return line.replace(/URI="([^"]+)"/i, (fullMatch, rawUri: string) => {
    const abs = resolveAbsoluteUri(rawUri, baseUrl);
    if (!abs) return fullMatch;
    const proxied = registerUrl(abs, kind, { isTagUri: true });
    return proxied ? `URI="${proxied}"` : fullMatch;
  });
}

function looksLikePlaylistUri(absUrl: string): boolean {
  try {
    const parsed = new URL(absUrl);
    return /\.m3u8(?:$|\?)/i.test(parsed.pathname + parsed.search);
  } catch {
    return /\.m3u8(?:$|\?)/i.test(absUrl);
  }
}

export function rewriteHlsManifest(input: RewriteManifestInput): RewriteManifestResult {
  const { manifestText, baseUrl, registerUrl } = input;
  const rawLines = String(manifestText || '').replace(/^\uFEFF/, '').split(/\r?\n/);

  const isMaster = rawLines.some((l) => l.trim().startsWith('#EXT-X-STREAM-INF'));
  const isVod =
    !isMaster &&
    rawLines.some((l) => {
      const t = l.trim();
      return t === '#EXT-X-ENDLIST' || /^#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(t);
    });

  let expectVariantUri = false;
  let segmentCount = 0;
  let variantCount = 0;
  const out: string[] = [];

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) {
      out.push('');
      continue;
    }

    if (line.startsWith('#')) {
      if (line.startsWith('#EXT-X-STREAM-INF')) {
        expectVariantUri = true;
        out.push(rawLine);
        continue;
      }

      if (line.startsWith('#EXT-X-KEY') || line.startsWith('#EXT-X-SESSION-KEY')) {
        out.push(/URI="[^"]+"/i.test(line) ? rewriteQuotedUriAttribute(rawLine, baseUrl, 'seg', registerUrl) : rawLine);
        continue;
      }

      if (line.startsWith('#EXT-X-MAP')) {
        out.push(rewriteQuotedUriAttribute(rawLine, baseUrl, 'seg', registerUrl));
        continue;
      }

      if (line.startsWith('#EXT-X-MEDIA')) {
        if (/URI="[^"]+"/i.test(line)) {
          const isSubtitle = /TYPE=SUBTITLES/i.test(line);
          const mediaUriMatch = line.match(/URI="([^"]+)"/i);
          const absMedia = mediaUriMatch ? resolveAbsoluteUri(mediaUriMatch[1], baseUrl) : null;
          const kind: CleanVodResourceKind =
            absMedia && looksLikePlaylistUri(absMedia)
              ? 'm3u8'
              : isSubtitle
                ? 'sub'
                : 'm3u8';
          out.push(rewriteQuotedUriAttribute(rawLine, baseUrl, kind, registerUrl));
        } else {
          out.push(rawLine);
        }
        continue;
      }

      if (line.startsWith('#EXT-X-I-FRAME-STREAM-INF')) {
        out.push(rewriteQuotedUriAttribute(rawLine, baseUrl, 'm3u8', registerUrl));
        continue;
      }

      if (line.startsWith('#EXT-X-PART') || line.startsWith('#EXT-X-PRELOAD-HINT')) {
        out.push(rewriteQuotedUriAttribute(rawLine, baseUrl, 'seg', registerUrl));
        continue;
      }

      out.push(rawLine);
      continue;
    }

    const abs = resolveAbsoluteUri(line, baseUrl);
    if (!abs) {
      expectVariantUri = false;
      out.push(rawLine);
      continue;
    }

    const treatAsPlaylist = expectVariantUri || (isMaster && looksLikePlaylistUri(abs));
    expectVariantUri = false;

    if (treatAsPlaylist) {
      variantCount += 1;
      const proxied = registerUrl(abs, 'm3u8', { isTagUri: false });
      out.push(proxied || rawLine);
    } else {
      segmentCount += 1;
      const proxied = registerUrl(abs, 'seg', { isTagUri: false });
      out.push(proxied || rawLine);
    }
  }

  return { rewritten: out.join('\n'), isMaster, isVod, segmentCount, variantCount };
}

export function convertSrtToWebVtt(rawText: string): string {
  const clean = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^WEBVTT\b/i.test(clean.trimStart())) {
    return clean;
  }
  const converted = clean.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${converted.trim()}\n`;
}
