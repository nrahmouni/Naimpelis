import { useEffect } from 'react';

let suppressCount = 0;

function syncBodyAttribute(): void {
  if (typeof document === 'undefined') return;
  if (suppressCount > 0) {
    document.body.setAttribute('data-suppress-floating-bubble', 'true');
  } else {
    document.body.removeAttribute('data-suppress-floating-bubble');
  }
}

export function useSuppressFloatingBubble(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    suppressCount += 1;
    syncBodyAttribute();
    return () => {
      suppressCount = Math.max(0, suppressCount - 1);
      syncBodyAttribute();
    };
  }, [active]);
}
