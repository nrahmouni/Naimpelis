export interface AiChatSseEvent {
  event: string;
  data: string;
}

export function createSseParser() {
  let buffer = '';

  const takeEvents = (flushTail: boolean): AiChatSseEvent[] => {
    const events: AiChatSseEvent[] = [];
    buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    while (true) {
      const splitAt = buffer.indexOf('\n\n');
      if (splitAt < 0) break;
      const raw = buffer.slice(0, splitAt);
      buffer = buffer.slice(splitAt + 2);
      const parsed = parseSseBlock(raw);
      if (parsed) events.push(parsed);
    }
    if (flushTail && buffer.trim()) {
      const parsed = parseSseBlock(buffer);
      buffer = '';
      if (parsed) events.push(parsed);
    }
    return events;
  };

  return {
    push(chunk: string): AiChatSseEvent[] {
      buffer += chunk;
      return takeEvents(false);
    },
    flush(): AiChatSseEvent[] {
      return takeEvents(true);
    },
  };
}

function parseSseBlock(raw: string): AiChatSseEvent | null {
  const lines = raw.split('\n');
  let event = 'message';
  const dataLines: string[] = [];
  let sawField = false;
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    sawField = true;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim() || 'message';
      continue;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (!sawField && !dataLines.length) return null;
  if (!dataLines.length && event === 'message') return null;
  return { event, data: dataLines.join('\n') };
}

export function extractDeltaContent(data: string): string {
  const trimmed = data.trim();
  if (!trimmed || trimmed === '[DONE]') return '';
  try {
    const json = JSON.parse(trimmed) as {
      choices?: Array<{
        delta?: { content?: unknown };
        message?: { content?: unknown };
        text?: unknown;
      }>;
    };
    const choice = json.choices?.[0];
    const delta = choice?.delta?.content;
    if (typeof delta === 'string') return delta;
    if (Array.isArray(delta)) {
      return delta
        .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text || '') : ''))
        .join('');
    }
    return '';
  } catch {
    return '';
  }
}

export function extractFinishReason(data: string): string | null {
  const trimmed = data.trim();
  if (!trimmed || trimmed === '[DONE]') return null;
  try {
    const json = JSON.parse(trimmed) as { choices?: Array<{ finish_reason?: unknown }> };
    const reason = json.choices?.[0]?.finish_reason;
    return typeof reason === 'string' ? reason : null;
  } catch {
    return null;
  }
}
