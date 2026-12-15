import { useEffect, useState } from 'react';
import { useForceOfflineMode } from './offlineModeManager';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();
const BOOTED_AS_MUSIC_PWA =
  typeof window !== 'undefined' && /^\/(musica|music)(\/|$)/i.test(window.location.pathname);

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((fn) => fn(globalDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    promptListeners.forEach((fn) => fn(null));
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    globalDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isIPad, setIsIPad] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isSafari, setIsSafari] = useState(false);
  const [isAndroidApkWebView, setIsAndroidApkWebView] = useState(false);

  useEffect(() => {
    const isStandalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const uaRaw = window.navigator.userAgent || '';
    const ua = uaRaw.toLowerCase();
    const touchPoints = window.navigator.maxTouchPoints || 0;
    const detectedIpadOs =
      /ipad/.test(ua) || (/macintosh/.test(ua) && touchPoints > 1);
    const detectedIos = /iphone|ipod/.test(ua) || detectedIpadOs;
    const detectedAndroid = /android/.test(ua);
    const detectedSafari =
      /safari/.test(ua) && !/chrome|crios|fxios|edgios|edg|opr|opera|android/.test(ua);
    const detectedWebView =
      detectedAndroid &&
      (/\bwv\b/.test(ua) || /; wv\)/i.test(uaRaw) || /riffanandroid/i.test(ua));

    setIsIPad(detectedIpadOs);
    setIsIOS(detectedIos);
    setIsAndroid(detectedAndroid);
    setIsSafari(detectedSafari);
    setIsAndroidApkWebView(detectedWebView);

    const listener = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
      if (!ev) {
        const nowStandalone =
          (typeof window.matchMedia === 'function' &&
            window.matchMedia('(display-mode: standalone)').matches) ||
          (window.navigator as unknown as { standalone?: boolean }).standalone === true;
        if (nowStandalone) setIsInstalled(true);
      }
    };

    promptListeners.add(listener);
    if (globalDeferredPrompt) setDeferredPrompt(globalDeferredPrompt);

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      promptListeners.delete(listener);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        globalDeferredPrompt = null;
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isIPad,
    isAndroid,
    isSafari,
    isAndroidApkWebView,
    bootedAsMusic: BOOTED_AS_MUSIC_PWA,
    install,
  };
}

export function useOnlineStatus() {
  const { forceOffline } = useForceOfflineMode();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline && !forceOffline;
}
