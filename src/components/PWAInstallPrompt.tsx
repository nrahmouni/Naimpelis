import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { RiffanDownloadIcon } from './ui/RiffanIcons';
import { AppLanguage } from '../types';
import { useOnlineStatus, usePWAInstall } from '../utils/usePWAInstall';
import { useForceOfflineMode } from '../utils/offlineModeManager';
import { triggerHaptic } from '../utils/haptics';
import { triggerApkDownload } from '../utils/apkDownload';
import { pickLang } from '../utils/i18n';
import {
  buildEpgXmlUrl,
  buildM3uPlaylistUrl,
  buildTvPairingUrl,
  isSmartTvBrowser,
} from '../utils/shortLink';
import { BottomSheet } from './ui/DesignSystem';
import {
  STATIC_CHANNELS_CATALOG,
  type SmartTvChannelInfo,
} from './pwa/smartTvCatalogData';
import { PwaInstallMainOptions } from './pwa/PwaInstallMainOptions';
import { PwaSmartTvGuideSection } from './pwa/PwaSmartTvGuideSection';

export type { SmartTvChannelInfo };

interface PWAInstallButtonProps {
  lang: AppLanguage;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showSheet, setShowSheet] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    triggerHaptic('medium');
    if (isInstallable) {
      await install();
      return;
    }
    setShowSheet(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`min-h-12 ${
          compact ? 'px-3' : 'px-4'
        } rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
      >
        <RiffanDownloadIcon size={16} />
        <span>
          {pickLang(lang, {
            es: 'Instalar RiffanTV (Smart TV & App)',
            ca: 'Instal·lar RiffanTV (Smart TV & App)',
            en: 'Install RiffanTV (Smart TV & App)',
          })}
        </span>
      </button>

      <PWAInstallOptionsSheet
        isOpen={showSheet}
        onClose={() => setShowSheet(false)}
        lang={lang}
        isIOS={isIOS}
        isAndroid={isAndroid}
      />
    </>
  );
};

export interface PWAInstallOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLanguage;
  isIOS?: boolean;
  isAndroid?: boolean;
  initialSection?: 'main' | 'samsung_tizen';
}

export const PWAInstallOptionsSheet: React.FC<PWAInstallOptionsSheetProps> = ({
  isOpen,
  onClose,
  lang,
  isIOS: propIsIos,
  isAndroid: propIsAndroid,
  initialSection = 'main',
}) => {
  const pwa = usePWAInstall();
  const isIOS = propIsIos ?? pwa.isIOS;
  const isAndroid = propIsAndroid ?? pwa.isAndroid;
  const isTvDevice = typeof window !== 'undefined' && isSmartTvBrowser();

  const [viewingSection, setViewingSection] = useState<'main' | 'samsung_tizen'>(initialSection);
  const [tizenTab, setTizenTab] = useState<'guide' | 'channels' | 'urls'>('guide');
  const [apkDownloading, setApkDownloading] = useState<'mobile' | 'tv' | null>(null);
  const [apkDone, setApkDone] = useState<'mobile' | 'tv' | null>(null);
  const [apkError, setApkError] = useState<string | null>(null);
  const [showWebSteps, setShowWebSteps] = useState(false);

  const [copiedType, setCopiedType] = useState<'m3u' | 'epg' | 'tv' | null>(null);
  const [channelSearch, setChannelSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [dynamicChannels, setDynamicChannels] = useState<SmartTvChannelInfo[]>(STATIC_CHANNELS_CATALOG);
  const [totalCount, setTotalCount] = useState<number>(STATIC_CHANNELS_CATALOG.length);
  const copiedTimerRef = useRef<number | null>(null);
  const apkDoneTimerRef = useRef<number | null>(null);
  const displayTotal = totalCount > STATIC_CHANNELS_CATALOG.length ? totalCount : 900;

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      if (apkDoneTimerRef.current !== null) window.clearTimeout(apkDoneTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setViewingSection(initialSection);
    } else {
      setCopiedType(null);
      setChannelSearch('');
      setSelectedCategory('all');
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!isOpen) return;
    let isCancelled = false;

    fetch('/api/iptv/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!isCancelled && data?.ok && Array.isArray(data.channels) && data.channels.length > 0) {
          setDynamicChannels(data.channels);
          setTotalCount(data.totalChannels || data.channels.length);
        }
      })
      .catch(() => {
        // Fallback to static catalog
      });

    return () => {
      isCancelled = true;
    };
  }, [isOpen]);

  const recommendedDevice: 'android' | 'ios' | 'tv' | 'samsung' | 'web' = isTvDevice
    ? 'tv'
    : isAndroid
    ? 'android'
    : isIOS
    ? 'ios'
    : 'web';

  const m3uUrl = buildM3uPlaylistUrl(false);
  const m3uDownloadUrl = buildM3uPlaylistUrl(true);
  const epgUrl = buildEpgXmlUrl(false);
  const epgDownloadUrl = buildEpgXmlUrl(true);
  const tvReceiverUrl = buildTvPairingUrl();

  const handleCopy = async (text: string, type: 'm3u' | 'epg' | 'tv') => {
    triggerHaptic('medium');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const el = document.createElement('textarea');
        el.value = text;
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedType(type);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedType(null);
      }, 2500);
    } catch {
      // Fallback
    }
  };

  const handleDownloadApk = async (
    flavor: 'mobile' | 'tv',
    url: string,
    filename: string
  ) => {
    if (apkDownloading) return;
    triggerHaptic('medium');
    setApkDownloading(flavor);
    setApkError(null);
    const res = await triggerApkDownload(url, filename);
    setApkDownloading(null);
    if (res.ok) {
      setApkDone(flavor);
      if (apkDoneTimerRef.current !== null) window.clearTimeout(apkDoneTimerRef.current);
      apkDoneTimerRef.current = window.setTimeout(() => {
        apkDoneTimerRef.current = null;
        setApkDone(null);
      }, 3000);
    } else {
      setApkError(
        res.error ||
          pickLang(lang, {
            es: 'No se pudo iniciar la descarga',
            ca: 'No s’ha pogut iniciar la descàrrega',
            en: 'Could not start download',
          })
      );
    }
  };

  const handleInstallWeb = async () => {
    triggerHaptic('medium');
    if (pwa.isInstallable) {
      await pwa.install();
      return;
    }
    setShowWebSteps((v) => !v);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      lang={lang}
      maxWidth={viewingSection === 'samsung_tizen' ? 'sm:max-w-xl' : 'sm:max-w-md'}
      icon={<RiffanDownloadIcon size={20} />}
      title={
        viewingSection === 'samsung_tizen'
          ? pickLang(lang, {
              es: 'IPTV Smart TV · Lista M3U y EPG XML',
              ca: 'IPTV Smart TV · Llista M3U i EPG XML',
              en: 'IPTV Smart TV · M3U & EPG XML Guide',
              zh: 'IPTV 智能电视 · M3U 列表与 EPG 指南',
            })
          : pickLang(lang, {
              es: 'Instalar RiffanTV',
              ca: 'Instal·lar RiffanTV',
              en: 'Install RiffanTV',
              zh: '安装 RiffanTV',
            })
      }
      subtitle={
        viewingSection === 'samsung_tizen'
          ? pickLang(lang, {
              es: `Lista M3U con +${displayTotal} canales, guía EPG XML y tutorial de instalación`,
              ca: `Llista M3U amb +${displayTotal} canals, guia EPG XML i tutorial d’instal·lació`,
              en: `M3U playlist with ${displayTotal}+ channels, EPG XML guide & setup tutorial`,
              zh: `提供 ${displayTotal}+ 频道 M3U 播放列表与 EPG XML 电子节目指南`,
            })
          : pickLang(lang, {
              es: 'Elige tu Smart TV, Android APK, Google TV o navegador',
              ca: 'Tria la teva Smart TV, Android APK, Google TV o navegador',
              en: 'Choose your Smart TV, Android APK, Google TV, or browser',
              zh: '选择您的设备随时快速访问',
            })
      }
    >
      {viewingSection === 'main' ? (
        <PwaInstallMainOptions
          lang={lang}
          recommendedDevice={recommendedDevice}
          isIOS={isIOS}
          isInstallable={pwa.isInstallable}
          apkDownloading={apkDownloading}
          apkDone={apkDone}
          apkError={apkError}
          showWebSteps={showWebSteps}
          onSelectSamsungTizen={() => setViewingSection('samsung_tizen')}
          onDownloadApk={(flavor, url, filename) => void handleDownloadApk(flavor, url, filename)}
          onInstallPwa={async () => {
            triggerHaptic('medium');
            await pwa.install();
          }}
          onInstallWeb={() => void handleInstallWeb()}
        />
      ) : (
        <PwaSmartTvGuideSection
          lang={lang}
          totalCount={totalCount}
          dynamicChannels={dynamicChannels}
          tizenTab={tizenTab}
          onChangeTizenTab={setTizenTab}
          channelSearch={channelSearch}
          onChangeChannelSearch={setChannelSearch}
          selectedCategory={selectedCategory}
          onChangeSelectedCategory={setSelectedCategory}
          copiedType={copiedType}
          m3uUrl={m3uUrl}
          m3uDownloadUrl={m3uDownloadUrl}
          epgUrl={epgUrl}
          epgDownloadUrl={epgDownloadUrl}
          tvReceiverUrl={tvReceiverUrl}
          onCopy={(text, type) => void handleCopy(text, type)}
          onBack={() => setViewingSection('main')}
        />
      )}
    </BottomSheet>
  );
};

export const OfflineIndicator: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  const { forceOffline, blockedCount, setForceOffline } = useForceOfflineMode();

  if (forceOffline) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        data-testid="force-offline-banner"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[150] max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-lg bg-amber-400/96 border border-amber-200/60 px-3.5 py-2 text-xs font-bold text-zinc-950 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
      >
        <WifiOff className="w-4 h-4 text-zinc-950 shrink-0" />
        <span className="leading-snug truncate">
          {pickLang(lang, {
            es: 'Modo solo sin conexión activo · Red desactivada',
            ca: 'Mode només sense connexió actiu · Xarxa desactivada',
            en: 'Offline-only mode active · Network disabled',
            rif: 'Amekra n war internet yermed · Aẓeṭṭa yeḥbes',
            zh: '仅离线模式已启用 · 已禁用网络请求',
          })}
          {blockedCount > 0 ? ` (${blockedCount})` : ''}
        </span>
        <button
          type="button"
          data-testid="force-offline-disable-btn"
          onClick={() => {
            triggerHaptic('light');
            setForceOffline(false);
          }}
          className="px-2.5 py-1 rounded-lg bg-zinc-950 text-amber-300 text-[11px] font-bold hover:bg-zinc-900 cursor-pointer whitespace-nowrap shrink-0"
        >
          {pickLang(lang, {
            es: 'Activar red',
            ca: 'Activar xarxa',
            en: 'Go Online',
            rif: 'Rred internet',
            zh: '恢复网络',
          })}
        </button>
      </div>
    );
  }

  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[125] max-w-[calc(100vw-1.5rem)] flex items-center gap-2.5 rounded-xl bg-amber-400/96 border border-amber-200/60 px-4 py-2 text-[13px] font-bold text-zinc-950 shadow-2xl"
    >
      <WifiOff className="w-4 h-4 text-zinc-950 shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        {pickLang(lang, {
          es: 'Sin conexión — revisa tu red',
          ca: 'Sense connexió — revisa la xarxa',
          en: 'Offline — check your connection',
          zh: '已离线 — 请检查网络',
        })}
      </span>
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          window.location.reload();
        }}
        className="min-h-9 px-3 rounded-lg bg-zinc-950 text-amber-300 text-xs font-bold hover:bg-zinc-900 cursor-pointer whitespace-nowrap shrink-0"
      >
        {pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry', zh: '重试' })}
      </button>
    </div>
  );
};
