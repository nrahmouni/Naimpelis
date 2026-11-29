import React from 'react';
import { Loader2, SlidersHorizontal, Star } from 'lucide-react';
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
import { useAppStore } from '../../store/useAppStore';
import { ChannelLogoBadge, getChannelRegionMeta } from '../ui/ChannelLogoBadge';
import { FlagBadgeSvg } from '../ui/LanguageBadge';
import { BottomSheet, SegmentedControl } from '../ui/DesignSystem';
import type { FootballBrandFilter } from './useLiveTvAndSportsCatalog';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { getPlatformMaxMultiScreens } from '../../hooks/playback/multiScreenHelpers';

const FootballMatchboard = lazyWithRetry(() =>
  import('../FootballMatchboard').then((m) => ({ default: m.FootballMatchboard }))
);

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
  onNavigateWorld?: (world: import('../../store/useAppStore').PrimaryWorldId) => void;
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
  onNavigateWorld,
}) => {
  const futbolFavOnly = useAppStore((s) => s.futbolFavOnly);
  const setFutbolFavOnly = useAppStore((s) => s.setFutbolFavOnly);
  const [maxMultiScreens, setMaxMultiScreens] = React.useState<number>(() =>
    getPlatformMaxMultiScreens()
  );

  React.useEffect(() => {
    const syncCap = () => setMaxMultiScreens(getPlatformMaxMultiScreens());
    window.addEventListener('resize', syncCap);
    return () => window.removeEventListener('resize', syncCap);
  }, []);

  const activeFilterCount =
    (futbolLeagueFilter ? 1 : 0) +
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
            ? 'border-[#7C3AED] bg-[#7C3AED]/[0.14] shadow-[0_8px_24px_rgba(124,58,237,0.2)]'
            : 'bg-[#0D0D12] border-white/[0.08] hover:border-white/20'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('success');
            onPlayTdtChannel(ch, 0);
          }}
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
                ? 'text-[#A78BFA] bg-[#7C3AED]/18'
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
    <div ref={pull.containerRef} {...pull.pullHandlers} className="space-y-4">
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

      <div className="flex items-center gap-2.5">
        <div className="flex-1 min-w-0">
          <SegmentedControl
            layoutId="futbol-main-tabs"
            value={effectiveFutbolTab}
            onChange={(tTab) => {
              triggerHaptic('light');
              setEffectiveFutbolTab(tTab);
            }}
            options={[
              { id: 'matches', label: pickLang(lang, { es: 'Partidos', ca: 'Partits', en: 'Matches' }) },
              { id: 'channels', label: pickLang(lang, { es: 'Canales', ca: 'Canals', en: 'Channels' }) },
            ]}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setFutbolFiltersOpen(true);
          }}
          className={`min-h-12 px-4 rounded-2xl border text-xs font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer active:scale-95 transition-all ${
            activeFilterCount > 0
              ? 'bg-[#7C3AED] border-[#7C3AED] text-white shadow-[0_6px_20px_rgba(124,58,237,0.38)]'
              : 'bg-[#0D0D12] hover:bg-white/[0.08] border-white/[0.08] text-zinc-200'
          }`}
        >
          <SlidersHorizontal
            className={`w-4 h-4 ${activeFilterCount > 0 ? 'text-white' : 'text-[#A78BFA]'}`}
          />
          <span>{pickLang(lang, { es: 'Filtros', ca: 'Filtres', en: 'Filters' })}</span>
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-white font-mono text-[11px] tabular-nums leading-none">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {onNavigateWorld && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onNavigateWorld('champions');
            }}
            className="min-h-11 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] hover:border-sky-400/50 text-xs font-semibold text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {pickLang(lang, {
              es: `MultiChampions (1–${maxMultiScreens} pantallas)`,
              ca: `MultiChampions (1–${maxMultiScreens} pantalles)`,
              en: `MultiChampions (1–${maxMultiScreens} screens)`,
            })}
          </button>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => {
              triggerHaptic('light');
              onNavigateWorld('movistardazn');
            }}
            className="min-h-11 px-3.5 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] hover:border-[#00A9E0]/55 text-xs font-semibold text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            DAZN & Movistar+
          </button>
        </div>
      )}

      {effectiveFutbolTab === 'matches' ? (
        <React.Suspense
          fallback={
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#7C3AED]" />
            </div>
          }
        >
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
        </React.Suspense>
      ) : (
        <div className="space-y-4">
          {loadingTdt && footballSectionLiveChannels.length === 0 ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#7C3AED]" />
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
              className="flex-1 min-h-12 rounded-2xl bg-[#7C3AED] hover:bg-[#8B5CF6] text-xs font-bold text-white cursor-pointer active:scale-95 transition-all shadow-[0_8px_24px_rgba(124,58,237,0.35)]"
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
                      ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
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
                        ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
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
