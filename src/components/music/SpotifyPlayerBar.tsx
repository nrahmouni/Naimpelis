import React from 'react';
import { Pause, Play, Radio, SkipBack, SkipForward } from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';
import { CoverArt } from './CoverArt';

export function formatMusicTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const SpotifyPlayerBar: React.FC = () => {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);
  const playPrevTrack = useMusicStore((s) => s.playPrevTrack);
  const playNextTrack = useMusicStore((s) => s.playNextTrack);

  if (!currentTrack && !activeRadio) return null;

  const title = activeRadio ? activeRadio.name : currentTrack?.title || '';
  const subtitle = activeRadio
    ? `${activeRadio.country} · FM 24/7`
    : currentTrack?.artist?.name || '';
  const cover = activeRadio
    ? activeRadio.favicon || activeRadio.logo
    : currentTrack?.album?.coverXl || currentTrack?.album?.cover;

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/[0.05] border border-white/10">
      <div className="flex items-center gap-3 min-w-0">
        {activeRadio ? (
          <div className="w-11 h-11 rounded-xl bg-[#3B82F6]/20 border border-[#3B82F6]/40 flex items-center justify-center text-[#60A5FA] shrink-0">
            <Radio className="w-5 h-5" />
          </div>
        ) : (
          <CoverArt
            src={cover}
            alt={title}
            fallbackLabel={subtitle || title}
            className="w-11 h-11 rounded-xl object-cover shrink-0"
          />
        )}
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">{title}</p>
          <p className="text-xs text-zinc-400 truncate">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!activeRadio && (
          <button
            type="button"
            onClick={playPrevTrack}
            aria-label="Anterior"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
          className="w-10 h-10 rounded-full rtv-cta-primary flex items-center justify-center cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>
        {!activeRadio && (
          <button
            type="button"
            onClick={playNextTrack}
            aria-label="Siguiente"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
