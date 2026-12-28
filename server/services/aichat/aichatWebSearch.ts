import type { AiChatWebSource } from '../../../shared/aichat.ts';

export interface AiChatWebSearchResult {
  query: string;
  provider: 'groq-browser' | 'direct-web' | 'none';
  summary: string;
  sources: AiChatWebSource[];
}

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_WEB_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const MAX_SOURCES = 6;
const MAX_SUMMARY_CHARS = 4_500;
const MAX_SNIPPET_CHARS = 320;

let fetchImpl: typeof fetch = fetch;

export function setAiChatWebSearchFetchForTests(next: typeof fetch | null): void {
  fetchImpl = next ?? fetch;
}

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function dedupeSources(items: AiChatWebSource[]): AiChatWebSource[] {
  const seen = new Set<string>();
  const out: AiChatWebSource[] = [];
  for (const item of items) {
    const url = safeHttpUrl(item.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title: String(item.title || url).replace(/\s+/g, ' ').trim().slice(0, 140),
      url,
      snippet: item.snippet ? String(item.snippet).replace(/\s+/g, ' ').trim().slice(0, MAX_SNIPPET_CHARS) : undefined,
    });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

function extractUrlsFromText(text: string): AiChatWebSource[] {
  const matches = text.match(/https?:\/\/[^\s)\]>,"']+/g) || [];
  return matches.map((raw) => {
    const clean = raw.replace(/[.,;:!?]+$/, '');
    let host = clean;
    try {
      host = new URL(clean).hostname.replace(/^www\./, '');
    } catch {
      // keep raw
    }
    return { title: host, url: clean };
  });
}

async function searchWithGroqBrowser(query: string, signal?: AbortSignal): Promise<AiChatWebSearchResult | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  for (const model of GROQ_WEB_MODELS) {
    const timeout = AbortSignal.timeout(18_000);
    const reqSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const response = await fetchImpl(GROQ_CHAT_URL, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 900,
          reasoning_effort: 'low',
          tools: [{ type: 'browser_search' }],
          messages: [
            {
              role: 'system',
              content:
                'Use browser_search to gather accurate, up-to-date facts for the user query. Return concise bullet facts with dates, numbers, and source URLs. Do not fabricate URLs.',
            },
            {
              role: 'user',
              content: query,
            },
          ],
        }),
        signal: reqSignal,
      });

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        continue;
      }

      const data = (await response.json()) as {
        choices?: Array<{
          message?: {
            content?: string;
            executed_tools?: Array<{
              search_results?: {
                results?: Array<{ title?: string; url?: string; content?: string }>;
              };
            }>;
          };
        }>;
      };
      const message = data.choices?.[0]?.message;
      const summary = String(message?.content || '').trim().slice(0, MAX_SUMMARY_CHARS);
      const collected: AiChatWebSource[] = [];

      for (const tool of message?.executed_tools || []) {
        for (const row of tool.search_results?.results || []) {
          if (row.url) {
            collected.push({
              title: String(row.title || row.url),
              url: String(row.url),
              snippet: row.content ? String(row.content) : undefined,
            });
          }
        }
      }
      if (summary) collected.push(...extractUrlsFromText(summary));
      const sources = dedupeSources(collected);
      if (summary || sources.length) {
        return {
          query,
          provider: 'groq-browser',
          summary,
          sources,
        };
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return null;
}

async function searchDuckDuckGoHtml(query: string, signal?: AbortSignal): Promise<AiChatWebSource[]> {
  const timeout = AbortSignal.timeout(8_000);
  const reqSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetchImpl(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      method: 'GET',
      redirect: 'error',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RiffanTV-AiChat/1.0)',
        Accept: 'text/html',
      },
      signal: reqSignal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return [];
    }
    const html = await response.text();
    const results: AiChatWebSource[] = [];
    const anchorRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    const snippets: string[] = [];
    let sMatch: RegExpExecArray | null;
    while ((sMatch = snippetRe.exec(html)) !== null) {
      snippets.push(stripTags(sMatch[1] || sMatch[2] || ''));
    }

    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = anchorRe.exec(html)) !== null && results.length < MAX_SOURCES) {
      let href = decodeHtmlEntities(match[1] || '');
      const uddg = href.match(/[?&]uddg=([^&]+)/);
      if (uddg) {
        try {
          href = decodeURIComponent(uddg[1]);
        } catch {
          // keep href
        }
      }
      const title = stripTags(match[2] || '');
      const url = safeHttpUrl(href);
      if (url && title) {
        results.push({ title, url, snippet: snippets[idx] });
      }
      idx += 1;
    }
    return results;
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
}

async function searchWikipedia(query: string, signal?: AbortSignal): Promise<AiChatWebSource[]> {
  const timeout = AbortSignal.timeout(7_000);
  const reqSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const qs = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: '3',
      utf8: '1',
      format: 'json',
    });
    const response = await fetchImpl(`https://es.wikipedia.org/w/api.php?${qs.toString()}`, {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': 'RiffanTV-AiChat/1.0' },
      signal: reqSignal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return [];
    }
    const data = (await response.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    return (data.query?.search || [])
      .filter((row) => typeof row.title === 'string' && row.title.trim())
      .map((row) => ({
        title: `${row.title} — Wikipedia`,
        url: `https://es.wikipedia.org/wiki/${encodeURIComponent(String(row.title).replace(/ /g, '_'))}`,
        snippet: row.snippet ? stripTags(row.snippet) : undefined,
      }));
  } catch (error) {
    if (signal?.aborted) throw error;
    return [];
  }
}

export async function runAiChatWebSearch(query: string, signal?: AbortSignal): Promise<AiChatWebSearchResult> {
  const cleanQuery = query.replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!cleanQuery) {
    return { query: '', provider: 'none', summary: '', sources: [] };
  }

  const groqResult = await searchWithGroqBrowser(cleanQuery, signal);
  if (groqResult && (groqResult.summary || groqResult.sources.length)) {
    return groqResult;
  }

  const [ddg, wiki] = await Promise.all([
    searchDuckDuckGoHtml(cleanQuery, signal),
    searchWikipedia(cleanQuery, signal),
  ]);
  const sources = dedupeSources([...ddg, ...wiki]);
  if (!sources.length) {
    return { query: cleanQuery, provider: 'none', summary: '', sources: [] };
  }
  const summary = sources
    .map((src, i) => `[${i + 1}] ${src.title} (${src.url})${src.snippet ? `: ${src.snippet}` : ''}`)
    .join('\n')
    .slice(0, MAX_SUMMARY_CHARS);
  return { query: cleanQuery, provider: 'direct-web', summary, sources };
}

export function formatWebSearchForContext(result: AiChatWebSearchResult): string {
  if (!result.summary && !result.sources.length) return '';
  const lines = [
    `[INVESTIGACIÓN WEB EN TIEMPO REAL — consulta: "${result.query}"]`,
    'Usa estos datos verificados de internet para responder con precisión y cita las fuentes relevantes sin inventar enlaces.',
  ];
  if (result.summary) {
    lines.push(result.summary);
  }
  if (result.sources.length) {
    lines.push(
      'Fuentes:\n' +
        result.sources
          .map((src, index) => `[${index + 1}] ${src.title} — ${src.url}${src.snippet ? ` (${src.snippet})` : ''}`)
          .join('\n'),
    );
  }
  return lines.join('\n\n');
}
