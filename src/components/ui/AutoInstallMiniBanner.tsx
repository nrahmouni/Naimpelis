/**
 * @module AutoInstallMiniBanner
 * @description Non-intrusive floating OLED mini-banner that automatically recommends
 * installing RiffanTV on Android (1-tap PWA / official APK) and iPhone/iPad (Safari
 * "Add to Home Screen" guide for fullscreen + native iOS 16.4+ Web Push).
 * Respects cookie banner sequencing, 7-day dismiss cooldown, standalone mode,
 * Android APK WebView, and active video playback.
 */
import React, { useEffect, useState } from 'react';
import { Bell, PlusSquare, Share, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { usePWAInstall } from '../../utils/usePWAInstall';
import { isSmartTvBrowser } from '../../utils/shortLink';
import { triggerHaptic } from '../../utils/haptics';

const DISMISS_KEY = 'rtv_install_banner_dismissed_at_v1';
const COOKIE_PREF_KEY = 'rtv_cookie_consent_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function isDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function hasCookieDecision(): boolean {
  try {
    const val = localStorage.getItem(COOKIE_PREF_KEY);
    return val === 'essential' || val === 'all';
  } catch {
    return true;
  }
}

export const AutoInstallMiniBanner: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isIPad,
    isAndroid,
    isAndroidApkWebView,
    install,
  } = usePWAInstall();

  const [readyToShow, setReadyToShow] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissedRecently());
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [installing, setInstalling] = useState(false);

  const isTv = typeof window !== 'undefined' && isSmartTvBrowser();
  const isEligibleDevice = isAndroid || isIOS || isInstallable;

  useEffect(() => {
    if (dismissed || isInstalled || isAndroidApkWebView || isTv || !isEligibleDevice) {
      return;
    }

    let timerId: number | null = null;

    const scheduleShow = (delayMs: number) => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        if (!isDismissedRecently()) {
          setReadyToShow(true);
        }
      }, delayMs);
    };

    if (hasCookieDecision()) {
      scheduleShow(5500);
    }

    const onCookiesSaved = () => {
      scheduleShow(3200);
    };

    window.addEventListener('rtv:cookie-consent-saved', onCookiesSaved);
    return () => {
      window.removeEventListener('rtv:cookie-consent-saved', onCookiesSaved);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [dismissed, isInstalled, isAndroidApkWebView, isTv, isEligibleDevice]);

  if (
    !readyToShow ||
    dismissed ||
    isInstalled ||
    isAndroidApkWebView ||
    isTv ||
    !isEligibleDevice
  ) {
    return null;
  }

  const handleDismiss = () => {
    triggerHaptic('light');
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
    setReadyToShow(false);
  };

  const handlePrimaryAction = async () => {
    triggerHaptic('medium');
    if (isIOS) {
      setShowIosSteps((prev) => !prev);
      return;
    }
    if (isInstallable) {
      setInstalling(true);
      const accepted = await install();
      setInstalling(false);
      if (accepted) {
        setDismissed(true);
        setReadyToShow(false);
      }
      return;
    }
    // Android without native beforeinstallprompt (e.g. Firefox / Samsung / dismissed): open full install sheet (APK + PWA)
    window.dispatchEvent(new Event('rtv:open-install-sheet'));
    handleDismiss();
  };

  const titleText = isIOS
    ? isIPad
      ? pickLang(lang, {
          es: 'Instala RiffanTV en tu iPad',
          ca: 'Instal·la RiffanTV al teu iPad',
          en: 'Add RiffanTV to your iPad',
          zh: '将 RiffanTV 添加到 iPad',
          rif: 'Sers RiffanTV di iPad-nnek',
        })
      : pickLang(lang, {
          es: 'Instala RiffanTV en tu iPhone',
          ca: 'Instal·la RiffanTV al teu iPhone',
          en: 'Add RiffanTV to your iPhone',
          zh: '将 RiffanTV 添加到 iPhone',
          rif: 'Sers RiffanTV di iPhone-nnek',
        })
    : pickLang(lang, {
        es: 'Instala la App de RiffanTV',
        ca: 'Instal·la l’App de RiffanTV',
        en: 'Install RiffanTV App',
        zh: '安装 RiffanTV 应用',
        rif: 'Sers tasnasit n RiffanTV',
      });

  const subtitleText = isIOS
    ? pickLang(lang, {
        es: 'Pantalla completa sin barras y avisos push',
        ca: 'Pantalla completa sense barres i avisos push',
        en: 'Fullscreen mode & native push alerts',
        zh: '全屏沉浸体验与原生推送提醒',
        rif: 'Agdil ikmel d yisalan n tmacint',
      })
    : isInstallable
      ? pickLang(lang, {
          es: 'Acceso en 1 toque · más rápida y sin barras',
          ca: 'Accés en 1 toc · més ràpida i sense barres',
          en: '1-tap install · faster fullscreen app',
          zh: '一键安装 · 更快更流畅的全屏体验',
          rif: 'Di yiwet n tqeffalt · d taɣawalt ugar',
        })
      : pickLang(lang, {
          es: 'Descarga el APK oficial o añádela al inicio',
          ca: 'Descarrega l’APK oficial o afegeix-la a l’inici',
          en: 'Get the official APK or add to Home Screen',
          zh: '下载官方 APK 或添加到主屏幕',
          rif: 'Sider APK unṣib neɣ rni-t ɣer ugdil amenzu',
        });

  return (
    <aside
      role="region"
      aria-label={titleText}
      data-rtv-install-banner="true"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:max-w-sm z-[125] rounded-2xl bg-[#101018] border border-white/[0.14] px-3.5 py-3 shadow-[0_18px_48px_rgba(0,0,0,0.92)] animate-fade-in"
    >
      <div className="flex items-center gap-3">
        <img
          src="/pwa-192x192.png"
          alt="RiffanTV"
          width={38}
          height={38}
          className="w-9.5 h-9.5 rounded-xl shrink-0 border border-white/[0.12] bg-black object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-white leading-tight truncate">{titleText}</p>
          <p className="text-[11px] text-[#B4B9C8] leading-snug mt-0.5 line-clamp-1">
            {subtitleText}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={installing}
            onClick={() => void handlePrimaryAction()}
            className="min-h-10 px-3 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.97] text-xs font-extrabold text-black transition-all cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {isIOS
              ? showIosSteps
                ? pickLang(lang, { es: 'Ocultar', ca: 'Amagar', en: 'Hide', zh: '收起', rif: 'Ffer' })
                : pickLang(lang, { es: 'Cómo', ca: 'Com', en: 'How', zh: '教程', rif: 'Mamek' })
              : pickLang(lang, {
                  es: 'Instalar',
                  ca: 'Instal·lar',
                  en: 'Install',
                  zh: '安装',
                  rif: 'Sers',
                })}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={pickLang(lang, {
              es: 'Cerrar recomendación de instalación',
              ca: 'Tancar recomanació d’instal·lació',
              en: 'Dismiss install recommendation',
              zh: '关闭安装提示',
              rif: 'Qfel isefka n usars',
            })}
            className="min-w-10 min-h-10 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isIOS && showIosSteps && (
        <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-2 text-[11.5px] text-zinc-200">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-white/[0.1] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <Share className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>
              {pickLang(lang, {
                es: 'Pulsa Compartir en la barra de Safari',
                ca: 'Prem Compartir a la barra de Safari',
                en: 'Tap Share in Safari’s toolbar',
                zh: '点击 Safari 工具栏中的“分享”按钮',
                rif: 'Tekki ɣef Share di Safari',
              })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-white/[0.1] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <PlusSquare className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" aria-hidden="true" />
            <span>
              {pickLang(lang, {
                es: 'Elige «Añadir a pantalla de inicio» y pulsa Añadir',
                ca: 'Tria «Afegeix a la pantalla d’inici» i prem Afegeix',
                en: 'Select “Add to Home Screen” and tap Add',
                zh: '选择“添加到主屏幕”并点击添加',
                rif: 'Fren «Rni ɣer ugdil amenzu» tekki Rni',
              })}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-emerald-300/90 pt-0.5">
            <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {pickLang(lang, {
                es: 'Al abrirla desde el icono tendrás pantalla completa y avisos push.',
                ca: 'En obrir-la des de la icona tindràs pantalla completa i avisos push.',
                en: 'Launch from the Home icon for fullscreen & native push alerts.',
                zh: '从主屏幕图标打开即可享受全屏模式与原生推送通知。',
                rif: 'Ldi-t seg ugdil amenzu bac ad tesɛed agdil ikmel d yisalan.',
              })}
            </span>
          </div>
        </div>
      )}
    </aside>
  );
};
