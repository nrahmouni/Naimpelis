export interface A11yAnnouncementDetail {
  message: string;
  priority: 'polite' | 'assertive';
}

export interface RiffanCustomEventMap {
  'riffan:a11y-announce': A11yAnnouncementDetail;
  'riffan:open-shortcuts': undefined;
  'riffan:open-install': undefined;
  'riffan:auto-goal-saved': Record<string, unknown>;
  'riffan:auto-goal-var-cancelled': Record<string, unknown>;
  'riffan:match-recap-saved': Record<string, unknown>;
  'riffan:match-snapshot': Record<string, unknown>;
  'riffan:match-goal': Record<string, unknown>;
  'riffan:match-goal-disallowed': Record<string, unknown>;
}

export type RiffanEventName = keyof RiffanCustomEventMap;

export function dispatchRiffanEvent<K extends RiffanEventName>(
  name: K,
  ...args: RiffanCustomEventMap[K] extends undefined ? [] : [detail: RiffanCustomEventMap[K]]
): void {
  if (typeof window === 'undefined') return;
  const detail = args[0];
  window.dispatchEvent(
    detail === undefined ? new CustomEvent(name) : new CustomEvent(name, { detail })
  );
}

export function addRiffanEventListener<K extends RiffanEventName>(
  name: K,
  handler: (detail: RiffanCustomEventMap[K], event: CustomEvent<RiffanCustomEventMap[K]>) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const wrapped = (ev: Event) => {
    const customEv = ev as CustomEvent<RiffanCustomEventMap[K]>;
    handler(customEv.detail, customEv);
  };
  window.addEventListener(name, wrapped);
  return () => window.removeEventListener(name, wrapped);
}
