/**
 * @module YouTubeWorldView
 * @description World 4 (YouTube) quick-topic chips and video search grid view.
 */
import React from 'react';
import { Play, Plus, Youtube } from 'lucide-react';
import type { AppLanguage, RoomQueueItem, YouTubeSearchItem } from '../../types';
import { UI_COPY, pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { PosterImage } from '../ui/PosterImage';
import { RiffanSubBrandLockup } from '../ui/RiffanIcons';
import { VideoGridSkeleton } from '../ui/Skeleton';
import { YOUTUBE_QUICK_TOPICS } from './catalogConstants';

interface YouTubeWorldViewProps {
  lang: AppLanguage;
  debouncedQuery: string;
  loading: boolean;
  results: YouTubeSearchItem[];
  onSelectTopic: (query: string) => void;
  onPlayVideo: (item: YouTubeSearchItem) => void;
  onAddToQueue: (item: Omit<RoomQueueItem, 'id' | 'addedBy'>) => void;
}

export const YouTubeWorldView: React.FC<YouTubeWorldViewProps> = ({
  lang,
  debouncedQuery,
  loading,
  results,
  onSelectTopic,
  onPlayVideo,
  onAddToQueue,
}) => {
  const t = UI_COPY[lang];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <RiffanSubBrandLockup brand="youtube" size="sm" className="shrink-0" />
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 flex-1 min-w-0">
          {YOUTUBE_QUICK_TOPICS.map((topic) => {
            const label =
              lang === 'zh'
                ? topic.labelZh
                : lang === 'ca'
                ? topic.labelCa
                : lang === 'en'
                ? topic.labelEn
                : topic.labelEs;
            const active = debouncedQuery === topic.q;
            return (
              <button
                key={topic.q}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSelectTopic(topic.q);
                }}
                className={`min-h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-[#12121A] text-[#C8CCD8] hover:bg-[#1B1B27] hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <VideoGridSkeleton
          count={6}
          ariaLabel={pickLang(lang, {
            es: 'Cargando vídeos...',
            ca: 'Carregant vídeos...',
            en: 'Loading videos...',
          })}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {results.map((vid) => (
            <article
              key={vid.id}
              className="rounded-2xl overflow-hidden bg-[#101018] hover:bg-[#151520] flex flex-col justify-between transition-colors"
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('success');
                  onPlayVideo(vid);
                }}
                className="text-left group cursor-pointer"
              >
                <div className="relative aspect-video bg-[#08080D] overflow-hidden">
                  <PosterImage
                    src={vid.thumbnail}
                    alt={vid.title}
                    aspect="video"
                    fallbackTitle={vid.title}
                    fallbackIcon={<Youtube className="w-7 h-7 text-[#A4A8B8]" />}
                  />
                  {vid.duration && (
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/85 text-[11px] font-mono tabular-nums text-white">
                      {vid.duration}
                    </span>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <h4 className="font-display font-bold text-sm text-white line-clamp-2 leading-snug group-hover:text-white">
                    {vid.title}
                  </h4>
                  <p className="text-xs text-[#A4A8B8] truncate">
                    {vid.channel}
                    {vid.views ? ` · ${vid.views}` : ''}
                  </p>
                </div>
              </button>

              <div className="px-3.5 pb-3.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('success');
                    onPlayVideo(vid);
                  }}
                  className="flex-1 min-h-10 rounded-xl bg-white hover:bg-zinc-200 text-xs font-bold text-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onAddToQueue({
                      kind: 'youtube',
                      title: vid.title,
                      subtitle: vid.channel,
                      poster: vid.thumbnail,
                      youtubeId: vid.videoId,
                    });
                  }}
                  aria-label={t.addToQueue}
                  className="min-w-10 min-h-10 rounded-xl bg-[#1A1A26] hover:bg-[#242434] text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
