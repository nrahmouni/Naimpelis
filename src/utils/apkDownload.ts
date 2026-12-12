export async function triggerApkDownload(apkUrl: string, filename = 'RIFFANTV.apk'): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !apkUrl) return;
  const link = document.createElement('a');
  link.href = apkUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    window.setTimeout(() => {
      link.remove();
    }, 500);
  }
}
