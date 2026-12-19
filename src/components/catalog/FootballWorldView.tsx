import React from 'react';
import { Play, SlidersHorizontal, Star } from 'lucide-react';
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
import { recordRecentChannelSync } from '../../utils/recentChannelsClient';
import { useAppStore, type FutbolSubTab } from '../../store/useAppStore';
import { ChannelLogoBadge, getChannelRegionMeta } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { BottomSheet, SegmentedControl } from '../ui/DesignSystem';
import { ChannelRowSkeleton } from '../ui/Skeleton';
import type { FootballBrandFilter } from './useLiveTvAndSportsCatalog';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { FootballMatchboard } from '../FootballMatchboard';
import { SportsStandingsView } from '../sports/SportsStandingsView';
import { SportsNewsView } from '../sports/SportsNewsView';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { RiffanLoaderR } from '../ui/RiffanIcons';

const RbtvWorldView = lazyWithRetry(() =>
  import('../rbtv/RbtvWorldView').then((m) => ({ default: m.RbtvWorldView }))
);

const UefaChampionsHubView = lazyWithRetry(() =>
  import('../sports/UefaChampionsHubView').then((m) => ({ default: m.UefaChampionsHubView }))
);

interface FootballWorldViewProps {
  lang: AppLanguage;
  shareRoomId?: string;
  effectiveFutbolTab: FutbolSubTab;
  setEffectiveFutbolTab: (tab: FutbolSubTab) => void;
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
  priorityChannel?: SpanishTdtChannel;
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
  priorityChannel,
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

