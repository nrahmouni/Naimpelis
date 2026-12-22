import React from 'react';
import { MotionScore } from '../../design-system/primitives/MotionScore';
import { Check, ChevronDown, ChevronRight, Columns2, Eye, EyeOff, Loader2, Play, Star, Tv } from 'lucide-react';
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
import { TeamCrestImg, hasValidScore } from './FootballMatchboardParts';
import {
  getTrackLanguageBucket,
  isPrioritySpanishHighlightMatch,
  pickPreferredChannelIndex,
  resolveRecommendedSportsLang,
} from './FootballMatchboardHelpers';
import {
  buildFormattedFootballSignals,
  formatFootballSignalInfo,
  getSignalLangTabs,
  type SignalFilterTab,
} from './footballSignalFormatter';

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
  onQuickWatch: (e: React.MouseEvent, item: FootballMatchboardItem, channelIndex: number, preferNative?: boolean) => void;
  onLoadNativeSignals?: (item: FootballMatchboardItem) => void;
  nativeSignalsLoading?: boolean;
  onAddToMultiScreen?: (source: MultiScreenSourceInput) => void;
}

export const FootballMatchRow = React.memo<FootballMatchRowProps>(({
  item: rawItem,
  lang,
  isLiveScoreStale = false,
  showLeagueBadge = false,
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
  const isExtracting = nativeSignalsLoading || Boolean(loadingItemId?.startsWith(item.id));
  const showNumericScore = hasValidScore(item.homeScore, item.awayScore);
  const canMaskScore =
    antiSpoilerEnabled && (item.statusState === 'live' || item.statusState === 'finished');
  const maskMatchScore = canMaskScore && !revealedScore;
  const isFeaturedClub = isPrioritySpanishHighlightMatch(item.homeTeam, item.awayTeam);
  const hasZhChannel =
    recommendedSportsLang === 'ZH' &&
    item.channels.some((c) => getTrackLanguageBucket(c) === 'ZH');

  const showNonDefaultStatus =
    item.statusState === 'finished' ||
    (item.statusLabel &&
      !/^por empezar$/i.test(item.statusLabel.trim()) &&
      item.statusState !== 'live');

  const showMatchday =
    Boolean(item.matchdayLabel) &&
    String(item.matchdayLabel || '').toLowerCase() !== String(item.leagueName || '').toLowerCase();

  const broadcasterHint = React.useMemo(() => {
    const hkTwGuide = [
      ...(item.verifiedTvGuide?.hk || []),
      ...(item.verifiedTvGuide?.tw || []),
    ];
    if (recommendedSportsLang === 'EN') {
      if (item.verifiedTvGuide?.en?.length) {
        return { name: item.verifiedTvGuide.en.slice(0, 2).join(' · '), color: '#38BDF8' };
      }
      if (hkTwGuide.length) {
        return { name: hkTwGuide.slice(0, 2).join(' · '), color: '#FB7185' };
      }
      if (item.spanishBroadcaster) {
        return { name: item.spanishBroadcaster.name, color: item.spanishBroadcaster.badgeColor };
      }
      if (primaryCh) {
        return { name: formatFootballSignalInfo(primaryCh, lang).title, color: '#94A3B8' };
      }
      return null;
    }
    if (recommendedSportsLang === 'ZH' || recommendedSportsLang === 'HK' || recommendedSportsLang === 'TW') {
      if (hkTwGuide.length) {
        return { name: hkTwGuide.slice(0, 2).join(' · '), color: '#FB7185' };
      }
      if (item.verifiedTvGuide?.zh?.length) {
        return { name: item.verifiedTvGuide.zh.slice(0, 2).join(' · '), color: '#F87171' };
      }
      if (item.spanishBroadcaster) {
        return { name: item.spanishBroadcaster.name, color: item.spanishBroadcaster.badgeColor };
      }
      if (primaryCh) {
        return { name: formatFootballSignalInfo(primaryCh, lang).title, color: '#94A3B8' };
      }
      return null;
    }
    if (item.spanishBroadcaster) {
      return { name: item.spanishBroadcaster.name, color: item.spanishBroadcaster.badgeColor };
    }
    if (item.verifiedTvGuide?.es?.length) {
      return { name: item.verifiedTvGuide.es.slice(0, 2).join(' · '), color: '#F59E0B' };
    }
    if (item.verifiedTvGuide?.en?.length) {
      return { name: item.verifiedTvGuide.en.slice(0, 2).join(' · '), color: '#38BDF8' };
    }
    if (hkTwGuide.length) {
      return { name: hkTwGuide.slice(0, 2).join(' · '), color: '#FB7185' };
    }
    if (primaryCh) {
      const cleanedTitle = formatFootballSignalInfo(primaryCh, lang).title
        .replace(/^Se[ñn]al\s+(?:Principal|\d+)\s+/i, '')
        .replace(/\s*\(Gu[ií]a TV\)\s*/gi, '')
        .trim();
      return { name: cleanedTitle || formatFootballSignalInfo(primaryCh, lang).title, color: '#94A3B8' };
    }
    return null;
  }, [recommendedSportsLang, item.verifiedTvGuide, item.spanishBroadcaster, primaryCh, lang]);

  // Prioritize preferred channel index first while preserving all original indices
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
  const availableLangTabs = React.useMemo(
    () => getSignalLangTabs(formattedSignals),
    [formattedSignals]
  );
  const [signalsOpen, setSignalsOpen] = React.useState(false);
  const [signalLangFilter, setSignalLangFilter] = React.useState<SignalFilterTab>('ALL');

  React.useEffect(() => {
    setSignalsOpen(false);
    setSignalLangFilter('ALL');
    setRevealedScore(false);
  }, [item.id]);

  React.useEffect(() => {
    if (!signalsOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setSignalsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [signalsOpen]);

  const visibleDropdownSignals = React.useMemo(() => {
    if (signalLangFilter === 'ALL') return formattedSignals;
    return formattedSignals.filter((entry) => entry.info.filterGroup === signalLangFilter);
  }, [formattedSignals, signalLangFilter]);

  const primaryEntry = formattedSignals[0];

  const kickoffSource = item.kickoffMs || item.kickoffIso;
  const localKickoffTime = formatLocalKickoffTime(kickoffSource, item.kickoffTime);
  const localKickoffDateLabel = formatLocalKickoffDateLabel(kickoffSource, item.kickoffDateLabel);
  const countdownLabel = formatMinutesUntilKickoff(kickoffSource);

  return (
    <article
      onMouseEnter={() => prewarmStreamHead(primaryCh?.sourceUrl)}
      onTouchStart={() => prewarmStreamHead(primaryCh?.sourceUrl)}
      className={`rtv-match-card cv-row-auto relative rounded-xl p-3 sm:px-3.5 sm:py-2.5 transition-colors ${
        isPlayingThisMatch
          ? 'bg-[#1C1829] ring-1 ring-[#9146FF]/60'
          : isFeaturedClub
          ? 'bg-[#14141C] hover:bg-[#1A1A24]'
          : 'bg-[#111117] hover:bg-[#181820]'
      }`}
    >
      {/* Responsive Broadcast Band: vertical on mobile, balanced horizontal on md+ */}
      <div aria-hidden="true" className="rtv-crest-light">
        {[item.homeLogo,item.awayLogo].map((src,i) => src ? <img key={i} alt="" loading="lazy" referrerPolicy="no-referrer" src={src} /> : null)}
      </div>
      <div className="rtv-match-layout relative z-[1] flex flex-col lg:flex-row lg:items-center gap-2.5 lg:gap-4">
        {/* LEFT + CENTER ZONE: Match metadata + Teams/Scoreboard */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Header Row: Time/Live + Minute + Anti-spoiler + League + Favorite */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0 text-[13px] leading-snug">
              {item.statusState === 'live' ? (
                <span className="inline-flex items-center gap-1.5 text-[#E50914] font-semibold">
                  <span
                    className="inline-flex h-2 w-2 rounded-full bg-[#E50914] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live', zh: '直播中', rif: 'Srid' })}
                    {item.statusLabel && !/^(?:en vivo|en directo|live)$/i.test(item.statusLabel.trim())
                      ? ` · ${item.statusLabel}`
                      : ''}
                  </span>
                </span>
              ) : (
                <span className="font-semibold tabular-nums text-[var(--text-primary)] inline-flex items-center gap-1.5 flex-wrap">
                  <span>
                    {localKickoffDateLabel && localKickoffDateLabel !== 'Hoy'
                      ? `${localKickoffDateLabel} · ${localKickoffTime}`
                      : `${pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today', zh: '今天', rif: 'Assa' })} · ${localKickoffTime}`}
                  </span>
                  {countdownLabel && (
                    <span className="text-[13px] font-medium px-1.5 py-0.5 rounded-md bg-white/[0.07] text-zinc-200">
                      {countdownLabel}
                    </span>
                  )}
                </span>
              )}

              {canMaskScore && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    setRevealedScore((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-[#D4D8E5] hover:text-white shrink-0 cursor-pointer transition-colors"
                >
                  {maskMatchScore ? (
                    <>
                      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{pickLang(lang, { es: 'Marcador oculto · Mostrar', ca: 'Marcador ocult · Mostrar', en: 'Score hidden · Show' })}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{pickLang(lang, { es: 'Ocultar marcador', ca: 'Ocultar marcador', en: 'Hide score' })}</span>
                    </>
                  )}
                </button>
              )}

              {showNonDefaultStatus && (
                <span className="text-[#A8ACB9] font-medium">
                  · {antiSpoilerEnabled && item.statusState === 'finished' ? pickLang(lang, { es: 'Finalizado', ca: 'Finalitzat', en: 'Finished' }) : item.statusLabel}
                </span>
              )}

              {showLeagueBadge && item.leagueName && (
                <span className="text-[#A8ACB9] font-medium">· {item.leagueName}</span>
              )}

              {showMatchday && (
                <span className="text-[#A8ACB9] font-medium">· {item.matchdayLabel}</span>
              )}

              {broadcasterHint && (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#B8BCCB]">
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="truncate max-w-[180px]">{broadcasterHint.name}</span>
                </span>
              )}
            </div>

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
              className={`relative z-10 min-w-11 min-h-11 -my-1.5 -mr-1 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-colors shrink-0 ${
                isSaved
                  ? 'text-[var(--text-primary)] bg-[var(--brand-primary)]/18'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Star className={`w-4 h-4 ${isSaved ? 'fill-current nc-pop-spring' : ''}`} />
            </button>
          </div>

          {/* Scoreboard: stacked on mobile, sleek broadcast matchup on md+ */}
          <div className="rtv-match-scoreboard w-full rounded-xl px-2.5 py-2 sm:px-3 sm:py-2">
            {/* Mobile / Tablet Compact Stacked Matchup */}
            <div className="rtv-match-mobile-teams space-y-2 md:hidden">
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <TeamCrestImg src={item.homeLogo} shortCode={item.homeShort} alt={item.homeTeam} />
                  <span className="font-display text-base font-bold text-white leading-snug break-words">
                    {item.homeTeam}
                  </span>
                  {hasZhChannel && (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-xs font-bold shrink-0">
                      ZH
                    </span>
                  )}
                </div>
                {maskMatchScore ? (
                  <span className="text-[13px] font-semibold text-[#A1A6B8] shrink-0">–</span>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span aria-label={pickLang(lang, { es: 'Actualizando marcador', ca: 'Actualitzant marcador', en: 'Updating score' })} className="font-display text-xl font-extrabold tabular-nums text-zinc-400 animate-pulse shrink-0">·</span>
                ) : showNumericScore ? (
                  <MotionScore value={item.homeScore} className="font-display text-xl font-extrabold tabular-nums text-white shrink-0"/>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <TeamCrestImg src={item.awayLogo} shortCode={item.awayShort} alt={item.awayTeam} />
                  <span className="font-display text-base font-bold text-white leading-snug break-words">
                    {item.awayTeam}
                  </span>
                </div>
                {maskMatchScore ? (
                  <span className="text-[13px] font-semibold text-[#A1A6B8] shrink-0">–</span>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span aria-hidden="true" className="font-display text-xl font-extrabold tabular-nums text-zinc-400 animate-pulse shrink-0">·</span>
                ) : showNumericScore ? (
                  <MotionScore value={item.awayScore} className="font-display text-xl font-extrabold tabular-nums text-white shrink-0"/>
                ) : null}
              </div>
            </div>

            {/* Desktop Broadcast Horizontal Matchup */}
            <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3.5">
              <div className="flex items-center justify-end gap-3 min-w-0">
                {hasZhChannel && (
                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-xs font-bold shrink-0">
                    ZH
                  </span>
                )}
                <span className="font-display text-base lg:text-[17px] font-bold text-white leading-snug text-right break-words">
                  {item.homeTeam}
                </span>
                <TeamCrestImg src={item.homeLogo} shortCode={item.homeShort} alt={item.homeTeam} size="lg" />
              </div>

              <div className="px-3 py-1 rounded-xl bg-black/55 border border-white/[0.08] text-center min-w-[96px]">
                {maskMatchScore ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      setRevealedScore(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold text-[#C2C6D4] hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{pickLang(lang, { es: 'Mostrar', ca: 'Mostrar', en: 'Reveal' })}</span>
                  </button>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span className="font-display text-xl font-extrabold tabular-nums text-zinc-400 animate-pulse">· – ·</span>
                ) : showNumericScore ? (
                  <MotionScore value={item.homeScore + ' – ' + item.awayScore} className="font-display text-xl lg:text-2xl font-extrabold tabular-nums text-white tracking-tight"/>
                ) : (
                  <span className="font-display text-sm font-bold tabular-nums text-zinc-200">
                    {localKickoffTime || 'VS'}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-start gap-3.5 min-w-0">
                <TeamCrestImg src={item.awayLogo} shortCode={item.awayShort} alt={item.awayTeam} size="lg" />
                <span className="font-display text-base lg:text-[18px] font-bold text-white leading-snug text-left break-words">
                  {item.awayTeam}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT ZONE (Desktop) / BOTTOM ZONE (Mobile): Clear Primary Watch CTA + Quiet Secondary Controls */}
        <div className="relative z-10 lg:w-[300px] xl:w-[330px] shrink-0 flex flex-col justify-center gap-1.5">
          {primaryEntry ? (
            <>
              <button
                type="button"
                data-tv-focusable="true"
                disabled={Boolean(loadingItemId)}
                onMouseEnter={() => {
                  prewarmStreamHead(primaryEntry.ch?.sourceUrl);
                  if (primaryEntry.ch?.sourceUrl) {
                    scheduleFocusDwellPrewarm(
                      {
                        id: item.id,
                        kind: 'match',
                        channelName: primaryEntry.ch.label || `${item.homeTeam} vs ${item.awayTeam}`,
                        streamUrl: primaryEntry.ch.sourceUrl,
                        expectedProgram: `${item.homeTeam} vs ${item.awayTeam}`,
                      },
                      260
                    );
                  }
                }}
                onMouseLeave={() => cancelFocusDwellPrewarm(item.id)}
                onFocus={() => {
                  prewarmStreamHead(primaryEntry.ch?.sourceUrl);
                  if (primaryEntry.ch?.sourceUrl) {
                    scheduleFocusDwellPrewarm(
                      {
                        id: item.id,
                        kind: 'match',
                        channelName: primaryEntry.ch.label || `${item.homeTeam} vs ${item.awayTeam}`,
                        streamUrl: primaryEntry.ch.sourceUrl,
                        expectedProgram: `${item.homeTeam} vs ${item.awayTeam}`,
                      },
                      260
                    );
                  }
                }}
                onBlur={() => cancelFocusDwellPrewarm(item.id)}
                onTouchStart={() => prewarmStreamHead(primaryEntry.ch?.sourceUrl)}
                onClick={(e) => onQuickWatch(e, item, primaryEntry.idx, true)}
                className={`min-h-11 w-full min-w-0 px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99] ${
                  activeVideoRawUrl && primaryEntry.ch.sourceUrl === activeVideoRawUrl
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-white hover:bg-zinc-200 text-black'
                }`}
              >
                {isExtracting ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                )}
                <span className="truncate">
                  {isExtracting
                    ? pickLang(lang, { es: 'Conectando…', ca: 'Connectant…', en: 'Connecting…' })
                    : isPlayingThisMatch
                    ? pickLang(lang, { es: 'En reproducción', ca: 'En reproducció', en: 'Playing' })
                    : item.statusState === 'live'
                    ? pickLang(lang, { es: 'Ver en directo', ca: 'Veure en directe', en: 'Watch live' })
                    : pickLang(lang, { es: 'Ver partido', ca: 'Veure partit', en: 'Watch match' })}
                </span>
                {!isExtracting && primaryEntry.info.badgeText && (
                  <span
                    className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md shrink-0 inline-flex items-center gap-1 ${
                      activeVideoRawUrl && primaryEntry.ch.sourceUrl === activeVideoRawUrl
                        ? 'bg-white/20 text-white'
                        : 'bg-black/10 text-black/80'
                    }`}
                  >
                    {primaryEntry.ch.health?.status === 'up' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
                    )}
                    <span>{primaryEntry.info.badgeText}</span>
                  </span>
                )}
              </button>

              <div className="flex items-center justify-between gap-1 flex-wrap sm:flex-nowrap">
                {(formattedSignals.length > 1 || item.statusState === 'live') && (
                  <button
                    type="button"
                    aria-expanded={signalsOpen}
                    aria-controls={`${item.id}-signals-menu`}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      if (!signalsOpen && item.statusState === 'live') onLoadNativeSignals?.(item);
                      setSignalsOpen((prev) => !prev);
                    }}
                    className={`min-h-11 flex-1 px-2.5 py-1 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                      signalsOpen
                        ? 'bg-white/[0.12] text-white'
                        : 'bg-transparent hover:bg-white/[0.07] text-[#C2C6D4] hover:text-white'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {pickLang(lang, {
                        es: 'Señales',
                        ca: 'Senyals',
                        en: 'Streams',
                        zh: `信号 (${formattedSignals.length})`,
                        rif: `Lqanawat (${formattedSignals.length})`,
                      })}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
                        signalsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}

                {onAddToMultiScreen && primaryCh?.sourceUrl && (
                  <button
                    type="button"
                    disabled={Boolean(loadingItemId)}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      window.dispatchEvent(new CustomEvent('rtv:beta-intro', { detail: { feature: 'multiscreen' } }));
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
                    className={`min-h-11 px-2.5 py-1 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 whitespace-nowrap shrink-0 ${
                      isInMultiScreen
                        ? 'bg-emerald-500/18 text-emerald-300'
                        : 'bg-transparent hover:bg-white/[0.07] text-[#C2C6D4] hover:text-white'
                    }`}
                  >
                    {isInMultiScreen ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Columns2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {isInMultiScreen
                        ? pickLang(lang, { es: 'En pantalla', ca: 'En pantalla', en: 'In multi-view' })
                        : pickLang(lang, { es: 'Multipantalla', ca: 'Multipantalla', en: 'Multi-view' })}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMatchSheet(item);
                  }}
                  className="min-h-11 px-2.5 py-1 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer bg-transparent hover:bg-white/[0.07] text-[#C2C6D4] hover:text-white transition-colors active:scale-95 whitespace-nowrap shrink-0"
                >
                  <span>{pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
              {broadcasterHint ? (
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: broadcasterHint.color }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: broadcasterHint.color }}
                  />
                  <span>{broadcasterHint.name}</span>
                </span>
              ) : (
                <span className="text-xs font-medium text-zinc-500">
                  {item.statusState === 'finished'
                    ? pickLang(lang, { es: 'Finalizado', ca: 'Finalitzat', en: 'Full time' })
                    : pickLang(lang, {
                        es: 'TV por confirmar',
                        ca: 'TV per confirmar',
                        en: 'TV TBA',
                        zh: '频道待定',
                        rif: 'TV urɛad yettwaqqen',
                      })}
                </span>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMatchSheet(item);
                }}
                aria-label={
                  item.statusState === 'finished'
                    ? pickLang(lang, {
                        es: 'Ver resumen y estadísticas',
                        ca: 'Veure resum i estadístiques',
                        en: 'View summary and stats',
                      })
                    : item.statusState === 'live'
                    ? pickLang(lang, {
                        es: 'Ver partido en directo',
                        ca: 'Veure partit en directe',
                        en: 'Watch match live',
                      })
                    : pickLang(lang, {
                        es: 'Ver previa y detalles',
                        ca: 'Veure prèvia i detalls',
                        en: 'View preview and details',
                        zh: '查看赛前详情',
                        rif: 'Wali tfassil',
                      })
                }
                className="min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer bg-white/[0.05] hover:bg-[var(--brand-primary)] border border-white/[0.08] hover:border-[var(--brand-primary)] text-zinc-200 hover:text-white transition-all active:scale-95 whitespace-nowrap shrink-0"
              >
                <span>
                  {item.statusState === 'finished'
                    ? pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })
                    : item.statusState === 'live'
                    ? pickLang(lang, { es: 'Ver en directo', ca: 'Veure en directe', en: 'Watch live' })
                    : pickLang(lang, { es: 'Previa', ca: 'Prèvia', en: 'Preview', zh: '赛前', rif: 'Qbel' })}
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Signals Panel (full-width below the broadcast band) */}
      {primaryEntry && signalsOpen && (formattedSignals.length > 1 || item.statusState === 'live') && (
        <div
          id={`${item.id}-signals-menu`}
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 mt-3 rounded-xl bg-[#13131C] border border-white/[0.1] overflow-hidden"
        >
          {nativeSignalsLoading && <div role="status" className="px-3 py-2 text-xs text-zinc-400">RBTV+ · {pickLang(lang, { es: 'Cargando señales…', ca: 'Carregant senyals…', en: 'Loading feeds…' })}</div>}
                {availableLangTabs.length > 1 && (
                  <div className="flex items-center gap-1 px-2.5 py-2 border-b border-white/[0.07] overflow-x-auto custom-scrollbar">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSignalLangFilter('ALL');
                      }}
                      className={`min-h-11 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        signalLangFilter === 'ALL'
                          ? 'bg-white text-black shadow-sm'
                          : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {pickLang(lang, { es: 'Todas', ca: 'Totes', en: 'All', zh: '全部' })} ({formattedSignals.length})
                    </button>
                    {availableLangTabs.map((tabGroup) => {
                      const label =
                        tabGroup === 'ES'
                          ? 'Español'
                          : tabGroup === 'EN'
                          ? 'English'
                          : tabGroup === 'HK_TW'
                          ? 'HK / TW'
                          : '中文';
                      const count = formattedSignals.filter((s) => s.info.filterGroup === tabGroup).length;
                      return (
                        <button
                          key={tabGroup}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSignalLangFilter(tabGroup);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            signalLangFilter === tabGroup
                              ? 'bg-white text-black shadow-sm'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          {label} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="max-h-[264px] overflow-y-auto divide-y divide-white/[0.06]">
                  {visibleDropdownSignals.length===0&&<p role="status" className="p-3 text-sm text-zinc-400">{pickLang(lang,{es:"No hay alternativas en este idioma.",ca:"No hi ha alternatives en aquest idioma.",en:"No alternatives in this language."})}</p>}
                  {visibleDropdownSignals.map((entry) => {
                    const isFeedPlaying = Boolean(
                      activeVideoRawUrl && entry.ch.sourceUrl === activeVideoRawUrl
                    );
                    return (
                      <button
                        key={`${item.id}-dd-${entry.ch.id || entry.idx}-${entry.idx}`}
                        type="button"
                        disabled={Boolean(loadingItemId)}
                        onMouseEnter={() => prewarmStreamHead(entry.ch.sourceUrl)}
                        onTouchStart={() => prewarmStreamHead(entry.ch.sourceUrl)}
                        onClick={(e) => {
                          setSignalsOpen(false);
                          onQuickWatch(e, item, entry.idx);
                        }}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                          isFeedPlaying
                            ? 'bg-white/[0.12] text-white font-bold'
                            : 'hover:bg-white/[0.06] text-zinc-100'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          {isFeedPlaying ? (
                            <Check className="w-3.5 h-3.5 text-[var(--text-primary)] shrink-0" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-[var(--text-primary)] fill-current shrink-0" />
                          )}
                          <span className="text-xs font-semibold truncate">{entry.displayTitle}</span>
                        </span>
                        <span className="text-[11px] font-medium text-zinc-400 whitespace-nowrap shrink-0 tabular-nums">
                          {entry.info.meta}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
      )}
    </article>
  );
});
