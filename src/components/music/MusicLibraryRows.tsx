import React, { useEffect, useMemo, useState } from 'react';
import { Check, Heart, MoreHorizontal, Play, Plus } from 'lucide-react';
import type { AppLanguage } from '../../types';
import type { MusicTrack } from '../../types/music';
import { pickLang } from '../../utils/i18n';
import type { MusicCopy } from './musicI18n';
import { CoverArt } from './CoverArt';
import { formatMusicTime } from './SpotifyPlayerBar';
import mixHeroCover from '../../assets/images/riffan_music_bento_1795218458890.webp';

export function isOpenableArtistId(id?: string): boolean {
  return Boolean(id && /^\d+$/.test(id));
}

export function isOpenableAlbumId(id?: string): boolean {
  return Boolean(
    id && (/^\d+$/.test(id) || id.startsWith('ytm-MPREb_') || id.startsWith('it-alb-'))
  );
}

const TRACK_LIST_PAGE_SIZE = 120;

export const PaginatedTrackList: React.FC<{
  tracks: MusicTrack[];
  renderRow: (track: MusicTrack, idx: number) => React.ReactNode;
  lang?: AppLanguage;
}> = ({ tracks, renderRow, lang = 'es' }) => {
  const [visibleCount, setVisibleCount] = useState(TRACK_LIST_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(TRACK_LIST_PAGE_SIZE);
  }, [tracks.length]);

  const slice = tracks.length > visibleCount ? tracks.slice(0, visibleCount) : tracks;
  const remaining = Math.max(0, tracks.length - slice.length);

  return (
    <div className="space-y-1">
      {slice.map((track, idx) => renderRow(track, idx))}
      {remaining > 0 && (
        <div className="pt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + TRACK_LIST_PAGE_SIZE)}
            className="min-h-11 px-5 rounded-xl bg-[#121218] hover:bg-[#1a1a22] text-xs font-bold text-white cursor-pointer transition-colors"
          >
            {pickLang(lang, { es: 'Mostrar más canciones', ca: 'Mostrar més cançons', en: 'Show more tracks' })} (+{Math.min(TRACK_LIST_PAGE_SIZE, remaining)} / {remaining})
          </button>
        </div>
      )}
    </div>
  );
};

