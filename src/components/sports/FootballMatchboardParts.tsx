import { isNativeRbtvSignal } from '../../../shared/footballFixtureIdentity';
import React, { useEffect, useState } from 'react';
import { Clapperboard, CloudUpload, Columns2, Download, Globe, Loader2, Play, Share2, Shield, X } from 'lucide-react';
import { buildMp4DownloadUrl, useDriveStore, type ServerMatchRecapClient } from '../../store/useDriveStore';
import type {
  AppLanguage,
  FootballMatchDetails,
  FootballMatchboardItem,
  SportsMatch,
} from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import { shareDedicatedLink } from '../../utils/shareDedicatedLink';
import { BottomSheet, SegmentedControl } from '../ui/DesignSystem';
import { AppErrorBoundary } from '../AppErrorBoundary';
import { LiveMatchCenter } from '../LiveMatchCenter';
import { MatchCenterSofascoreOverview } from './MatchCenterSofascoreOverview';
import {
  formatLocalDateKey,
  formatLocalIsoDate,
  formatLocalKickoffTime,
  resolveSafeTimeZone,
} from '../../utils/localMatchTime';
import {
  getTrackLanguageBucket,
  resolveRecommendedSportsLang,
} from './FootballMatchboardHelpers';

export type MatchSheetTab = 'signals' | 'stats' | 'recap';

export function formatOffsetDateKey(
  dayOffset: number,
  timeZone?: string,
  nowMs: number = Date.now()
): {
  dateKey: string;
  isoDate: string;
  labelEs: string;
  labelCa: string;
  labelEn: string;
} {
  const tz = resolveSafeTimeZone(timeZone);
  const d = new Date(nowMs + dayOffset * 86_400_000);
  const isoDate = formatLocalIsoDate(d, tz);
  const dateKey = isoDate.replace(/-/g, '');
  if (dayOffset === 0) return { dateKey, isoDate, labelEs: 'Hoy', labelCa: 'Avui', labelEn: 'Today' };
  if (dayOffset === -1) return { dateKey, isoDate, labelEs: 'Ayer', labelCa: 'Ahir', labelEn: 'Yesterday' };
  if (dayOffset === 1) return { dateKey, isoDate, labelEs: 'Mañana', labelCa: 'Demà', labelEn: 'Tomorrow' };
  const shortEs = new Intl.DateTimeFormat('es-ES', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
  }).format(d);
  const shortCa = new Intl.DateTimeFormat('ca-ES', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
  }).format(d);
  const shortEn = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
  }).format(d);
  return { dateKey, isoDate, labelEs: shortEs, labelCa: shortCa, labelEn: shortEn };
}

export function computeDayOffsetFromIsoDate(
  isoDateStr: string,
  timeZone?: string,
  nowMs: number = Date.now()
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) return null;
  const tz = resolveSafeTimeZone(timeZone);
  const todayIso = formatLocalDateKey(nowMs, tz).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const todayUtc = Date.parse(`${todayIso}T00:00:00Z`);
  const targetUtc = Date.parse(`${isoDateStr}T00:00:00Z`);
  if (Number.isNaN(todayUtc) || Number.isNaN(targetUtc)) return null;
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function toSportsMatch(
  item: FootballMatchboardItem,
  lang: AppLanguage,
  timeZone?: string
): SportsMatch {
  const localKickoffTime = formatLocalKickoffTime(
    (item.kickoffMs ?? 0) > 0 ? item.kickoffMs : item.kickoffIso,
    item.kickoffTime,
    timeZone
  );
  return {
    id: item.id,
    title: `${item.homeTeam} vs ${item.awayTeam}`,
    competition: item.groupTitle,
    sport: 'soccer',
    time:
      item.statusState === 'live'
        ? item.statusLabel || pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })
        : localKickoffTime,
    isLive: item.statusState === 'live',
    is247Channel: false,
    channels: item.channels,
    matchMeta: {
      eventId: item.eventId,
      fotmobMatchId: item.fotmobMatchId,
      leagueSlug: item.leagueSlug,
      leagueName: item.leagueName,
      homeTeam: item.homeTeam,
      awayTeam: item.awayTeam,
      homeShort: item.homeShort,
      awayShort: item.awayShort,
      homeLogo: item.homeLogo,
      awayLogo: item.awayLogo,
      homeScore: item.homeScore,
      awayScore: item.awayScore,
      statusState: item.statusState,
      statusLabel: item.statusLabel,
      kickoffMs: item.kickoffMs,
      kickoffIso: item.kickoffIso,
      kickoffTime: localKickoffTime,
      spanishBroadcaster: item.spanishBroadcaster,
    },
  };
}

export function hasValidScore(homeScore?: string, awayScore?: string): boolean {
  const h = String(homeScore ?? '').trim();
  const a = String(awayScore ?? '').trim();
  if (!h || !a) return false;
  if (h === '-' || h === '–' || a === '-' || a === '–' || h === '·' || a === '·') {
    return false;
  }
  return /^\d+$/.test(h) && /^\d+$/.test(a);
}

