function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

/** Prefer final `content`; fall back to reasoning fields when content is empty or very short. */
export function extractOpenAiMessageText(
  message: Record<string, unknown> | null | undefined,
  options?: { minContentChars?: number },
): string {
  if (!message) return '';
  const minContent = options?.minContentChars ?? 1;
  const content = asText(message.content).trim();
  if (content.length >= minContent) return content;
  const reasoning = [
    asText(message.reasoning_content),
    asText(message.reasoning),
  ].find(Boolean);
  if (reasoning) return reasoning.trim();
  return content;
}

export function extractOpenAiDeltaText(delta: Record<string, unknown> | null | undefined): string {
  if (!delta) return '';
  const content = asText(delta.content);
  if (content) return content;
  return [asText(delta.reasoning_content), asText(delta.reasoning)].find(Boolean) || '';
}

export function extractOpenAiChoiceText(choice: Record<string, unknown> | null | undefined): string {
  if (!choice) return '';
  const message = (choice.message && typeof choice.message === 'object' ? choice.message : {}) as Record<string, unknown>;
  const fromMessage = extractOpenAiMessageText(message);
  if (fromMessage) return fromMessage;
  return [
    asText(choice.reasoning_content),
    asText(choice.reasoning),
    asText(choice.text),
  ].find(Boolean)?.trim() || '';
}