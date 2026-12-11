const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'polygon',
  'polyline',
  'line',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'd',
  'points',
  'transform',
  'offset',
  'stop-color',
  'stop-opacity',
  'id',
  'gradientunits',
]);

const SAFE_ATTR_VALUE_RE = /^[#a-zA-Z0-9(),.\s%+\-_/]+$/;
const SAFE_URL_REF_RE = /^url\(#[a-zA-Z0-9_-]+\)$/;
const MAX_SVG_DEPTH = 12;
const MAX_SVG_NODES = 250;

export function stripUnicodeEmojis(input: string): string {
  return String(input || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isSafeAttrValue(name: string, value: string): boolean {
  const lowerVal = value.trim().toLowerCase();
  if (!lowerVal) return false;
  if (
    lowerVal.includes('javascript:') ||
    lowerVal.includes('vbscript:') ||
    lowerVal.includes('data:') ||
    lowerVal.includes('http://') ||
    lowerVal.includes('https://') ||
    lowerVal.includes('//') ||
    lowerVal.includes('expression(')
  ) {
    return false;
  }
  if (lowerVal.startsWith('url(')) {
    return (name === 'fill' || name === 'stroke') && SAFE_URL_REF_RE.test(value.trim());
  }
  return SAFE_ATTR_VALUE_RE.test(value.trim());
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeViaDomParser(raw: string): string | null {
  if (typeof DOMParser === 'undefined') return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return null;
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return null;

    let visitedNodes = 0;

    const serializeNode = (el: Element, depth: number): string => {
      if (depth > MAX_SVG_DEPTH || visitedNodes >= MAX_SVG_NODES) return '';
      const tag = el.tagName.toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(tag)) return '';
      visitedNodes += 1;
      const attrs: string[] = [];
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        const lowerName = attr.name.toLowerCase();
        if (
          lowerName.startsWith('on') ||
          lowerName.startsWith('xlink:') ||
          lowerName === 'xml:base'
        ) {
          continue;
        }
        if (lowerName === 'href' || lowerName === 'style') continue;
        if (!ALLOWED_SVG_ATTRS.has(lowerName)) continue;
        if (lowerName === 'viewbox') continue;
        if (!isSafeAttrValue(lowerName, attr.value)) continue;
        attrs.push(`${attr.name}="${escapeXmlAttr(attr.value.trim())}"`);
      }
      if (tag === 'svg') {
        attrs.unshift('xmlns="http://www.w3.org/2000/svg"', 'viewBox="0 0 128 128"');
      }
      const children: string[] = [];
      for (let i = 0; i < el.children.length; i++) {
        if (visitedNodes >= MAX_SVG_NODES) break;
        const childOut = serializeNode(el.children[i], depth + 1);
        if (childOut) children.push(childOut);
      }
      const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
      if (children.length === 0) {
        return `<${tag}${attrStr} />`;
      }
      return `<${tag}${attrStr}>${children.join('')}</${tag}>`;
    };

    const output = serializeNode(root, 0);
    return output.includes('<path') ||
      output.includes('<circle') ||
      output.includes('<rect') ||
      output.includes('<polygon') ||
      output.includes('<ellipse')
      ? output
      : null;
  } catch {
    return null;
  }
}

function sanitizeViaRegexAllowlist(raw: string): string | null {
  const match = raw.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let cleaned = match[0]
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<use\b[^>]*\/?>/gi, '')
    .replace(/<image\b[^>]*\/?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const outTokens: string[] = [];
  const tagRe = /<(\/?)([a-zA-Z0-9:_-]+)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(cleaned)) !== null) {
    const isClosing = m[1] === '/';
    const tagName = m[2].toLowerCase();
    const rawAttrs = m[3] || '';
    const isSelfClosing = m[4] === '/';
    if (!ALLOWED_SVG_TAGS.has(tagName)) continue;

    if (isClosing) {
      outTokens.push(`</${tagName}>`);
      continue;
    }

    const safeAttrs: string[] = [];
    if (tagName === 'svg') {
      safeAttrs.push('xmlns="http://www.w3.org/2000/svg"', 'viewBox="0 0 128 128"');
    }

    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(rawAttrs)) !== null) {
      const attrName = am[1];
      const lowerAttr = attrName.toLowerCase();
      const attrVal = am[2] ?? am[3] ?? '';
      if (lowerAttr.startsWith('on')) continue;
      if (lowerAttr === 'href' || lowerAttr === 'xlink:href' || lowerAttr === 'style') continue;
      if (lowerAttr === 'viewbox' || lowerAttr === 'xmlns') continue;
      if (!ALLOWED_SVG_ATTRS.has(lowerAttr)) continue;
      if (!isSafeAttrValue(lowerAttr, attrVal)) continue;
      safeAttrs.push(`${attrName}="${escapeXmlAttr(attrVal.trim())}"`);
    }

    const attrStr = safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : '';
    outTokens.push(`<${tagName}${attrStr}${isSelfClosing ? ' /' : ''}>`);
  }

  const joined = outTokens.join('');
  if (!joined.startsWith('<svg') || !joined.endsWith('</svg>')) return null;
  if (
    !joined.includes('<path') &&
    !joined.includes('<circle') &&
    !joined.includes('<rect') &&
    !joined.includes('<polygon') &&
    !joined.includes('<ellipse')
  ) {
    return null;
  }
  return joined;
}

export function sanitizeSvgMarkup(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 24 || trimmed.length > 12_000) return null;
  const domResult = sanitizeViaDomParser(trimmed);
  if (domResult) return domResult;
  return sanitizeViaRegexAllowlist(trimmed);
}
