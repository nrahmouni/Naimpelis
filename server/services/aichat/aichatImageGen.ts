// Pure helpers for AICHAT text-to-image intent detection, prompt normalization,
// Cloudflare Workers AI image payload decoding, and SSE stream synthesis.

const SLASH_COMMAND_RE = /^\/(?:img|image|imagen|imatge|draw|dibujar?|generar?)\b\s*/i;

// Non-generation requests that happen to mention images or generation tools.
const EXCLUSION_RE =
  /\b(?:explica|explicame|explícame|explain|como funciona|cómo funciona|com funciona|how does|que es|qué es|què és|what is|describe|descriu|analiza|analitza|analyze|escribe un prompt|escriu un prompt|write a prompt|prompt para|prompt per a|prompt for|codigo|código|codi|code|svg|html|css|funcion|función|funció|script|base64|formato|format)\b/i;

// Explicit verb + visual artifact patterns across ES, CA, and EN.
const CREATE_VERB =
  '(?:crea(?:me|r)?|genera(?:me|r)?|haz(?:me)?|fes(?:-?me)?|pinta(?:me|r)?|dibuja(?:me|r)?|dibuixa(?:\'?m|r)?|ilustra(?:me|r)?|il[·.]?lustra(?:\'?m|r)?|dise[ñn]a(?:me|r)?|disseny[ae](?:\'?m|r)?|renderiza(?:r)?|create|generate|make(?:\\s+me)?|draw(?:\\s+me)?|paint(?:\\s+me)?|illustrate|render|design)';

const VISUAL_NOUN =
  '(?:imagen|im[aá]genes|imatge|imatges|foto|fotos|fotograf[ií]a|dibujo|dibuix|ilustraci[oó]n|il[·.]?lustraci[oó]|retrato|retrat|fondo(?:\\s+de\\s+pantalla)?|wallpaper|logo|logotipo|icono|icona|avatar|p[oó]ster|cartel|cartell|caricatura|boceto|esb[oó]s|image|picture|photo|photograph|drawing|illustration|portrait|artwork|art|icon|poster|sketch)';

const VERB_THEN_NOUN_RE = new RegExp(
  `\\b${CREATE_VERB}\\b(?:\\s+(?:un|una|unos|unas|el|la|los|las|a|an|the|me|new|nueva|nuevo|nova|nou|realista|realistic|bonita|bonito|simple|minimalista|epic|épica)){0,4}\\s+${VISUAL_NOUN}\\b`,
  'i',
);

// Direct drawing commands without an explicit noun, e.g. "dibújame un perro", "draw a cat".
const DIRECT_DRAW_RE =
  /^\s*(?:por favor[,\s]+|please[,\s]+|si us plau[,\s]+)?(?:dib[uú]jame|dibuja|dibuixa(?:'?m)?|p[ií]ntame|pinta|draw(?:\s+me)?|paint(?:\s+me)?)\s+(?:un|una|el|la|los|las|a|an|the)\s+\S+/i;

// Leading command phrase stripped when building the clean prompt sent to FLUX.
const LEADING_COMMAND_RE = new RegExp(
  `^\\s*(?:por favor[,\\s]+|please[,\\s]+|si us plau[,\\s]+)?${CREATE_VERB}(?:\\s+(?:un|una|unos|unas|el|la|los|las|a|an|the|me))?\\s+(?:${VISUAL_NOUN})(?:\\s+(?:de|del|d'|sobre|con|amb|of|showing|with|featuring))?\\s*[:,-]?\\s*`,
  'i',
);

const LEADING_DRAW_RE =
  /^\s*(?:por favor[,\s]+|please[,\s]+|si us plau[,\s]+)?(?:dib[uú]jame|dibuja|dibuixa(?:'?m)?|p[ií]ntame|pinta|draw(?:\s+me)?|paint(?:\s+me)?)\s*[:,-]?\s*/i;

export function detectImageGenerationIntent(rawPrompt: string): boolean {
  const prompt = rawPrompt.trim();
  if (prompt.length < 4 || prompt.length > 1500) return false;
  if (SLASH_COMMAND_RE.test(prompt)) return true;
  if (EXCLUSION_RE.test(prompt)) return false;
  if (VERB_THEN_NOUN_RE.test(prompt)) return true;
  if (DIRECT_DRAW_RE.test(prompt)) return true;
  return false;
}

export function extractImagePrompt(rawPrompt: string): string {
  const trimmed = rawPrompt.trim();
  if (!trimmed) return '';
  let cleaned = trimmed;
  if (SLASH_COMMAND_RE.test(cleaned)) {
    cleaned = cleaned.replace(SLASH_COMMAND_RE, '').trim();
  } else if (LEADING_COMMAND_RE.test(cleaned)) {
    cleaned = cleaned.replace(LEADING_COMMAND_RE, '').trim();
  } else if (LEADING_DRAW_RE.test(cleaned)) {
    cleaned = cleaned.replace(LEADING_DRAW_RE, '').trim();
  }
  const result = cleaned.length >= 3 ? cleaned : trimmed;
  return result.slice(0, 1000);
}

export function detectImageMime(buf: Buffer, fallbackMime = 'image/jpeg'): string {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  const normalized = fallbackMime.toLowerCase().split(';')[0].trim();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if (/^image\/(?:jpeg|png|webp|gif)$/.test(normalized)) return normalized;
  return 'image/jpeg';
}

function hasKnownImageMagic(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
  return isPng || isJpeg || isWebp || isGif;
}

const MIN_IMAGE_BYTES = 64;

export function decodeCloudflareImageToDataUrl(contentType: string, body: Buffer): string | null {
  if (!body || body.length < MIN_IMAGE_BYTES) return null;
  const type = contentType.toLowerCase();
  if (type.startsWith('image/')) {
    const mime = detectImageMime(body, type);
    return `data:${mime};base64,${body.toString('base64')}`;
  }
  if (hasKnownImageMagic(body)) {
    const mime = detectImageMime(body);
    return `data:${mime};base64,${body.toString('base64')}`;
  }

  const asText = body.toString('utf8').trim();
  if (!asText.startsWith('{') && !asText.startsWith('[')) return null;
  try {
    const json = JSON.parse(asText) as {
      result?: { image?: string } | string;
      image?: string;
    };
    const raw = (typeof json.result === 'string' ? json.result : json.result?.image) || json.image || '';
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const dataUrlMatch = raw.trim().match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    const fallbackMime = dataUrlMatch ? dataUrlMatch[1] : 'image/jpeg';
    const b64 = (dataUrlMatch ? dataUrlMatch[2] : raw).replace(/\s+/g, '');
    if (!b64) return null;
    const decoded = Buffer.from(b64, 'base64');
    if (decoded.length < MIN_IMAGE_BYTES) return null;
    const mime = detectImageMime(decoded, fallbackMime);
    return `data:${mime};base64,${decoded.toString('base64')}`;
  } catch {
    return null;
  }
}

export function buildImageSseStream(opts: { dataUrl: string; replyText: string }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`event: image\ndata: ${JSON.stringify({ imageDataUrl: opts.dataUrl })}\n\n`));
      const deltaChunk = {
        choices: [{ delta: { content: opts.replyText }, finish_reason: 'stop' }],
      };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(deltaChunk)}\n\n`));
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
}