export const TeamCrestImg: React.FC<{
  src?: string;
  shortCode?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ src, shortCode = '', alt, size = 'md' }) => {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');

  useEffect(() => {
    setStage('direct');
  }, [src]);

  const effectiveSrc =
    stage === 'proxy' && src && /^https?:\/\//i.test(src)
      ? `/api/img-proxy?url=${encodeURIComponent(src)}`
      : src;

  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
      ? 'w-11 h-11 sm:w-12 sm:h-12'
      : 'w-9 h-9 sm:w-10 sm:h-10';

  if (!src || stage === 'failed' || !effectiveSrc) {
    const abbr = String(shortCode || alt || '').trim().slice(0, 3).toUpperCase();
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-center text-[11px] font-bold text-zinc-200 shrink-0`}
      >
        {abbr || <Shield className="w-4 h-4 text-zinc-400" />}
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-xl bg-white/[0.11] ring-1 ring-white/[0.14] p-1 inline-flex items-center justify-center shrink-0 overflow-hidden`}
    >
      <img
        src={effectiveSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => {
          if (stage === 'direct' && /^https?:\/\//i.test(src) && !src.startsWith('/api/img-proxy')) {
            setStage('proxy');
          } else {
            setStage('failed');
          }
        }}
        className="w-full h-full object-contain drop-shadow-[0_1px_4px_rgba(255,255,255,0.18)]"
      />
    </span>
  );
};

export const RegionFlagImg: React.FC<{
  src?: string;
  alt: string;
  groupTitle?: string;
}> = ({ src, alt, groupTitle = '' }) => {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'failed'>('direct');

  useEffect(() => {
    setStage('direct');
  }, [src]);

  const haystack = `${alt} ${groupTitle}`.toLowerCase();
  const isNonEuOrIntl =
    /africa|caf|afcon|azadegan|iran|asia|afc|concacaf|conmebol|world|mundial|friendly|amistoso|internacional|fifa|liberta|sudam|qualif/i.test(
      haystack
    );
  const isGenericEuFlag =
    !src || /\/(eu|europe|uefa|un)(\.|_|-)/i.test(src) || /euro-flag/i.test(src);

  const effectiveSrc =
    stage === 'proxy' && src && /^https?:\/\//i.test(src)
      ? `/api/img-proxy?url=${encodeURIComponent(src)}`
      : src;

  if (!src || stage === 'failed' || !effectiveSrc || (isNonEuOrIntl && (isGenericEuFlag || !/^[a-z]{2}$/i.test(alt)))) {
    return <Globe className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />;
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (stage === 'direct' && /^https?:\/\//i.test(src) && !src.startsWith('/api/img-proxy')) {
          setStage('proxy');
        } else {
          setStage('failed');
        }
      }}
      className="w-5 h-3.5 rounded-[3px] object-cover shrink-0 ring-1 ring-white/15"
    />
  );
};

interface FootballMatchDetailSheetProps {
  lang: AppLanguage;
  shareRoomId?: string;
  showZhIndicator?: boolean;
  selectedMatchObj: FootballMatchboardItem | null;
  selectedSportsMatch: SportsMatch | null;
  selectedMatchDetails: FootballMatchDetails | null;
  sheetTab: MatchSheetTab;
  setSheetTab: (t: MatchSheetTab) => void;
  activeVideoRawUrl?: string;
  loadingItemId?: string | null;
  loadingDetailId: string | null;
  nativeSignalsLoading?: boolean;
  onClose: () => void;
  onLoadDetails: (item: FootballMatchboardItem, force: boolean) => void;
  onPlaySportsMatch: (match: SportsMatch, channelIndex: number) => void;
  onPlaySecondaryChannel?: (match: SportsMatch, channelIndex: number) => void;
}

