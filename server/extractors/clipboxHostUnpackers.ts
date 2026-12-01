/**
 * @module server/extractors/clipboxHostUnpackers
 * @description Direct native HLS/MP4 unpackers for ClipBox's 10+ video host families:
 * StreamWish (.sbs mirrors), VidHide/Byse/Vidara, Filemoon, DoodStream, MixDrop, Voe,
 * Vidmoly, Sibnet, Uqload, and MP4Upload — all SSRF-checked and proxied natively.
 */
import crypto from 'crypto';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import {
  CHROME_UA,
  buildHlsProxyUrl,
  buildTsProxyUrl,
  curlGetBufferWithStatus,
  curlGetText,
  fetchTextWithCurlFallback,
  probeHlsSegmentHealth,
  unpackDeanEdwards,
} from './httpHelpers.ts';
import { unpackMp4UploadToDirect, unpackVidhideToHls } from './vidhideHelpers/directHostUnpackers.ts';

export interface UnpackedHostStream {
  rawUrl: string;
  proxyUrl: string;
  mode: 'hls' | 'direct';
  hostFamily: string;
}

async function fetchSafeEmbedText(
  targetUrl: string,
  referer: string,
  timeoutMs = 4500
): Promise<{ text: string; effectiveUrl: string }> {
  await assertSafeProxyUrl(targetUrl);
  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Referer: referer,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  };
  const fb = await curlGetText(targetUrl, headers, Math.max(3, Math.ceil(timeoutMs / 1000)), true).catch(
    () => ({ text: '', effectiveUrl: targetUrl })
  );
  if (fb.text) return fb;
  const txt = await fetchTextWithCurlFallback(targetUrl, headers, timeoutMs).catch(() => '');
  return { text: txt, effectiveUrl: targetUrl };
}

