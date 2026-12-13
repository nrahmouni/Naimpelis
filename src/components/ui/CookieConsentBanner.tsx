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
  const [visible, setVisible] = useState<boolean>(() => readCookieChoice() === null);

  useEffect(() => {
    const onReopen = () => setVisible(true);
    window.addEventListener('rtv:open-cookie-banner', onReopen);
    return () => window.removeEventListener('rtv:open-cookie-banner', onReopen);
  }, []);

  if (!visible) return null;

  const saveChoice = (choice: CookieChoice) => {
    try {
      localStorage.setItem(COOKIE_PREF_KEY, choice);
    } catch {
      // ignore storage quota errors
    }
    setVisible(false);
  };

  return (
    <aside
      role="dialog"
      aria-label={pickLang(lang, { es: 'Preferencias de cookies', ca: 'Preferències de cookies', en: 'Cookie preferences' })}
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:max-w-md z-[130] rounded-2xl bg-[#101018]/98 backdrop-blur-xl border border-white/[0.12] p-4 shadow-[0_20px_60px_rgba(0,0,0,0.92)] space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Cookie className="w-4 h-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
          <span>{pickLang(lang, { es: 'Privacidad y cookies', ca: 'Privacitat i cookies', en: 'Privacy & cookies' })}</span>
        </div>
        <button
          type="button"
          onClick={() => saveChoice('essential')}
          aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
          className="min-w-9 min-h-9 -mr-1 -mt-1 rounded-lg text-[#C2C6D4] hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-[13px] text-[#C2C6D4] leading-relaxed">
        {pickLang(lang, {
          es: 'Usamos almacenamiento local para guardar tu progreso, Mi lista y preferencias de idioma. Puedes elegir qué permitir.',
          ca: 'Fem servir emmagatzematge local per desar el teu progrés, La meva llista i preferències d’idioma.',
          en: 'We use local storage to save your progress, My List, and language preferences. You can choose what to allow.',
        })}
      </p>

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => saveChoice('essential')}
          className="flex-1 min-h-11 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[13px] font-semibold text-white cursor-pointer transition-colors"
        >
          {pickLang(lang, { es: 'Solo esenciales', ca: 'Només essencials', en: 'Essential only' })}
        </button>
        <button
          type="button"
          onClick={() => saveChoice('all')}
          className="flex-1 min-h-11 px-3 rounded-xl bg-white hover:bg-zinc-200 text-[13px] font-semibold text-black cursor-pointer transition-colors"
        >
          {pickLang(lang, { es: 'Aceptar todo', ca: 'Acceptar tot', en: 'Accept all' })}
        </button>
      </div>
    </aside>
  );
};
