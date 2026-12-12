interface WebOsWindow extends Window {
  webOS?: unknown;
  PalmSystem?: unknown;
}

export function isWebOsTvRuntime(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const win = window as WebOsWindow;
  if (win.webOS || win.PalmSystem) return true;
  return /Web0S|webOS|NetCast/i.test(navigator.userAgent || '');
}
