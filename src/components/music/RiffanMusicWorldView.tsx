import React, { useEffect, useState } from 'react';
import { Heart, Loader2, Music2, Pause, Play, Radio, Search, Sparkles } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useMusicStore } from '../../store/useMusicStore';
import type { MusicRadioStation, MusicTrack } from '../../types/music';
import { CoverArt } from './CoverArt';
import { SpotifyPlayerBar, formatMusicTime } from './SpotifyPlayerBar';

interface RiffanMusicWorldViewProps {
  lang: AppLanguage;
  externalSearchQuery?: string;
}

const FEATURED_RADIOS: MusicRadioStation[] = [
  {
    id: 'radio-los40',
    name: 'LOS40 España',
    country: 'ES',
    genre: 'Pop Hits',
    streamUrl: 'https://playerservices.streamtheworld.com/api/livestream-redirect/LOS40.mp3',
  },
  {
    id: 'radio-flaix',
    name: 'Flaix FM',
    country: 'ES',
    genre: 'Dance & Urban',
    streamUrl: 'https://streaming.flaixfm.cat/flaixfm',
  },
  {
    id: 'radio-rne3',
    name: 'Radio 3 RNE',
    country: 'ES',
    genre: 'Indie & Cultura',
    streamUrl: 'https://dispatcher.rndfnk.com/crtve/rne3/main/mp3/high',
  },
];

export const RiffanMusicWorldView: React.FC<RiffanMusicWorldViewProps> = ({
  lang,
  externalSearchQuery = '',
}) => {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const likedTracks = useMusicStore((s) => s.likedTracks);
  const musicSearchQuery = useMusicStore((s) => s.musicSearchQuery);
  const musicSearchResults = useMusicStore((s) => s.musicSearchResults);
  const setMusicSearchQuery = useMusicStore((s) => s.setMusicSearchQuery);
  const setMusicSearchResults = useMusicStore((s) => s.setMusicSearchResults);
  const playTrack = useMusicStore((s) => s.playTrack);
  const playRadio = useMusicStore((s) => s.playRadio);
  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);
  const toggleLikeTrack = useMusicStore((s) => s.toggleLikeTrack);
  const setShowImportModal = useMusicStore((s) => s.setShowImportModal);

  const [localQuery, setLocalQuery] = useState(externalSearchQuery || musicSearchQuery || '');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (externalSearchQuery && externalSearchQuery !== localQuery) {
      setLocalQuery(externalSearchQuery);
    }
  }, [externalSearchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const q = localQuery.trim() || 'top hits';
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/music/search?q=${encodeURIComponent(q)}&limit=18`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          setMusicSearchResults({
            tracks: Array.isArray(data.tracks) ? data.tracks : [],
            artists: Array.isArray(data.artists) ? data.artists : [],
            radios: Array.isArray(data.radios) ? data.radios : [],
          });
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [localQuery, setMusicSearchResults]);

  const likedIds = new Set(likedTracks.map((t) => t.id));
  const tracks: MusicTrack[] = musicSearchResults.tracks;

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-6 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 max-w-xl bg-white/[0.05] border border-white/12 rounded-xl px-3.5 py-2.5">
          <Search className="w-4 h-4 text-[#60A5FA] shrink-0" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => {
              setLocalQuery(e.target.value);
              setMusicSearchQuery(e.target.value);
            }}
            placeholder={pickLang(lang, {
              es: 'Buscar canciones, artistas o álbumes...',
              ca: 'Cercar cançons, artistes o àlbums...',
              en: 'Search songs, artists or albums...',
            })}
            className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA] shrink-0" />}
        </div>

        <button
          type="button"
          onClick={() => setShowImportModal(true)}
          className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Sparkles className="w-4 h-4 text-[#60A5FA]" />
          <span>
            {pickLang(lang, {
              es: 'Configurar gustos',
              ca: 'Configurar gustos',
              en: 'Customize taste',
            })}
          </span>
        </button>
      </div>

      <SpotifyPlayerBar />

      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-[#60A5FA]" />
          <span>Radios FM 24/7</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {FEATURED_RADIOS.map((station) => {
            const isActive = activeRadio?.id === station.id;
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => (isActive ? togglePlayPause() : playRadio(station))}
                className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left cursor-pointer transition-all ${
                  isActive
                    ? 'bg-[#3B82F6]/18 border-[#3B82F6]/60'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{station.name}</p>
                  <p className="text-xs text-zinc-400 truncate">
                    {station.country} · {station.genre}
                  </p>
                </div>
                <span className="w-9 h-9 rounded-full bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
                  {isActive && isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
          <Music2 className="w-3.5 h-3.5 text-[#60A5FA]" />
          <span>
            {localQuery.trim()
              ? pickLang(lang, { es: 'Resultados', ca: 'Resultats', en: 'Results' })
              : pickLang(lang, { es: 'Tendencias musicales', ca: 'Tendències musicals', en: 'Trending music' })}
          </span>
        </h3>

        {tracks.length === 0 && !loading ? (
          <div className="rounded-xl bg-white/[0.03] border border-white/8 p-6 text-center text-sm text-zinc-400">
            {pickLang(lang, {
              es: 'Escribe el nombre de un artista o canción para buscar.',
              ca: 'Escriu el nom d’un artista o cançó per cercar.',
              en: 'Type an artist or song name to search.',
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {tracks.map((track) => {
              const isActive = currentTrack?.id === track.id;
              const isLiked = likedIds.has(track.id);
              return (
                <div
                  key={track.id}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-all ${
                    isActive
                      ? 'bg-[#3B82F6]/16 border-[#3B82F6]/55'
                      : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => (isActive ? togglePlayPause() : playTrack(track, tracks))}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <CoverArt
                      src={track.album?.cover}
                      alt={track.title}
                      fallbackLabel={track.artist?.name}
                      className="w-11 h-11 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-bold truncate ${isActive ? 'text-[#60A5FA]' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate tabular-nums">
                        {track.artist?.name}
                        {track.durationSec > 0 ? ` · ${formatMusicTime(track.durationSec)}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleLikeTrack(track)}
                      aria-label="Favorito"
                      className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                        isLiked ? 'text-rose-400 bg-rose-500/15' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => (isActive ? togglePlayPause() : playTrack(track, tracks))}
                      aria-label={isActive && isPlaying ? 'Pausar' : 'Reproducir'}
                      className="w-9 h-9 rounded-full rtv-cta-primary flex items-center justify-center cursor-pointer"
                    >
                      {isActive && isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