export const FootballMatchDetailSheet: React.FC<FootballMatchDetailSheetProps> = ({
  lang,
  shareRoomId,
  showZhIndicator = false,
  selectedMatchObj,
  selectedSportsMatch,
  selectedMatchDetails,
  sheetTab,
  setSheetTab,
  activeVideoRawUrl,
  loadingItemId,
  loadingDetailId,
  nativeSignalsLoading = false,
  onClose,
  onLoadDetails,
  onPlaySportsMatch,
  onPlaySecondaryChannel,
}) => {
  const [expandOtherLangs, setExpandOtherLangs] = useState(false);
  const [matchRecapsList, setMatchRecapsList] = useState<ServerMatchRecapClient[]>([]);
  const [matchGoalClips, setMatchGoalClips] = useState<
    Array<{
      id: string;
      title: string;
      minuteLabel: string;
      scoreLabel: string;
      videoUrl: string;
      fileName: string;
    }>
  >([]);
  const [recapLoading, setRecapLoading] = useState(false);
  const [generatingKind, setGeneratingKind] = useState<'goals_reel' | 'full_match' | null>(null);
  const [recapResolution, setRecapResolution] = useState<'720p' | '1080p'>('720p');
  const [recapPreviewUrl, setRecapPreviewUrl] = useState<string | null>(null);
  const [recapPreviewTitle, setRecapPreviewTitle] = useState<string>('Resumen MP4');
  const [recapStatusMsg, setRecapStatusMsg] = useState<string | null>(null);
  const [uploadingRecapKey, setUploadingRecapKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedMatchObj || sheetTab !== 'recap') return;
    let cancelled = false;
    setRecapLoading(true);
    setRecapStatusMsg(null);
    const params = new URLSearchParams({
      homeTeam: selectedMatchObj.homeTeam,
      awayTeam: selectedMatchObj.awayTeam,
    });
    void Promise.all([
      fetch(`/api/clips/match-recaps?${params.toString()}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/clips/auto-goals?${params.toString()}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([recapData, goalsData]) => {
        if (cancelled) return;
        setMatchRecapsList(Array.isArray(recapData?.recaps) ? recapData.recaps : []);
        setMatchGoalClips(Array.isArray(goalsData?.clips) ? goalsData.clips : []);
      })
      .finally(() => {
        if (!cancelled) setRecapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMatchObj?.id, sheetTab]);

  const handleGenerateSheetRecap = async (
    recapKind: 'goals_reel' | 'full_match' = 'goals_reel'
  ) => {
    if (!selectedMatchObj) return;
    setGeneratingKind(recapKind);
    setRecapStatusMsg(null);
    try {
      const created = await useDriveStore.getState().generateMatchRecap({
        homeTeam: selectedMatchObj.homeTeam,
        awayTeam: selectedMatchObj.awayTeam,
        scoreLabel: `${selectedMatchObj.homeScore || '0'}-${selectedMatchObj.awayScore || '0'}`,
        clipIds: matchGoalClips.map((c) => c.id),
        resolution: recapResolution,
        recapKind,
        targetDurationSec: recapKind === 'full_match' ? 360 : undefined,
        streamUrl:
          orderedAllChannels.find((e) => e.ch.health?.status !== 'down')?.ch.sourceUrl ||
          selectedMatchObj.channels?.[0]?.sourceUrl,
      });
      setMatchRecapsList((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setRecapPreviewUrl(created.videoUrl);
      const dlName = created.fileName || `${created.homeTeam}_vs_${created.awayTeam}.mp4`;
      setRecapPreviewTitle(dlName);

      const missingNote =
        created.missingGoalsCount && created.missingGoalsCount > 0
          ? ` (${created.missingGoalsCount} clips caducados omitidos)`
          : '';
      const baseMsg =
        recapKind === 'full_match'
          ? `✓ Resumen completo del partido (~6 min · ${recapResolution}) generado en MP4${missingNote}.`
          : `✓ Compilado de goles juntos (${recapResolution}) generado en MP4${missingNote}.`;

      const driveState = useDriveStore.getState();
      if (driveState.isConnected && driveState.autoSaveToDrive) {
        setRecapStatusMsg(`${baseMsg} Subiendo a Google Drive...`);
        const ok = await driveState.uploadUrlToDrive({
          videoUrl: created.videoUrl,
          title: dlName.replace(/\.mp4$/i, ''),
          fileName: dlName,
          folderKind: 'match_recaps',
          riffanRefId: created.id,
          silent: true,
        });
        setRecapStatusMsg(
          ok ? `${baseMsg} Guardado automáticamente en Google Drive.` : baseMsg
        );
      } else {
        setRecapStatusMsg(baseMsg);
      }
    } catch {
      setRecapStatusMsg(
        'No hay goles guardados o señal DVR activa todavía para compilar el resumen de este partido.'
      );
    } finally {
      setGeneratingKind(null);
    }
  };

  const handleUploadRecapItemToDrive = async (
    key: string,
    videoUrl: string,
    fileName: string,
    folderKind: 'goals' | 'match_recaps'
  ) => {
    const drive = useDriveStore.getState();
    if (!drive.isConnected) {
      await drive.connectDrive();
      if (!useDriveStore.getState().isConnected) return;
    }
    setUploadingRecapKey(key);
    const uploaded = await useDriveStore.getState().uploadUrlToDrive({
      videoUrl,
      title: fileName.replace(/\.mp4$/i, ''),
      fileName,
      folderKind,
      riffanRefId: key,
    });
    setUploadingRecapKey(null);
    if (uploaded) {
      setRecapStatusMsg(`✓ Guardado en Google Drive: ${fileName}`);
    }
  };

  const recommendedLang = showZhIndicator ? 'ZH' : resolveRecommendedSportsLang(lang);
  const channelEntries = (selectedMatchObj?.channels || []).map((ch, idx) => {
    const langBucket = getTrackLanguageBucket(ch);
    return {
      ch,
      idx,
      langBucket,
      isZh: langBucket === 'ZH',
      isHk: langBucket === 'HK',
      isTw: langBucket === 'TW',
      isEn: langBucket === 'EN',
      isSpanish: langBucket === 'ES',
    };
  });
  const nativeChannels = channelEntries.filter(e => isNativeRbtvSignal(e.ch));
  const otherProviders = channelEntries.filter(e => !isNativeRbtvSignal(e.ch));
  const mainChannels = otherProviders.filter((e) => e.langBucket === recommendedLang);
  const otherLangChannels = otherProviders.filter((e) => e.langBucket !== recommendedLang);
  const orderedAllChannels = [...nativeChannels, ...mainChannels, ...otherLangChannels];
  const visibleChannels =
    expandOtherLangs || mainChannels.length === 0 ? orderedAllChannels : [...nativeChannels, ...mainChannels];

  return (
    <BottomSheet
      isOpen={Boolean(selectedMatchObj)}
      onClose={onClose}
      title={selectedMatchObj ? `${selectedMatchObj.homeTeam} vs ${selectedMatchObj.awayTeam}` : ''}
      subtitle={selectedMatchObj?.groupTitle}
      maxWidth="sm:max-w-2xl"
      lang={lang}
    >
      {selectedMatchObj && selectedSportsMatch && (
        <div className="space-y-4">
          {/* Sofascore-style Match Center Hero CTA: 1-tap "Ver partido en directo" */}
          {orderedAllChannels.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[#101118] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex items-center gap-1.5 shrink-0">
                  <TeamCrestImg
                    src={selectedMatchObj.homeLogo}
                    shortCode={selectedMatchObj.homeShort}
                    alt={selectedMatchObj.homeTeam}
                    size="sm"
                  />
                  <span className="text-[10px] font-semibold text-zinc-500" aria-hidden="true">
                    vs
                  </span>
                  <TeamCrestImg
                    src={selectedMatchObj.awayLogo}
                    shortCode={selectedMatchObj.awayShort}
                    alt={selectedMatchObj.awayTeam}
                    size="sm"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {selectedMatchObj.homeTeam} vs {selectedMatchObj.awayTeam}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {selectedMatchObj.statusState === 'live'
                      ? `EN DIRECTO · ${selectedMatchObj.statusLabel || ''}`
                      : `${selectedMatchObj.kickoffDateLabel || ''} · ${selectedMatchObj.kickoffTime}`}
                    {orderedAllChannels[0]?.ch.label ? ` · ${orderedAllChannels[0].ch.label}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(loadingItemId)}
                onClick={() => {
                  triggerHaptic('medium');
                  onPlaySportsMatch(selectedSportsMatch, orderedAllChannels[0].idx);
                  onClose();
                }}
                className="w-full sm:w-auto min-h-10 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{pickLang(lang, { es: 'Ver en directo', ca: 'Veure en directe', en: 'Watch live' })}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <SegmentedControl<MatchSheetTab>
                value={sheetTab}
                onChange={(val) => {
                  setSheetTab(val);
                  if (val === 'stats') onLoadDetails(selectedMatchObj, false);
                }}
                layoutId="match-detail-sheet-tabs"
                options={[
                  {
                    id: 'signals',
                    label: pickLang(lang, { es: 'Señales', ca: 'Senyals', en: 'Signals' }),
                  },
                  {
                    id: 'stats',
                    label: pickLang(lang, {
                      es: 'Stats',
                      ca: 'Stats',
                      en: 'Stats',
                    }),
                  },
                  {
                    id: 'recap',
                    label: pickLang(lang, {
                      es: 'Resumen',
                      ca: 'Resum',
                      en: 'Recap',
                    }),
                  },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const playingEntry = activeVideoRawUrl
                  ? orderedAllChannels.find((e) => e.ch.sourceUrl === activeVideoRawUrl)
                  : undefined;
                const selectedEntry = playingEntry || orderedAllChannels[0];
                void shareDedicatedLink({
                  target: {
                    kind: 'match',
                    id: selectedMatchObj.id,
                    eventId: selectedMatchObj.eventId,
                    homeTeam: selectedMatchObj.homeTeam,
                    awayTeam: selectedMatchObj.awayTeam,
                  },
                  roomId: shareRoomId,
                  title: selectedEntry?.ch.label
                    ? `${selectedMatchObj.homeTeam} vs ${selectedMatchObj.awayTeam} · ${selectedEntry.ch.label}`
                    : `${selectedMatchObj.homeTeam} vs ${selectedMatchObj.awayTeam}`,
                  channelId: selectedEntry?.ch.id,
                  channel: selectedEntry?.ch.label,
                  signal: selectedEntry?.ch.sourceUrl,
                  trackIndex: selectedEntry ? selectedEntry.idx : undefined,
                  toastLabel: selectedEntry?.ch.label
                    ? `Enlace copiado con señal: ${selectedEntry.ch.label}`
                    : undefined,
                });
              }}
              aria-label={pickLang(lang, {
                es: 'Compartir partido',
                ca: 'Compartir partit',
                en: 'Share match',
              })}
              className="min-h-11 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[var(--brand-glow)]" />
              <span className="hidden sm:inline">
                {pickLang(lang, { es: 'Compartir partido', ca: 'Compartir partit', en: 'Share match' })}
              </span>
            </button>
          </div>

          {sheetTab === 'signals' ? (
            <div className="space-y-2.5">
              {visibleChannels.length > 0 && (() => {
                const guide = selectedMatchObj.verifiedTvGuide;
                const preferredGuideList =
                  recommendedLang === 'EN'
                    ? guide?.en
                    : recommendedLang === 'ZH'
                      ? guide?.zh
                      : guide?.es;
                const hasPreferredSignal = mainChannels.length > 0;
                const guideText = preferredGuideList?.length
                  ? preferredGuideList.join(' · ')
                  : guide?.es?.length
                    ? guide.es.join(' · ')
                    : guide?.en?.length
                      ? guide.en.join(' · ')
                      : '';
                const bannerBadgeLang = hasPreferredSignal
                  ? recommendedLang
                  : visibleChannels[0]?.langBucket || recommendedLang;

                return (
                  <div
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                      bannerBadgeLang === 'EN'
                        ? 'bg-sky-500/[0.08] border-sky-500/25'
                        : bannerBadgeLang === 'ZH'
                          ? 'bg-rose-500/[0.08] border-rose-500/25'
                          : 'bg-amber-500/[0.08] border-amber-500/25'
                    }`}
                  >
                    <span
                      className={`font-semibold ${
                        bannerBadgeLang === 'EN'
                          ? 'text-sky-200'
                          : bannerBadgeLang === 'ZH'
                            ? 'text-rose-200'
                            : 'text-amber-200'
                      }`}
                    >
                      {guideText
                        ? pickLang(lang, {
                            es: `Programación TV confirmada: ${guideText}`,
                            ca: `Programació TV confirmada: ${guideText}`,
                            en: `Confirmed TV schedule: ${guideText}`,
                            zh: `已核实电视转播：${guideText}`,
                            rif: `Lbaramij n TV yettwasnen: ${guideText}`,
                          })
                        : !hasPreferredSignal
                          ? pickLang(lang, {
                              es: `Sin emisión confirmada en ${recommendedLang} · Mostrando señales verificadas (${bannerBadgeLang})`,
                              ca: `Sense emissió confirmada en ${recommendedLang} · Mostrant senyals verificats (${bannerBadgeLang})`,
                              en: `No ${recommendedLang} broadcast scheduled · Showing verified feeds (${bannerBadgeLang})`,
                              zh: `暂无${recommendedLang === 'ZH' ? '中文' : recommendedLang}转播安排 · 显示已核实信号 (${bannerBadgeLang})`,
                              rif: `Ulac lqanat s ${recommendedLang} · Tbanen lqanawat yettwaqqnen (${bannerBadgeLang})`,
                            })
                          : pickLang(lang, {
                              es: 'Emisión verificada en la guía TV oficial',
                              ca: 'Emissió verificada a la guia TV oficial',
                              en: 'Broadcast verified against official TV schedule',
                              zh: '已核对官方节目单直播信号',
                              rif: 'Lqanat tettwaqqen deg lbaramij n TV',
                            })}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] shrink-0 ${
                        bannerBadgeLang === 'EN'
                          ? 'bg-sky-500/20 text-sky-300'
                          : bannerBadgeLang === 'ZH'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {bannerBadgeLang} · 1080p
                    </span>
                  </div>
                );
              })()}
              {nativeSignalsLoading && <p role="status" className="text-xs text-zinc-400">RBTV+ · {pickLang(lang, { es: 'Cargando señales…', ca: 'Carregant senyals…', en: 'Loading feeds…' })}</p>}
              {visibleChannels.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {visibleChannels.map(({ ch, idx, isZh, isHk, isTw, isEn, isSpanish }) => {
                      const isActiveSignal = activeVideoRawUrl === ch.sourceUrl;
                      const isMplus = /movistar|m\+/i.test(ch.label || '');
                      const isDazn = /dazn/i.test(ch.label || '');
                      const isSky = /sky sports/i.test(ch.label || '');
                      const isTnt = /tnt sports/i.test(ch.label || '');
                      const isFifa = /fifa\+/i.test(ch.label || '');
                      const isBeinHk = /bein.*hk|hong\s*kong/i.test(ch.label || '');
                      const isEltaTw = /elta|hami|mod\b/i.test(ch.label || '');

                      return (
                        <div key={`${selectedMatchObj.id}-${ch.id}-${idx}`} className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={Boolean(loadingItemId)}
                            onClick={() => {
                              triggerHaptic('medium');
                              onPlaySportsMatch(selectedSportsMatch, idx);
                              onClose();
                            }}
                            className={`flex-1 min-h-14 px-3.5 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2.5 cursor-pointer active:scale-95 transition-all border ${
                              isActiveSignal
                                ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white shadow-lg'
                                : isSpanish
                                ? 'bg-amber-500/[0.08] hover:bg-amber-500/[0.16] border-amber-500/30 text-white'
                                : isEn
                                ? 'bg-sky-500/[0.08] hover:bg-sky-500/[0.16] border-sky-500/30 text-white'
                                : isHk || isTw
                                ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.16] border-rose-500/30 text-white'
                                : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/[0.09]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Play className="w-3.5 h-3.5 fill-current shrink-0 text-[var(--brand-glow)]" />
                              <div className="text-left min-w-0">
                                <p className="text-xs font-bold text-white leading-snug break-words">
                                  {ch.label ||
                                    `${pickLang(lang, { es: 'Señal', ca: 'Senyal', en: 'Feed', zh: '信号', rif: 'Lqanat' })} ${idx + 1}`}
                                </p>
                                <p className="text-[10px] font-medium text-zinc-400 leading-snug">
                                  {isSpanish
                                    ? isDazn
                                      ? 'DAZN España · Guía TV'
                                      : isMplus
                                      ? 'Movistar Plus+ · Guía TV'
                                      : 'Español · Guía TV'
                                    : isHk
                                    ? isBeinHk
                                      ? 'beIN SPORTS Hong Kong · Champions League'
                                      : 'Hong Kong · Guía TV Oficial'
                                    : isTw
                                    ? isEltaTw
                                      ? 'ELTA Sports / Hami / MOD · Taiwán'
                                      : 'DAZN Taiwán · LaLiga & UCL'
                                    : isEn
                                    ? isSky
                                      ? 'Sky Sports UK · TV Guide'
                                      : isTnt
                                      ? 'TNT Sports UK · TV Guide'
                                      : isFifa
                                      ? 'FIFA+ · TV Guide'
                                      : 'English · TV Guide'
                                    : isZh
                                    ? pickLang(lang, {
                                        es: 'Televisión china confirmada (CNTV EPG)',
                                        ca: 'Televisió xinesa confirmada (CNTV EPG)',
                                        en: 'Confirmed Chinese TV broadcast (CNTV EPG)',
                                        zh: '央视/中国体育节目单已确认',
                                        rif: 'Tacinwit · Lbaramij n TV yettwaqqnen',
                                      })
                                    : pickLang(lang, {
                                        es: 'Señal Internacional',
                                        ca: 'Senyal Internacional',
                                        en: 'International Feed',
                                        zh: '国际信号',
                                        rif: 'Lqanat tagraɣlant',
                                      })}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isSpanish && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 text-[10px] font-extrabold tracking-wide border border-amber-500/40">
                                  ES
                                </span>
                              )}
                              {isEn && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300 text-[10px] font-extrabold tracking-wide border border-sky-500/40">
                                  EN
                                </span>
                              )}
                              {isHk && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[10px] font-extrabold tracking-wide border border-rose-500/40">
                                  HK
                                </span>
                              )}
                              {isTw && (
                                <span className="px-1.5 py-0.5 rounded bg-teal-500/25 text-teal-200 text-[10px] font-extrabold tracking-wide border border-teal-500/40">
                                  TW
                                </span>
                              )}
                              {isZh && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[10px] font-bold border border-rose-500/40">
                                  ZH
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-200 text-[10px] font-mono font-bold">
                                {ch.quality || '1080p'}
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              void shareDedicatedLink({
                                target: {
                                  kind: 'match',
                                  id: selectedMatchObj.id,
                                  eventId: selectedMatchObj.eventId,
                                  homeTeam: selectedMatchObj.homeTeam,
                                  awayTeam: selectedMatchObj.awayTeam,
                                },
                                roomId: shareRoomId,
                                title: `${selectedMatchObj.homeTeam} vs ${selectedMatchObj.awayTeam} · ${ch.label || `Señal ${idx + 1}`}`,
                                channelId: ch.id,
                                channel: ch.label,
                                signal: ch.sourceUrl,
                                trackIndex: idx,
                                toastLabel: `Enlace copiado con señal: ${ch.label || `Señal ${idx + 1}`}`,
                              });
                            }}
                            aria-label={pickLang(lang, {
                              es: `Compartir señal ${ch.label || idx + 1}`,
                              ca: `Compartir senyal ${ch.label || idx + 1}`,
                              en: `Share feed ${ch.label || idx + 1}`,
                            })}
                            title={pickLang(lang, {
                              es: 'Compartir partido con esta señal',
                              ca: 'Compartir partit amb aquest senyal',
                              en: 'Share match with this signal',
                            })}
                            className="min-w-11 min-h-12 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>

                          {activeVideoRawUrl && !isActiveSignal && onPlaySecondaryChannel && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                onPlaySecondaryChannel(selectedSportsMatch, idx);
                                onClose();
                              }}
                              aria-label={pickLang(lang, {
                                es: 'Segunda pantalla',
                                ca: 'Segona pantalla',
                                en: 'Second screen',
                                zh: '双屏观看',
                                rif: 'Caca tis snat',
                              })}
                              className="min-w-12 min-h-12 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 flex items-center justify-center cursor-pointer"
                            >
                              <Columns2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {otherLangChannels.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandOtherLangs((v) => !v)}
                      className="w-full min-h-10 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 cursor-pointer transition-colors"
                    >
                      {expandOtherLangs
                        ? pickLang(lang, {
                            es: 'Ocultar otros idiomas',
                            ca: 'Amagar altres idiomes',
                            en: 'Hide other languages',
                            zh: '收起其他语言频道',
                            rif: 'Ffer tutlayin nniḍen',
                          })
                        : pickLang(lang, {
                            es: `Mostrar ${otherLangChannels.length} señales en otros idiomas`,
                            ca: `Mostrar ${otherLangChannels.length} senyals en altres idiomes`,
                            en: `Show ${otherLangChannels.length} feeds in other languages`,
                            zh: `显示另外 ${otherLangChannels.length} 个其他语言频道`,
                            rif: `Ssken ${otherLangChannels.length} n lqanawat s tutlayin nniḍen`,
                          })}
                    </button>
                  )}
                </>
              ) : (
                <div className="py-3 space-y-1.5">
                  <p className="text-sm text-zinc-300">
                    {selectedMatchObj.statusState === 'finished'
                      ? pickLang(lang, {
                          es: 'Partido finalizado.',
                          ca: 'Partit finalitzat.',
                          en: 'Match finished.',
                          zh: '比赛已结束。',
                          rif: 'Lmatch ikemmel.',
                        })
                      : (() => {
                          const g = selectedMatchObj.verifiedTvGuide;
                          const allGuide = [
                            ...(g?.es || []),
                            ...(g?.en || []),
                            ...(g?.hk || []),
                            ...(g?.tw || []),
                            ...(g?.zh || []),
                          ];
                          if (allGuide.length > 0) {
                            const listed = allGuide.slice(0, 3).join(' · ');
                            return pickLang(lang, {
                              es: `Emisión oficial según guía TV: ${listed}. Señal en directo disponible antes del inicio (${selectedMatchObj.kickoffTime}).`,
                              ca: `Emissió oficial segons guia TV: ${listed}. Senyal en directe disponible abans de l’inici (${selectedMatchObj.kickoffTime}).`,
                              en: `Official TV listing: ${listed}. Live feed becomes active before kickoff (${selectedMatchObj.kickoffTime}).`,
                              zh: `官方电视转播信息：${listed}。直播信号将在开赛前开放（${selectedMatchObj.kickoffTime}）。`,
                              rif: `Lbaramij n TV: ${listed}. Lqanat ad tili qbel ma yebdu (${selectedMatchObj.kickoffTime}).`,
                            });
                          }
                          return pickLang(lang, {
                            es: `Programación TV aún no confirmada para este partido. El canal oficial se mostrará en cuanto salga publicado en la guía TV (${selectedMatchObj.kickoffTime}).`,
                            ca: `Programació TV encara per confirmar per a aquest partit. El canal oficial es mostrarà quan es publiqui a la guia TV (${selectedMatchObj.kickoffTime}).`,
                            en: `TV broadcast schedule not yet announced for this match. Verified channels will appear once published (${selectedMatchObj.kickoffTime}).`,
                            zh: `该比赛的电视转播频道尚未公布。官方节目单更新后将立即显示（${selectedMatchObj.kickoffTime}）。`,
                            rif: `Lbaramij n TV urɛad yettwaqqen i lmatch-a. Ad tban lqanat mi d-yeffeɣ deg ugid n TV (${selectedMatchObj.kickoffTime}).`,
                          });
                        })()}
                  </p>
                </div>
              )}
            </div>
          ) : sheetTab === 'stats' ? (
            <div className="space-y-4">
              <MatchCenterSofascoreOverview lang={lang} match={selectedMatchObj} />
              <AppErrorBoundary resetKey={selectedMatchObj.id}>
                <LiveMatchCenter
                  lang={lang}
                  details={selectedMatchDetails}
                  loading={loadingDetailId === selectedMatchObj.id}
                  homeTeam={selectedMatchObj.homeTeam}
                  awayTeam={selectedMatchObj.awayTeam}
                  homeShort={selectedMatchObj.homeShort}
                  awayShort={selectedMatchObj.awayShort}
                  homeLogo={selectedMatchObj.homeLogo}
                  awayLogo={selectedMatchObj.awayLogo}
                  homeScore={selectedMatchObj.homeScore}
                  awayScore={selectedMatchObj.awayScore}
                  statusState={selectedMatchObj.statusState}
                  statusLabel={selectedMatchObj.statusLabel}
                  competition={selectedMatchObj.groupTitle}
                  variant="expanded"
                  defaultTab="lineups"
                  onRefresh={() => onLoadDetails(selectedMatchObj, true)}
                />
              </AppErrorBoundary>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#000000] border border-white/10 p-3">
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-white">
                    Goles y Resúmenes MP4 · Local & Google Drive
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Descarga cada gol suelto, todos los goles juntos o el resumen completo (~6 min) en MP4
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-white/[0.04] border border-white/10 p-0.5">
                    {(['720p', '1080p'] as const).map((resOpt) => (
                      <button
                        key={resOpt}
                        type="button"
                        disabled={generatingKind !== null}
                        onClick={() => setRecapResolution(resOpt)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          recapResolution === resOpt
                            ? 'bg-white text-black'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {resOpt}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={generatingKind !== null}
                    onClick={() => void handleGenerateSheetRecap('goals_reel')}
                    className="h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 disabled:opacity-55 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {generatingKind === 'goals_reel' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Clapperboard className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span>
                      {generatingKind === 'goals_reel' ? 'Compilando...' : 'Goles Juntos (MP4)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={generatingKind !== null}
                    onClick={() => void handleGenerateSheetRecap('full_match')}
                    className="h-9 px-3.5 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] disabled:opacity-55 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {generatingKind === 'full_match' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Clapperboard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {generatingKind === 'full_match'
                        ? 'Compilando ~6 min...'
                        : 'Resumen Partido (~6 min MP4)'}
                    </span>
                  </button>
                </div>
              </div>

              {recapStatusMsg && (
                <p className="px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/35 text-xs text-emerald-200">
                  {recapStatusMsg}
                </p>
              )}

              {recapPreviewUrl && (
                <div className="rounded-xl bg-black border border-white/15 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {recapPreviewTitle}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={buildMp4DownloadUrl(recapPreviewUrl)}
                        download={
                          /\.mp4$/i.test(recapPreviewTitle)
                            ? recapPreviewTitle
                            : `${recapPreviewTitle}.mp4`
                        }
                        className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-sky-400" />
                        <span>Descargar MP4</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setRecapPreviewUrl(null)}
                        aria-label="Cerrar vista previa"
                        className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <video
                    src={recapPreviewUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full max-h-60 rounded-lg bg-black object-contain"
                  />
                </div>
              )}

              {recapLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA]" />
                  <span>Buscando goles y resúmenes guardados...</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {matchRecapsList.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Resúmenes compilados ({matchRecapsList.length})
                      </p>
                      {matchRecapsList.map((recap) => {
                        const dlName =
                          recap.fileName && /\.mp4$/i.test(recap.fileName)
                            ? recap.fileName
                            : `Resumen ${recap.homeTeam} vs ${recap.awayTeam} ${recap.scoreLabel}.mp4`;
                        return (
                          <div
                            key={recap.id}
                            className="rounded-xl bg-[#000000] border border-white/[0.1] p-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    recap.recapKind === 'full_match'
                                      ? 'bg-[#9146FF]/25 text-[#E9D5FF]'
                                      : 'bg-amber-500/20 text-amber-200'
                                  }`}
                                >
                                  {recap.recapKind === 'full_match' ? 'Partido Completo' : 'Goles Juntos'}
                                </span>
                                <p className="text-xs font-bold text-white truncate">
                                  {recap.homeTeam} vs {recap.awayTeam} ({recap.scoreLabel})
                                </p>
                              </div>
                              <p className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                                {recap.durationSec}s · {recap.clipsCount} clips · MP4
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRecapPreviewUrl(recap.videoUrl);
                                  setRecapPreviewTitle(dlName);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-white text-black text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>Ver</span>
                              </button>
                              <a
                                href={buildMp4DownloadUrl(recap.videoUrl)}
                                download={dlName}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3 text-sky-400" />
                                <span>MP4</span>
                              </a>
                              <button
                                type="button"
                                disabled={uploadingRecapKey === recap.id}
                                onClick={() =>
                                  void handleUploadRecapItemToDrive(
                                    recap.id,
                                    recap.videoUrl,
                                    dlName,
                                    'match_recaps'
                                  )
                                }
                                className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {uploadingRecapKey === recap.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CloudUpload className="w-3 h-3" />
                                )}
                                <span>Drive</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {matchGoalClips.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Goles capturados · por separado ({matchGoalClips.length})
                      </p>
                      {matchGoalClips.map((g) => {
                        const goalDlName =
                          g.fileName && /\.mp4$/i.test(g.fileName)
                            ? g.fileName
                            : `${g.title || 'gol'}.mp4`;
                        return (
                          <div
                            key={g.id}
                            className="rounded-xl bg-[#000000] border border-white/[0.1] p-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{g.title}</p>
                              <p className="text-[11px] text-zinc-400">
                                {g.minuteLabel} · {g.scoreLabel} · MP4
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRecapPreviewUrl(g.videoUrl);
                                  setRecapPreviewTitle(goalDlName);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-white text-black text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>Ver</span>
                              </button>
                              <a
                                href={buildMp4DownloadUrl(g.videoUrl)}
                                download={goalDlName}
                                className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-zinc-100 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3 text-sky-400" />
                                <span>MP4</span>
                              </a>
                              <button
                                type="button"
                                disabled={uploadingRecapKey === g.id}
                                onClick={() =>
                                  void handleUploadRecapItemToDrive(
                                    g.id,
                                    g.videoUrl,
                                    goalDlName,
                                    'goals'
                                  )
                                }
                                className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {uploadingRecapKey === g.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CloudUpload className="w-3 h-3" />
                                )}
                                <span>Drive</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {matchRecapsList.length === 0 && matchGoalClips.length === 0 && (
                    <p className="text-xs text-zinc-400 py-4 text-center">
                      No hay goles o resúmenes guardados aún para este partido. Elige &quot;Goles Juntos (MP4)&quot; o &quot;Resumen Partido (~6 min MP4)&quot;.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
      </div>
    )}
    </BottomSheet>
  );
};