export const PlaylistCollageArt: React.FC<{
  tracks: MusicTrack[];
  title: string;
  sizeClassName?: string;
}> = ({ tracks, title, sizeClassName = 'w-12 h-12 rounded-xl' }) => {
  const covers = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const t of tracks) {
      const c = t.album?.cover || '';
      if (c && !seen.has(c)) {
        seen.add(c);
        list.push(c);
        if (list.length >= 4) break;
      }
    }
    return list;
  }, [tracks]);

  if (covers.length >= 4) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 overflow-hidden bg-[var(--bg-surface)] shrink-0 ${sizeClassName}`}>
        {covers.slice(0, 4).map((src, i) => (
          <CoverArt key={i} src={src} alt={title} fallbackLabel={title} className="w-full h-full object-cover" />
        ))}
      </div>
    );
  }

  return (
    <CoverArt
      src={covers[0] || mixHeroCover}
      alt={title}
      fallbackLabel={title}
      className={`object-cover shrink-0 ${sizeClassName}`}
    />
  );
};

export const TrackRow: React.FC<{
  track: MusicTrack;
  index: number;
  isActive: boolean;
  isPlaying: boolean;
  isLiked: boolean;
  isOffline: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
  onOpenPlaylistPicker: () => void;
  onOpenMoreActions: () => void;
  onOpenArtist?: (artistId: string) => void;
  onOpenAlbum?: (albumId: string) => void;
  extraRightAction?: React.ReactNode;
  copy: MusicCopy;
}> = ({
  track,
  index,
  isActive,
  isPlaying,
  isLiked,
  isOffline,
  onPlay,
  onToggleLike,
  onOpenPlaylistPicker,
  onOpenMoreActions,
  onOpenArtist,
  onOpenAlbum,
  extraRightAction,
  copy,
}) => (
  <div
    className={`rtv-track-row group flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3 py-2 rounded-xl transition-colors ${
      isActive ? 'bg-[#171C2B] ring-1 ring-[#3B82F6]/45' : 'hover:bg-[#14141B]'
    }`}
  >
    <button
      type="button"
      onClick={onPlay}
      aria-label={`${copy.playNow} ${track.title}`}
      className="hidden sm:flex w-7 h-10 items-center justify-center shrink-0 cursor-pointer text-xs font-semibold tabular-nums text-zinc-400 group-hover:text-white rounded-lg"
    >
      {isActive && isPlaying ? (
        <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
          <span className="w-[3px] bg-[#3B82F6] rounded-full h-full" />
          <span className="w-[3px] bg-[#60A5FA] rounded-full h-2/3" />
          <span className="w-[3px] bg-[#93C5FD] rounded-full h-4/5" />
        </span>
      ) : (
        <>
          <span className={`group-hover:hidden ${isActive ? 'text-[#60A5FA]' : ''}`}>
            {index + 1}
          </span>
          <Play className="w-3.5 h-3.5 fill-current hidden group-hover:block text-white" />
        </>
      )}
    </button>

    <div className="rtv-track-identity flex items-center gap-3 min-w-0 flex-1">
      <button type="button" onClick={onPlay} aria-label={copy.playNow + ' ' + track.title} className="relative w-12 h-12 rounded-lg overflow-hidden bg-[var(--bg-elevated)] shrink-0">
        <CoverArt src={track.album.cover} alt="" fallbackLabel={track.artist.name} className="w-full h-full object-cover"/>
        {isOffline && <span title={copy.savedOfflineBadge} className="absolute bottom-1 right-1 rounded-full bg-blue-600 p-0.5 text-white"><Check size={12}/></span>}
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onPlay} className={`block w-full text-left text-sm sm:text-base font-semibold truncate ${isActive ? 'text-blue-400' : 'text-white'}`} title={track.title}>{track.title}</button>
        <div className="flex items-center gap-1.5 mt-1 min-w-0 text-xs sm:text-sm text-zinc-400">
          {track.explicit && <span className="px-1 rounded bg-white/15 text-zinc-200 font-semibold shrink-0">E</span>}
          {onOpenArtist && isOpenableArtistId(track.artist.id) ? <button type="button" onClick={() => onOpenArtist(track.artist.id)} className="truncate hover:underline text-left" title={track.artist.name}>{track.artist.name}</button> : <span className="truncate">{track.artist.name}</span>}
        </div>
      </div>
    </div>

    {track.album.title && (
      <button
        type="button"
        onClick={() => {
          if (onOpenAlbum && isOpenableAlbumId(track.album.id)) {
            onOpenAlbum(track.album.id);
          } else {
            onPlay();
          }
        }}
        className="hidden md:block w-[22%] text-left text-xs text-zinc-400 hover:text-white hover:underline truncate cursor-pointer"
      >
        {track.album.title}
      </button>
    )}

    <div className="flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        onClick={onToggleLike}
        aria-pressed={isLiked}
        title={isLiked ? copy.likeRemove : copy.likeAdd}
        aria-label={isLiked ? copy.likeRemove : copy.likeAdd}
        className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition-colors hover:bg-white/[0.08] ${
          isLiked ? 'text-[#FF2D55]' : 'text-zinc-400 hover:text-white'
        }`}
      >
        <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
      </button>

      <button
        type="button"
        onClick={onOpenPlaylistPicker}
        title={copy.addToPlaylist}
        aria-label={copy.addToPlaylist}
        className="flex w-10 h-10 rounded-xl items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors"
      >
        <Plus className="w-4 h-4" />
      </button>

      {extraRightAction}

      <button
        type="button"
        onClick={onOpenMoreActions}
        title={copy.moreActionsBtn}
        aria-label={copy.moreActionsBtn}
        className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors"
      >
        <MoreHorizontal className="w-4.5 h-4.5" />
      </button>

      <span className="hidden sm:inline w-10 text-right text-xs text-zinc-400 tabular-nums">
        {formatMusicTime(track.durationSec)}
      </span>
    </div>
  </div>
);

