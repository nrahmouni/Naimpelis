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
import { prewarmStreamHead } from '../../utils/streamPrewarm';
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
    if (primaryUrl && primaryUrl.startsWith('/api/')) {
      prewarmStreamHead(primaryUrl);
    }
  };

  return (
    <div
      data-playing={isPlaying}
      className={`rtv-channel-row cv-row-auto rtv-contain-card relative group min-h-[88px] p-3 rounded-lg border flex items-center justify-between gap-2 sm:gap-3 transition-colors ${
        isPlaying
          ? 'border-[var(--text-secondary)] bg-[var(--bg-elevated)]'
          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
      }`}
    >
      <button
        type="button"
        onPointerEnter={handleWarmChannel}
        onFocus={handleWarmChannel}
        onClick={() => onPlayChannel(ch, chEpg?.now?.title)}
        aria-label={`${pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })} ${ch.name}`}
        className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
      >
        <div className="rtv-channel-brand shrink-0 flex flex-col items-center gap-1">
          <ChannelLogoBadge channel={ch} size="md" />
          {ch.dial != null && <span className="text-xs font-mono font-bold text-zinc-300 tabular-nums">{ch.dial}</span>}
        </div>

        <div className="rtv-channel-info min-w-0 flex-1 space-y-1.5">
          <div className="rtv-channel-name font-semibold text-base text-[var(--text-primary)] leading-snug break-words flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5">
            <span className="break-words">{ch.name}</span>

          </div>
          <div className="rtv-channel-program text-sm text-[var(--text-secondary)] leading-snug break-words">
            {chEpg?.now ? (
              <>
                <span className="rtv-channel-program-title text-zinc-300">{chEpg.now.title}</span>
                <span className="rtv-channel-time font-mono tabular-nums text-zinc-300">
                  {chEpg.now.startLabel} – {chEpg.now.stopLabel}
                </span>
              </>
            ) : ch.category === 'china_football' ? (
              'China (中文 · 欧冠/西甲/英超)'
            ) : (
              ch.network
            )}
          </div>
          {chEpg?.now && Number.isFinite(chEpg.progressPct) && (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(Math.max(0, Math.min(100, chEpg.progressPct)))}
              aria-label={chEpg.now.title}
              className="h-1.5 w-full max-w-[240px] rounded-full bg-white/[0.08] overflow-hidden"
            >
              <div
                className="h-full bg-white rounded-full transition-[width]"
                style={{
                  width: `${Math.max(0, Math.min(100, chEpg.progressPct))}%`,
                }}
              />
            </div>
          )}
        </div>
      </button>

      <div className="rtv-channel-actions flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerHaptic('light');
            onOpenEpgModal(ch);
          }}
          aria-label={pickLang(lang, {
            es: `Programación de ${ch.name}`,
            ca: `Programació de ${ch.name}`,
            en: `Programme guide for ${ch.name}`,
          })}
          className="min-w-11 min-h-11 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer active:scale-95 transition-all"
        >
          <CalendarDays size={20} aria-hidden="true"/>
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
          aria-label={pickLang(lang, { es: 'Favorito', ca: 'Favorit', en: 'Favorite' }) + ': ' + ch.name}
          className={`min-w-11 min-h-11 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
            faved
              ? 'text-white bg-white/10'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Star className={`w-5 h-5 ${faved ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
});
