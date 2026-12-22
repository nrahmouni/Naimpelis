/**
 * @module LiveTvChannelRow
 * @description Extracted channel row card for LiveTvWorldView with EPG bar, favorite toggle, and native play action.
 */
import React from 'react';
import { CalendarDays, Star } from 'lucide-react';
import type {
  AppLanguage,
  ChannelLiveEpg,
  FavoriteChannelItem,
  SpanishTdtChannel,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import {
  cancelFocusDwellPrewarm,
  scheduleFocusDwellPrewarm,
} from '../../utils/predictivePrefetch';
import { ChannelLogoBadge } from '../ui/ChannelLogoBadge';

interface LiveTvChannelRowProps {
  channel: SpanishTdtChannel;
  lang: AppLanguage;
  chEpg: ChannelLiveEpg | null;
  activeVideoRawUrl: string;
  isChannelFavorited: (favId: string) => boolean;
  onToggleChannelFavorite: (entry: Omit<FavoriteChannelItem, 'addedAt'>) => void;
  onPlayChannel: (ch: SpanishTdtChannel, liveTitle?: string) => void;
  onOpenEpgModal: (ch: SpanishTdtChannel) => void;
}

export const LiveTvChannelRow = React.memo<LiveTvChannelRowProps>(({
  channel: ch,
  lang,
  chEpg,
  activeVideoRawUrl,
  isChannelFavorited,
  onToggleChannelFavorite,
  onPlayChannel,
  onOpenEpgModal,
}) => {
  const favId = buildChannelFavId(ch.channels[0]?.sourceUrl || ch.id, ch.name);
  const faved = isChannelFavorited(favId);
  const isPlaying = Boolean(
    activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
  );

  const primaryUrl = ch.channels[0]?.sourceUrl || '';
  const handleWarmChannel = () => {
    scheduleFocusDwellPrewarm(
      {
        id: ch.id,
        kind: 'channel',
        channelId: ch.id,
        channelName: ch.name,
        streamUrl: primaryUrl || undefined,
        expectedProgram: chEpg?.now?.title || undefined,
      },
      260
    );
  };

  const handleCancelWarmChannel = () => {
    cancelFocusDwellPrewarm(ch.id);
  };

  const fallbackProgramCopy =
    ch.network?.trim() ||
    pickLang(lang, {
      es: 'En directo',
      ca: 'En directe',
      en: 'Live now',
      zh: '正在直播',
      rif: 'Srid direkt',
    });

  const showDialBadge =
    ch.dial != null &&
    !new RegExp(`^0?${ch.dial}(?:\\b|[.\\s-])`).test(ch.name.trim());

  return (
    <div
      data-playing={isPlaying}
      className={`rtv-channel-row cv-row-auto rtv-contain-card relative group min-h-[70px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2.5 border transition-all active:scale-[0.988] ${
        isPlaying
          ? 'bg-white/[0.11] border-white/30 shadow-[0_8px_28px_rgba(0,0,0,0.65)]'
          : 'bg-[#0B0B10] hover:bg-[#13131C] border-white/[0.07] hover:border-white/[0.18]'
      }`}
    >
      <button
        type="button"
        onPointerEnter={handleWarmChannel}
        onPointerLeave={handleCancelWarmChannel}
        onFocus={handleWarmChannel}
        onBlur={handleCancelWarmChannel}
        onClick={() => {
          handleCancelWarmChannel();
          onPlayChannel(ch, chEpg?.now?.title);
        }}
        aria-label={`${pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })} ${ch.name}`}
        className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
      >
        <div className="rtv-channel-brand shrink-0 flex items-center">
          <ChannelLogoBadge channel={ch} size="md" />
        </div>

        <div className="rtv-channel-info min-w-0 flex-1 space-y-1">
          <div className="rtv-channel-name flex items-center gap-2 min-w-0">
            {showDialBadge && (
              <span className="text-[13px] font-bold text-[#C2C6D4] tabular-nums shrink-0">
                {String(ch.dial).padStart(2, '0')}
              </span>
            )}
            <span className="font-display font-bold text-[15px] text-[var(--text-primary)] leading-snug truncate">
              {ch.name}
            </span>
            {isPlaying && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 shrink-0">
                <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E50914]" />
                </span>
                <span>{pickLang(lang, { es: 'En directo', ca: 'En directe', en: 'Live' })}</span>
              </span>
            )}
          </div>

          <div className="rtv-channel-program text-[13px] text-[#C2C6D4] leading-snug flex items-baseline gap-2 min-w-0">
            {chEpg?.now ? (
              <>
                <span className="rtv-channel-program-title text-zinc-200 truncate">
                  {chEpg.now.title}
                </span>
                <span className="rtv-channel-time text-[13px] tabular-nums text-[#C2C6D4] shrink-0">
                  {chEpg.now.startLabel}–{chEpg.now.stopLabel}
                </span>
              </>
            ) : (
              <span className="truncate text-[#A1A6B8]">{fallbackProgramCopy}</span>
            )}
          </div>

          {chEpg?.now && Number.isFinite(chEpg.progressPct) && (
            <div className="flex items-center gap-2"><div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.max(0, Math.min(100, chEpg.progressPct)))}
              aria-label={chEpg.now.title}
              className="h-1 w-full max-w-[200px] rounded-full bg-white/[0.09] overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-r from-[#9146FF] to-[#38BDF8] rounded-full transition-[width]"
                style={{
                  width: `${Math.max(0, Math.min(100, chEpg.progressPct))}%`,
                }}
              />
            </div><span className="text-xs tabular-nums text-zinc-300">{Math.round(Math.max(0,Math.min(100,chEpg.progressPct)))}%</span></div>
          )}
        </div>
      </button>

      <div className="rtv-channel-actions flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerHaptic('light');
            onOpenEpgModal(ch);
          }}
          title={pickLang(lang, {
            es: `Programación de ${ch.name}`,
            ca: `Programació de ${ch.name}`,
            en: `Programme guide for ${ch.name}`,
          })}
          aria-label={pickLang(lang, {
            es: `Programación de ${ch.name}`,
            ca: `Programació de ${ch.name}`,
            en: `Programme guide for ${ch.name}`,
          })}
          className="min-w-11 min-h-11 rounded-xl text-[#C2C6D4] opacity-85 group-hover:opacity-100 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer active:scale-95 transition-all"
        >
          <CalendarDays size={18} aria-hidden="true" />
        </button>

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
              sport:
                ch.category === 'china_football' || ch.category === 'rbtv_sports'
                  ? 'soccer'
                  : 'tdt',
            });
          }}
          aria-pressed={faved}
          title={pickLang(lang, { es: 'Favorito', ca: 'Favorit', en: 'Favorite' }) + ': ' + ch.name}
          aria-label={pickLang(lang, { es: 'Favorito', ca: 'Favorit', en: 'Favorite' }) + ': ' + ch.name}
          className={`min-w-11 min-h-11 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
            faved
              ? 'text-[#A78BFA] bg-[#9146FF]/15 opacity-100'
              : 'text-[#C2C6D4] opacity-85 group-hover:opacity-100 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Star className={`w-[18px] h-[18px] ${faved ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
});
