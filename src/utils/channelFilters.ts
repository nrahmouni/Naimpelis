const DIVIDER_PATTERNS = [
  /^[-=_*•·|│┃─━═#<>[\](){}\s]+$/,
  /^={2,}.*={2,}$/,
  /^-{2,}.*-{2,}$/,
  /^\*{2,}.*\*{2,}$/,
  /^#{2,}.*#{2,}$/,
  /^(?:separator|divider|section|category|header|---)$/i,
];

export function isDividerPlaceholderChannelName(name?: string | null): boolean {
  const trimmed = String(name || '').trim();
  if (!trimmed) return true;
  return DIVIDER_PATTERNS.some((re) => re.test(trimmed));
}
