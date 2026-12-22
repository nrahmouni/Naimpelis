import React from 'react';
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Star,
  Tv,
} from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  FootballMatchboardItem,
  MultiScreenSourceInput,
} from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import {
  resolveCanonicalMatchState,
  sanitizeMatchScoreValue,
} from '../../../shared/sportsMatchState';
import { buildChannelFavId } from '../../utils/storage';
import { useSportsAntiSpoiler } from '../../utils/sportsAntiSpoiler';
import {
  formatLocalKickoffDateLabel,
  formatLocalKickoffTime,
  formatMinutesUntilKickoff,
} from '../../utils/localMatchTime';
import { prewarmStreamHead } from '../../utils/streamPrewarm';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import {
  pickPreferredChannelIndex,
  resolveRecommendedSportsLang,
} from './FootballMatchboardHelpers';
import {
  buildFormattedFootballSignals,
  formatFootballSignalInfo,
} from './footballSignalFormatter';
import { BentoMatchCard } from './BentoMatchCard';

interface FootballMatchRowProps {
  item: FootballMatchboardItem;
  lang: AppLanguage;
  shareRoomId?: string;
  isLiveScoreStale?: boolean;
  showLeagueBadge?: boolean;
  showZhIndicator?: boolean;
  activeVideoRawUrl?: string;
  activeMultiUrls?: string[];
  loadingItemId?: string | null;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onOpenMatchSheet: (item: FootballMatchboardItem) => void;
  onQuickWatch: (
    e: React.MouseEvent,
    item: FootballMatchboardItem,
    channelIndex: number,
    preferNative?: boolean
  ) => void;
  onLoadNativeSignals?: (item: FootballMatchboardItem) => void;
  nativeSignalsLoading?: boolean;
  onAddToMultiScreen?: (source: MultiScreenSourceInput) => void;
}

