import type { AiChatWebSource } from '../../../shared/aichat';

export interface AiChatStoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  providerUsed?: string;
  modelUsed?: string;
  latencyMs?: number;
  imageDataUrl?: string;
  attachmentNames?: string[];
  webSources?: AiChatWebSource[];
  error?: string;
  fallbackChain?: Array<{ providerId: string; modelId: string; ok: boolean }>;
}

export interface AiChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  presetId: string;
  messages: AiChatStoredMessage[];
}

const STORAGE_KEY = 'riffantv_aichat_threads_v1';

function uid(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createThread(title = 'Nuevo chat'): AiChatThread {
  const now = Date.now();
  return {
    id: uid(),
    title,
    createdAt: now,
    updatedAt: now,
    presetId: 'general',
    messages: [],
  };
}

export function loadThreads(): AiChatThread[] {
  if (typeof localStorage === 'undefined') return [createThread()];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createThread()];
    const parsed = JSON.parse(raw) as AiChatThread[];
    if (!Array.isArray(parsed) || !parsed.length) return [createThread()];
    return parsed
      .filter((thread) => thread && typeof thread.id === 'string')
      .map((thread) => ({
        ...thread,
        messages: Array.isArray(thread.messages) ? thread.messages : [],
      }));
  } catch {
    return [createThread()];
  }
}

function stripOlderImages(threads: AiChatThread[], keepNewest: number): AiChatThread[] {
  let kept = 0;
  return threads.map((thread) => {
    const messages = [...thread.messages];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (!messages[i].imageDataUrl) continue;
      if (kept < keepNewest) {
        kept += 1;
      } else {
        const { imageDataUrl: _omitted, ...rest } = messages[i];
        messages[i] = rest;
      }
    }
    return { ...thread, messages };
  });
}

export function saveThreads(threads: AiChatThread[]): void {
  if (typeof localStorage === 'undefined') return;
  const bounded = threads.slice(0, 40);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripOlderImages(bounded, 3)));
    } catch {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stripOlderImages(bounded, 0)));
      } catch {
        // ignore quota / private mode
      }
    }
  }
}

export function exportThreadMarkdown(
  thread: AiChatThread,
  labels = { exported: 'Exportado desde RiffanTV AICHAT', you: 'Tú' },
): string {
  const lines = [`# ${thread.title}`, '', `_${labels.exported}_`, ''];
  for (const message of thread.messages) {
    lines.push(message.role === 'user' ? `## ${labels.you}` : '## AICHAT');
    if (message.providerUsed || message.modelUsed) {
      lines.push(`_${[message.providerUsed, message.modelUsed, message.latencyMs != null ? `${message.latencyMs} ms` : ''].filter(Boolean).join(' · ')}_`);
    }
    lines.push('', message.content, '');
  }
  return lines.join('\n');
}

export function downloadMarkdown(filename: string, markdown: string): void {
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