async function verifyDirectVideoBytes(rawMediaUrl: string, referer: string): Promise<boolean> {
  try {
    await assertSafeProxyUrl(rawMediaUrl);
    const probe = await curlGetBufferWithStatus(
      rawMediaUrl,
      {
        'User-Agent': CHROME_UA,
        Referer: referer,
        Range: 'bytes=0-16383',
      },
      4
    );
    if (probe.status < 200 || probe.status >= 400 || probe.buf.length < 512) return false;
    const head = probe.buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
    if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('{')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractM3u8CandidatesFromScript(text: string): string[] {
  const found: string[] = [];
  const patterns = [
    /(?:file|src|hls|url)\s*[:=]\s*["'](https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)["']/gi,
    /["'](https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*)["']/gi,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const u = String(m[1] || '').replace(/\\\//g, '/').trim();
      if (u && !found.includes(u)) found.push(u);
    }
  }
  return found;
}

export async function unpackStreamwishOrFilemoonToHls(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    const referer = originReferer || `${u.origin}/`;
    const { text: html, effectiveUrl } = await fetchSafeEmbedText(cleanUrl, referer, 4800);
    if (!html || /file was deleted|not found|countries are not allowed/i.test(html)) {
      return null;
    }

    const effOrigin = new URL(effectiveUrl || cleanUrl).origin;
    const unpacked = unpackDeanEdwards(html) || '';
    const rawCandidates = [
      ...extractM3u8CandidatesFromScript(unpacked),
      ...extractM3u8CandidatesFromScript(html),
    ];

    for (const cand of rawCandidates.slice(0, 3)) {
      const absUrl = cand.startsWith('/') ? `${effOrigin}${cand}` : cand;
      await assertSafeProxyUrl(absUrl).catch(() => null);
      const healthy = await probeHlsSegmentHealth(absUrl, effOrigin);
      if (healthy) {
        return {
          rawUrl: absUrl,
          proxyUrl: buildHlsProxyUrl(absUrl, `${effOrigin}/`),
          mode: 'hls',
          hostFamily: /filemoon/i.test(cleanUrl) ? 'Filemoon' : 'StreamWish',
        };
      }
    }

    // Fallback to direct VidHide unpacker for packed `var links` payloads
    const vh = await unpackVidhideToHls(cleanUrl);
    if (vh) {
      return {
        rawUrl: vh.rawM3u8,
        proxyUrl: vh.proxyUrl,
        mode: 'hls',
        hostFamily: 'StreamWish',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function unpackDoodStreamToDirect(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    const { text: html, effectiveUrl } = await fetchSafeEmbedText(
      cleanUrl,
      originReferer || `${u.origin}/`,
      4800
    );
    if (!html) return null;

    const effUrl = new URL(effectiveUrl || cleanUrl);
    const passMatch = html.match(/['"](\/pass_md5\/[^'"]+)['"]/i);
    if (!passMatch?.[1]) return null;

    const passUrl = `${effUrl.origin}${passMatch[1]}`;
    await assertSafeProxyUrl(passUrl);
    const passRes = await streamingFetch(passUrl, {
      headers: {
        'User-Agent': CHROME_UA,
        Referer: effUrl.href,
      },
      timeoutMs: 4200,
    }).catch(() => null);

    let prefix = passRes?.ok ? (await passRes.text()).trim() : '';
    if (!prefix) {
      const fb = await curlGetText(
        passUrl,
        { 'User-Agent': CHROME_UA, Referer: effUrl.href },
        4,
        true
      ).catch(() => ({ text: '' }));
      prefix = (fb.text || '').trim();
    }
    if (!prefix || !/^https?:\/\//i.test(prefix)) return null;

    const tokenMatch =
      html.match(/[?&]token=([a-zA-Z0-9_-]+)/i) ||
      passMatch[1].match(/\/([a-zA-Z0-9_-]+)$/);
    const token = tokenMatch?.[1] || '';
    const rand = crypto.randomBytes(5).toString('hex');
    const rawMp4 = `${prefix}${rand}?token=${encodeURIComponent(token)}&expiry=${Date.now()}`;

    const ok = await verifyDirectVideoBytes(rawMp4, `${effUrl.origin}/`);
    if (!ok) return null;

    return {
      rawUrl: rawMp4,
      proxyUrl: buildTsProxyUrl(rawMp4, `${effUrl.origin}/`),
      mode: 'direct',
      hostFamily: 'DoodStream',
    };
  } catch {
    return null;
  }
}

export async function unpackMixDropToDirect(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    const { text: html, effectiveUrl } = await fetchSafeEmbedText(
      cleanUrl,
      originReferer || `${u.origin}/`,
      4800
    );
    if (!html) return null;

    const effOrigin = new URL(effectiveUrl || cleanUrl).origin;
    const unpacked = unpackDeanEdwards(html) || html;
    const wurlMatch =
      unpacked.match(/MDCore\.wurl\s*=\s*["']([^"']+)["']/i) ||
      unpacked.match(/wurl\s*=\s*["']([^"']+)["']/i);
    if (!wurlMatch?.[1]) return null;

    let rawMp4 = wurlMatch[1].trim();
    if (rawMp4.startsWith('//')) rawMp4 = `https:${rawMp4}`;
    if (!/^https?:\/\//i.test(rawMp4)) return null;

    const ok = await verifyDirectVideoBytes(rawMp4, `${effOrigin}/`);
    if (!ok) return null;

    return {
      rawUrl: rawMp4,
      proxyUrl: buildTsProxyUrl(rawMp4, `${effOrigin}/`),
      mode: 'direct',
      hostFamily: 'MixDrop',
    };
  } catch {
    return null;
  }
}

export async function unpackVoeToStream(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    let { text: html, effectiveUrl } = await fetchSafeEmbedText(
      cleanUrl,
      originReferer || `${u.origin}/`,
      4800
    );
    if (!html) return null;

    const redirectMatch = html.match(/window\.location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i);
    if (redirectMatch?.[1]) {
      const redirRes = await fetchSafeEmbedText(redirectMatch[1], cleanUrl, 4500);
      if (redirRes.text) {
        html = redirRes.text;
        effectiveUrl = redirRes.effectiveUrl;
      }
    }

    const effOrigin = new URL(effectiveUrl || cleanUrl).origin;
    const hlsMatch =
      html.match(/['"]hls['"]\s*:\s*['"]([^'"]+)['"]/i) ||
      html.match(/prompt\s*\(\s*["'][^"']*["']\s*,\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i);

    let rawM3u8 = '';
    if (hlsMatch?.[1]) {
      const cand = hlsMatch[1].trim();
      if (cand.startsWith('http')) {
        rawM3u8 = cand;
      } else {
        try {
          const decoded = Buffer.from(cand, 'base64').toString('utf8').trim();
          if (decoded.startsWith('http')) rawM3u8 = decoded;
        } catch {
          // ignore
        }
      }
    }

    if (!rawM3u8) {
      const m3u8Cands = extractM3u8CandidatesFromScript(html);
      if (m3u8Cands[0]) rawM3u8 = m3u8Cands[0];
    }

    if (rawM3u8 && /^https?:\/\//i.test(rawM3u8)) {
      await assertSafeProxyUrl(rawM3u8);
      const healthy = await probeHlsSegmentHealth(rawM3u8, effOrigin);
      if (healthy) {
        return {
          rawUrl: rawM3u8,
          proxyUrl: buildHlsProxyUrl(rawM3u8, `${effOrigin}/`),
          mode: 'hls',
          hostFamily: 'VOE',
        };
      }
    }

    const mp4Match = html.match(/['"]mp4['"]\s*:\s*['"]([^'"]+)['"]/i);
    if (mp4Match?.[1]) {
      let mp4Url = mp4Match[1].trim();
      if (!mp4Url.startsWith('http')) {
        try {
          mp4Url = Buffer.from(mp4Url, 'base64').toString('utf8').trim();
        } catch {
          mp4Url = '';
        }
      }
      if (mp4Url.startsWith('http') && (await verifyDirectVideoBytes(mp4Url, `${effOrigin}/`))) {
        return {
          rawUrl: mp4Url,
          proxyUrl: buildTsProxyUrl(mp4Url, `${effOrigin}/`),
          mode: 'direct',
          hostFamily: 'VOE',
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export async function unpackVidmolyToHls(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    const { text: html, effectiveUrl } = await fetchSafeEmbedText(
      cleanUrl,
      originReferer || `${u.origin}/`,
      4500
    );
    if (!html) return null;
    const effOrigin = new URL(effectiveUrl || cleanUrl).origin;
    const cands = extractM3u8CandidatesFromScript(html);
    for (const cand of cands.slice(0, 2)) {
      await assertSafeProxyUrl(cand).catch(() => null);
      if (await probeHlsSegmentHealth(cand, effOrigin)) {
        return {
          rawUrl: cand,
          proxyUrl: buildHlsProxyUrl(cand, `${effOrigin}/`),
          mode: 'hls',
          hostFamily: 'Vidmoly',
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function unpackSibnetOrUqloadToDirect(
  embedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  try {
    const cleanUrl = embedUrl.split('#')[0].trim();
    const u = new URL(cleanUrl);
    const isSibnet = /sibnet\.ru/i.test(u.hostname);
    const { text: html, effectiveUrl } = await fetchSafeEmbedText(
      cleanUrl,
      originReferer || `${u.origin}/`,
      4500
    );
    if (!html) return null;
    const effOrigin = new URL(effectiveUrl || cleanUrl).origin;

    let rawMp4 = '';
    if (isSibnet) {
      const m = html.match(/player\.src\(\[\{\s*src\s*:\s*["']([^"']+)["']/i);
      if (m?.[1]) {
        rawMp4 = m[1].startsWith('http') ? m[1] : `${effOrigin}${m[1]}`;
      }
    } else {
      const m =
        html.match(/sources\s*:\s*\[\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i) ||
        html.match(/(?:file|src)\s*:\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i);
      if (m?.[1]) rawMp4 = m[1];
    }

    if (!rawMp4 || !/^https?:\/\//i.test(rawMp4)) return null;
    if (!(await verifyDirectVideoBytes(rawMp4, cleanUrl))) return null;

    return {
      rawUrl: rawMp4,
      proxyUrl: buildTsProxyUrl(rawMp4, cleanUrl),
      mode: 'direct',
      hostFamily: isSibnet ? 'Sibnet' : 'Uqload',
    };
  } catch {
    return null;
  }
}

export async function unpackClipboxHostUrl(
  rawEmbedUrl: string,
  originReferer?: string
): Promise<UnpackedHostStream | null> {
  const cleanUrl = String(rawEmbedUrl || '').split('#')[0].trim();
  if (!/^https?:\/\//i.test(cleanUrl)) return null;

  try {
    await assertSafeProxyUrl(cleanUrl);
  } catch {
    return null;
  }

  const low = cleanUrl.toLowerCase();

  // Direct .m3u8 / .mp4 shortcut
  if (/\.m3u8(\?|$)/i.test(low)) {
    const orig = originReferer || `${new URL(cleanUrl).origin}/`;
    if (await probeHlsSegmentHealth(cleanUrl, orig.replace(/\/+$/, ''))) {
      return {
        rawUrl: cleanUrl,
        proxyUrl: buildHlsProxyUrl(cleanUrl, orig),
        mode: 'hls',
        hostFamily: 'Direct HLS',
      };
    }
    return null;
  }
  if (/\.mp4(\?|$)/i.test(low) && !/mp4upload\.com/i.test(low)) {
    const orig = originReferer || `${new URL(cleanUrl).origin}/`;
    if (await verifyDirectVideoBytes(cleanUrl, orig)) {
      return {
        rawUrl: cleanUrl,
        proxyUrl: buildTsProxyUrl(cleanUrl, orig),
        mode: 'direct',
        hostFamily: 'Direct MP4',
      };
    }
    return null;
  }

  if (/byse|vidaraa?\.|vidhide|smoothpre|earnvids|fastream|2vcdn|morencius/i.test(low)) {
    const res = await unpackVidhideToHls(cleanUrl);
    if (res) {
      return {
        rawUrl: res.rawM3u8,
        proxyUrl: res.proxyUrl,
        mode: 'hls',
        hostFamily: /byse/i.test(low) ? 'Byse' : /vidara/i.test(low) ? 'Vidara' : 'VidHide',
      };
    }
  }

  if (/filemoon|streamwish|hlswish|playerwish|embedwish|strwish|swiftplayers|hglink|flaswish|obeywish|sfastwish|cdnwish|asnwish|ahvsh|\.sbs\//i.test(low)) {
    return unpackStreamwishOrFilemoonToHls(cleanUrl, originReferer);
  }

  if (/mp4upload\.com/i.test(low)) {
    const res = await unpackMp4UploadToDirect(cleanUrl);
    if (res) {
      return {
        rawUrl: res.rawMp4,
        proxyUrl: res.proxyUrl,
        mode: 'direct',
        hostFamily: 'MP4Upload',
      };
    }
    return null;
  }

  if (/dood|d000d|do7go|dsvplay|myvidplay/i.test(low)) {
    return unpackDoodStreamToDirect(cleanUrl, originReferer);
  }

  if (/mixdrop|m1xdrop|miixdrop|mxdrop/i.test(low)) {
    return unpackMixDropToDirect(cleanUrl, originReferer);
  }

  if (/voe\./i.test(low)) {
    return unpackVoeToStream(cleanUrl, originReferer);
  }

  if (/vidmoly/i.test(low)) {
    return unpackVidmolyToHls(cleanUrl, originReferer);
  }

  if (/sibnet\.ru|uqload/i.test(low)) {
    return unpackSibnetOrUqloadToDirect(cleanUrl, originReferer);
  }

  // Generic packed-HLS fallback for unknown .sbs / cloud embed mirrors
  return unpackStreamwishOrFilemoonToHls(cleanUrl, originReferer);
}