export const FootballMatchRow = React.memo<FootballMatchRowProps>(
  ({
    item: rawItem,
    lang,
    isLiveScoreStale = false,
    showZhIndicator = false,
    activeVideoRawUrl,
    activeMultiUrls = [],
    loadingItemId,
    isChannelFavorited,
    onToggleChannelFavorite,
    onOpenMatchSheet,
    onQuickWatch,
    onLoadNativeSignals,
    nativeSignalsLoading = false,
    onAddToMultiScreen,
  }) => {
    const item = React.useMemo(() => {
      const canonical = resolveCanonicalMatchState({
        rawState: rawItem.statusState,
        kickoffMs: rawItem.kickoffMs,
        kickoffIso: rawItem.kickoffIso,
      });
      if (canonical.statusState === rawItem.statusState) return rawItem;
      return {
        ...rawItem,
        statusState: canonical.statusState,
        homeScore: sanitizeMatchScoreValue(rawItem.homeScore, canonical.statusState),
        awayScore: sanitizeMatchScoreValue(rawItem.awayScore, canonical.statusState),
      };
    }, [rawItem]);

    const recommendedSportsLang = showZhIndicator ? 'ZH' : resolveRecommendedSportsLang(lang);
    const preferredIdx = React.useMemo(
      () => pickPreferredChannelIndex(item.channels, lang, showZhIndicator),
      [item.channels, lang, showZhIndicator]
    );

    const primaryCh = preferredIdx >= 0 ? item.channels[preferredIdx] : item.channels[0];
    const favId = buildChannelFavId(
      primaryCh?.sourceUrl || item.eventId || item.id,
      `${item.homeTeam} vs ${item.awayTeam}`
    );
    const isSaved = isChannelFavorited(favId);
    const isPlayingThisMatch = item.channels.some(
      (c) => activeVideoRawUrl && c.sourceUrl === activeVideoRawUrl
    );
    const isInMultiScreen = item.channels.some(
      (c) => c.sourceUrl && activeMultiUrls.includes(c.sourceUrl)
    );
    const [antiSpoilerEnabled] = useSportsAntiSpoiler();
    const [revealedScore, setRevealedScore] = React.useState(false);

    React.useEffect(() => {
      setRevealedScore(false);
    }, [item.id]);

    const isExtracting = nativeSignalsLoading || Boolean(loadingItemId?.startsWith(item.id));
    const canMaskScore =
      antiSpoilerEnabled && (item.statusState === 'live' || item.statusState === 'finished');
    const maskMatchScore = canMaskScore && !revealedScore;

    const orderedFeedEntries = React.useMemo(() => {
      if (item.channels.length === 0) return [];
      const entries = item.channels.map((ch, idx) => ({ ch, idx }));
      if (preferredIdx > 0 && preferredIdx < entries.length) {
        const [pref] = entries.splice(preferredIdx, 1);
        entries.unshift(pref);
      }
      return entries;
    }, [item.channels, preferredIdx]);

    const formattedSignals = React.useMemo(
      () => buildFormattedFootballSignals(orderedFeedEntries, lang),
      [orderedFeedEntries, lang]
    );
    const primaryEntry = formattedSignals[0];

    const broadcasterHint = React.useMemo(() => {
      const hkTwGuide = [
        ...(item.verifiedTvGuide?.hk || []),
        ...(item.verifiedTvGuide?.tw || []),
      ];
      if (recommendedSportsLang === 'EN' && item.verifiedTvGuide?.en?.length) {
        return item.verifiedTvGuide.en[0];
      }
      if (
        (recommendedSportsLang === 'ZH' ||
          recommendedSportsLang === 'HK' ||
          recommendedSportsLang === 'TW') &&
        hkTwGuide.length
      ) {
        return hkTwGuide[0];
      }
      if (item.spanishBroadcaster?.name) {
        return item.spanishBroadcaster.name;
      }
      if (item.verifiedTvGuide?.es?.length) {
        return item.verifiedTvGuide.es[0];
      }
      if (item.verifiedTvGuide?.en?.length) {
        return item.verifiedTvGuide.en[0];
      }
      if (primaryCh) {
        return formatFootballSignalInfo(primaryCh, lang)
          .title.replace(/^Se[ñn]al\s+(?:Principal|\d+)\s+/i, '')
          .replace(/\s*\(Gu[ií]a TV\)\s*/gi, '')
          .trim();
      }
      return '';
    }, [recommendedSportsLang, item.verifiedTvGuide, item.spanishBroadcaster, primaryCh, lang]);

    const kickoffSource = item.kickoffMs || item.kickoffIso;
    const localKickoffTime = formatLocalKickoffTime(kickoffSource, item.kickoffTime);
    const localKickoffDateLabel = formatLocalKickoffDateLabel(
      kickoffSource,
      item.kickoffDateLabel
    );
    const countdownLabel = formatMinutesUntilKickoff(kickoffSource);

    const subStatusLabel = React.useMemo(() => {
      if (item.statusState === 'live') {
        const clean = String(item.statusLabel || '').trim();
        if (clean && !/^(?:en vivo|en directo|live)$/i.test(clean)) {
          return clean;
        }
        return pickLang(lang, { es: 'Directo', ca: 'Directe', en: 'Live', zh: '直播', rif: 'Srid' });
      }
      if (item.statusState === 'finished') {
        const clean = String(item.statusLabel || '').trim();
        if (clean && !antiSpoilerEnabled && clean.length <= 12) {
          return clean;
        }
        return pickLang(lang, { es: 'Finalizado', ca: 'Finalitzat', en: 'Final', zh: '已结束' });
      }
      if (countdownLabel) return countdownLabel;
      if (localKickoffDateLabel && localKickoffDateLabel !== 'Hoy') return localKickoffDateLabel;
      return pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today', zh: '今天', rif: 'Assa' });
    }, [item.statusState, item.statusLabel, antiSpoilerEnabled, countdownLabel, localKickoffDateLabel, lang]);

    const handleWarm = () => {
      prewarmStreamHead(primaryCh?.sourceUrl);
      if (primaryCh?.sourceUrl) {
        scheduleFocusDwellPrewarm(
          {
            id: item.id,
            kind: 'match',
            channelName: primaryCh.label || `${item.homeTeam} vs ${item.awayTeam}`,
            streamUrl: primaryCh.sourceUrl,
            expectedProgram: `${item.homeTeam} vs ${item.awayTeam}`,
          },
          260
        );
      }
    };

    const handleCancelWarm = () => {
      cancelFocusDwellPrewarm(item.id);
    };

    const competitionLabel = item.leagueName || item.groupTitle || '';

    const cornerAction = (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          triggerHaptic('light');
          onToggleChannelFavorite({
            favId,
            title: `${item.homeTeam} vs ${item.awayTeam}`,
            channelLabel:
              primaryCh?.label ||
              item.groupTitle ||
              pickLang(lang, { es: 'Partido', ca: 'Partit', en: 'Match' }),
            channelUrl: primaryCh?.sourceUrl || `match:${item.eventId || item.id}`,
            competition: item.groupTitle,
            sport: 'soccer',
          });
        }}
        aria-pressed={isSaved}
        aria-label={pickLang(lang, {
          es: 'Guardar partido en favoritos',
          ca: 'Desar partit als favorits',
          en: 'Save match to favorites',
          zh: '收藏比赛',
          rif: 'Ḥrez lmatch',
        })}
        className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition-colors ${
          isSaved
            ? 'text-white bg-white/[0.14]'
            : 'text-zinc-500 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        <Star className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
      </button>
    );

    const footerSlot = primaryEntry ? (
      <>
        <button
          type="button"
          data-tv-focusable="true"
          disabled={Boolean(loadingItemId)}
          onClick={(e) => {
            e.stopPropagation();
            onQuickWatch(e, item, primaryEntry.idx, true);
          }}
          className={`flex-1 min-w-0 min-h-8 px-2 sm:px-2.5 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors active:scale-[0.98] disabled:opacity-60 ${
            activeVideoRawUrl && primaryEntry.ch.sourceUrl === activeVideoRawUrl
              ? 'bg-white text-black'
              : item.statusState === 'live'
              ? 'bg-white hover:bg-zinc-200 text-black'
              : 'bg-white/[0.08] hover:bg-white/[0.15] text-white'
          }`}
        >
          {isExtracting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Play className="w-3 h-3 fill-current shrink-0" />
          )}
          <span>
            {isExtracting
              ? pickLang(lang, { es: '…', ca: '…', en: '…' })
              : isPlayingThisMatch
              ? pickLang(lang, { es: 'Viendo', ca: 'Veient', en: 'Live' })
              : pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })}
          </span>
        </button>

        {canMaskScore && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              setRevealedScore((prev) => !prev);
            }}
            aria-label={
              maskMatchScore
                ? pickLang(lang, { es: 'Mostrar marcador', ca: 'Mostrar marcador', en: 'Show score' })
                : pickLang(lang, { es: 'Ocultar marcador', ca: 'Ocultar marcador', en: 'Hide score' })
            }
            className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {maskMatchScore ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}

        {onAddToMultiScreen && primaryCh?.sourceUrl && (
          <button
            type="button"
            disabled={Boolean(loadingItemId)}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              window.dispatchEvent(
                new CustomEvent('rtv:beta-intro', { detail: { feature: 'multiscreen' } })
              );
              const fallbackUrls = orderedFeedEntries
                .map(({ ch }) => ch.sourceUrl)
                .filter((u): u is string => Boolean(u && u !== primaryCh.sourceUrl));
              onAddToMultiScreen({
                sourceUrl: primaryCh.sourceUrl,
                fallbackUrls,
                title: `${item.homeTeam} vs ${item.awayTeam}`,
                subtitle: item.leagueName || item.groupTitle || 'Multipantalla HD',
                matchId: item.id,
              });
            }}
            aria-label={pickLang(lang, {
              es: 'Añadir a multipantalla',
              ca: 'Afegir a multipantalla',
              en: 'Add to multi-view',
            })}
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isInMultiScreen
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 hover:text-white'
            }`}
          >
            {isInMultiScreen ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}

        {formattedSignals.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              if (item.statusState === 'live') onLoadNativeSignals?.(item);
              onOpenMatchSheet(item);
            }}
            aria-label={pickLang(lang, {
              es: `Ver ${formattedSignals.length} señales`,
              ca: `Veure ${formattedSignals.length} senyals`,
              en: `View ${formattedSignals.length} streams`,
            })}
            className="h-8 min-w-7 px-1.5 sm:px-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-semibold text-zinc-300 hover:text-white inline-flex items-center justify-center gap-1 shrink-0 tabular-nums cursor-pointer transition-colors"
          >
            <Tv className="hidden sm:inline w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{formattedSignals.length}</span>
          </button>
        )}
      </>
    ) : (
      <div className="w-full flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-medium text-zinc-400 truncate">
          {broadcasterHint ||
            (item.statusState === 'finished'
              ? pickLang(lang, { es: 'Resumen y stats', ca: 'Resum i stats', en: 'Match stats' })
              : pickLang(lang, { es: 'TV por confirmar', ca: 'TV per confirmar', en: 'TV TBA' }))}
        </span>
        {canMaskScore ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic('light');
              setRevealedScore((prev) => !prev);
            }}
            aria-label={
              maskMatchScore
                ? pickLang(lang, { es: 'Mostrar marcador', ca: 'Mostrar marcador', en: 'Show score' })
                : pickLang(lang, { es: 'Ocultar marcador', ca: 'Ocultar marcador', en: 'Hide score' })
            }
            className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            {maskMatchScore ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="text-[11px] font-semibold text-zinc-300 group-hover:text-white shrink-0">
            {item.statusState === 'finished'
              ? pickLang(lang, { es: 'Stats', ca: 'Stats', en: 'Stats' })
              : pickLang(lang, { es: 'Previa', ca: 'Prèvia', en: 'Info' })}
          </span>
        )}
      </div>
    );

    return (
      <BentoMatchCard
        ariaLabel={`${item.homeTeam} vs ${item.awayTeam} · ${subStatusLabel}`}
        phase={item.statusState}
        competitionLabel={competitionLabel}
        competitionLogoUrl={item.regionFlagUrl}
        homeName={item.homeTeam}
        homeShort={item.homeShort}
        homeLogoUrl={item.homeLogo}
        awayName={item.awayTeam}
        awayShort={item.awayShort}
        awayLogoUrl={item.awayLogo}
        homeScore={item.homeScore}
        awayScore={item.awayScore}
        kickoffTimeLabel={localKickoffTime || 'VS'}
        subStatusLabel={subStatusLabel}
        isScoreStale={isLiveScoreStale && item.statusState === 'live'}
        masked={maskMatchScore}
        maskedLabel={pickLang(lang, { es: 'Oculto', ca: 'Ocult', en: 'Hidden' })}
        isPlaying={isPlayingThisMatch}
        cornerAction={cornerAction}
        footerSlot={footerSlot}
        onCardClick={() => {
          triggerHaptic('light');
          if (item.statusState === 'live') onLoadNativeSignals?.(item);
          onOpenMatchSheet(item);
        }}
        onCardMouseEnter={handleWarm}
        onCardMouseLeave={handleCancelWarm}
        onCardFocus={handleWarm}
        onCardBlur={handleCancelWarm}
        onCardTouchStart={() => prewarmStreamHead(primaryCh?.sourceUrl)}
      />
    );
  }
);
