import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { MotionPlayIcon } from '../../design-system/primitives/MotionPlayIcon';
import {
  Car,
  ChevronDown,
  Copy,
  Disc3,
  Download,
  FolderDown,
  HardDrive,
  Headphones,
  Heart,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  ThumbsDown,
  Users,
  Wand2,
} from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';
import type { LyricsPayload } from '../../types/music';
import {
  getSpatial8dTelemetry,
  hasLiveMusicSpectrum,
  sampleMusicSpectrum,
  saveTrackToOfflineLibrary,
  startDownloadMp3Job,
} from './MusicAudioEngine';
import { formatMusicTime } from './SpotifyPlayerBar';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { triggerHaptic } from '../../utils/haptics';
import { CoverArt } from './CoverArt';
import { MUSIC_I18N } from './musicI18n';
import { getSpatialPresetConfig } from './spatialPresets';

export { SpatialAudioPresetModal as EqAndTimerModal } from './SpatialAudioPresetModal';

export const FullScreenNowPlayingModal: React.FC<{
  onOpenPlaylistPicker?: () => void;
}> = ({ onOpenPlaylistPicker }) => {
  const reduceMotion = useReducedMotion();
  const showNowPlayingModal = useMusicStore((s) => s.showNowPlayingModal);
  const setShowNowPlayingModal = useMusicStore((s) => s.setShowNowPlayingModal);
  const nowPlayingTab = useMusicStore((s) => s.nowPlayingTab);
  const setNowPlayingTab = useMusicStore((s) => s.setNowPlayingTab);
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const resolvedPlayback = useMusicStore((s) => s.resolvedPlayback);
  const switchPlaybackSource = useMusicStore((s) => s.switchPlaybackSource);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const currentTime = useMusicStore((s) => s.currentTime);
  const duration = useMusicStore((s) => s.duration);
  const shuffle = useMusicStore((s) => s.shuffle);
  const repeatMode = useMusicStore((s) => s.repeatMode);
  const likedTracks = useMusicStore((s) => s.likedTracks);
  const offlineTrackIds = useMusicStore((s) => s.offlineTrackIds);
  const exportBitrate = useMusicStore((s) => s.exportBitrate);

  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);
  const playNext = useMusicStore((s) => s.playNext);
  const playPrev = useMusicStore((s) => s.playPrev);
  const requestSeek = useMusicStore((s) => s.requestSeek);
  const toggleShuffle = useMusicStore((s) => s.toggleShuffle);
  const cycleRepeat = useMusicStore((s) => s.cycleRepeat);
  const toggleLikeTrack = useMusicStore((s) => s.toggleLikeTrack);
  const dislikeTrack = useMusicStore((s) => s.dislikeTrack);
  const showMusicToast = useMusicStore((s) => s.showMusicToast);
  const setShowQueueDrawer = useMusicStore((s) => s.setShowQueueDrawer);
  const setShowEqModal = useMusicStore((s) => s.setShowEqModal);
  const setDriveModeOpen = useMusicStore((s) => s.setDriveModeOpen);
  const setShowDownloadDrawer = useMusicStore((s) => s.setShowDownloadDrawer);
  const spatial8dEnabled = useMusicStore((s) => s.spatial8dEnabled);
  const spatial8dMode = useMusicStore((s) => s.spatial8dMode);
  const vocalCancel = useMusicStore((s) => s.vocalCancel);
  const setVocalCancel = useMusicStore((s) => s.setVocalCancel);
  const autoDjEnabled = useMusicStore((s) => s.autoDjEnabled);
  const toggleAutoDj = useMusicStore((s) => s.toggleAutoDj);
  const jamSession = useMusicStore((s) => s.jamSession);
  const toggleJamSession = useMusicStore((s) => s.toggleJamSession);
  const startSeedRadio = useMusicStore((s) => s.startSeedRadio);
  const musicLang = useMusicStore((s) => s.musicLang);
  const m = MUSIC_I18N[musicLang];
  const activeSpatialPreset = getSpatialPresetConfig(spatial8dMode);

  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsScale, setLyricsScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [lyricsCopiedToast, setLyricsCopiedToast] = useState(false);
  const orbitRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const artWrapperRef = useRef<HTMLDivElement | null>(null);
  const artGlowRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const copyToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
    };
  }, []);

  useBackInterceptor(
    showNowPlayingModal,
    'music-now-playing-modal',
    () => setShowNowPlayingModal(false),
    { priority: 20 }
  );

  // Fetch synced lyrics on track change
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    const qs = new URLSearchParams({
      artist: currentTrack.artist.name,
      title: currentTrack.title,
      album: currentTrack.album.title || '',
      duration: String(currentTrack.durationSec || 0),
    });
    fetch(`/api/music/lyrics?${qs.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setLyrics(data as LyricsPayload);
          setLyricsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyrics({ found: false, synced: false, lines: [] });
          setLyricsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id]);

  // Smooth Canvas FFT Spectrum, 8D Spatial Radar & Song-Synced Cover Artwork Animator
  useEffect(() => {
    if (!showNowPlayingModal || nowPlayingTab !== 'artwork' || !isPlaying || reduceMotion) return;
    const artwork = artWrapperRef.current;
    const glow = artGlowRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const gradient = ctx?.createLinearGradient(0, 38, 0, 0);
    gradient?.addColorStop(0, '#8556ec');
    gradient?.addColorStop(.55, '#a998ff');
    gradient?.addColorStop(1, '#a3e6ff');
    const interval = document.documentElement.dataset.lite === 'true' ? 1000 / 15 : 1000 / 30;
    let last = -Infinity;
    let raf = 0;
    let smoothedBass = 0;
    const renderCanvas = (ts: number) => {
      raf = requestAnimationFrame(renderCanvas);
      if (document.hidden || document.documentElement.dataset.reducedMotion === 'true' || ts - last < interval - 1) return;
      last = ts;
      const barsCount = 32;
      const available=hasLiveMusicSpectrum();
      const values = sampleMusicSpectrum(barsCount);
      if (artwork) {
        let bass = 0, mid = 0;
        for (let i = 0; i < 6; i++) bass += values[i];
        for (let i = 6; i < 16; i++) mid += values[i];
        const energy = bass / 6 * .72 + mid / 10 * .28;
        smoothedBass = smoothedBass * .72 + energy * .28;
        const scale = 1 + Math.min(.045, smoothedBass * .055);
        artwork.style.transform = `scale(${scale.toFixed(4)})`;
        if (glow) {
          glow.style.transform = `scale(${1 + smoothedBass * .14})`;
          glow.style.opacity = String(.32 + smoothedBass * .48);
        }
      }
      if (canvas && ctx && gradient) {
        const { width, height } = canvas;
        ctx.clearRect(0, 0, width, height);
        if(!available){
          ctx.fillStyle='#777787';ctx.fillRect(12,height/2,width-24,1);
        }
        const gap = 3;
        const barW = (width - gap * (barsCount - 1)) / barsCount;
        ctx.fillStyle = gradient;
        for (let i = 0; available && i < barsCount; i++) {
          const value = values[i];
          const barH = Math.max(1, Math.round(value * (height - 2)));
          const x = i * (barW + gap);
          const y = (height - barH) / 2;
          ctx.globalAlpha = .45 + value * .55;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, barW, barH, 3);
          else ctx.rect(x, y, barW, barH);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // The indicator is purely visual. Keep frame updates out of React.
      if (orbitRef.current) {
        orbitRef.current.style.transform = `rotate(${getSpatial8dTelemetry().angleRad}rad)`;
      }
    };
    const syncVisibility=()=>{cancelAnimationFrame(raf);if(!document.hidden){last=-Infinity;raf=requestAnimationFrame(renderCanvas);}};
    document.addEventListener('visibilitychange',syncVisibility);
    syncVisibility();
    return () => {
      document.removeEventListener('visibilitychange',syncVisibility);
      cancelAnimationFrame(raf);
      if (artwork) artwork.style.transform = '';
      if (glow) { glow.style.transform = ''; glow.style.opacity = ''; }
      if (canvas) ctx?.clearRect(0, 0, canvas.width, canvas.height);
      if (orbitRef.current) orbitRef.current.style.transform='';
    };
  }, [showNowPlayingModal, nowPlayingTab, isPlaying, reduceMotion]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.found || !lyrics.synced || lyrics.lines.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].timeSec <= currentTime + 0.35) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (nowPlayingTab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [activeLyricIndex, nowPlayingTab, reduceMotion]);

  if (!showNowPlayingModal || (!currentTrack && !activeRadio)) return null;

  const isLiked = currentTrack ? likedTracks.some((t) => t.id === currentTrack.id) : false;
  const isSavedOffline = currentTrack ? offlineTrackIds.includes(currentTrack.id) : false;
  const coverSrc = activeRadio
    ? activeRadio.favicon
    : currentTrack?.album.coverXl || currentTrack?.album.cover || '';
  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSec || 0;

  const handleCopyLyrics = async () => {
    if (!lyrics?.found || lyrics.lines.length === 0) return;
    const text = lyrics.lines.map((l) => l.text).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setLyricsCopiedToast(true);
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
      copyToastTimerRef.current = window.setTimeout(() => {
        setLyricsCopiedToast(false);
        copyToastTimerRef.current = null;
      }, 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // Vertical swipe-down dismisses Now Playing; horizontal swipe never skips tracks (buttons only)
    if (dy > 95 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      triggerHaptic('light');
      setShowNowPlayingModal(false);
    }
  };

  const lyricSizeClasses =
    lyricsScale === 'sm'
      ? { active: 'text-xl sm:text-3xl', idle: 'text-sm sm:text-lg' }
      : lyricsScale === 'lg'
      ? { active: 'text-3xl sm:text-5xl', idle: 'text-lg sm:text-2xl' }
      : { active: 'text-2xl sm:text-4xl', idle: 'text-base sm:text-xl' };

  return (
    <div
      className="rtv-now-playing fixed inset-0 z-50 bg-[var(--bg-obsidian)] text-white flex flex-col overflow-hidden animate-fade-in"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Ambient Blurred Album Background */}
      {coverSrc ? (
        <div
          aria-hidden="true"
          className="rtv-album-light absolute inset-0 pointer-events-none opacity-25 blur-2xl scale-110 motion-safe:transition-opacity duration-500"
          style={{
            backgroundImage: `url("${coverSrc}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% 25%, rgba(37,99,235,0.22), rgba(96,165,250,0.09) 45%, rgba(0,0,0,0.94) 85%), linear-gradient(to bottom, rgba(0,0,0,0.45), rgba(0,0,0,0.9) 70%, #000000)',
        }}
      />

      {/* Top Header */}
      <header className="relative z-10 flex items-center justify-between gap-2 px-3 sm:px-8 pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-2.5">
        <button
          type="button"
          onClick={() => setShowNowPlayingModal(false)}
          aria-label={m.back}
          title={m.back}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {/* Segmented Mode Switch: Cover / Lyrics */}
        <div className="inline-flex items-center p-1 rounded-xl bg-[#121218]/90 ring-1 ring-white/[0.06] shrink min-w-0">
          <button
            type="button"
            onClick={() => setNowPlayingTab('artwork')}
            aria-pressed={nowPlayingTab === 'artwork'}
            className={`px-3.5 sm:px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
              nowPlayingTab === 'artwork'
                ? 'bg-white text-zinc-950 shadow-sm'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {m.tabCover}
          </button>
          {currentTrack && (
            <button
              type="button"
              onClick={() => setNowPlayingTab('lyrics')}
              aria-pressed={nowPlayingTab === 'lyrics'}
              className={`px-3.5 sm:px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                nowPlayingTab === 'lyrics'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" />
              {m.tabLyrics}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowNowPlayingModal(false);
              setDriveModeOpen(true);
            }}
            title={m.driveModeBtn}
            aria-label={m.driveModeBtn}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer transition-colors text-[#60A5FA]"
          >
            <Car className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </button>
          {onOpenPlaylistPicker && currentTrack && (
            <button
              type="button"
              onClick={onOpenPlaylistPicker}
              title={m.addToPlaylist}
              aria-label={m.addToPlaylist}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Plus className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowEqModal(true)}
            title={m.studioTitle}
            aria-label={m.studioTitle}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#3B82F6]/20 hover:bg-[#3B82F6]/32 text-[#93C5FD] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Sliders className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center px-5 sm:px-10 py-2 overflow-y-auto">
        {nowPlayingTab === 'artwork' && (
          <div className="w-full max-w-md flex flex-col items-center gap-4 my-auto shrink-0">
            <div className="relative flex items-center justify-center">
              {spatial8dEnabled && (
                <div
                  aria-hidden="true"
                  className="absolute -inset-5 sm:-inset-7 rounded-full border border-[#60A5FA]/35 pointer-events-none"
                >
                  <div className="w-full h-full relative" ref={orbitRef}>
                    <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-gradient-to-r from-[#3B82F6] to-[#60A5FA] shadow-[0_0_16px_rgba(96,165,250,0.95)]" />
                  </div>
                </div>
              )}
              <div
                ref={artGlowRef}
                aria-hidden="true"
                className="absolute -inset-4 rounded-[36px] blur-2xl will-change-transform transition-[opacity] duration-300"
                style={{
                  background:
                    'radial-gradient(circle, rgba(59,130,246,0.42) 0%, rgba(96,165,250,0.22) 60%, transparent 100%)',
                  opacity: isPlaying ? 0.65 : 0.24,
                }}
              />
              <div
                ref={artWrapperRef}
                className="relative w-[min(68vw,34dvh,340px)] aspect-square rounded-2xl overflow-hidden bg-gradient-to-br from-[#0B1622] to-[#070D14] ring-1 ring-white/[0.12] shadow-[0_28px_72px_rgba(0,0,0,0.9)] flex items-center justify-center will-change-transform"
              >
                <CoverArt
                  src={coverSrc}
                  alt={currentTrack?.title || activeRadio?.name || ''}
                  fallbackLabel={currentTrack?.artist.name || activeRadio?.name}
                  priority
                  className={`w-full h-full object-cover object-center transition-opacity duration-500 ${
                    isPlaying ? 'opacity-100' : 'opacity-80'
                  }`}
                />
                {activeRadio && !coverSrc && (
                  <Radio className="w-16 h-16 text-[#60A5FA] absolute pointer-events-none opacity-85" />
                )}
                {spatial8dEnabled && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[var(--bg-obsidian)]/80 border border-[#3B82F6]/45 text-[11px] font-bold text-[#93C5FD] inline-flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5 text-[#60A5FA]" />
                    {activeSpatialPreset.names[musicLang]}
                  </span>
                )}
              </div>
            </div>

            {/* Canvas Live FFT Spectrum Visualizer */}
            <canvas
              ref={canvasRef}
              width={320}
              height={38}
              aria-hidden="true"
              className="w-full max-w-xs h-9 motion-reduce:hidden"
            />

            {/* Multi-Source Provider Switcher when alternatives exist
                (#22: only full-length sources — never offer 30s previews) */}
            {(() => {
              const fullLengthAlts = (resolvedPlayback?.alternatives || []).filter(
                (cand) => cand.fullLength && cand.sourceType !== 'preview'
              );
              if (fullLengthAlts.length <= 1) return null;
              return (
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {fullLengthAlts.map((cand) => {
                  const active = resolvedPlayback?.streamUrl === cand.streamUrl;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        switchPlaybackSource(cand);
                      }}
                      className={`h-7 px-2.5 rounded-xl text-[10px] font-bold cursor-pointer transition-all tabular-nums ${
                        active
                          ? 'bg-[#3B82F6]/25 ring-1 ring-[#3B82F6]/60 text-[#93C5FD]'
                          : 'bg-white/[0.07] hover:bg-white/[0.14] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {cand.provider.toUpperCase()} {cand.bitrateKbps ? `· ${cand.bitrateKbps}k` : ''}
                    </button>
                  );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {nowPlayingTab === 'lyrics' && (
          <div className="w-full max-w-2xl flex-1 min-h-0 flex flex-col">
            {lyrics?.found && (
              <div className="shrink-0 flex items-center justify-center gap-2 pb-2">
                <button
                  type="button"
                  onClick={() =>
                    setLyricsScale((s) => (s === 'sm' ? 'md' : s === 'md' ? 'lg' : 'sm'))
                  }
                  className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
                >
                  {m.lyricsFontLabel}: {lyricsScale.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyLyrics()}
                  className="h-8 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Copy className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>{lyricsCopiedToast ? m.lyricsCopied : m.copyLyricsBtn}</span>
                </button>
              </div>
            )}
            <div className="flex-1 min-h-0 overflow-y-auto px-2 sm:px-6 py-6 space-y-4 text-center mask-gradient">
              {lyricsLoading ? (
                <div className="py-20 text-zinc-400 text-sm">{m.searchingLyrics}</div>
              ) : !lyrics?.found ? (
                <div className="py-20 space-y-2">
                  <Mic2 className="w-10 h-10 text-[#60A5FA]/60 mx-auto" />
                  <p className="text-base font-semibold text-zinc-200">{m.noLyricsTitle}</p>
                  <p className="text-xs text-zinc-400">{m.noLyricsSub}</p>
                </div>
              ) : (
                lyrics.lines.map((line, idx) => {
                  const isActive = lyrics.synced && idx === activeLyricIndex;
                  const isPast = lyrics.synced && idx < activeLyricIndex;
                  return (
                    <button
                      key={`${idx}-${line.timeSec}`}
                      ref={isActive ? activeLineRef : undefined}
                      type="button"
                      onClick={() => {
                        if (lyrics.synced) requestSeek(line.timeSec);
                      }}
                      className={`block w-full text-center px-3 py-2 rounded-lg transition-all duration-300 cursor-pointer ${
                        isActive
                          ? `text-white ${lyricSizeClasses.active} font-extrabold scale-[1.03] drop-shadow-[0_0_24px_rgba(59,130,246,0.55)] bg-white/[0.04]`
                          : isPast
                          ? `text-zinc-400/55 ${lyricSizeClasses.idle} font-semibold hover:text-white`
                          : `text-zinc-300/75 ${lyricSizeClasses.idle} font-semibold hover:text-white`
                      }`}
                    >
                      {line.text}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Controls */}
      <footer className="relative z-10 w-full max-w-2xl mx-auto px-4 sm:px-8 pb-[calc(env(safe-area-inset-bottom,0px)+18px)] pt-2 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-2xl font-extrabold text-white line-clamp-2 leading-tight">
              {activeRadio ? activeRadio.name : currentTrack?.title}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 truncate mt-1">
              {activeRadio
                ? `${activeRadio.country} · ${activeRadio.tags.join(' · ')}`
                : `${currentTrack?.artist.name}${currentTrack?.album.title ? ` · ${currentTrack.album.title}` : ''}`}
            </p>
          </div>

          {currentTrack && (
            <div className="flex items-center gap-1 shrink-0 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  dislikeTrack(currentTrack);
                  showMusicToast('Menos recomendaciones de este tema');
                }}
                aria-label="No me interesa este tema"
                title="No me interesa este tema"
                className="min-w-10 min-h-10 rounded-full flex items-center justify-center text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                <ThumbsDown className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  toggleLikeTrack(currentTrack);
                }}
                aria-pressed={isLiked}
                aria-label={isLiked ? m.likeRemove : m.likeAdd}
                className={`min-w-10 min-h-10 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-90 ${
                  isLiked ? 'text-[#FF2D55]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Heart className={`w-6 h-6 ${isLiked ? 'fill-current' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {/* Studio Quick Action Strip: 8D Presets + Karaoke + Auto-DJ + Seed Radio + Jam + Offline + MP3 */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              setShowEqModal(true);
            }}
            aria-pressed={spatial8dEnabled}
            className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              spatial8dEnabled
                ? 'bg-[#3B82F6] text-white'
                : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{spatial8dEnabled ? activeSpatialPreset.names[musicLang] : m.spatial8dBtn}</span>
          </button>

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                const nextKaraoke = !(vocalCancel && nowPlayingTab === 'lyrics');
                setVocalCancel(nextKaraoke);
                setNowPlayingTab(nextKaraoke ? 'lyrics' : 'artwork');
                showMusicToast(nextKaraoke ? m.karaoke1Tap : m.tabCover);
              }}
              aria-pressed={vocalCancel && nowPlayingTab === 'lyrics'}
              className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all ${
                vocalCancel && nowPlayingTab === 'lyrics'
                  ? 'bg-gradient-to-r from-[var(--brand-primary)] to-[#3B82F6] text-white shadow-[0_4px_16px_rgba(124,58,237,0.35)]'
                  : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" />
              <span>{m.karaoke1Tap}</span>
            </button>
          )}

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                void startSeedRadio(currentTrack);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>{m.seedRadioBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              toggleAutoDj();
            }}
            aria-pressed={autoDjEnabled}
            className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all ${
              autoDjEnabled
                ? 'bg-[#3B82F6]/22 ring-1 ring-[#3B82F6]/60 text-[#93C5FD]'
                : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
            }`}
          >
            <Disc3 className="w-3.5 h-3.5" />
            <span>{m.autoDjLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              toggleJamSession();
            }}
            aria-pressed={jamSession.active}
            className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all ${
              jamSession.active
                ? 'bg-emerald-500/20 ring-1 ring-emerald-400/60 text-emerald-200'
                : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{jamSession.active && jamSession.roomCode ? `Jam · ${jamSession.roomCode}` : m.jamLabel}</span>
          </button>

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                void saveTrackToOfflineLibrary(currentTrack);
              }}
              className={`min-h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                isSavedOffline
                  ? 'bg-[#3B82F6]/20 ring-1 ring-[#3B82F6]/60 text-[#93C5FD]'
                  : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>{isSavedOffline ? m.savedOfflineBadge : m.saveOfflineBtn}</span>
            </button>
          )}

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                void startDownloadMp3Job(currentTrack);
              }}
              className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>MP3 {exportBitrate}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowNowPlayingModal(false);
              setShowDownloadDrawer(true);
            }}
            className="min-h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <FolderDown className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>{offlineTrackIds.length}</span>
          </button>
        </div>

        {/* Scrubber */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            value={activeRadio ? 100 : Math.min(currentTime, effectiveDuration || 100)}
            disabled={Boolean(activeRadio)}
            onChange={(e) => requestSeek(Number(e.target.value))}
            aria-label={m.playerRegionAria}
            className="w-full h-1.5 accent-[#3B82F6] bg-white/20 rounded-full cursor-pointer"
          />
          <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>{activeRadio ? 'LIVE' : formatMusicTime(currentTime)}</span>
            <span>
              {activeRadio
                ? 'STREAM 24/7'
                : resolvedPlayback?.sourceLabel
                ? `${resolvedPlayback.sourceLabel}${
                    resolvedPlayback.bitrateKbps ? ` · ${resolvedPlayback.bitrateKbps} kbps` : ''
                  } · ${formatMusicTime(effectiveDuration)}`
                : formatMusicTime(effectiveDuration)}
            </span>
          </div>
        </div>

        {/* Main Transport */}
        <div className="rtv-song-controls">
          <div className="rtv-song-primary">
          <button
            type="button"
            onClick={playPrev}
            disabled={Boolean(activeRadio)}
            aria-label="Canción anterior"
            className="min-w-11 min-h-11 rounded-full flex items-center justify-center text-white hover:scale-105 cursor-pointer disabled:opacity-30"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => requestSeek(Math.max(0, currentTime - 10))}
            disabled={Boolean(activeRadio)}
            aria-label="-10s"
            title="-10s"
            className="min-w-10 min-h-10 rounded-full flex flex-col items-center justify-center text-zinc-300 hover:text-white cursor-pointer disabled:opacity-30"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[9px] font-bold tabular-nums">-10s</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              togglePlayPause();
            }}
            aria-label={isPlaying ? m.pause : m.playNow}
            className="rtv-song-toggle w-15 h-15 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#3B82F6] via-[#6366F1] to-[#60A5FA] hover:scale-105 text-white flex items-center justify-center shadow-[0_14px_36px_rgba(59,130,246,0.45)] cursor-pointer transition-transform active:scale-95"
          >
            <MotionPlayIcon playing={isPlaying} size={28}/>
          </button>

          <button
            type="button"
            onClick={() => requestSeek(Math.min(effectiveDuration || currentTime + 10, currentTime + 10))}
            disabled={Boolean(activeRadio)}
            aria-label="+10s"
            title="+10s"
            className="min-w-10 min-h-10 rounded-full flex flex-col items-center justify-center text-zinc-300 hover:text-white cursor-pointer disabled:opacity-30"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[9px] font-bold tabular-nums">+10s</span>
          </button>

          <button
            type="button"
            onClick={playNext}
            disabled={Boolean(activeRadio)}
            aria-label="Siguiente canción"
            className="min-w-11 min-h-11 rounded-full flex items-center justify-center text-white hover:scale-105 cursor-pointer disabled:opacity-30"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          </div>
          <div className="rtv-song-secondary">
          <button
            type="button"
            onClick={toggleShuffle}
            disabled={Boolean(activeRadio)}
            aria-pressed={shuffle}
            aria-label={m.shuffle || 'Aleatorio'}
            className={`min-w-10 min-h-10 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 ${
              shuffle ? 'text-[#60A5FA]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Shuffle className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeRadio) return;
              setShowNowPlayingModal(false);
              setShowQueueDrawer(true);
            }}
            disabled={Boolean(activeRadio)}
            aria-label={m.queueTitle}
            className="min-w-10 min-h-10 rounded-full flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
            title={m.queueTitle}
          >
            <ListMusic className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={cycleRepeat}
            disabled={Boolean(activeRadio)}
            aria-label="Repetir"
            className={`min-w-10 min-h-10 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-30 ${
              repeatMode !== 'off' ? 'text-[#60A5FA]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-5 h-5" />
            ) : (
              <Repeat className="w-5 h-5" />
            )}
          </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
