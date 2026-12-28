import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import React, { useMemo, useState } from 'react';
import { downloadTextFile, extractDownloadableArtifacts } from './aichatArtifacts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Sanitizado básico de HTML para mitigar XSS en contenido generado por IA.
 * Elimina <script>, <iframe>, <object>, <embed>, <applet>, <style>,
 * atributos de evento on* y URLs javascript:.
 * Nota: para producción se recomienda DOMPurify en lugar de este sanitizador casero.
 */
function sanitizeHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*\/>/gi, '')
    .replace(/<applet\b[^<]*(?:(?!<\/applet>)<[^<]*)*<\/applet>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/\bon\w+\s*=\s*("[^"]*"|'[^']*'|[^>\s]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

function renderInline(text: string): string {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code class="aichat-inline-code">$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>',
  );
  return html;
}

function renderTable(block: string): string {
  const rows = block
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length < 2) return `<p>${renderInline(block)}</p>`;
  const split = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  const header = split(rows[0]);
  const body = rows.slice(2).map(split);
  return `<div class="aichat-table-wrap"><table><thead><tr>${header
    .map((cell) => `<th>${renderInline(cell)}</th>`)
    .join('')}</tr></thead><tbody>${body
    .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

function markdownToHtml(source: string, uiLang: AppLanguage): string {
  const artifacts = extractDownloadableArtifacts(source);
  const fences: string[] = [];
  let artifactCursor = 0;
  let text = source.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (_all, info: string, code: string) => {
    const idx = fences.length;
    const cleanedCode = code.replace(/\n$/, '');
    const artifact = cleanedCode.trim() ? artifacts[artifactCursor++] : undefined;
    const rawInfo = String(info || '').trim();
    const label = artifact?.filename && (rawInfo.includes(':') || rawInfo.includes('.'))
      ? artifact.filename
      : rawInfo || pickLang(uiLang, { es: 'código', ca: 'codi', en: 'code' });
    const downloadLabel = pickLang(uiLang, { es: 'Descargar', ca: 'Descarregar', en: 'Download' });
    const copyLabel = pickLang(uiLang, { es: 'Copiar', ca: 'Copiar', en: 'Copy' });
    const downloadBtn = artifact
      ? `<button type="button" data-download-code="${idx}" data-filename="${escapeHtml(artifact.filename)}">${escapeHtml(downloadLabel)}</button>`
      : '';
    fences.push(
      `<div class="aichat-code" data-code-index="${idx}"><div class="aichat-code-bar"><span class="truncate">${escapeHtml(
        label,
      )}</span><div class="aichat-code-actions">${downloadBtn}<button type="button" data-copy-code="${idx}">${escapeHtml(copyLabel)}</button></div></div><pre><code>${escapeHtml(
        cleanedCode,
      )}</code></pre></div>`,
    );
    return `\u0000FENCE${idx}\u0000`;
  });

  const blocks = text.split(/\n{2,}/);
  const html = blocks
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      if (/^\u0000FENCE\d+\u0000$/.test(trimmed)) return trimmed;
      if (/^\|.+\|$/m.test(trimmed) && /\n\|?\s*-+/.test(trimmed)) return renderTable(trimmed);
      if (/^### /.test(trimmed)) return `<h3>${renderInline(trimmed.slice(4))}</h3>`;
      if (/^## /.test(trimmed)) return `<h2>${renderInline(trimmed.slice(3))}</h2>`;
      if (/^# /.test(trimmed)) return `<h1>${renderInline(trimmed.slice(2))}</h1>`;
      if (/^[-*] /.test(trimmed)) {
        const items = trimmed
          .split('\n')
          .map((line) => line.replace(/^[-*] /, ''))
          .map((line) => `<li>${renderInline(line)}</li>`)
          .join('');
        return `<ul>${items}</ul>`;
      }
      if (/^\d+\. /.test(trimmed)) {
        const items = trimmed
          .split('\n')
          .map((line) => line.replace(/^\d+\. /, ''))
          .map((line) => `<li>${renderInline(line)}</li>`)
          .join('');
        return `<ol>${items}</ol>`;
      }
      return `<p>${renderInline(trimmed).replace(/\n/g, '<br/>')}</p>`;
    })
    .join('');

  return html.replace(/\u0000FENCE(\d+)\u0000/g, (_all, idx: string) => fences[Number(idx)] || '');
}

export const AiChatMarkdown: React.FC<{ content: string; lang?: AppLanguage }> = ({ content, lang = 'es' }) => {
  const html = useMemo(() => markdownToHtml(content || '', lang), [content, lang]);
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div
      className="aichat-md"
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        const downloadButton = target?.closest<HTMLButtonElement>('[data-download-code]');
        if (downloadButton) {
          const wrap = downloadButton.closest('.aichat-code');
          const code = wrap?.querySelector('code')?.textContent || '';
          const filename = downloadButton.dataset.filename || 'archivo.txt';
          downloadTextFile(filename, code);
          return;
        }
        const button = target?.closest<HTMLButtonElement>('[data-copy-code]');
        if (!button) return;
        const wrap = button.closest('.aichat-code');
        const code = wrap?.querySelector('code')?.textContent || '';
        void navigator.clipboard.writeText(code).then(() => {
          setCopied(button.dataset.copyCode || '1');
          window.setTimeout(() => setCopied(null), 1400);
        });
      }}
    >
      <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
      {copied ? <span className="sr-only">{pickLang(lang, { es: 'Código copiado', ca: 'Codi copiat', en: 'Code copied' })}</span> : null}
    </div>
  );
};
