/** Scroll-follow policy for live conversations: never pull a reader away from older messages. */
export function isNearChatEnd(scrollTop: number, scrollHeight: number, clientHeight: number, threshold = 96): boolean {
  return Math.max(0, scrollHeight - clientHeight - scrollTop) <= threshold;
}
export function countNewChatMessages(ids: readonly string[], previousLastId: string | null): number {
  if (!previousLastId) return 0;
  const previous = ids.lastIndexOf(previousLastId);
  // A replaced history is not proof of new messages.
  return previous < 0 ? 0 : ids.length - previous - 1;
}
