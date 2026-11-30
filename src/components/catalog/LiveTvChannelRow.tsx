/**
 * @module LiveTvChannelRow
 * @description Extracted channel row card for LiveTvWorldView with EPG bar, favorite toggle, and native play action.
 */
import React from 'react';
import { Info, Star } from 'lucide-react';
import type {
  AppLanguage,
  ChannelLiveEpg,
  FavoriteChannelItem,
  SpanishTdtChannel,
} from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { buildChannelFavId } from '../../utils/storage';
import { ChannelLogoBadge, getChannelRegionMeta } from '../ui/ChannelLogoBadge';
import { MagneticTiltCard } from '../ui/MagneticTiltCard';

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
  const regMeta = getChannelRegionMeta(ch);
  const isPlaying = Boolean(
    activeVideoRawUrl && ch.channels.some((s) => s.sourceUrl === activeVideoRawUrl)
  );

  return (
    <MagneticTiltCard maxTiltDeg={4.5} sheenTone="rgba(56, 189, 248, 0.14)">
      <div
        className={`cv-row-auto relative group min-h-[80px] p-3.5 sm:p-4 rounded-lg border flex items-center justify-between gap-3 transition-all ${
          isPlaying
            ? 'border-white/35 bg-white/[0.11] shadow-[0_8px_24px_rgba(0,0,0,0.65)]'
            : 'bg-[#050509]/80 border-white/[0.08] hover:border-white/[0.2] hover:bg-[#090912]/90'
        }`}
      >
      <button
        type="button"
        onClick={() => onPlayChannel(ch, chEpg?.now?.title)}
        aria-label={`${pickLang(lang, { es: 'Ver', ca: 'Veure', en: 'Watch' })} ${ch.name}`}
        className="absolute inset-0 z-0 rounded-lg cursor-pointer"
      />

      <div className="relative z-10 flex-1 min-w-0 flex items-center gap-3 pointer-events-none">
        <ChannelLogoBadge channel={ch} size="md" />

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="space-y-0.5">
            <div className="font-display font-bold text-[15px] text-white leading-snug break-words">
              {ch.name}
            </div>
            <div className="text-[11px] font-mono font-semibold text-zinc-400 leading-snug tabular-nums">
              {regMeta.langTag}
              {ch.quality ? ` · ${ch.quality}` : ''}
              {ch.channels.length > 1 ? ` · ${ch.channels.length} señ.` : ''}
              {ch.dial ? ` · Dial ${ch.dial}` : ''}
            </div>
          </div>
          <div className="text-xs text-zinc-400 leading-snug break-words">
            {chEpg?.now ? (
              <>
                <span className="font-mono tabular-nums text-zinc-300">
                  {chEpg.now.startLabel} – {chEpg.now.stopLabel}
                </span>
                <span className="mx-1 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-zinc-300">{chEpg.now.title}</span>
              </>
            ) : ch.category === 'china_football' ? (
              'China (中文 · 欧冠/西甲/英超)'
            ) : (
              ch.network
            )}
          </div>
          {chEpg?.now && (
            <div className="h-1 w-full max-w-[240px] rounded-full bg-white/[0.1] overflow-hidden">
              <div
                className="h-full bg-white/85 rounded-full transition-all"
                style={{
                  width: `${Math.max(4, Math.min(100, chEpg.progressPct))}%`,
                }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerHaptic('light');
            onOpenEpgModal(ch);
          }}
          aria-label={pickLang(lang, {
            es: `Guía EPG de ${ch.name}`,
            ca: `Guia EPG de ${ch.name}`,
            en: `EPG guide for ${ch.name}`,
          })}
          className="min-w-11 min-h-11 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer active:scale-95 transition-all"
        >
          <Info className="w-4 h-4" />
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
          aria-label={pickLang(lang, { es: 'Favorito', ca: 'Favorit', en: 'Favorite' })}
          className={`min-w-11 min-h-11 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
            faved
              ? 'text-amber-300 bg-amber-400/15'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <Star className={`w-4 h-4 ${faved ? 'fill-current nc-pop-spring' : ''}`} />
        </button>
      </div>
    </div>
    </MagneticTiltCard>
  );
});
