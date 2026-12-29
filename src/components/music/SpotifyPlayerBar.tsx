import React, { useEffect, useState } from 'react';
import { useVisibilityInterval } from '../../utils/visibilityInterval';
import {
  Car,
  Clock,
  Download,
  FolderDown,
  Headphones,
  Heart,
  ListMusic,
  Maximize2,
  MoreHorizontal,
  Mic2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';
import { triggerHaptic } from '../../utils/haptics';
import { startDownloadMp3Job } from './MusicAudioEngine';
import { CoverArt } from './CoverArt';
import { BottomSheet } from '../ui/DesignSystem';
import { MotionPlayIcon } from '../../design-system/primitives/MotionPlayIcon';
import { MUSIC_I18N } from './musicI18n';
import { getSpatialPresetConfig } from './spatialPresets';
import { useDominantColor } from '../../hooks/useDominantColor';
import { formatAmbientRgba } from '../../utils/ambientBackdrop';

export function formatMusicTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface SpotifyPlayerBarProps {
  dockedAboveMusicNav?: boolean;
  dockedAboveMobileNav?: boolean;
  onOpenMusicWorld?: () => void;
}

export const SpotifyPlayerBar: React.FC<SpotifyPlayerBarProps> = ({
  dockedAboveMusicNav = false,
  dockedAboveMobileNav = false,
  onOpenMusicWorld,
}) => {
  const currentTrack = useMusicStore((s) => s.currentTrack);
  const activeRadio = useMusicStore((s) => s.activeRadio);
  const resolvedPlayback = useMusicStore((s) => s.resolvedPlayback);
  const isResolvingTrack = useMusicStore((s) => s.isResolvingTrack);
  const isPlaying = useMusicStore((s) => s.isPlaying);
  const currentTime = useMusicStore((s) => s.currentTime);
  const duration = useMusicStore((s) => s.duration);
  const volume = useMusicStore((s) => s.volume);
  const isMuted = useMusicStore((s) => s.isMuted);
  const shuffle = useMusicStore((s) => s.shuffle);
  const repeatMode = useMusicStore((s) => s.repeatMode);
  const likedTracks = useMusicStore((s) => s.likedTracks);
  const showQueueDrawer = useMusicStore((s) => s.showQueueDrawer);
  const spatial8dEnabled = useMusicStore((s) => s.spatial8dEnabled);
  const spatial8dMode = useMusicStore((s) => s.spatial8dMode);
  const sleepTimerEndsAt = useMusicStore((s) => s.sleepTimerEndsAt);
  const autoDjEnabled = useMusicStore((s) => s.autoDjEnabled);
  const toggleAutoDj = useMusicStore((s) => s.toggleAutoDj);
  const jamSession = useMusicStore((s) => s.jamSession);
  const toggleJamSession = useMusicStore((s) => s.toggleJamSession);
  const downloadJobs = useMusicStore((s) => s.downloadJobs);
  const offlineTrackIds = useMusicStore((s) => s.offlineTrackIds);
  const setShowDownloadDrawer = useMusicStore((s) => s.setShowDownloadDrawer);
  const setDriveModeOpen = useMusicStore((s) => s.setDriveModeOpen);
  const musicLang = useMusicStore((s) => s.musicLang);
  const m = MUSIC_I18N[musicLang];
  const activeSpatialPreset = getSpatialPresetConfig(spatial8dMode);

  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setSleepRemainingSec(0);
    }
  }, [sleepTimerEndsAt]);

  useVisibilityInterval(
    () => {
      if (!sleepTimerEndsAt) return;
      setSleepRemainingSec(Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000)));
    },
    sleepTimerEndsAt ? 1000 : null,
    Boolean(sleepTimerEndsAt)
  );

  const togglePlayPause = useMusicStore((s) => s.togglePlayPause);
  const playNext = useMusicStore((s) => s.playNext);
  const playPrev = useMusicStore((s) => s.playPrev);
  const requestSeek = useMusicStore((s) => s.requestSeek);
  const setVolume = useMusicStore((s) => s.setVolume);
  const toggleMute = useMusicStore((s) => s.toggleMute);
  const toggleShuffle = useMusicStore((s) => s.toggleShuffle);
  const cycleRepeat = useMusicStore((s) => s.cycleRepeat);
  const toggleLikeTrack = useMusicStore((s) => s.toggleLikeTrack);
  const setShowNowPlayingModal = useMusicStore((s) => s.setShowNowPlayingModal);
  const setNowPlayingTab = useMusicStore((s) => s.setNowPlayingTab);
  const setShowQueueDrawer = useMusicStore((s) => s.setShowQueueDrawer);
  const setShowEqModal = useMusicStore((s) => s.setShowEqModal);

  const coverSrc = activeRadio
    ? activeRadio.favicon
    : currentTrack?.album.coverXl || currentTrack?.album.cover || '';
  const titleText = activeRadio ? activeRadio.name : currentTrack?.title || '';
  const subText = activeRadio
    ? `${m.liveRadioCountry} · ${activeRadio.country}`
    : currentTrack?.artist.name || '';
  const dominant = useDominantColor(coverSrc || null, {
    fallbackSeed: titleText || 'music',
    enabled: Boolean(currentTrack || activeRadio),
  });

  if (!currentTrack && !activeRadio) return null;

  const isLiked = currentTrack ? likedTracks.some((t) => t.id === currentTrack.id) : false;
  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSec || 0;
  const pct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0;

  const activeDownload = downloadJobs.find((j) => j.status === 'downloading');

  return (
    <div
      style={{
        backgroundImage: `linear-gradient(90deg, ${formatAmbientRgba(dominant.rgb, 0.24)} 0%, rgba(10,10,16,0.92) 52%, rgba(9,9,13,0.96) 100%)`,
      }}
      className={`rtv-music-player-bar fixed inset-x-0 md:inset-x-0 z-40 bg-[#0A0A10]/90 backdrop-blur-2xl border-t border-white/[0.12] px-3 sm:px-6 pt-2 shadow-[0_-12px_40px_rgba(0,0,0,0.85)] transition-[background-image] duration-500 ${
        dockedAboveMusicNav
          ? 'bottom-[calc(72px+env(safe-area-inset-bottom,0px))] lg:bottom-0 pb-2 lg:pb-[calc(env(safe-area-inset-bottom,0px)+8px)] mx-2.5 lg:mx-0 rounded-2xl lg:rounded-none border lg:border-x-0 lg:border-b-0'
          : dockedAboveMobileNav
          ? 'bottom-[calc(78px+env(safe-area-inset-bottom,0px))] md:bottom-0 pb-2 md:pb-[calc(env(safe-area-inset-bottom,0px)+8px)] mx-2.5 md:mx-0 rounded-2xl md:rounded-none border md:border-x-0 md:border-b-0'
          : 'bottom-0 pb-[calc(env(safe-area-inset-bottom,0px)+8px)]'
      }`}
      role="region"
      aria-label={m.playerRegionAria}
    >
      {/* Mobile ultra-slim hairline progress bar */}
      {!activeRadio && (
        <div className="sm:hidden absolute top-0 inset-x-0 h-[2.5px] bg-white/[0.08]">
          <div
            className="h-full bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#38BDF8] transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-2 sm:gap-4 min-h-[56px] sm:min-h-[64px]">
        {/* Left: Cover + Track metadata + Heart */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:flex-initial sm:w-[29%]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setShowNowPlayingModal(true);
            }}
            className="group flex items-center gap-2.5 sm:gap-3 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-xl"
          >
            <div className="relative w-11 h-11 sm:w-13 sm:h-13 rounded-xl overflow-hidden bg-[#121218] ring-1 ring-white/[0.08] shrink-0 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
              <CoverArt
                src={coverSrc}
                alt={titleText}
                fallbackLabel={subText}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
              {activeRadio && !coverSrc && (
                <Radio className="w-5 h-5 text-[#60A5FA] absolute pointer-events-none opacity-85" />
              )}
            </div>

            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white truncate leading-tight">
                {titleText}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-zinc-400 truncate mt-0.5">
                {activeRadio ? (
                  <span className="inline-flex items-center gap-1 text-[#60A5FA] font-bold tracking-wider">
                    {m.liveRadioBadge}
                  </span>
                ) : (
                  <>
                    <span className="truncate">{subText}</span>
                    {resolvedPlayback && (
                      <span className="hidden md:inline text-[10px] font-mono text-zinc-500 shrink-0 tabular-nums">
                        · {resolvedPlayback.sourceLabel}
                        {resolvedPlayback.bitrateKbps ? ` · ${resolvedPlayback.bitrateKbps} kbps` : ''}
                      </span>
                    )}
                    {spatial8dEnabled && (
                      <span className="hidden md:inline text-[10px] font-semibold text-[#60A5FA] shrink-0">
                        · 8D {activeSpatialPreset.names[musicLang]}
                      </span>
                    )}
                    {sleepRemainingSec > 0 && (
                      <span className="hidden lg:inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 shrink-0 tabular-nums">
                        · <Clock className="w-2.5 h-2.5 text-[#60A5FA]" /> {formatMusicTime(sleepRemainingSec)}
                      </span>
                    )}
                    {isResolvingTrack && (
                      <span className="hidden md:inline text-[10px] text-[#60A5FA] shrink-0">
                        · {m.loadingTrack}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </button>

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                toggleLikeTrack(currentTrack);
              }}
              aria-label={isLiked ? m.likeRemove : m.likeAdd}
              className={`w-9 h-9 sm:min-w-10 sm:min-h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                isLiked ? 'text-[#FF2D55]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Heart className={`w-4.5 h-4.5 ${isLiked ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        {/* Center: Desktop Playback Controls + Scrubbing Timeline */}
        <div className="hidden sm:flex flex-col items-center gap-1.5 flex-1 max-w-[600px]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleShuffle}
              disabled={Boolean(activeRadio)}
              aria-label={m.shuffle} aria-pressed={shuffle}
              title={m.shuffle}
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors disabled:opacity-30 ${
                shuffle ? 'text-[#60A5FA]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={playPrev}
              disabled={Boolean(activeRadio)}
              aria-label="Previous track"
              title="Prev"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition-colors disabled:opacity-30"
            >
              <SkipBack className="w-4.5 h-4.5 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                togglePlayPause();
              }}
              aria-label={isPlaying ? m.pause : m.playNow}
              title={isPlaying ? m.pause : m.playNow}
              data-playing={isPlaying ? 'true' : 'false'}
              className="rtv-music-play-button w-10 h-10 rounded-full bg-white hover:scale-105 active:scale-95 text-[#030304] flex items-center justify-center cursor-pointer transition-all shadow-[0_6px_22px_rgba(255,255,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <MotionPlayIcon playing={isPlaying} size={20} />
            </button>

            <button
              type="button"
              onClick={playNext}
              disabled={Boolean(activeRadio)}
              aria-label="Next track"
              title="Next"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition-colors disabled:opacity-30"
            >
              <SkipForward className="w-4.5 h-4.5 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              disabled={Boolean(activeRadio)}
              aria-label="Repeat" aria-pressed={repeatMode !== "off"}
              title="Repeat"
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors disabled:opacity-30 ${
                repeatMode !== 'off' ? 'text-[#60A5FA]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-2 text-[11px] font-mono font-medium text-zinc-400 tabular-nums">
            <span className="w-9 text-right">
              {activeRadio ? 'LIVE' : formatMusicTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={effectiveDuration || 100}
              value={activeRadio ? 100 : Math.min(currentTime, effectiveDuration || 100)}
              disabled={Boolean(activeRadio) || effectiveDuration <= 0}
              onChange={(e) => requestSeek(Number(e.target.value))}
              aria-label={m.playerRegionAria}
              className="flex-1 h-6 accent-[#3B82F6] bg-white/15 rounded-full cursor-pointer"
            />
            <span className="w-9">
              {activeRadio ? '24/7' : formatMusicTime(effectiveDuration)}
            </span>
          </div>
        </div>

        {/* Mobile transport prioritises the current track and playback. Advanced actions remain in the full player. */}
        <div className="rtv-music-mobile-transport flex sm:hidden items-center gap-1 shrink-0">
          {!activeRadio && <button type="button" onClick={playPrev} aria-label="Previous track" className="rtv-music-transport-button"><SkipBack size={20} fill="currentColor"/></button>}
          <button type="button" data-playing={isPlaying ? 'true' : 'false'} onClick={()=>{triggerHaptic('light');togglePlayPause();}} aria-label={isPlaying?m.pause:m.playNow} className="rtv-music-transport-button rtv-music-play-button">
            <MotionPlayIcon playing={isPlaying} size={23}/>
          </button>
          {!activeRadio && <button type="button" onClick={playNext} aria-label="Next track" className="rtv-music-transport-button"><SkipForward size={20} fill="currentColor"/></button>}
          <button type="button" onClick={()=>setMobileToolsOpen(true)} aria-label={m.studioTitle} aria-haspopup="dialog" className="rtv-music-transport-button"><MoreHorizontal size={22}/></button>
        </div>

        {/* Right: 8D Audio, Drive Mode, Lyrics, Download, Downloads Drawer, EQ, Queue, Volume, Expand */}
        <div className="rtv-music-tools hidden sm:flex items-center justify-end gap-1 sm:w-[33%]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setShowEqModal(true);
            }}
            aria-pressed={spatial8dEnabled}
            title={m.spatial8dTitle}
            className={`min-h-9 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              spatial8dEnabled
                ? 'bg-[#3B82F6] text-white'
                : 'bg-white/[0.07] text-zinc-300 hover:text-white hover:bg-white/[0.14]'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{spatial8dEnabled ? activeSpatialPreset.names[musicLang] : '8D'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              toggleAutoDj();
            }}
            aria-pressed={autoDjEnabled}
            title={m.autoDjSub}
            className={`hidden md:inline-flex min-h-9 px-2.5 rounded-xl items-center text-xs font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              autoDjEnabled
                ? 'bg-[#3B82F6]/22 ring-1 ring-[#3B82F6]/60 text-[#93C5FD]'
                : 'bg-white/[0.07] text-zinc-300 hover:text-white hover:bg-white/[0.14]'
            }`}
          >
            DJ
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              toggleJamSession();
            }}
            aria-pressed={jamSession.active}
            title={m.jamSub}
            className={`hidden md:inline-flex min-h-9 px-2.5 rounded-xl items-center gap-1 text-xs font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              jamSession.active
                ? 'bg-emerald-500/20 ring-1 ring-emerald-400/60 text-emerald-200'
                : 'bg-white/[0.07] text-zinc-300 hover:text-white hover:bg-white/[0.14]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {jamSession.active && jamSession.roomCode && <span>{jamSession.roomCode}</span>}
          </button>

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                setNowPlayingTab('lyrics');
                setShowNowPlayingModal(true);
              }}
              title={m.lyricsBtn}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-300 hover:text-[#60A5FA] hover:bg-white/[0.06] cursor-pointer transition-colors"
            >
              <Mic2 className="w-4 h-4" />
            </button>
          )}

          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                void startDownloadMp3Job(currentTrack);
              }}
              title={m.downloadMp3Btn}
              aria-label={m.downloadMp3Btn}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-300 hover:text-[#60A5FA] hover:bg-white/[0.06] cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          )}

          {(activeDownload || downloadJobs.length > 0 || offlineTrackIds.length > 0) && (
            <button
              type="button"
              onClick={() => setShowDownloadDrawer(true)}
              title={m.downloadsTitle}
              className="h-8 px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#60A5FA] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer tabular-nums shrink-0"
            >
              <FolderDown className="w-3.5 h-3.5" />
              <span>{activeDownload ? `${activeDownload.progressPct}%` : offlineTrackIds.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setDriveModeOpen(true)}
            title={m.driveModeBtn}
            className="hidden md:flex w-9 h-9 rounded-xl items-center justify-center text-zinc-300 hover:text-[#60A5FA] hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <Car className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowEqModal(true)}
            title={m.studioTitle}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-300 hover:text-[#60A5FA] hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <Sliders className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(!showQueueDrawer)}
            title={m.queueTitle}
            className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              showQueueDrawer
                ? 'text-[#60A5FA] bg-[#3B82F6]/15'
                : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <div className="hidden lg:flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={m.muteBtn}
              title={m.muteBtn}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="w-20 h-1 accent-[#3B82F6] bg-white/15 rounded-full cursor-pointer"
            />
          </div>

          {onOpenMusicWorld && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenMusicWorld();
              }}
              className="min-h-10 px-3 rounded-xl bg-[#3B82F6]/16 hover:bg-[#3B82F6]/28 text-xs font-bold text-[#93C5FD] cursor-pointer whitespace-nowrap transition-colors shrink-0"
            >
              Música
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNowPlayingModal(true)}
            title={m.playingNow}
            className="w-10 h-10 rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      <BottomSheet isOpen={mobileToolsOpen} onClose={()=>setMobileToolsOpen(false)} lang={musicLang==='es'?'es':musicLang==='ca'?'ca':'en'} title={m.playingNow}>
        <div className="rtv-music-action-grid">
          <button type="button" onClick={()=>{setMobileToolsOpen(false);setShowNowPlayingModal(true);}}><Maximize2 size={20}/>{m.playingNow}</button>
          <button type="button" aria-pressed={spatial8dEnabled} onClick={()=>{setMobileToolsOpen(false);setShowEqModal(true);}}><Headphones size={20}/>{m.spatial8dBtn}</button>
          <button type="button" onClick={()=>{setMobileToolsOpen(false);setShowEqModal(true);}}><Sliders size={20}/>{m.studioTitle}</button>
          {currentTrack&&<button type="button" onClick={()=>{setMobileToolsOpen(false);setNowPlayingTab('lyrics');setShowNowPlayingModal(true);}}><Mic2 size={20}/>{m.lyricsBtn}</button>}
          {currentTrack&&<button type="button" onClick={()=>void startDownloadMp3Job(currentTrack)}><Download size={20}/>{m.downloadMp3Btn}</button>}
          <button type="button" onClick={()=>{setMobileToolsOpen(false);setShowDownloadDrawer(true);}}><FolderDown size={20}/>{m.downloadsTitle}</button>
          <button type="button" onClick={()=>{setMobileToolsOpen(false);setShowQueueDrawer(true);}}><ListMusic size={20}/>{m.queueTitle}</button>
          <button type="button" aria-pressed={shuffle} disabled={Boolean(activeRadio)} onClick={toggleShuffle}><Shuffle size={20}/>{m.shuffle}</button>
          <button type="button" aria-pressed={repeatMode!=='off'} disabled={Boolean(activeRadio)} onClick={cycleRepeat}><Repeat size={20}/>{repeatMode === 'off' ? 'Repetir: No' : repeatMode === 'one' ? 'Repetir: 1' : 'Repetir: Todas'}</button>
          <button type="button" onClick={()=>{setMobileToolsOpen(false);setDriveModeOpen(true);}}><Car size={20}/>{m.driveModeBtn}</button>
          {onOpenMusicWorld&&<button type="button" onClick={()=>{setMobileToolsOpen(false);onOpenMusicWorld();}}><Radio size={20}/>Música</button>}
        </div>
      </BottomSheet>
    </div>
  );
};
