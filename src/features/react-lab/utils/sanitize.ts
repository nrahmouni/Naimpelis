const DANGEROUS_PROTOCOLS = /^(?:javascript|vbscript|data:text\/html|file):/i;

export function sanitizePlainText(input: string, maxLength = 4000): string {
  const normalized = String(input || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\bon[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(?:javascript|vbscript|data:text\/html)\s*:/gi, 'blocked:')
    .trim();
  return normalized.slice(0, maxLength);
}

export function sanitizeCodeSnippet(input: string, maxLength = 2000): string {
  return String(input || '')
    .replace(/\u0000/g, '')
    .slice(0, maxLength);
}

export function sanitizeSafeUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (DANGEROUS_PROTOCOLS.test(trimmed.replace(/\s+/g, ''))) {
    return '#blocked';
  }
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  return '#blocked';
}
