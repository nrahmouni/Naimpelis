import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Car,
  Check,
  Clock,
  Copy,
  Download,
  FolderDown,
  Headphones,
  Heart,
  ListMusic,
  Maximize2,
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
  X,
} from 'lucide-react';
import { useMusicStore } from '../../store/useMusicStore';
import { triggerHaptic } from '../../utils/haptics';
import { useExpressivePosterPalette } from '../../utils/posterPalette';
import { startDownloadMp3Job } from './MusicAudioEngine';
import { CoverArt } from './CoverArt';
import { MUSIC_I18N } from './musicBundle';
import { getSpatialPresetConfig } from './musicBundle';

export interface SyncedLrcLine {
  timeSec: number;
  text: string;
}

export function parseSyncedLrc(rawLrc: string): SyncedLrcLine[] {
  const lines: SyncedLrcLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const rawLine of String(rawLrc || '').split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null = null;
    regex.lastIndex = 0;
    while ((match = regex.exec(rawLine)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || '0';
      const frac = Number(fracRaw.padEnd(3, '0')) / 1000;
      timestamps.push(mins * 60 + secs + frac);
    }
    const cleanText = rawLine.replace(regex, '').trim();
    if (!cleanText || timestamps.length === 0) continue;
    for (const ts of timestamps) {
      lines.push({ timeSec: ts, text: cleanText });
    }
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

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
  const showNowPlayingModal = useMusicStore((s) => s.showNowPlayingModal);
  const nowPlayingTab = useMusicStore((s) => s.nowPlayingTab);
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

  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [lrcLines, setLrcLines] = useState<SyncedLrcLine[]>([]);
  const [lrcLoading, setLrcLoading] = useState(false);
  const [customLrcInput, setCustomLrcInput] = useState('');
  const [showLrcPaste, setShowLrcPaste] = useState(false);
  const [jamPeerCount, setJamPeerCount] = useState(1);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const tabClientIdRef = useRef(`tab-${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setSleepRemainingSec(0);
      return;
    }
    const tick = () => setSleepRemainingSec(Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAt]);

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

  const trackArtistName =
    typeof currentTrack?.artist === 'string'
      ? currentTrack.artist
      : (currentTrack?.artist as { name?: string } | undefined)?.name || '';
  const trackCoverUrl =
    currentTrack?.coverUrl ||
    (typeof currentTrack?.album === 'object' && currentTrack?.album
      ? (currentTrack.album as { coverXl?: string; cover?: string }).coverXl ||
        (currentTrack.album as { coverXl?: string; cover?: string }).cover ||
        ''
      : '');
  const coverSrc = activeRadio ? activeRadio.favicon : trackCoverUrl;
  const expressivePalette = useExpressivePosterPalette(coverSrc);

  // OpenTune Synced .lrc loader when lyrics tab opens
  useEffect(() => {
    if (!showNowPlayingModal || !currentTrack) return;
    const ctrl = new AbortController();
    setLrcLoading(true);
    const params = new URLSearchParams({
      title: currentTrack.title,
      artist: trackArtistName,
      duration: String(Math.round(currentTrack.durationSec || duration || 180)),
    });
    fetch(`/api/music/lyrics?${params.toString()}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { syncedLyrics?: string; plainLyrics?: string; lyrics?: string } | null) => {
        if (ctrl.signal.aborted) return;
        const synced = data?.syncedLyrics ? parseSyncedLrc(data.syncedLyrics) : [];
        if (synced.length > 0) {
          setLrcLines(synced);
        } else {
          const plain = String(data?.plainLyrics || data?.lyrics || '').trim();
          if (plain) {
            const rawRows = plain.split(/\r?\n/).filter((r) => r.trim().length > 0);
            const totalDur = Math.max(30, duration || currentTrack.durationSec || 180);
            const step = totalDur / Math.max(1, rawRows.length);
            setLrcLines(rawRows.map((text, idx) => ({ timeSec: Math.round(idx * step * 10) / 10, text })));
          } else {
            setLrcLines([]);
          }
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLrcLines([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLrcLoading(false);
      });
    return () => ctrl.abort();
  }, [currentTrack?.id, showNowPlayingModal]);

  const activeLyricIndex = useMemo(() => {
    if (lrcLines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lrcLines.length; i += 1) {
      if (currentTime + 0.15 >= lrcLines[i].timeSec) idx = i;
      else break;
    }
    return idx;
  }, [lrcLines, currentTime]);

  useEffect(() => {
    if (showNowPlayingModal && nowPlayingTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, nowPlayingTab, showNowPlayingModal]);

  // Listen Together real-time BroadcastChannel sync when jamSession is active
  useEffect(() => {
    if (!jamSession.active || typeof BroadcastChannel === 'undefined') {
      setJamPeerCount(1);
      return;
    }
    const channelName = `riffan-listen-together-${jamSession.roomCode || 'default'}`;
    const bc = new BroadcastChannel(channelName);
    const peers = new Set<string>([tabClientIdRef.current]);

    const broadcastState = () => {
      bc.postMessage({
        type: 'sync',
        sender: tabClientIdRef.current,
        trackId: currentTrack?.id || '',
        currentTime,
        isPlaying,
      });
    };

    bc.onmessage = (ev: MessageEvent<{ type?: string; sender?: string; currentTime?: number }>) => {
      const msg = ev.data;
      if (!msg || !msg.sender || msg.sender === tabClientIdRef.current) return;
      peers.add(msg.sender);
      setJamPeerCount(peers.size);
      if (msg.type === 'hello') {
        broadcastState();
      } else if (
        msg.type === 'sync' &&
        typeof msg.currentTime === 'number' &&
        Math.abs(msg.currentTime - currentTime) > 1.8
      ) {
        requestSeek(msg.currentTime);
      }
    };

    bc.postMessage({ type: 'hello', sender: tabClientIdRef.current });
    const heartbeat = window.setInterval(broadcastState, 3000);
    return () => {
      window.clearInterval(heartbeat);
      bc.close();
    };
  }, [jamSession.active, jamSession.roomCode, currentTrack?.id, isPlaying]);

  if (!currentTrack && !activeRadio) return null;

  const isLiked = currentTrack ? likedTracks.some((t) => t.id === currentTrack.id) : false;
  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSec || 0;
  const pct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0;

  const activeDownload = downloadJobs.find((j) => j.status === 'downloading');
  const titleText = activeRadio ? activeRadio.name : currentTrack?.title || '';
  const subText = activeRadio
    ? `${m.liveRadioCountry} · ${activeRadio.country}`
    : trackArtistName;

  return (
    <>
    <div
      className={`fixed inset-x-0 z-40 bg-[#0C0C0F]/94 border-t border-white/[0.1] px-3 sm:px-6 pt-2 shadow-[0_-18px_48px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.08)] ${
        dockedAboveMusicNav
          ? 'bottom-[calc(64px+env(safe-area-inset-bottom,0px))] lg:bottom-0 pb-2 lg:pb-[calc(env(safe-area-inset-bottom,0px)+8px)]'
          : dockedAboveMobileNav
          ? 'bottom-[calc(54px+env(safe-area-inset-bottom,0px))] md:bottom-0 pb-2 md:pb-[calc(env(safe-area-inset-bottom,0px)+8px)]'
          : 'bottom-0 pb-[calc(env(safe-area-inset-bottom,0px)+8px)]'
      }`}
      style={{
        ['--ambient-accent' as string]: expressivePalette.primary,
        borderTopColor: expressivePalette.glowRgba,
      }}
      role="region"
      aria-label={m.playerRegionAria}
    >
      {/* Mobile ultra-slim hairline progress bar */}
      {!activeRadio && (
        <div className="sm:hidden absolute top-0 inset-x-0 h-[2.5px] bg-white/10">
          <div
            className="h-full transition-[width] duration-200"
            style={{ width: `${pct}%`, backgroundColor: expressivePalette.primary }}
          />
        </div>
      )}

      <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-2 sm:gap-4 min-h-[54px] sm:min-h-[64px]">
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
            <div className="relative w-11 h-11 sm:w-13 sm:h-13 rounded-xl overflow-hidden bg-[var(--bg-surface)] border border-[#3B82F6]/25 shrink-0 flex items-center justify-center shadow-[0_6px_18px_rgba(59,130,246,0.16)]">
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
              className="w-10 h-10 rounded-full bg-white hover:scale-105 text-[#030304] flex items-center justify-center cursor-pointer transition-all shadow-[0_6px_22px_rgba(255,255,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {isPlaying ? (
                <Pause className="w-4.5 h-4.5 fill-current" />
              ) : (
                <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNext}
              disabled={Boolean(activeRadio)}
              title="Next"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition-colors disabled:opacity-30"
            >
              <SkipForward className="w-4.5 h-4.5 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              disabled={Boolean(activeRadio)}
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
              disabled={Boolean(activeRadio)}
              onChange={(e) => requestSeek(Number(e.target.value))}
              aria-label={m.playerRegionAria}
              className="flex-1 h-1 accent-[#3B82F6] bg-white/15 rounded-full cursor-pointer"
            />
            <span className="w-9">
              {activeRadio ? '24/7' : formatMusicTime(effectiveDuration)}
            </span>
          </div>
        </div>

        {/* Mobile Compact Transport */}
        <div className="flex sm:hidden items-center gap-1 shrink-0">
          {onOpenMusicWorld && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onOpenMusicWorld();
              }}
              aria-label="Abrir Riffan Music"
              className="h-8 px-2.5 rounded-full bg-[#3B82F6]/20 border border-[#3B82F6]/35 text-[11px] font-bold text-[#93C5FD] inline-flex items-center cursor-pointer whitespace-nowrap"
            >
              Music
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setShowEqModal(true);
            }}
            aria-label={m.spatial8dBtn}
            aria-pressed={spatial8dEnabled}
            className={`min-h-9 px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              spatial8dEnabled
                ? 'bg-[#3B82F6] text-white'
                : 'bg-white/[0.06] text-zinc-300 hover:text-white'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>8D</span>
          </button>
          {currentTrack && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                void startDownloadMp3Job(currentTrack);
              }}
              aria-label={m.downloadMp3Btn}
              title={m.downloadMp3Btn}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-300 hover:text-[#60A5FA] cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setShowEqModal(true);
            }}
            aria-label={m.studioTitle}
            title={m.studioTitle}
            className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-[#93C5FD] hover:bg-[#3B82F6]/20 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              togglePlayPause();
            }}
            aria-label={isPlaying ? m.pause : m.playNow}
            className="w-10 h-10 rounded-full bg-white text-[#030304] flex items-center justify-center cursor-pointer active:scale-95 transition-transform shadow-[0_6px_18px_rgba(255,255,255,0.22)]"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>
        </div>

        {/* Right: 8D Audio, Drive Mode, Lyrics, Download, Downloads Drawer, EQ, Queue, Volume, Expand */}
        <div className="hidden sm:flex items-center justify-end gap-1 sm:w-[33%]">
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
                : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12] border border-white/10'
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
            className={`hidden md:inline-flex h-8 px-2.5 rounded-full items-center text-[11px] font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              autoDjEnabled
                ? 'bg-[#3B82F6]/25 border border-[#3B82F6] text-[#93C5FD]'
                : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12] border border-white/10'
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
            className={`hidden md:inline-flex h-8 px-2 rounded-full items-center gap-1 text-[11px] font-bold cursor-pointer transition-all whitespace-nowrap shrink-0 ${
              jamSession.active
                ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                : 'bg-white/[0.06] text-zinc-300 hover:text-white hover:bg-white/[0.12] border border-white/10'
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
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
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
              className="h-8 px-3 rounded-xl bg-[#3B82F6]/16 hover:bg-[#3B82F6]/28 border border-[#3B82F6]/30 text-xs font-bold text-[#93C5FD] cursor-pointer whitespace-nowrap transition-colors shrink-0"
            >
              Riffan Music
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNowPlayingModal(true)}
            title={m.playingNow}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>

    {showNowPlayingModal && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={m.playingNow}
        onClick={() => setShowNowPlayingModal(false)}
        className="fixed inset-0 z-[115] bg-black/82 flex items-center justify-center p-3 sm:p-6"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: `linear-gradient(165deg, ${expressivePalette.surface} 0%, #09090D 62%)`,
            borderColor: expressivePalette.glowRgba,
          }}
          className="w-full max-w-2xl max-h-[86dvh] rounded-2xl border shadow-[0_24px_80px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden text-white"
        >
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNowPlayingTab('artwork')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  nowPlayingTab === 'artwork'
                    ? 'bg-white text-[#09090D]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {m.playingNow}
              </button>
              <button
                type="button"
                onClick={() => setNowPlayingTab('lyrics')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  nowPlayingTab === 'lyrics'
                    ? 'bg-white text-[#09090D]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Mic2 className="w-3.5 h-3.5" />
                <span>{m.lyricsBtn} · .lrc</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              {jamSession.active && (
                <button
                  type="button"
                  onClick={() => {
                    const code = jamSession.roomCode || 'RIFFAN-JAM';
                    void navigator.clipboard?.writeText(code).catch(() => {});
                    setCopiedRoomCode(true);
                    window.setTimeout(() => setCopiedRoomCode(false), 1800);
                  }}
                  className="h-8 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{jamSession.roomCode || 'JAM'} · {jamPeerCount}</span>
                  {copiedRoomCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNowPlayingModal(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6">
            {nowPlayingTab === 'lyrics' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                  <span className="truncate">
                    {titleText} · {subText}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLrcPaste((prev) => !prev)}
                    className="text-xs font-semibold text-zinc-300 hover:text-white underline cursor-pointer shrink-0"
                  >
                    {showLrcPaste ? 'Ocultar editor .lrc' : 'Cargar / pegar .lrc'}
                  </button>
                </div>

                {showLrcPaste && (
                  <div className="space-y-2 p-3 rounded-xl bg-black/40 border border-white/[0.08]">
                    <textarea
                      value={customLrcInput}
                      onChange={(e) => setCustomLrcInput(e.target.value)}
                      rows={4}
                      placeholder="[00:12.40] Primera línea sincronizada&#10;[00:18.20] Segunda línea (pulsa cualquier línea para saltar)"
                      className="w-full rounded-lg bg-black/50 border border-white/10 p-2.5 text-xs font-mono text-zinc-200 outline-none focus:border-white/30"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const parsed = parseSyncedLrc(customLrcInput);
                          if (parsed.length > 0) {
                            setLrcLines(parsed);
                            setShowLrcPaste(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: expressivePalette.primary }}
                      >
                        Aplicar .lrc
                      </button>
                    </div>
                  </div>
                )}

                {lrcLoading ? (
                  <p className="text-sm text-zinc-400 py-10 text-center">
                    Buscando letras sincronizadas (.lrc)...
                  </p>
                ) : lrcLines.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-sm font-semibold text-zinc-200">
                      Sin letras sincronizadas para esta pista
                    </p>
                    <p className="text-xs text-zinc-400">
                      Puedes pegar un archivo .lrc arriba para activar el karaoke con salto al clic.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-2">
                    {lrcLines.map((line, index) => {
                      const isActive = index === activeLyricIndex;
                      const isPast = activeLyricIndex >= 0 && index < activeLyricIndex;
                      return (
                        <button
                          key={`${line.timeSec}-${index}`}
                          ref={isActive ? activeLyricRef : null}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            requestSeek(line.timeSec);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg transition-all cursor-pointer flex items-baseline gap-3 ${
                            isActive
                              ? 'bg-white/[0.08] text-white text-lg sm:text-xl font-bold'
                              : isPast
                              ? 'text-zinc-500 hover:text-zinc-300 text-sm sm:text-base'
                              : 'text-zinc-400 hover:text-zinc-200 text-sm sm:text-base'
                          }`}
                        >
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0 w-10">
                            {formatMusicTime(line.timeSec)}
                          </span>
                          <span className="leading-snug">{line.text}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-6 py-4">
                <div
                  className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl overflow-hidden border border-white/15 shrink-0 shadow-[0_18px_50px_rgba(0,0,0,0.7)]"
                  style={{ boxShadow: `0 18px 50px ${expressivePalette.glowRgba}` }}
                >
                  <CoverArt src={coverSrc} alt={titleText} fallbackLabel={subText} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0 space-y-4 text-center sm:text-left">
                  <div>
                    <h3 className="text-xl sm:text-2xl font-display font-bold text-white truncate">
                      {titleText}
                    </h3>
                    <p className="text-sm text-zinc-400 mt-0.5 truncate">{subText}</p>
                    <p className="text-[11px] font-mono text-zinc-500 mt-1 tabular-nums">
                      Paleta Material 3 · {expressivePalette.primary} · {expressivePalette.source}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={effectiveDuration || 100}
                      value={activeRadio ? 100 : Math.min(currentTime, effectiveDuration || 100)}
                      disabled={Boolean(activeRadio)}
                      onChange={(e) => requestSeek(Number(e.target.value))}
                      className="w-full h-1.5 bg-white/15 rounded-full cursor-pointer"
                      style={{ accentColor: expressivePalette.primary }}
                    />
                    <div className="flex justify-between text-[11px] font-mono text-zinc-400 tabular-nums">
                      <span>{activeRadio ? 'LIVE' : formatMusicTime(currentTime)}</span>
                      <span>{activeRadio ? '24/7' : formatMusicTime(effectiveDuration)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-center sm:justify-start gap-3">
                    <button
                      type="button"
                      onClick={playPrev}
                      disabled={Boolean(activeRadio)}
                      className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center text-white cursor-pointer disabled:opacity-30"
                    >
                      <SkipBack className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className="w-12 h-12 rounded-full text-[#09090D] bg-white hover:scale-105 transition-transform flex items-center justify-center cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={playNext}
                      disabled={Boolean(activeRadio)}
                      className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center text-white cursor-pointer disabled:opacity-30"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleJamSession()}
                      className={`h-10 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                        jamSession.active
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{jamSession.active ? `Listen Together (${jamPeerCount})` : 'Listen Together'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )}
    </>
  );
};

