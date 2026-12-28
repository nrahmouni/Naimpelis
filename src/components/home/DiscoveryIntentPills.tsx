import React, { useMemo } from 'react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { parseDiscoveryQuery } from '../../../shared/riffanDiscovery';

const GENRE_LABELS: Record<string, { es: string; ca: string; en: string }> = {
  Horror: { es: 'Terror', ca: 'Terror', en: 'Horror' },
  Thriller: { es: 'Thriller', ca: 'Thriller', en: 'Thriller' },
  Action: { es: 'Acción', ca: 'Acció', en: 'Action' },
  Comedy: { es: 'Comedia', ca: 'Comèdia', en: 'Comedy' },
  Drama: { es: 'Drama', ca: 'Drama', en: 'Drama' },
  'Science Fiction': { es: 'Ciencia ficción', ca: 'Ciència-ficció', en: 'Sci-Fi' },
  Romance: { es: 'Romance', ca: 'Romanç', en: 'Romance' },
  Animation: { es: 'Animación', ca: 'Animació', en: 'Animation' },
  Documentary: { es: 'Documental', ca: 'Documental', en: 'Documentary' },
  Crime: { es: 'Crimen', ca: 'Crim', en: 'Crime' },
  Mystery: { es: 'Misterio', ca: 'Misteri', en: 'Mystery' },
  Adventure: { es: 'Aventura', ca: 'Aventura', en: 'Adventure' },
  Fantasy: { es: 'Fantasía', ca: 'Fantasia', en: 'Fantasy' },
  Family: { es: 'Familiar', ca: 'Familiar', en: 'Family' },
};

const MOOD_LABELS: Record<string, { es: string; ca: string; en: string }> = {
  psychological: { es: 'Psicológico', ca: 'Psicològic', en: 'Psychological' },
  twist: { es: 'Giro final', ca: 'Gir final', en: 'Twist ending' },
  short: { es: 'Cortas', ca: 'Curts', en: 'Short' },
};

const AUDIO_LABELS: Record<string, { es: string; ca: string; en: string }> = {
  castellano: { es: 'Castellano', ca: 'Castellà', en: 'Castilian' },
  latino: { es: 'Latino', ca: 'Llatí', en: 'Latin Spanish' },
  spanish: { es: 'Español', ca: 'Espanyol', en: 'Spanish' },
  vose: { es: 'VOSE', ca: 'VOSE', en: 'VOSE' },
  english: { es: 'VO', ca: 'VO', en: 'Original' },
};

export const DISCOVERY_PROMPT_CHIPS: Array<{
  query: string;
  es: string;
  ca: string;
  en: string;
}> = [
  {
    query: 'Terror cortas de los 90 en castellano',
    es: 'Terror cortas de los 90 en castellano',
    ca: 'Terror curts dels 90 en castellà',
    en: 'Short 90s horror in Spanish',
  },
  {
    query: 'Ciencia ficción tipo Interstellar',
    es: 'Ciencia ficción tipo Interstellar',
    ca: 'Ciència-ficció tipus Interstellar',
    en: 'Sci-fi like Interstellar',
  },
  {
    query: 'Thriller rápido menos de 100 min',
    es: 'Thriller rápido < 100 min',
    ca: 'Thriller ràpid < 100 min',
    en: 'Fast thriller under 100 min',
  },
];

interface DiscoveryIntentPillsProps {
  query: string;
  lang: AppLanguage;
}

export const DiscoveryIntentPills: React.FC<DiscoveryIntentPillsProps> = ({ query, lang }) => {
  const pills = useMemo(() => {
    const clean = query.trim();
    if (clean.length < 3) return [];
    const intent = parseDiscoveryQuery(clean);
    if (!intent.structured && intent.keywords.length < 3) return [];
    const next: string[] = [];
    intent.genres.forEach((genre) => {
      const labels = GENRE_LABELS[genre];
      next.push(labels ? pickLang(lang, labels) : genre);
    });
    if (intent.decade) next.push(String(intent.decade) + 's');
    if (intent.maxRuntimeMin) {
      next.push(
        pickLang(lang, {
          es: `< ${intent.maxRuntimeMin} min`,
          ca: `< ${intent.maxRuntimeMin} min`,
          en: `< ${intent.maxRuntimeMin} min`,
        })
      );
    }
    if (intent.minRuntimeMin) {
      next.push(
        pickLang(lang, {
          es: `> ${intent.minRuntimeMin} min`,
          ca: `> ${intent.minRuntimeMin} min`,
          en: `> ${intent.minRuntimeMin} min`,
        })
      );
    }
    if (intent.audio) {
      const labels = AUDIO_LABELS[intent.audio];
      next.push(labels ? pickLang(lang, labels) : intent.audio);
    }
    if (intent.mediaType === 'movie') {
      next.push(pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' }));
    }
    if (intent.mediaType === 'tv') {
      next.push(pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' }));
    }
    intent.moods.forEach((mood) => {
      const labels = MOOD_LABELS[mood];
      next.push(labels ? pickLang(lang, labels) : mood);
    });
    return next;
  }, [query, lang]);

  if (pills.length === 0) return null;

  return (
    <div className="rtv-intent-row flex flex-wrap items-center gap-2" aria-live="polite">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {pickLang(lang, { es: 'Intención', ca: 'Intenció', en: 'Intent' })}
      </span>
      {pills.map((pill) => (
        <span key={pill} className="rtv-intent-pill">
          {pill}
        </span>
      ))}
    </div>
  );
};

interface DiscoveryPromptChipsProps {
  lang: AppLanguage;
  onPick: (query: string) => void;
}

export const DiscoveryPromptChips: React.FC<DiscoveryPromptChipsProps> = ({ lang, onPick }) => (
  <div className="flex flex-wrap items-center gap-2">
    {DISCOVERY_PROMPT_CHIPS.map((chip) => (
      <button
        key={chip.query}
        type="button"
        className="rtv-discovery-chip"
        onClick={() => onPick(chip.query)}
      >
        {pickLang(lang, { es: chip.es, ca: chip.ca, en: chip.en })}
      </button>
    ))}
  </div>
);
