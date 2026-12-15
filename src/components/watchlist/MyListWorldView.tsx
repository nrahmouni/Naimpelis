import React, { useMemo, useState } from 'react';
import { Bookmark, Clock, Film, Play, Radio, Trash2, Tv } from 'lucide-react';
import type {
  AppLanguage,
  CatalogMovie,
  FavoriteChannelItem,
  SpanishTdtChannel,
  WatchHistoryItem,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {dailySeed,hash,keyOf} from '../catalog/cineDiscoverEngine';
import {shouldHandleNavigation,titleHref} from '../../utils/semanticNavigation';
import { upgradeTmdbArtwork } from '../../utils/artworkUrl';

type MyListTab = 'titles' | 'channels' | 'history';

interface MyListWorldViewProps {
  lang: AppLanguage;
  watchlist: CatalogMovie[];
  favoriteChannels: FavoriteChannelItem[];
  watchHistory: WatchHistoryItem[];
  suggestedMovies: CatalogMovie[];
  tdtChannels: SpanishTdtChannel[];
  onOpenMovieDetails: (movie: CatalogMovie) => void;
  onOpenSeriesDetails: (series: CatalogMovie) => void;
  onRemoveWatchlistItem: (item: CatalogMovie) => void;
  onPlayChannel: (channel: SpanishTdtChannel) => void;
  onToggleFavoriteChannel: (channel: FavoriteChannelItem) => void;
  onResumeHistoryItem: (item: WatchHistoryItem) => void;
  onExploreCine: () => void;
  onExploreTv: () => void;
}

export const MyListWorldView: React.FC<MyListWorldViewProps> = ({
  lang,
  watchlist,
  favoriteChannels,
  watchHistory,
  suggestedMovies,
  tdtChannels,
  onOpenMovieDetails,
  onOpenSeriesDetails,
  onRemoveWatchlistItem,
  onPlayChannel,
  onToggleFavoriteChannel,
  onResumeHistoryItem,
  onExploreCine,
  onExploreTv,
}) => {
  const [activeTab, setActiveTab] = useState<MyListTab>('titles');

  const suggestions = useMemo(
    () => {const seen=new Set(watchHistory.filter(h=>Number(h.durationSec)>0&&Number(h.resumeTimeSec)/Number(h.durationSec)>=.92).map(h=>keyOf(h,h.mediaType)));return suggestedMovies.filter(m=>(m.poster||m.backdrop)&&!seen.has(keyOf(m,'movie'))).slice().sort((a,b)=>hash(dailySeed()+keyOf(a))-hash(dailySeed()+keyOf(b))).slice(0,6);},
    [suggestedMovies,watchHistory]
  );

  const totalCount =
    activeTab === 'titles'
      ? watchlist.length
      : activeTab === 'channels'
      ? favoriteChannels.length
      : watchHistory.length;

  const tabs: Array<{ id: MyListTab; label: string; count: number; Icon: React.FC<{ className?: string }> }> = [
    {
      id: 'titles',
      label: pickLang(lang, { es: 'Películas y series', ca: 'Pel·lícules i sèries', en: 'Movies & series' }),
      count: watchlist.length,
      Icon: Film,
    },
    {
      id: 'channels',
      label: pickLang(lang, { es: 'Canales', ca: 'Canals', en: 'Channels' }),
      count: favoriteChannels.length,
      Icon: Tv,
    },
    {
      id: 'history',
      label: pickLang(lang, { es: 'Vistos', ca: 'Vistos', en: 'Watched' }),
      count: watchHistory.length,
      Icon: Clock,
    },
  ];

  const handleOpenWatchlistItem = (item: CatalogMovie) => {
    if (item.mediaType === 'tv') {
      onOpenSeriesDetails(item);
    } else {
      onOpenMovieDetails(item);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header summary + tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div
          role="tablist"
          aria-label={pickLang(lang, { es: 'Categorías de Mi lista', ca: 'Categories de La meva llista', en: 'My list categories' })}
          className="flex items-center gap-2 overflow-x-auto no-scrollbar"
        >
          {tabs.map(({ id, label, count, Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(id);
                }}
                className={`min-h-11 px-4 rounded-xl text-sm font-semibold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-white text-zinc-950'
                    : 'bg-[#12131A] hover:bg-[#1A1B24] text-[#C2C6D4] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    selected ? 'text-zinc-700' : 'text-[#A1A6B8]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-sm font-medium text-[#C2C6D4] tabular-nums shrink-0" aria-live="polite">
          {totalCount === 1
            ? pickLang(lang, { es: '1 elemento', ca: '1 element', en: '1 item' })
            : pickLang(lang, {
                es: `${totalCount} elementos`,
                ca: `${totalCount} elements`,
                en: `${totalCount} items`,
              })}
        </p>
      </div>

      {/* TAB 1: MOVIES & SERIES */}
      {activeTab === 'titles' &&
        (watchlist.length === 0 ? (
          <div className="rounded-2xl bg-[#101118] border border-white/[0.08] p-6 sm:p-10 text-center space-y-6">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#9146FF]/15 border border-[#9146FF]/35 flex items-center justify-center text-[#C4B5FD]">
              <Bookmark className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                {pickLang(lang, {
                  es: 'Tu lista está vacía',
                  ca: 'La teva llista és buida',
                  en: 'Your list is empty',
                })}
              </h2>
              <p className="text-sm text-[#C2C6D4] leading-relaxed">
                {pickLang(lang, {
                  es: 'Guarda películas y series para tenerlas siempre a mano y continuar viéndolas cuando quieras.',
                  ca: 'Desa pel·lícules i sèries per tenir-les sempre a mà.',
                  en: 'Save movies and series to keep them ready whenever you want to watch.',
                })}
              </p><p className="text-sm text-zinc-300 inline-flex items-center gap-2"><Bookmark size={16} aria-hidden="true"/>{pickLang(lang,{es:'Pulsa el icono de guardar en cualquier película o serie.',ca:'Prem la icona de desar en qualsevol pel·lícula o sèrie.',en:'Select the bookmark icon on any movie or series.'})}</p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onExploreCine();
                }}
                className="min-h-11 px-6 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
              >
                <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {pickLang(lang, {
                    es: 'Explorar películas',
                    ca: 'Explorar pel·lícules',
                    en: 'Explore movies',
                  })}
                </span>
              </button>
            </div>

            {suggestions.length > 0 && (
              <div className="pt-4 border-t border-white/[0.06] text-left space-y-3">
                <p className="text-sm font-semibold text-white">
                  {pickLang(lang, {
                    es: 'Sugerencias para empezar',
                    ca: 'Suggeriments per començar',
                    en: 'Suggestions to get started',
                  })}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {suggestions.map((m) => (
                    <a
                      key={m.id}
                      href={titleHref(m)}
                      onClick={e=>{if(shouldHandleNavigation(e)){e.preventDefault();onOpenMovieDetails(m);}}}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] text-left cursor-pointer transition-colors min-h-[76px]"
                    >
                      <img
                        src={upgradeTmdbArtwork(m.poster || m.backdrop, 'w342')}
                        alt={m.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-12 h-16 rounded-lg object-cover shrink-0 bg-[#181924]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                          {m.title}
                        </p>
                        <p className="text-[13px] text-[#C2C6D4] mt-0.5 tabular-nums">
                          {[m.year, m.rating ? `${m.rating}/10` : ''].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {watchlist.map((item) => (
              <article
                key={item.id}
                className="group relative flex flex-col gap-2 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => handleOpenWatchlistItem(item)}
                  aria-label={`${item.title}, ${item.mediaType === 'tv' ? 'serie' : 'película'}${item.year ? `, ${item.year}` : ''}`}
                  className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[#14151F] cursor-pointer text-left"
                >
                  {item.poster || item.backdrop ? (
                    <img
                      src={upgradeTmdbArtwork(item.poster || item.backdrop, 'w500')}
                      alt={item.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#A1A6B8]">
                      <Film className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all shadow-lg">
                      <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
                <div className="flex items-start justify-between gap-2 px-0.5">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[13px] text-[#C2C6D4] mt-0.5 tabular-nums">
                      {[
                        item.mediaType === 'tv'
                          ? pickLang(lang, { es: 'Serie', ca: 'Sèrie', en: 'Series' })
                          : pickLang(lang, { es: 'Película', ca: 'Pel·lícula', en: 'Movie' }),
                        item.year,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onRemoveWatchlistItem(item);
                    }}
                    aria-label={pickLang(lang, {
                      es: `Quitar ${item.title} de Mi lista`,
                      ca: `Treure ${item.title} de La meva llista`,
                      en: `Remove ${item.title} from My list`,
                    })}
                    className="w-11 h-11 -mr-1.5 rounded-xl hover:bg-white/10 text-[#A1A6B8] hover:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ))}

      {/* TAB 2: FAVORITE CHANNELS */}
      {activeTab === 'channels' &&
        (favoriteChannels.length === 0 ? (
          <div className="rounded-2xl bg-[#101118] border border-white/[0.08] p-6 sm:p-10 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-white/[0.06] flex items-center justify-center text-white">
              <Tv className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                {pickLang(lang, {
                  es: 'Aún no tienes canales favoritos',
                  ca: 'Encara no tens canals favorits',
                  en: 'No favorite channels yet',
                })}
              </h2>
              <p className="text-sm text-[#C2C6D4]">
                {pickLang(lang, {
                  es: 'Marca con estrella tus canales de TV para abrirlos en un toque desde aquí.',
                  ca: 'Marca amb estrella els teus canals de TV per obrir-los en un toc.',
                  en: 'Star your favorite live TV channels for instant access here.',
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={onExploreTv}
              className="min-h-11 px-6 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Explorar canales', ca: 'Explorar canals', en: 'Explore channels' })}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {favoriteChannels.map((fav) => {
              const displayName = fav.title || fav.channelLabel;
              const matched = tdtChannels.find(
                (c) => c.id === fav.favId || c.name === fav.title || c.name === fav.channelLabel
              );
              const logoSrc = matched?.logoUrl || fav.poster;
              return (
                <div
                  key={fav.favId}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#111219] border border-white/[0.07]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (matched) {
                        onPlayChannel(matched);
                      } else {
                        onPlayChannel({
                          id: fav.favId,
                          dial: 0,
                          name: displayName,
                          shortMark: displayName.slice(0, 4).toUpperCase(),
                          brandTone: 'from-violet-600 to-indigo-700',
                          logoUrl: fav.poster,
                          network: fav.competition || 'TV',
                          category: 'generalistas',
                          quality: 'HD',
                          description: fav.competition || '',
                          channels: fav.channelUrl
                            ? [
                                {
                                  id: `${fav.favId}-track`,
                                  label: fav.channelLabel || displayName,
                                  lang: 'ES',
                                  sourceUrl: fav.channelUrl,
                                  url: fav.channelUrl,
                                  resolverType: 'tdt_hls',
                                },
                              ]
                            : [],
                        });
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-12 h-12 rounded-xl bg-white/[0.06] flex items-center justify-center overflow-hidden shrink-0 p-1.5">
                      {logoSrc ? (
                        <img
                          src={logoSrc}
                          alt={displayName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Tv className="w-5 h-5 text-[#A1A6B8]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                      <p className="text-[13px] text-[#C2C6D4] truncate">
                        {fav.competition || pickLang(lang, { es: 'TV en directo', ca: 'TV en directe', en: 'Live TV' })}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavoriteChannel(fav)}
                    aria-label={`Quitar ${displayName} de favoritos`}
                    className="w-11 h-11 rounded-xl hover:bg-white/10 text-[#A1A6B8] hover:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {/* TAB 3: WATCHED / HISTORY */}
      {activeTab === 'history' &&
        (watchHistory.length === 0 ? (
          <div className="rounded-2xl bg-[#101118] border border-white/[0.08] p-6 sm:p-10 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-white/[0.06] flex items-center justify-center text-white">
              <Clock className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                {pickLang(lang, {
                  es: 'Sin historial reciente',
                  ca: 'Sense historial recent',
                  en: 'No recent history',
                })}
              </h2>
              <p className="text-sm text-[#C2C6D4]">
                {pickLang(lang, {
                  es: 'Aquí aparecerán las películas, series y canales que hayas reproducido para retomarlos al instante.',
                  ca: 'Aquí apareixeran les pel·lícules, sèries i canals que hagis reproduït.',
                  en: 'Movies, series, and channels you watch will appear here so you can resume anytime.',
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={onExploreCine}
              className="min-h-11 px-6 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Film className="w-4 h-4" aria-hidden="true" />
              <span>{pickLang(lang, { es: 'Explorar películas', ca: 'Explorar pel·lícules', en: 'Explore movies' })}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {watchHistory.slice(0, 24).map((item) => {
              const pct =
                item.durationSec && item.durationSec > 0
                  ? Math.min(100, Math.max(0, Math.round(((item.resumeTimeSec || 0) / item.durationSec) * 100)))
                  : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onResumeHistoryItem(item)}
                  className="group flex items-center gap-3 p-3 rounded-xl bg-[#111219] hover:bg-[#191A24] border border-white/[0.07] text-left cursor-pointer transition-colors"
                >
                  <div className="relative w-16 h-20 rounded-lg overflow-hidden bg-[#181924] shrink-0">
                    {item.poster || item.backdrop ? (
                      <img
                        src={upgradeTmdbArtwork(item.poster || item.backdrop, 'w342')}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#A1A6B8]">
                        <Play className="w-5 h-5" />
                      </div>
                    )}
                    {pct > 0 && (
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/70">
                        <div className="h-full bg-[#9146FF]" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className="text-[13px] text-[#C2C6D4] truncate">{item.subtitle}</p>
                    )}
                    {pct > 0 && (
                      <p className="text-[13px] text-[#C4B5FD] font-medium tabular-nums">
                        {pct}% {pickLang(lang, { es: 'visto', ca: 'vist', en: 'watched' })}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ))}
    </div>
  );
};
