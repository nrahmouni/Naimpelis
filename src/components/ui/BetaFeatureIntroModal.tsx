import React, { useEffect, useState } from 'react';
import { Columns2, Headphones, Mic, QrCode, Sparkles, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

export type BetaFeatureKey = 'studio8d' | 'multiscreen' | 'qrremote' | 'voice';

const SEEN_STORAGE_KEY = 'rtv_beta_intro_seen_v1';

function readSeenMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function markSeen(feature: BetaFeatureKey): void {
  try {
    const map = readSeenMap();
    map[feature] = true;
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

const FEATURE_META: Record<
  BetaFeatureKey,
  {
    title: { es: string; ca: string; en: string };
    steps: Array<{ es: string; ca: string; en: string }>;
  }
> = {
  studio8d: {
    title: { es: 'Estudio 8D', ca: 'Estudi 8D', en: '8D Audio Studio' },
    steps: [
      {
        es: '1. Conecta auriculares para notar el efecto espacial alrededor de ti.',
        ca: '1. Connecta auriculars per notar l’efecte espacial al teu voltant.',
        en: '1. Use headphones to experience the spatial audio orbit.',
      },
      {
        es: '2. Elige un ajuste de ecualización o activa la rotación 8D en tiempo real.',
        ca: '2. Tria un ajust d’equalització o activa la rotació 8D en temps real.',
        en: '2. Pick an EQ preset or enable real-time 8D orbit.',
      },
      {
        es: '3. Puedes volver al sonido estéreo normal en cualquier momento.',
        ca: '3. Pots tornar al so estèreo normal en qualsevol moment.',
        en: '3. Switch back to standard stereo anytime.',
      },
    ],
  },
  multiscreen: {
    title: { es: 'Multipantalla', ca: 'Multipantalla', en: 'Multi-view' },
    steps: [
      {
        es: '1. Añade varios partidos o canales desde el botón Multipantalla.',
        ca: '1. Afegeix diversos partits o canals des del botó Multipantalla.',
        en: '1. Add multiple matches or channels using the Multi-view button.',
      },
      {
        es: '2. Toca cualquier pantalla para activar su audio al instante.',
        ca: '2. Toca qualsevol pantalla per activar-ne l’àudio a l’instant.',
        en: '2. Tap any tile to focus its audio immediately.',
      },
      {
        es: '3. Recomendado con conexión estable Wi-Fi o fibra.',
        ca: '3. Recomanat amb connexió estable Wi-Fi o fibra.',
        en: '3. Recommended on a stable Wi-Fi or broadband connection.',
      },
    ],
  },
  qrremote: {
    title: { es: 'Mando móvil QR', ca: 'Comandament mòbil QR', en: 'QR Mobile Remote' },
    steps: [
      {
        es: '1. Abre RiffanTV en tu televisor o pantalla grande.',
        ca: '1. Obre RiffanTV al teu televisor o pantalla gran.',
        en: '1. Open RiffanTV on your TV or large screen.',
      },
      {
        es: '2. Escanea el código QR con la cámara del móvil.',
        ca: '2. Escaneja el codi QR amb la càmera del mòbil.',
        en: '2. Scan the QR code using your phone camera.',
      },
      {
        es: '3. Controla canales, volumen y búsqueda desde el teléfono.',
        ca: '3. Controla canals, volum i cerca des del telèfon.',
        en: '3. Control channels, volume, and search from your phone.',
      },
    ],
  },
  voice: {
    title: { es: 'Control por voz', ca: 'Control per veu', en: 'Voice control' },
    steps: [
      {
        es: '1. Permite el micrófono cuando el navegador te lo solicite.',
        ca: '1. Permet el micròfon quan el navegador t’ho demani.',
        en: '1. Allow microphone access when prompted by your browser.',
      },
      {
        es: '2. Di el nombre de un canal, partido o película.',
        ca: '2. Digues el nom d’un canal, partit o pel·lícula.',
        en: '2. Say the name of a channel, match, or movie.',
      },
      {
        es: '3. RiffanTV abrirá el resultado directamente.',
        ca: '3. RiffanTV obrirà el resultat directament.',
        en: '3. RiffanTV will open the matching result directly.',
      },
    ],
  },
};

function FeatureIcon({ feature }: { feature: BetaFeatureKey }) {
  switch (feature) {
    case 'studio8d':
      return <Headphones className="w-5 h-5 text-[#C4B5FD]" />;
    case 'multiscreen':
      return <Columns2 className="w-5 h-5 text-[#C4B5FD]" />;
    case 'qrremote':
      return <QrCode className="w-5 h-5 text-[#C4B5FD]" />;
    case 'voice':
      return <Mic className="w-5 h-5 text-[#C4B5FD]" />;
  }
}

export const BetaFeatureIntroModal: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const [feature, setFeature] = useState<BetaFeatureKey | null>(null);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ feature?: BetaFeatureKey; force?: boolean }>).detail;
      const key = detail?.feature;
      if (!key || !FEATURE_META[key]) return;
      if (!detail.force && readSeenMap()[key]) return;
      setFeature(key);
    };
    window.addEventListener('rtv:beta-intro', handler);
    return () => window.removeEventListener('rtv:beta-intro', handler);
  }, []);

  if (!feature) return null;
  const info = FEATURE_META[feature];

  const handleDismiss = () => {
    markSeen(feature);
    setFeature(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rtv-beta-intro-title"
      onClick={handleDismiss}
      className="fixed inset-0 z-[245] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#0D0D14] border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-[#9146FF]/18 border border-[#9146FF]/35 flex items-center justify-center shrink-0">
              <FeatureIcon feature={feature} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="rtv-beta-intro-title" className="font-display text-lg font-bold text-white">
                  {pickLang(lang, info.title)}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-[#9146FF]/22 text-[#D8B4FE] text-xs font-bold inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Beta
                </span>
              </div>
              <p className="text-[13px] text-[#C2C6D4]">
                {pickLang(lang, {
                  es: 'Función experimental en pruebas',
                  ca: 'Funció experimental en proves',
                  en: 'Experimental feature in preview',
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
            className="min-w-11 min-h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#C2C6D4] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-2.5 text-sm text-zinc-200 leading-relaxed">
          {info.steps.map((step, i) => (
            <li
              key={i}
              className="rounded-xl bg-white/[0.04] px-3.5 py-2.5 border border-white/[0.05]"
            >
              {pickLang(lang, step)}
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={handleDismiss}
          className="w-full min-h-11 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold cursor-pointer transition-colors"
        >
          {pickLang(lang, { es: 'Entendido', ca: 'Entès', en: 'Got it' })}
        </button>
      </div>
    </div>
  );
};
