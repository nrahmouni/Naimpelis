import React from 'react';
import { Loader2, Play, SlidersHorizontal, Star, Tv } from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  MultiScreenSourceInput,
  SpanishTdtChannel,
  SportsMatch,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import {
  PRIORITY_ONE_CHANNEL_ID,
  PRIORITY_ONE_TRACK_URL,
  prewarmZappingNeighbors,
} from '../../utils/streamPrewarm';
import { recordRecentChannelSync } from '../../utils/recentChannelsClient';
import { useAppStore } from '../../store/useAppStore';
import { ChannelLogoBadge, getChannelRegionMeta } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { BottomSheet, SegmentedControl } from '../ui/DesignSystem';
import type { FootballBrandFilter } from './useLiveTvAndSportsCatalog';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { FootballMatchboard } from '../FootballMatchboard';

interface PullState {
  containerRef: React.RefObject<HTMLDivElement | null>;
  pullHandlers: Record<string, unknown>;
  pullDistance: number;
  isRefreshing: boolean;
}

interface FootballWorldViewProps {
  lang: AppLanguage;
  shareRoomId?: string;
  pull: PullState;
  effectiveFutbolTab: 'matches' | 'channels';
  setEffectiveFutbolTab: (tab: 'matches' | 'channels') => void;
  futbolFiltersOpen: boolean;
  setFutbolFiltersOpen: (open: boolean) => void;
  futbolLeagueFilter: string;
  setFutbolLeagueFilter: (val: string) => void;
  futbolLangFilter: 'all' | 'ZH';
  setFutbolLangFilter: (val: 'all' | 'ZH') => void;
  footballLiveBrand: FootballBrandFilter;
  setFootballLiveBrand: (val: FootballBrandFilter) => void;
  sportsSearch: string;
  setSportsSearch: (val: string) => void;
  activeVideoRawUrl: string;
  activeMultiUrls?: string[];
  loadingItemId: string | null;
  loadingTdt: boolean;
  footballSectionLiveChannels: SpanishTdtChannel[];
  footballNetworkCounts: Record<string, number>;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (opts: MultiScreenSourceInput) => void;
  onPlayTdtChannel: (
    channel: SpanishTdtChannel,
    signalIndex?: number,
    liveProgramHint?: string
  ) => void;
}

