import React from 'react';
import { Check, ChevronDown, ChevronRight, Columns2, Loader2, Play, Star, Tv } from 'lucide-react';
import type {
  AppLanguage,
  FavoriteChannelItem,
  FootballMatchboardItem,
  MultiScreenSourceInput,
} from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import { buildChannelFavId } from '../../utils/storage';
import { useSportsAntiSpoiler } from '../../utils/sportsAntiSpoiler';
import {
  formatLocalKickoffDateLabel,
  formatLocalKickoffTime,
  formatMinutesUntilKickoff,
} from '../../utils/localMatchTime';
import { prewarmStreamHead } from '../../utils/streamPrewarm';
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
  onQuickWatch: (e: React.MouseEvent, item: FootballMatchboardItem, channelIndex: number) => void;
  onAddToMultiScreen?: (source: MultiScreenSourceInput) => void;
}

export const FootballMatchRow = React.memo<FootballMatchRowProps>(({
  item,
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
  onAddToMultiScreen,
}) => {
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
  const isExtracting = Boolean(loadingItemId?.startsWith(item.id));
  const showNumericScore = hasValidScore(item.homeScore, item.awayScore);
  const maskMatchScore =
    antiSpoilerEnabled && (item.statusState === 'live' || item.statusState === 'finished');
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
      return { name: formatFootballSignalInfo(primaryCh, lang).title, color: '#94A3B8' };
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
    const filtered = formattedSignals.filter((entry) => entry.info.filterGroup === signalLangFilter);
    return filtered.length > 0 ? filtered : formattedSignals;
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
      className={`rtv-match-card cv-row-auto relative rounded-2xl p-4 sm:px-5 sm:py-4 border transition-colors ${
        isPlayingThisMatch
          ? 'bg-white/[0.08] border-white/50 shadow-[0_8px_28px_rgba(255,255,255,0.1)]'
          : isFeaturedClub
          ? 'bg-[var(--bg-surface)] border-white/20 hover:border-white/40'
          : 'bg-[var(--bg-surface)] border-white/[0.08] hover:border-white/20'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpenMatchSheet(item)}
        aria-label={`${item.homeTeam} vs ${item.awayTeam} (${localKickoffTime})`}
        className="absolute inset-0 z-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C4B5FD]"
      />

      {/* Responsive Broadcast Band: vertical on mobile, balanced horizontal on md+ */}
      <div className="relative z-[1] flex flex-col lg:flex-row lg:items-center gap-3.5 lg:gap-5">
        {/* LEFT + CENTER ZONE: Match metadata + Teams/Scoreboard */}
        <div className="flex-1 min-w-0 space-y-3">
          {/* Header Row: Time/Live + League + Matchday + Mobile Favorite */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="pointer-events-none flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0 text-xs leading-snug">
              {item.statusState === 'live' ? (
                <span className="inline-flex items-center gap-1.5 text-[var(--semantic-live)] font-bold tracking-wide">
                  <span
                    className="inline-flex h-2 w-2 rounded-full bg-[var(--semantic-live)] shadow-[0_0_8px_rgba(239,68,68,0.85)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {pickLang(lang, { es: 'EN VIVO', ca: 'EN DIRECTE', en: 'LIVE', zh: '直播中', rif: 'Srid' })}
                    {!antiSpoilerEnabled && item.statusLabel && !/^en vivo$/i.test(item.statusLabel)
                      ? ` · ${item.statusLabel}`
                      : ''}
                  </span>
                </span>
              ) : (
                <span className="font-bold tabular-nums text-[var(--brand-glow)] inline-flex items-center gap-1.5 flex-wrap">
                  <span>
                    {localKickoffDateLabel && localKickoffDateLabel !== 'Hoy'
                      ? `${localKickoffDateLabel} · ${localKickoffTime}`
                      : `${pickLang(lang, { es: 'Hoy', ca: 'Avui', en: 'Today', zh: '今天', rif: 'Assa' })} · ${localKickoffTime}`}
                  </span>
                  {countdownLabel && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--brand-glow)]/15 text-[var(--brand-glow)] border border-[var(--brand-glow)]/30">
                      {countdownLabel}
                    </span>
                  )}
                </span>
              )}

              {showNonDefaultStatus && (
                <span className="text-zinc-400 font-semibold">
                  · {antiSpoilerEnabled && item.statusState === 'finished' ? pickLang(lang, { es: 'Finalizado', ca: 'Finalitzat', en: 'Finished' }) : item.statusLabel}
                </span>
              )}

              {showLeagueBadge && item.leagueName && (
                <span className="text-sky-300 font-semibold">· {item.leagueName}</span>
              )}

              {showMatchday && (
                <span className="text-zinc-400 font-medium">· {item.matchdayLabel}</span>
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
              className={`relative z-10 min-w-10 min-h-10 -my-1.5 -mr-1 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-colors shrink-0 ${
                isSaved
                  ? 'text-[var(--brand-glow)] bg-[var(--brand-primary)]/18'
                  : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Star className={`w-4 h-4 ${isSaved ? 'fill-current nc-pop-spring' : ''}`} />
            </button>
          </div>

          {/* Scoreboard: stacked on mobile, sleek balanced horizontal matchup on md+ */}
          <div className="rtv-match-scoreboard pointer-events-none w-full rounded-xl px-3 py-3 sm:px-4 sm:py-3.5">
            {/* Mobile / Tablet Compact Stacked Matchup */}
            <div className="space-y-2.5 md:hidden">
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <TeamCrestImg src={item.homeLogo} shortCode={item.homeShort} alt={item.homeTeam} />
                  <span className="text-base font-bold text-white leading-snug break-words">
                    {item.homeTeam}
                  </span>
                  {hasZhChannel && (
                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-[10px] font-bold shrink-0">
                      ZH
                    </span>
                  )}
                </div>
                {maskMatchScore ? (
                  <span aria-label={pickLang(lang, { es: 'Marcador oculto (Sin spoilers)', ca: 'Marcador ocult', en: 'Score hidden (Spoiler-free)' })} className="font-mono text-2xl font-extrabold tabular-nums text-zinc-500 shrink-0">•</span>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span aria-label={pickLang(lang, { es: 'Actualizando marcador', ca: 'Actualitzant marcador', en: 'Updating score' })} className="font-mono text-2xl font-extrabold tabular-nums text-zinc-400 animate-pulse shrink-0">·</span>
                ) : showNumericScore ? (
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-white shrink-0">{item.homeScore}</span>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <TeamCrestImg src={item.awayLogo} shortCode={item.awayShort} alt={item.awayTeam} />
                  <span className="text-base font-bold text-white leading-snug break-words">
                    {item.awayTeam}
                  </span>
                </div>
                {maskMatchScore ? (
                  <span aria-hidden="true" className="font-mono text-2xl font-extrabold tabular-nums text-zinc-500 shrink-0">•</span>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span aria-hidden="true" className="font-mono text-2xl font-extrabold tabular-nums text-zinc-400 animate-pulse shrink-0">·</span>
                ) : showNumericScore ? (
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-white shrink-0">{item.awayScore}</span>
                ) : null}
              </div>
            </div>

            {/* Desktop Broadcast Horizontal Matchup (Zero 900px Empty Void!) */}
            <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
              <div className="flex items-center justify-end gap-3 min-w-0">
                {hasZhChannel && (
                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-200 text-[10px] font-bold shrink-0">
                    ZH
                  </span>
                )}
                <span className="text-base lg:text-[17px] font-bold text-white leading-snug text-right break-words">
                  {item.homeTeam}
                </span>
                <TeamCrestImg src={item.homeLogo} shortCode={item.homeShort} alt={item.homeTeam} />
              </div>

              <div className="px-3.5 py-1.5 rounded-xl bg-black/45 border border-white/[0.08] text-center min-w-[78px]">
                {maskMatchScore ? (
                  <span className="font-mono text-xl font-extrabold tabular-nums text-zinc-500">• – •</span>
                ) : isLiveScoreStale && item.statusState === 'live' ? (
                  <span className="font-mono text-xl font-extrabold tabular-nums text-zinc-400 animate-pulse">· – ·</span>
                ) : showNumericScore ? (
                  <span className="font-mono text-xl lg:text-2xl font-extrabold tabular-nums text-white tracking-tight">
                    {item.homeScore} – {item.awayScore}
                  </span>
                ) : (
                  <span className="font-mono text-sm font-bold tabular-nums text-zinc-300">
                    {localKickoffTime || 'VS'}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-start gap-3 min-w-0">
                <TeamCrestImg src={item.awayLogo} shortCode={item.awayShort} alt={item.awayTeam} />
                <span className="text-base lg:text-[17px] font-bold text-white leading-snug text-left break-words">
                  {item.awayTeam}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT ZONE (Desktop) / BOTTOM ZONE (Mobile): Primary Watch CTA + Signals + Multi + Details */}
        <div className="relative z-10 lg:w-[340px] xl:w-[380px] shrink-0 flex flex-col justify-center gap-2">
          {primaryEntry ? (
            <>
              <button
                type="button"
                data-tv-focusable="true"
                disabled={Boolean(loadingItemId)}
                onMouseEnter={() => prewarmStreamHead(primaryEntry.ch?.sourceUrl)}
                onTouchStart={() => prewarmStreamHead(primaryEntry.ch?.sourceUrl)}
                onClick={(e) => onQuickWatch(e, item, primaryEntry.idx)}
                className={`min-h-[44px] w-full min-w-0 px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-semibold inline-flex items-center justify-between gap-2.5 cursor-pointer transition-colors active:scale-[0.99] border ${
                  activeVideoRawUrl && primaryEntry.ch.sourceUrl === activeVideoRawUrl
                    ? 'bg-white border-white text-black shadow-md'
                    : 'bg-white/[0.12] hover:bg-white text-white hover:text-black border-white/20 shadow-sm'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {isExtracting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  )}
                  <span className="truncate">{primaryEntry.displayTitle}</span>
                </span>
                <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 tabular-nums ${
                  activeVideoRawUrl && primaryEntry.ch.sourceUrl === activeVideoRawUrl ? 'text-black/80' : 'text-white/85'
                }`}>
                  {primaryEntry.info.badgeText}
                </span>
              </button>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                {formattedSignals.length > 1 && (
                  <button
                    type="button"
                    aria-expanded={signalsOpen}
                    aria-controls={`${item.id}-signals-menu`}
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('light');
                      setSignalsOpen((prev) => !prev);
                    }}
                    className={`min-h-[40px] flex-1 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors border whitespace-nowrap ${
                      signalsOpen
                        ? 'bg-white/[0.12] border-white/25 text-white'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.09] text-zinc-200 hover:text-white'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span className="tabular-nums">
                      {pickLang(lang, {
                        es: `Señales (${formattedSignals.length})`,
                        ca: `Senyals (${formattedSignals.length})`,
                        en: `Feeds (${formattedSignals.length})`,
                        zh: `信号 (${formattedSignals.length})`,
                        rif: `Lqanawat (${formattedSignals.length})`,
                      })}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-150 shrink-0 ${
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
                      const fallbackUrls = orderedFeedEntries
                        .map(({ ch }) => ch.sourceUrl)
                        .filter((u): u is string => Boolean(u && u !== primaryCh.sourceUrl));
                      onAddToMultiScreen({
                        sourceUrl: primaryCh.sourceUrl,
                        fallbackUrls,
                        title: `${item.homeTeam} vs ${item.awayTeam}`,
                        subtitle: item.leagueName || item.groupTitle || 'Multi-Partido HD',
                        matchId: item.id,
                      });
                    }}
                    aria-label={pickLang(lang, {
                      es: 'Añadir a Multi-Partido',
                      ca: 'Afegir a Multi-Partit',
                      en: 'Add to Multi-View',
                    })}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95 border whitespace-nowrap shrink-0 ${
                      isInMultiScreen
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-sky-500/[0.12] hover:bg-sky-500/25 border-sky-400/35 text-sky-200 hover:text-white'
                    }`}
                  >
                    {isInMultiScreen ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Columns2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {isInMultiScreen
                        ? pickLang(lang, { es: 'En Multi', ca: 'En Multi', en: 'In Multi' })
                        : '+ Multi'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMatchSheet(item);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 hover:text-white transition-colors active:scale-95 whitespace-nowrap shrink-0"
                >
                  <span>{pickLang(lang, { es: 'Detalles', ca: 'Detalls', en: 'Details' })}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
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
                aria-label={pickLang(lang, {
                  es: 'Ver previa y detalles',
                  ca: 'Veure prèvia i detalls',
                  en: 'View preview and details',
                  zh: '查看赛前详情',
                  rif: 'Wali tfassil',
                })}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer bg-white/[0.05] hover:bg-[var(--brand-primary)] border border-white/[0.08] hover:border-[var(--brand-primary)] text-zinc-200 hover:text-white transition-all active:scale-95"
              >
                <span>{pickLang(lang, { es: 'Previa', ca: 'Prèvia', en: 'Preview', zh: '赛前', rif: 'Qbel' })}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Signals Panel (full-width below the broadcast band) */}
      {primaryEntry && signalsOpen && formattedSignals.length > 1 && (
        <div
          id={`${item.id}-signals-menu`}
          onClick={(e) => e.stopPropagation()}
          className="relative z-20 mt-3 rounded-xl bg-[#13131C] border border-white/[0.1] overflow-hidden"
        >
                {availableLangTabs.length > 1 && (
                  <div className="flex items-center gap-1 px-2.5 py-2 border-b border-white/[0.07] overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSignalLangFilter('ALL');
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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
                            <Check className="w-3.5 h-3.5 text-[var(--brand-glow)] shrink-0" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-[var(--brand-glow)] fill-current shrink-0" />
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