  const laLigaDial54Channel = priorityChannel?.channels.length ? priorityChannel : undefined;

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
      onPlayTdtChannel(ch, 0);
    },
    [footballSectionLiveChannels, onPlayTdtChannel]
  );

  const activeFilterCount =
    (footballLiveBrand !== 'all' ? 1 : 0) +
    (futbolFavOnly ? 1 : 0);

  const hasIntraFutbolState =
    effectiveFutbolTab === 'standings' ||
    effectiveFutbolTab === 'uefa' ||
    effectiveFutbolTab === 'news' ||
    effectiveFutbolTab === 'channels' ||
    effectiveFutbolTab === 'rbtv' ||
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
      if (effectiveFutbolTab !== 'matches') {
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
        className={`relative group min-h-[76px] p-4 rounded-xl flex items-center justify-between gap-3 transition-colors ${
          isPlaying
            ? 'bg-[#9146FF]/16 ring-1 ring-[#9146FF]/60'
            : 'bg-[#121218] hover:bg-[#191922]'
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
            <p className="text-[13px] text-[#C2C6D4] leading-snug break-words">
              {ch.category === 'china_football'
                ? pickLang(lang, {
                    es: 'China · Fútbol Internacional HD',
                    ca: 'Xina · Futbol Internacional HD',
                    en: 'China · World Football HD',
                  })
                : ch.category === 'rbtv_sports' || /rbtv|xtream|belix/i.test(ch.network || '')
                ? pickLang(lang, {
                    es: 'Deportes internacionales',
                    ca: 'Esports internacionals',
                    en: 'International sports',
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
    <div className="rtv-broadcast-world space-y-2.5 sm:space-y-4">

      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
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
              { id: 'standings', label: pickLang(lang, { es: 'Clasificaciones', ca: 'Classificacions', en: 'Standings' }) },
              { id: 'uefa', label: 'UEFA Champions' },
              { id: 'news', label: pickLang(lang, { es: 'Noticias', ca: 'Notícies', en: 'News' }) },
              { id: 'channels', label: pickLang(lang, { es: 'Canales', ca: 'Canals', en: 'Channels' }) },
              { id: 'rbtv', label: 'RBTV+' },
            ]}
          />
        </div>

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

      {/* Permanent 1-tap flagship access to Movistar LaLiga TV · DIAL 54 across all Sports tabs */}
      <a
        href="/movistar-laliga"
        onClick={(event) => {
          if (!laLigaDial54Channel || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          handleLaunchChannel(laLigaDial54Channel);
        }}
        className="rtv-broadcast-feature group w-full min-h-[58px] px-3 sm:px-5 py-2 sm:py-3 rounded-2xl bg-[#0B0B0D] hover:bg-[#151518] border border-white/[0.08] flex items-center justify-between gap-2.5 sm:gap-4 text-left transition-colors cursor-pointer active:scale-[0.99]"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {laLigaDial54Channel ? (
            <ChannelLogoBadge channel={laLigaDial54Channel} size="md" />
          ) : (
            <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#1A1A24] text-white font-display font-extrabold text-sm sm:text-base flex items-center justify-center shrink-0 tabular-nums">
              54
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-[#FF4D57] whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E50914] animate-pulse shrink-0" aria-hidden="true" />
                <span>{pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })}</span>
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-[#A8ACB9] tabular-nums whitespace-nowrap shrink-0">
                · DIAL 54
              </span>
              <span className="hidden sm:inline text-xs font-medium text-emerald-400/90 whitespace-nowrap shrink-0">
                · Prioridad #1
              </span>
            </div>
            <p className="rtv-broadcast-channel-name font-display font-bold text-[15px] sm:text-lg text-white leading-snug whitespace-nowrap truncate">
              {laLigaDial54Channel?.name ?? 'Movistar LaLiga TV'}
            </p>
          </div>
        </div>
        <span className="min-h-11 px-3 sm:px-4 rounded-xl bg-white group-hover:bg-zinc-200 text-black font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap">
          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          <span>
            {pickLang(lang, { es: 'Ver directo', ca: 'Veure directe', en: 'Watch live' })}
          </span>
        </span>
      </a>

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
            onOpenDial54={
              laLigaDial54Channel
                ? () => handleLaunchChannel(laLigaDial54Channel)
                : () => setEffectiveFutbolTab('channels')
            }
            onOpenSportsChannels={() => setEffectiveFutbolTab('channels')}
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
      ) : effectiveFutbolTab === 'standings' ? (
        <SportsStandingsView
          lang={lang}
          initialLeagueSlug={futbolLeagueFilter === 'champions' ? 'uefa.champions' : 'esp.1'}
        />
      ) : effectiveFutbolTab === 'uefa' ? (
        <React.Suspense
          fallback={
            <div className="py-12 flex items-center justify-center">
              <RiffanLoaderR size={36} />
            </div>
          }
        >
          <UefaChampionsHubView
            lang={lang}
            activeVideoRawUrl={activeVideoRawUrl}
            activeMultiUrls={activeMultiUrls}
            loadingItemId={loadingItemId}
            isChannelFavorited={isChannelFavorited}
            onToggleChannelFavorite={onToggleChannelFavorite}
            onPlaySportsMatch={onPlaySportsMatch}
            onPlaySecondaryChannel={onPlaySecondaryChannel}
            onPlayTdtChannel={onPlayTdtChannel}
            onOpenMatchBoard={() => setEffectiveFutbolTab('matches')}
          />
        </React.Suspense>
      ) : effectiveFutbolTab === 'news' ? (
        <SportsNewsView
          lang={lang}
          onOpenDial54={
            laLigaDial54Channel
              ? () => handleLaunchChannel(laLigaDial54Channel)
              : () => setEffectiveFutbolTab('channels')
          }
        />
      ) : effectiveFutbolTab === 'rbtv' ? (
        <React.Suspense
          fallback={
            <div className="py-12 flex items-center justify-center">
              <RiffanLoaderR size={36} />
            </div>
          }
        >
          <RbtvWorldView
            lang={lang}
            externalSearchQuery={sportsSearch}
            activeVideoRawUrl={activeVideoRawUrl}
            isChannelFavorited={isChannelFavorited}
            onToggleChannelFavorite={onToggleChannelFavorite}
            onPlaySportsMatch={onPlaySportsMatch}
            onPlayTdtChannel={onPlayTdtChannel}
            onPlaySecondaryChannel={onPlaySecondaryChannel}
            onOpenMatchBoard={() => setEffectiveFutbolTab('matches')}
            onOpenUefaHub={() => setEffectiveFutbolTab('uefa')}
          />
        </React.Suspense>
      ) : (
        <div className="space-y-4">
          {loadingTdt && footballSectionLiveChannels.length === 0 ? (
            <ChannelRowSkeleton rows={6} />
          ) : favChannels.length === 0 && regularChannels.length === 0 ? (
            <div className="py-10 px-4 rounded-2xl bg-[#12121A] text-center text-sm text-zinc-400">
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
                  { id: 'rbtv_sports', flagCode: 'all', label: pickLang(lang, { es: 'Deportes internacionales', ca: 'Esports internacionals', en: 'International sports' }) },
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
                      className={`text-[11px] tabular-nums ${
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