export const FootballWorldView: React.FC<FootballWorldViewProps> = ({
  lang,
  shareRoomId,
  pull,
  effectiveFutbolTab,
  setEffectiveFutbolTab,
  futbolFiltersOpen,
  setFutbolFiltersOpen,
  futbolLeagueFilter,
  setFutbolLeagueFilter,
  futbolLangFilter,
  setFutbolLangFilter,
  footballLiveBrand,
  setFootballLiveBrand,
  sportsSearch,
  setSportsSearch,
  activeVideoRawUrl,
  activeMultiUrls = [],
  loadingItemId,
  loadingTdt,
  footballSectionLiveChannels,
  footballNetworkCounts,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlaySportsMatch,
  onPlaySecondaryChannel,
  onPlayTdtChannel,
}) => {
  const futbolFavOnly = useAppStore((s) => s.futbolFavOnly);
  const setFutbolFavOnly = useAppStore((s) => s.setFutbolFavOnly);

  const laLigaDial54Channel = React.useMemo<SpanishTdtChannel>(() => {
    const match = footballSectionLiveChannels.find(
      (ch) => ch.id === PRIORITY_ONE_CHANNEL_ID || ch.dial === 54
    );
    if (match) return match;
    return {
      id: PRIORITY_ONE_CHANNEL_ID,
      dial: 54,
      name: 'Movistar LaLiga TV',
      shortMark: 'MLIGA',
      brandTone: '#00a8e8',
      network: 'Movistar Plus+',
      category: 'movistar',
      quality: '1080p FHD',
      description: 'Señal 2 M+ LaLiga FHD · VOD 4K',
      channels: [
        {
          id: 'mlaliga-vod4k',
          name: 'Señal 2 M+ LaLiga FHD · VOD 4K',
          sourceUrl: PRIORITY_ONE_TRACK_URL,
          quality: '1080p FHD',
          language: 'ES',
        },
      ],
    };
  }, [footballSectionLiveChannels]);

  const handleLaunchChannel = React.useCallback(
    (ch: SpanishTdtChannel) => {
      triggerHaptic('success');
      recordRecentChannelSync({
        channelId: ch.id,
        channelName: ch.name,
        sourceUrl: ch.channels[0]?.sourceUrl || '',
        dial: ch.dial ?? null,
        logoUrl: ch.logoUrl ?? null,
      });
      prewarmZappingNeighbors(footballSectionLiveChannels, ch.id);
      onPlayTdtChannel(ch, 0);
    },
    [footballSectionLiveChannels, onPlayTdtChannel]
  );

  const activeFilterCount =
    (footballLiveBrand !== 'all' ? 1 : 0) +
    (futbolFavOnly ? 1 : 0);

  const hasIntraFutbolState =
    effectiveFutbolTab === 'channels' ||
    futbolLeagueFilter !== '' ||
    footballLiveBrand !== 'all' ||
    futbolLangFilter !== 'all';

  useBackInterceptor(
    hasIntraFutbolState,
    'futbol-intra-filters',
    () => {
      if (futbolLeagueFilter !== '' || footballLiveBrand !== 'all' || futbolLangFilter !== 'all') {
        setFutbolLeagueFilter('');
        setFootballLiveBrand('all');
        setFutbolLangFilter('all');
        return true;
      }
      if (effectiveFutbolTab === 'channels') {
        setEffectiveFutbolTab('matches');
        return true;
      }
      return false;
    },
    { priority: 5 }
  );

  const { favChannels, regularChannels } = React.useMemo(() => {
    const favs: SpanishTdtChannel[] = [];
    const rest: SpanishTdtChannel[] = [];
    for (const ch of footballSectionLiveChannels) {
      const favId = buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name);
      if (isChannelFavorited(favId)) {
        favs.push(ch);
      } else if (!futbolFavOnly) {
        rest.push(ch);
      }
    }
    return { favChannels: favs, regularChannels: rest };
  }, [footballSectionLiveChannels, isChannelFavorited, futbolFavOnly]);

  const renderChannelCard = (ch: SpanishTdtChannel) => {
    const favId = buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name);
    const faved = isChannelFavorited(favId);
    const regMeta = getChannelRegionMeta(ch);
    const isPlaying = Boolean(
      activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
    );
    return (
      <div
        key={ch.id}
        className={`relative group min-h-[76px] p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
          isPlaying
            ? 'border-[#9146FF] bg-[#9146FF]/[0.14] shadow-[0_8px_24px_rgba(145,70,255,0.22)]'
            : 'bg-[#0D0D12] border-white/[0.08] hover:border-white/20'
        }`}
      >
        <button
          type="button"
          onClick={() => handleLaunchChannel(ch)}
          aria-label={`${pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })} ${ch.name}`}
          className="absolute inset-0 z-0 rounded-2xl cursor-pointer"
        />

        <div className="relative z-10 flex-1 min-w-0 flex items-center gap-3 pointer-events-none">
          <ChannelLogoBadge channel={ch} size="md" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-display font-bold text-[15px] text-white leading-snug break-words flex items-baseline flex-wrap gap-x-1.5">
              <span className="break-words">{ch.name}</span>
              <span className="text-xs font-medium text-zinc-400 shrink-0">
                · {regMeta.langTag}
              </span>
            </p>
            <p className="text-xs text-zinc-400 leading-snug break-words">
              {ch.category === 'china_football'
                ? pickLang(lang, {
                    es: 'China · Fútbol Internacional HD',
                    ca: 'Xina · Futbol Internacional HD',
                    en: 'China · World Football HD',
                  })
                : ch.network}
            </p>
          </div>
        </div>

        <div className="relative z-10 flex items-center shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              onToggleChannelFavorite({
                favId,
                title: ch.name,
                channelLabel: ch.shortMark,
                channelUrl: ch.channels[0]?.sourceUrl || '',
                competition: ch.network,
                sport: 'soccer',
              });
            }}
            aria-pressed={faved}
            aria-label={pickLang(lang, { es: 'Favorito', ca: 'Favorit', en: 'Favorite' })}
            className={`min-w-11 min-h-11 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
              faved
                ? 'text-[#A78BFA] bg-[#9146FF]/18'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <Star className={`w-4 h-4 ${faved ? 'fill-current nc-pop-spring' : ''}`} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div ref={pull.containerRef} {...pull.pullHandlers} className="space-y-3">
      {pull.pullDistance > 10 && (
        <div className="text-center text-xs text-[#A78BFA] font-semibold py-1">
          {pull.isRefreshing
            ? pickLang(lang, {
                es: 'Actualizando...',
                ca: 'Actualitzant...',
                en: 'Refreshing...',
              })
            : pickLang(lang, {
                es: 'Suelta para actualizar',
                ca: 'Deixa anar per actualitzar',
                en: 'Release to refresh',
              })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <SegmentedControl
          compact
          layoutId="futbol-main-tabs"
          value={effectiveFutbolTab}
          onChange={(tTab) => {
            triggerHaptic('light');
            setEffectiveFutbolTab(tTab);
          }}
          options={[
            { id: 'matches', label: pickLang(lang, { es: 'Partidos', ca: 'Partits', en: 'Matches' }) },
            { id: 'channels', label: pickLang(lang, { es: 'Canales TV', ca: 'Canals TV', en: 'TV Channels' }) },
          ]}
        />

        {effectiveFutbolTab === 'channels' && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setFutbolFiltersOpen(true);
            }}
            className={`min-h-11 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-colors tabular-nums ${
              activeFilterCount > 0
                ? 'bg-[#9146FF] border-[#9146FF] text-white'
                : 'bg-[#09090b] hover:bg-white/[0.08] border-white/[0.08] text-zinc-200'
            }`}
          >
            <SlidersHorizontal
              className={`w-3.5 h-3.5 ${activeFilterCount > 0 ? 'text-white' : 'text-[#A78BFA]'}`}
            />
            <span>{pickLang(lang, { es: 'Redes', ca: 'Xarxes', en: 'Networks' })}</span>
            {activeFilterCount > 0 && <span className="opacity-90">· {activeFilterCount}</span>}
          </button>
        )}
      </div>

      {/* Priority #1 Direct Launch: Movistar LaLiga TV · DIAL 54 */}
      <button
        type="button"
        onClick={() => handleLaunchChannel(laLigaDial54Channel)}
        className="w-full min-h-[64px] px-4 py-3 rounded-2xl bg-[#09090b] hover:bg-[#111114] border border-white/[0.12] hover:border-[#38BDF8]/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer active:scale-[0.99]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-11 h-11 rounded-xl bg-[#00a8e8]/15 border border-[#00a8e8]/40 text-[#38BDF8] font-mono font-bold text-sm flex items-center justify-center shrink-0">
            54
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-display font-bold text-sm sm:text-[15px] text-white truncate">
                Movistar LaLiga TV
              </p>
              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono font-semibold text-[#38BDF8] shrink-0">
                DIAL 54 · FHD
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {pickLang(lang, {
                es: 'Señal Principal · Acceso instantáneo 1 toque',
                ca: 'Senyal Principal · Accés instantani 1 toc',
                en: 'Primary Feed · Instant 1-tap launch',
              })}
            </p>
          </div>
        </div>
        <span className="min-h-11 px-3.5 rounded-xl bg-white text-black font-semibold text-xs inline-flex items-center gap-1.5 shrink-0">
          <Play className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline">
            {pickLang(lang, { es: 'Ver ahora', ca: 'Veure ara', en: 'Watch now' })}
          </span>
          <Tv className="w-3.5 h-3.5 sm:hidden" />
        </span>
      </button>

      {effectiveFutbolTab === 'matches' ? (
        <FootballMatchboard
          lang={lang}
          shareRoomId={shareRoomId}
          searchQuery={sportsSearch}
          onSearchQueryChange={setSportsSearch}
            langFilter={futbolLangFilter}
            leagueFilter={futbolLeagueFilter}
            onSelectLeagueFilter={setFutbolLeagueFilter}
            brandFilter={footballLiveBrand}
            favoritesOnly={futbolFavOnly}
            onClearCalendarScope={() => {
              setSportsSearch('');
              setFutbolLeagueFilter('');
            }}
            onResetFilters={() => {
              setSportsSearch('');
              setFutbolLeagueFilter('');
              setFootballLiveBrand('all');
              setFutbolLangFilter('all');
              setFutbolFavOnly(false);
            }}
            activeVideoRawUrl={activeVideoRawUrl}
            activeMultiUrls={activeMultiUrls}
            loadingItemId={loadingItemId}
            onPlaySportsMatch={onPlaySportsMatch}
            onPlaySecondaryChannel={
              onPlaySecondaryChannel
                ? (m, idx) => {
                    const chosen = m.channels[idx] || m.channels[0];
                    if (!chosen?.sourceUrl) return;
                    const fallbackUrls = m.channels
                      .map((c) => c.sourceUrl)
                      .filter((u) => Boolean(u && u !== chosen.sourceUrl));
                    onPlaySecondaryChannel({
                      sourceUrl: chosen.sourceUrl,
                      fallbackUrls,
                      title: m.title,
                      subtitle: m.competition,
                      matchId: m.id,
                    });
                  }
                : undefined
            }
            onAddToMultiScreen={onPlaySecondaryChannel}
            isChannelFavorited={isChannelFavorited}
            onToggleChannelFavorite={onToggleChannelFavorite}
          />
      ) : (
        <div className="space-y-4">
          {loadingTdt && footballSectionLiveChannels.length === 0 ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#9146FF]" />
            </div>
          ) : favChannels.length === 0 && regularChannels.length === 0 ? (
            <div className="py-10 px-4 rounded-2xl bg-[#0D0D12] border border-white/[0.08] text-center text-sm text-zinc-400">
              {futbolFavOnly
                ? pickLang(lang, {
                    es: 'No tienes canales de fútbol favoritos todavía.',
                    ca: 'Encara no tens canals de futbol favorits.',
                    en: 'No favorite football channels yet.',
                  })
                : pickLang(lang, {
                    es: 'No hay canales con este filtro.',
                    ca: 'No hi ha canals amb aquest filtre.',
                    en: 'No channels match this filter.',
                  })}
            </div>
          ) : (
            <>
              {favChannels.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2 px-1">
                    <Star className="w-4 h-4 text-[#A78BFA] fill-current" />
                    <h3 className="text-sm font-bold text-white">
                      {pickLang(lang, { es: 'Favoritos', ca: 'Favorits', en: 'Favorites' })}
                    </h3>
                  </div>
                  <div className="space-y-3">{favChannels.map(renderChannelCard)}</div>
                </section>
              )}

              {regularChannels.length > 0 && (
                <section className="space-y-3">
                  {favChannels.length > 0 && (
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
                      {pickLang(lang, {
                        es: 'Todos los canales',
                        ca: 'Tots els canals',
                        en: 'All channels',
                      })}
                    </h3>
                  )}
                  <div className="space-y-3">{regularChannels.map(renderChannelCard)}</div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      <BottomSheet
        isOpen={futbolFiltersOpen}
        onClose={() => setFutbolFiltersOpen(false)}
        lang={lang}
        title={pickLang(lang, { es: 'Filtros de Fútbol', ca: 'Filtres de Futbol', en: 'Football Filters' })}
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setFutbolLangFilter('all');
                setFutbolLeagueFilter('');
                setFootballLiveBrand('all');
                setFutbolFavOnly(false);
              }}
              className="flex-1 min-h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all"
            >
              {pickLang(lang, { es: 'Limpiar', ca: 'Netejar', en: 'Reset' })}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setFutbolFiltersOpen(false);
              }}
              className="flex-1 min-h-12 rounded-2xl bg-[#9146FF] hover:bg-[#7C3AED] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all shadow-[0_8px_24px_rgba(145,70,255,0.38)]"
            >
              {pickLang(lang, { es: 'Aplicar', ca: 'Aplicar', en: 'Apply' })}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {pickLang(lang, {
                es: 'Ligas (filtra partidos)',
                ca: 'Lligues (filtra partits)',
                en: 'Leagues (filters matches)',
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { id: '', label: pickLang(lang, { es: 'Todas', ca: 'Totes', en: 'All', zh: '全部', rif: 'Akk' }) },
                { id: 'barca_madrid', label: pickLang(lang, { es: 'Barça y Madrid', ca: 'Barça i Madrid', en: 'Barça & Madrid', zh: '巴萨与皇马', rif: 'Barça d Madrid' }) },
                { id: 'espana', label: pickLang(lang, { es: 'Selección Española', ca: 'Selecció Espanyola', en: 'Spain NT', zh: '西班牙国家队', rif: 'Spanya' }) },
                { id: 'champions', label: 'Champions League' },
                { id: 'laliga', label: 'LaLiga' },
                { id: 'hypermotion', label: 'LaLiga Hypermotion' },
                { id: 'premier', label: 'Premier League' },
                { id: 'europa', label: 'Europa League' },
                { id: 'serie a', label: 'Serie A' },
                { id: 'bundesliga', label: 'Bundesliga' },
                { id: 'world', label: pickLang(lang, { es: 'Selecciones', ca: 'Seleccions', en: 'Internationals', zh: '国家队赛事', rif: 'Tiraqimin n tmura' }) },
              ].map((lg) => (
                <button
                  key={lg.id || 'all-lg'}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setFutbolLeagueFilter(lg.id);
                    if (lg.id && effectiveFutbolTab !== 'matches') {
                      setEffectiveFutbolTab('matches');
                    }
                  }}
                  className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold border cursor-pointer active:scale-95 transition-all ${
                    futbolLeagueFilter === lg.id
                      ? 'bg-[#9146FF] border-[#9146FF] text-white'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-200 hover:bg-white/[0.09]'
                  }`}
                >
                  {lg.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {pickLang(lang, {
                es: 'Redes de Canales (filtra señales)',
                ca: 'Xarxes de Canals (filtra senyals)',
                en: 'Channel Networks (filters feeds)',
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', flagCode: 'all', label: pickLang(lang, { es: 'Todos', ca: 'Tots', en: 'All' }) },
                  { id: 'dazn', flagCode: 'es', label: 'DAZN (España · Prioritario)' },
                  { id: 'movistar', flagCode: 'es', label: 'Movistar Plus+ (España)' },
                  { id: 'china_football', flagCode: 'cn', label: pickLang(lang, { es: 'Fútbol China (CCTV-5)', ca: 'Futbol Xina (CCTV-5)', en: 'China Football (CCTV-5)' }) },
                  { id: 'bein_arabic', flagCode: 'qa', label: pickLang(lang, { es: 'beIN SPORTS (Árabe)', ca: 'beIN SPORTS (Àrab)', en: 'beIN SPORTS (Arabic)' }) },
                  { id: 'uk_sports', flagCode: 'uk', label: pickLang(lang, { es: 'Deportes Reino Unido (EN)', ca: 'Esports Regne Unit (EN)', en: 'UK Sports (EN)' }) },
                  { id: 'beinsports', flagCode: 'all', label: 'beIN SPORTS (Global)' },
                  { id: 'espn', flagCode: 'lat', label: 'ESPN (1–7)' },
                  { id: 'dsports', flagCode: 'lat', label: 'DSports' },
                  { id: 'tnt_space', flagCode: 'lat', label: 'TNT y Space' },
                  { id: 'world_cricket', flagCode: 'all', label: 'Cricket & Mundial' },
                  { id: 'rbtv_sports', flagCode: 'all', label: 'RBTV+ Deportes' },
                ] as const
              ).map((br) => {
                const netCount = footballNetworkCounts[br.id] ?? 0;
                const active = footballLiveBrand === br.id;
                return (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setFootballLiveBrand(br.id);
                      if (br.id !== 'china_football' && br.id !== 'all') {
                        setFutbolLangFilter('all');
                      }
                    }}
                    className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-all ${
                      active
                        ? 'bg-[#9146FF] border-[#9146FF] text-white'
                        : 'bg-white/[0.04] border-white/[0.08] text-zinc-200 hover:bg-white/[0.09]'
                    }`}
                  >
                    <FlagBadgeSvg code={br.flagCode} className="w-4 h-2.5 shrink-0" />
                    <span>{br.label}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        active ? 'text-white/90' : 'text-zinc-400'
                      }`}
                    >
                      ({netCount})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
