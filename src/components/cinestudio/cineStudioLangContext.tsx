import React, { createContext, useContext, useMemo } from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

export interface CineStudioLangValue {
  lang: AppLanguage;
  isEn: boolean;
  /** Returns English copy when the active UI language is English (or non-Iberian fallback via pickLang). */
  t: (es: string, en: string) => string;
}

export function cineStudioText(lang: AppLanguage, es: string, en: string): string {
  return pickLang(lang, { es, ca: es, en });
}

const defaultValue: CineStudioLangValue = {
  lang: 'es',
  isEn: false,
  t: (es) => es,
};

const CineStudioLangContext = createContext<CineStudioLangValue>(defaultValue);

export function CineStudioLangProvider({
  lang,
  children,
}: {
  lang: AppLanguage;
  children: React.ReactNode;
}) {
  const value = useMemo<CineStudioLangValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      t: (es: string, en: string) => cineStudioText(lang, es, en),
    }),
    [lang]
  );

  return (
    <CineStudioLangContext.Provider value={value}>
      {children}
    </CineStudioLangContext.Provider>
  );
}

export function useCineStudioLang(): CineStudioLangValue {
  return useContext(CineStudioLangContext);
}
