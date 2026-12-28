import JSZip from 'jszip';

export interface AiChatDownloadableArtifact {
  index: number;
  filename: string;
  language: string;
  content: string;
}

const LANG_TO_EXT: Record<string, string> = {
  json: 'json',
  jsonl: 'jsonl',
  md: 'md',
  markdown: 'md',
  srt: 'srt',
  vtt: 'vtt',
  txt: 'txt',
  text: 'txt',
  csv: 'csv',
  tsv: 'tsv',
  yaml: 'yaml',
  yml: 'yml',
  xml: 'xml',
  html: 'html',
  css: 'css',
  js: 'js',
  javascript: 'js',
  ts: 'ts',
  typescript: 'ts',
  tsx: 'tsx',
  jsx: 'jsx',
  py: 'py',
  python: 'py',
  sh: 'sh',
  bash: 'sh',
  sql: 'sql',
};

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = raw
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 96);
  return cleaned || 'artifact.txt';
}

function inferFilenameFromHeader(infoString: string, precedingLine: string, content: string, index: number): { filename: string; language: string } {
  const info = infoString.trim();
  let language = '';
  let explicitName = '';

  const colonMatch = info.match(/^([a-zA-Z0-9_+-]+):([^\s]+)$/);
  if (colonMatch) {
    language = colonMatch[1].toLowerCase();
    explicitName = colonMatch[2];
  } else {
    const spaceMatch = info.match(/^([a-zA-Z0-9_+-]+)\s+(?:filename=|file=)?([^\s]+)$/);
    if (spaceMatch && spaceMatch[2].includes('.')) {
      language = spaceMatch[1].toLowerCase();
      explicitName = spaceMatch[2];
    } else if (info.includes('.')) {
      explicitName = info;
      language = info.split('.').pop()?.toLowerCase() || '';
    } else {
      language = info.toLowerCase();
    }
  }

  if (!explicitName) {
    const commentMatch = content.match(/^\s*(?:\/\/|#|<!--)\s*(?:file(?:name)?\s*:\s*)?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]{1,8})/i);
    if (commentMatch) explicitName = commentMatch[1];
  }

  if (!explicitName && precedingLine) {
    const headingMatch = precedingLine.match(/[`*#:\s]([a-zA-Z0-9_-]+\.(?:json|md|srt|vtt|txt|csv|yaml|yml|xml|html|css|js|ts|tsx|py|sql|sh))[`*:\s]*$/i);
    if (headingMatch) explicitName = headingMatch[1];
  }

  const ext = LANG_TO_EXT[language] || (language && /^[a-z0-9]{1,6}$/.test(language) ? language : 'txt');
  const filename = explicitName
    ? sanitizeDownloadFilename(explicitName)
    : `aichat-archivo-${index + 1}.${ext}`;

  return { filename, language: language || ext };
}

export function extractDownloadableArtifacts(markdown: string): AiChatDownloadableArtifact[] {
  const artifacts: AiChatDownloadableArtifact[] = [];
  const usedNames = new Map<string, number>();
  const regex = /```([^\n`]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(markdown)) !== null) {
    const info = match[1] || '';
    const rawCode = (match[2] || '').replace(/\n$/, '');
    if (!rawCode.trim()) continue;

    const before = markdown.slice(Math.max(0, match.index - 220), match.index);
    const precedingLines = before.split('\n').map((line) => line.trim()).filter(Boolean);
    const precedingLine = precedingLines[precedingLines.length - 1] || '';

    const index = artifacts.length;
    const { filename: baseName, language } = inferFilenameFromHeader(info, precedingLine, rawCode, index);
    const seen = usedNames.get(baseName) || 0;
    usedNames.set(baseName, seen + 1);
    const filename = seen === 0
      ? baseName
      : baseName.replace(/(\.[^.]+)$/, `-${seen + 1}$1`);

    artifacts.push({ index, filename, language, content: rawCode });
  }

  return artifacts;
}

export function downloadTextFile(filename: string, content: string): void {
  const safeName = sanitizeDownloadFilename(filename);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.click();
  URL.revokeObjectURL(url);
}

export async function downloadArtifactsAsZip(
  artifacts: AiChatDownloadableArtifact[],
  zipFilename = 'aichat-archivos.zip',
): Promise<void> {
  if (!artifacts.length) return;
  const zip = new JSZip();
  for (const item of artifacts) {
    zip.file(sanitizeDownloadFilename(item.filename), item.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeDownloadFilename(zipFilename);
  link.click();
  URL.revokeObjectURL(url);
}
