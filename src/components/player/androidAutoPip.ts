// Only the mobile shell advertising this bridge consumes these prompts.
// Ordinary browsers and previous APK versions must never display a dialog.
const owners = new Set<symbol>();
function signal(active:boolean) {
  try { window.prompt('__riffan_auto_pip__', active ? '1' : '0'); }
  catch { /* Activity no longer in foreground. */ }
}

export function armAndroidPip() {
  if(typeof window === 'undefined' || !window.navigator.userAgent.includes('RiffanAutoPip/1')) return;
  const owner = Symbol();
  if (!owners.size) signal(true);
  owners.add(owner);
  const release = () => {
    window.removeEventListener('pagehide',release);
    if (owners.delete(owner) && !owners.size) signal(false);
  };
  window.addEventListener('pagehide',release);
  return release;
}
