import React, { useMemo, useState } from 'react';
import {
  Film,
  Gamepad2,
  Home,
  Music2,
  Radio,
  Sparkles,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import { CommandPalette, type CommandPaletteItem } from '../../design-system/primitives/CommandPalette';
import { pickLang } from '../../utils/i18n';
import type { WorldId } from '../../store/useAppStore';
import type {
  AppLanguage,
  CatalogMovie,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';

interface RiffanCommandPaletteHostProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLanguage;
  movies: CatalogMovie[];
  series: CatalogMovie[];
  tdtChannels: SpanishTdtChannel[];
  liveMatches: SportsMatch[];
  onEnterWorld: (world: WorldId) => void;
  onOpenMovieDetails: (movie: CatalogMovie) => void;
  onOpenSeriesPage: (series: CatalogMovie) => void;
  onPlayChannel: (ch: SpanishTdtChannel) => void;
  onPlayMatch: (m: SportsMatch) => void;
  onOpenSurpriseWithQuery: (query: string) => void;
  onUpgradeSoloToParty?: () => void;
  sessionMode?: 'solo' | 'party';
}

export const RiffanCommandPaletteHost: React.FC<RiffanCommandPaletteHostProps> = ({
  isOpen,
  onClose,
  lang,
  movies,
  series,
  tdtChannels,
  liveMatches,
  onEnterWorld,
  onOpenMovieDetails,
  onOpenSeriesPage,
  onPlayChannel,
  onPlayMatch,
  onOpenSurpriseWithQuery,
  onUpgradeSoloToParty,
  sessionMode = 'solo',
}) => {
  const [query, setQuery] = useState('');

  const items = useMemo<CommandPaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandPaletteItem[] = [
      {
        id: 'nav-home',
        label: pickLang(lang, { es: 'Inicio (Home)', ca: 'Inici (Home)', en: 'Home' }),
        subtitle: pickLang(lang, { es: 'Escaparate principal y carriles', ca: 'Aparador principal', en: 'Main hub & rails' }),
        group: pickLang(lang, { es: 'Navegación', ca: 'Navegació', en: 'Navigation' }),
        shortcut: 'G H',
        icon: <Home className="w-4 h-4" />,
        onSelect: () => onEnterWorld('entry'),
      },
      {
        id: 'nav-cine',
        label: pickLang(lang, { es: 'Cine y Series 4K', ca: 'Cinema i Sèries 4K', en: 'Movies & Series 4K' }),
        subtitle: pickLang(lang, { es: 'Catálogo completo y estrenos', ca: 'Catàleg complet i estrenes', en: 'Full VOD catalog' }),
        group: pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds' }),
        shortcut: 'G C',
        icon: <Film className="w-4 h-4" />,
        onSelect: () => onEnterWorld('cine'),
      },
      {
        id: 'nav-tv',
        label: pickLang(lang, { es: 'TV en Directo · EPG', ca: 'TV en Directe · EPG', en: 'Live TV · EPG' }),
        subtitle: pickLang(lang, { es: 'TDT, deportes, internacionales y guía', ca: 'TDT, esports i guia', en: 'DTT, sports & live guide' }),
        group: pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds' }),
        shortcut: 'G T',
        icon: <Tv className="w-4 h-4" />,
        onSelect: () => onEnterWorld('tv'),
      },
      {
        id: 'nav-futbol',
        label: pickLang(lang, { es: 'Fútbol Hoy y Champions', ca: 'Futbol Avui i Champions', en: 'Football Today & UCL' }),
        subtitle: pickLang(lang, { es: 'Partidos en directo y canales verificados', ca: 'Partits en directe', en: 'Live matches & channels' }),
        group: pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds' }),
        shortcut: 'G F',
        icon: <Trophy className="w-4 h-4" />,
        onSelect: () => onEnterWorld('futbol'),
      },
      {
        id: 'nav-music',
        label: pickLang(lang, { es: 'Música', ca: 'Música', en: 'Music' }),
        subtitle: pickLang(lang, { es: 'Audio 8D, letras en vivo y radios 24/7', ca: 'Àudio 8D, lletres i ràdios', en: '8D Audio, lyrics & live radio' }),
        group: pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds' }),
        shortcut: 'G M',
        icon: <Music2 className="w-4 h-4" />,
        onSelect: () => onEnterWorld('music'),
      },
      {
        id: 'nav-juegos',
        label: pickLang(lang, { es: 'Juegos Arcade Hub', ca: 'Jocs Arcade Hub', en: 'Arcade Games Hub' }),
        subtitle: pickLang(lang, { es: 'Modo solo o con amigos en sala', ca: 'Mode sol o amb amics', en: 'Solo or multiplayer party' }),
        group: pickLang(lang, { es: 'Mundos', ca: 'Mons', en: 'Worlds' }),
        shortcut: 'G J',
        icon: <Gamepad2 className="w-4 h-4" />,
        onSelect: () => onEnterWorld('juegos'),
      },
    ];

    if (sessionMode === 'solo' && onUpgradeSoloToParty) {
      list.push({
        id: 'action-party',
        label: pickLang(lang, { es: 'Ver con amigos (Crear Watch Party)', ca: 'Veure amb amics (Watch Party)', en: 'Watch with friends (Create Party)' }),
        subtitle: pickLang(lang, { es: 'Activa chat, cola compartida y código de sala', ca: 'Activa xat i cua compartida', en: 'Enable live chat, queue & invite code' }),
        group: pickLang(lang, { es: 'Acciones', ca: 'Accions', en: 'Actions' }),
        icon: <Users className="w-4 h-4" />,
        onSelect: () => onUpgradeSoloToParty(),
      });
    }

    const matchQuery = (haystack: string) => !q || haystack.toLowerCase().includes(q);

    const matchedChannels = q
      ? tdtChannels
          .filter((ch) => matchQuery(`${ch.name} ${ch.network || ''} ${ch.shortMark || ''}`))
          .slice(0, 40)
      : tdtChannels.slice(0, 6);

    for (const ch of matchedChannels) {
      list.push({
        id: `ch-${ch.id}`,
        label: ch.name,
        subtitle: `${ch.network || 'TV'} · ${ch.quality || 'HD'}`,
        group: pickLang(lang, { es: 'TV en Directo', ca: 'TV en Directe', en: 'Live TV' }),
        icon: <Radio className="w-4 h-4 text-[var(--accent-cyan)]" />,
        onSelect: () => onPlayChannel(ch),
      });
    }

    const matchedMatches = q
      ? liveMatches
          .filter((m) => matchQuery(`${m.title} ${m.competition || ''}`))
          .slice(0, 20)
      : liveMatches.slice(0, 4);

    for (const m of matchedMatches) {
      list.push({
        id: `match-${m.id}`,
        label: m.title,
        subtitle: `${m.competition || 'Fútbol'}${m.isLive ? ' · EN VIVO' : m.time ? ` · ${m.time}` : ''}`,
        group: pickLang(lang, { es: 'Fútbol', ca: 'Futbol', en: 'Football' }),
        icon: <Trophy className="w-4 h-4 text-[var(--semantic-win)]" />,
        onSelect: () => onPlayMatch(m),
      });
    }

    const matchedMovies = q
      ? movies
          .filter((mov) => matchQuery(`${mov.title} ${mov.originalTitle || ''} ${mov.year || ''}`))
          .slice(0, 25)
      : movies.slice(0, 5);

    for (const mov of matchedMovies) {
      list.push({
        id: `mov-${mov.id}`,
        label: mov.title,
        subtitle: [mov.year, mov.is4k ? '4K UHD' : 'HD', mov.rating ? `★ ${mov.rating}` : '']
          .filter(Boolean)
          .join(' · '),
        group: pickLang(lang, { es: 'Películas', ca: 'Pel·lícules', en: 'Movies' }),
        icon: <Film className="w-4 h-4" />,
        onSelect: () => onOpenMovieDetails({ ...mov, mediaType: 'movie' }),
      });
    }

    const matchedSeries = q
      ? series
          .filter((ser) => matchQuery(`${ser.title} ${ser.originalTitle || ''} ${ser.year || ''}`))
          .slice(0, 25)
      : series.slice(0, 4);

    for (const ser of matchedSeries) {
      list.push({
        id: `ser-${ser.id}`,
        label: ser.title,
        subtitle: [ser.year, ser.seasonsCount ? `${ser.seasonsCount} Temp.` : '', ser.rating ? `★ ${ser.rating}` : '']
          .filter(Boolean)
          .join(' · '),
        group: pickLang(lang, { es: 'Series', ca: 'Sèries', en: 'Series' }),
        icon: <Tv className="w-4 h-4" />,
        onSelect: () => onOpenSeriesPage({ ...ser, mediaType: 'tv' }),
      });
    }

    if (q.length >= 2) {
      list.push({
        id: `surprise-${q}`,
        label: pickLang(lang, {
          es: `Buscar «${query.trim()}» en todo el catálogo`,
          ca: `Cercar «${query.trim()}» a tot el catàleg`,
          en: `Search "${query.trim()}" across full catalog`,
        }),
        group: pickLang(lang, { es: 'Búsqueda inteligente', ca: 'Cerca intel·ligent', en: 'Smart search' }),
        icon: <Sparkles className="w-4 h-4 text-[var(--brand-glow)]" />,
        onSelect: () => onOpenSurpriseWithQuery(query.trim()),
      });
    }

    return list;
  }, [
    query,
    lang,
    tdtChannels,
    liveMatches,
    movies,
    series,
    sessionMode,
    onUpgradeSoloToParty,
    onEnterWorld,
    onPlayChannel,
    onPlayMatch,
    onOpenMovieDetails,
    onOpenSeriesPage,
    onOpenSurpriseWithQuery,
  ]);

  return (
    <CommandPalette
      isOpen={isOpen}
      onClose={() => {
        setQuery('');
        onClose();
      }}
      items={items}
      query={query}
      onQueryChange={setQuery}
      placeholder={pickLang(lang, {
        es: 'Buscar películas, series, canales TV, fútbol o comandos…',
        ca: 'Cercar pel·lícules, sèries, canals TV, futbol o comandes…',
        en: 'Search movies, series, live TV, football or commands…',
      })}
      emptyLabel={pickLang(lang, {
        es: 'Sin coincidencias rápidas. Pulsa Enter para búsqueda ampliada.',
        ca: 'Sense coincidències ràpides.',
        en: 'No quick matches found.',
      })}
    />
  );
};
