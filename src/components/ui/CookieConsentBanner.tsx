import React, { useEffect, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

const COOKIE_PREF_KEY = 'rtv_cookie_consent_v1';

type CookieChoice = 'essential' | 'all';

function readCookieChoice(): CookieChoice | null {
  try {
    const val = localStorage.getItem(COOKIE_PREF_KEY);
    return val === 'essential' || val === 'all' ? val : null;
  } catch {
    return null;
  }
}

export const CookieConsentBanner: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const [visible, setVisible] = useState<boolean>(false);

  useEffect(() => {
    const onReopen = () => setVisible(true);
    window.addEventListener('rtv:open-cookie-banner', onReopen);

    if (readCookieChoice() !== null) {
      return () => window.removeEventListener('rtv:open-cookie-banner', onReopen);
    }

    const onScroll = () => {
      if (window.scrollY > 360 && readCookieChoice() === null) {
        setVisible(true);
        window.removeEventListener('scroll', onScroll);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('rtv:open-cookie-banner', onReopen);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  if (!visible) return null;

  const saveChoice = (choice: CookieChoice) => {
    try {
      localStorage.setItem(COOKIE_PREF_KEY, choice);
      window.dispatchEvent(new Event('rtv:cookie-consent-saved'));
    } catch {
      // ignore storage quota errors
    }
    setVisible(false);
  };

  return (
    <aside
      role="dialog"
      aria-label={pickLang(lang, { es: 'Preferencias de cookies', ca: 'Preferències de cookies', en: 'Cookie preferences' })}
      className="rtv-consent fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:max-w-md z-[130] rounded-2xl bg-[#0E0E15]/95 backdrop-blur-xl border border-white/[0.12] px-3.5 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.88)] flex items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Cookie className="w-4 h-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
        <p className="text-xs text-[#C2C6D4] leading-snug">
          {pickLang(lang, {
            es: 'Guardamos tu progreso y Mi lista en este dispositivo.',
            ca: 'Desem el teu progrés i La meva llista en aquest dispositiu.',
            en: 'We store your progress & My List locally on this device.',
            zh: '我们在本地保存您的观看进度和收藏列表。',
            rif: 'Nḥefḍeḍ amecwar-nnek d llista-nnek di tmacint-a.',
          })}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => saveChoice('essential')}
          className="min-h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-zinc-200 cursor-pointer transition-colors whitespace-nowrap"
        >
          {pickLang(lang, { es: 'Esenciales', ca: 'Essencials', en: 'Essential', zh: '仅必要', rif: 'Lmuhim waha' })}
        </button>
        <button
          type="button"
          onClick={() => saveChoice('all')}
          className="min-h-9 px-3 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black cursor-pointer transition-colors whitespace-nowrap"
        >
          {pickLang(lang, { es: 'Aceptar', ca: 'Acceptar', en: 'Accept', zh: '接受', rif: 'Qbel' })}
        </button>
        <button
          type="button"
          onClick={() => saveChoice('essential')}
          aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
          className="min-w-9 min-h-9 rounded-lg text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
