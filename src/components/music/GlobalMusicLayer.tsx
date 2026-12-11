import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Disc3,
  ListMusic,
  Loader2,
  Plus,
  Radio,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useMusicStore } from '../../store/useMusicStore';
import { useAppStore } from '../../store/useAppStore';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { triggerHaptic } from '../../utils/haptics';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { MusicAudioEngine } from './MusicAudioEngine';
import { SpotifyPlayerBar } from './SpotifyPlayerBar';
import { MUSIC_I18N } from './musicI18n';
import { CoverArt } from './CoverArt';

const FullScreenNowPlayingModal = lazyWithRetry(() =>
  import('./FullScreenNowPlayingModal').then((m) => ({
    default: m.FullScreenNowPlayingModal,
  }))
);
const EqAndTimerModal = lazyWithRetry(() =>
  import('./SpatialAudioPresetModal').then((m) => ({
    default: m.SpatialAudioPresetModal,
  }))
);
const MusicDownloadDrawer = lazyWithRetry(() =>
  import('./MusicDownloadDrawer').then((m) => ({
    default: m.MusicDownloadDrawer,
  }))
);
const DriveModeOverlay = lazyWithRetry(() =>
  import('./DriveModeOverlay').then((m) => ({
    default: m.DriveModeOverlay,
  }))
);

interface GlobalMusicLayerProps {
  isFullscreenVideoActive: boolean;
  dockedAboveMobileNav?: boolean;
  onOpenMusicWorld: () => void;
}

export const GlobalMusicLayer: React.FC<GlobalMusicLayerProps> = ({
  isFullscreenVideoActive,
  dockedAboveMobileNav = false,
  onOpenMusicWorld,
}) => {
  const activeWorld = useAppStore((s) => s.activeWorld);
  const {
    currentTrack,
    activeRadio,
    queue,
    queueIndex,
    userPlaylists,
    showQueueDrawer,
    setShowQueueDrawer,
    playlistPickerTrack,
    setPlaylistPickerTrack,
    showCreatePlaylistModal,
    setShowCreatePlaylistModal,
    showNowPlayingModal,
    showEqModal,
    showDownloadDrawer,
    driveModeOpen,
    autoplaySimilar,
    setAutoplaySimilar,
    autoDjEnabled,
    toggleAutoDj,
    jamSession,
    toggleJamSession,
    seedGenre,
    isFetchingRelated,
    musicToast,
    showMusicToast,
    musicLang,
    playTrack,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    saveQueueAsPlaylist,
    createUserPlaylist,
    addTrackToUserPlaylist,
    pushMusicDetail,
  } = useMusicStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      activeRadio: s.activeRadio,
      queue: s.queue,
      queueIndex: s.queueIndex,
      userPlaylists: s.userPlaylists,
      showQueueDrawer: s.showQueueDrawer,
      setShowQueueDrawer: s.setShowQueueDrawer,
      playlistPickerTrack: s.playlistPickerTrack,
      setPlaylistPickerTrack: s.setPlaylistPickerTrack,
      showCreatePlaylistModal: s.showCreatePlaylistModal,
      setShowCreatePlaylistModal: s.setShowCreatePlaylistModal,
      showNowPlayingModal: s.showNowPlayingModal,
      showEqModal: s.showEqModal,
      showDownloadDrawer: s.showDownloadDrawer,
      driveModeOpen: s.driveModeOpen,
      autoplaySimilar: s.autoplaySimilar,
      setAutoplaySimilar: s.setAutoplaySimilar,
      autoDjEnabled: s.autoDjEnabled,
      toggleAutoDj: s.toggleAutoDj,
      jamSession: s.jamSession,
      toggleJamSession: s.toggleJamSession,
      seedGenre: s.seedGenre,
      isFetchingRelated: s.isFetchingRelated,
      musicToast: s.musicToast,
      showMusicToast: s.showMusicToast,
      musicLang: s.musicLang,
      playTrack: s.playTrack,
      removeFromQueue: s.removeFromQueue,
      moveQueueItem: s.moveQueueItem,
      clearQueue: s.clearQueue,
      saveQueueAsPlaylist: s.saveQueueAsPlaylist,
      createUserPlaylist: s.createUserPlaylist,
      addTrackToUserPlaylist: s.addTrackToUserPlaylist,
      pushMusicDetail: s.pushMusicDetail,
    }))
  );

  const [newPlaylistName, setNewPlaylistName] = useState('');
  const m = MUSIC_I18N[musicLang];

  // Global keyboard shortcuts when Music stage or Music overlays are active
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      const st = useMusicStore.getState();
      const appActiveWorld = useAppStore.getState().activeWorld;
      const isMusicContext =
        appActiveWorld === 'music' || st.showNowPlayingModal || st.driveModeOpen;
      if (!isMusicContext || (!st.currentTrack && !st.activeRadio)) return;

      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        st.togglePlayPause();
      } else if (e.key === 'ArrowLeft' && !st.activeRadio) {
        e.preventDefault();
        st.requestSeek(Math.max(0, st.currentTime - 5));
      } else if (e.key === 'ArrowRight' && !st.activeRadio) {
        e.preventDefault();
        const dur = st.duration || st.currentTrack?.durationSec || st.currentTime + 5;
        st.requestSeek(Math.min(dur, st.currentTime + 5));
      } else if (key === 'n' && !st.activeRadio) {
        e.preventDefault();
        st.playNext();
      } else if (key === 'p' && !st.activeRadio) {
        e.preventDefault();
        st.playPrev();
      } else if (key === 'm') {
        e.preventDefault();
        st.toggleMute();
      } else if (key === 'l' && st.currentTrack) {
        e.preventDefault();
        st.toggleLikeTrack(st.currentTrack);
      } else if (key === 'f' && (st.currentTrack || st.activeRadio)) {
        e.preventDefault();
        st.setShowNowPlayingModal(!st.showNowPlayingModal);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useBackInterceptor(showQueueDrawer, 'music-global-queue-drawer', () => setShowQueueDrawer(false), {
    priority: 18,
  });
  useBackInterceptor(
    Boolean(playlistPickerTrack),
    'music-global-pl-picker',
    () => setPlaylistPickerTrack(null),
    { priority: 22 }
  );
  useBackInterceptor(
    showCreatePlaylistModal,
    'music-global-create-pl',
    () => setShowCreatePlaylistModal(false),
    { priority: 23 }
  );

  const hasMediaBar = Boolean(currentTrack || activeRadio);
  const showMiniBar = hasMediaBar && !isFullscreenVideoActive;

  return (
    <>
      {/* Persistent Headless Audio + 8D WebAudio DSP Engine (never unmounts when switching worlds) */}
      <MusicAudioEngine />

      {showMiniBar && (
        <SpotifyPlayerBar
          dockedAboveMusicNav={activeWorld === 'music'}
          dockedAboveMobileNav={dockedAboveMobileNav}
          onOpenMusicWorld={activeWorld !== 'music' ? onOpenMusicWorld : undefined}
        />
      )}

      <React.Suspense fallback={null}>
        {showNowPlayingModal && (
          <FullScreenNowPlayingModal
            onOpenPlaylistPicker={() => {
              const t = useMusicStore.getState().currentTrack;
              if (t) setPlaylistPickerTrack(t);
            }}
          />
        )}
        {showEqModal && <EqAndTimerModal />}
        {showDownloadDrawer && <MusicDownloadDrawer />}
        {driveModeOpen && <DriveModeOverlay />}
      </React.Suspense>

      {/* Global Queue Drawer */}
      {showQueueDrawer && (
        <aside className="fixed right-0 top-0 bottom-0 z-[85] w-full max-w-sm bg-[#0C0C0F]/98 border-l border-white/[0.1] p-5 flex flex-col gap-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ListMusic className="w-5 h-5 text-[#60A5FA] shrink-0" />
              <h3 className="font-display text-base font-bold text-white truncate">
                {m.queueTitle}
              </h3>
              {queue.length > 0 && (
                <span className="text-xs text-zinc-400 tabular-nums shrink-0">
                  · {queue.length}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {queue.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      const newId = saveQueueAsPlaylist();
                      showMusicToast(m.playlistCreated);
                      if (activeWorld === 'music') {
                        pushMusicDetail({ kind: 'user_playlist', playlistId: newId });
                        setShowQueueDrawer(false);
                      }
                    }}
                    title="Guardar cola como playlist"
                    aria-label="Guardar cola como playlist"
                    className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-[#60A5FA] flex items-center justify-center cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                  </button>
                  {queue.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        clearQueue();
                        showMusicToast(m.queueEmpty);
                      }}
                      title="Vaciar cola"
                      aria-label="Vaciar cola"
                      className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setShowQueueDrawer(false)}
                aria-label={m.back}
                className="w-10 h-10 rounded-full hover:bg-white/10 text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Radio
                    className={`w-3.5 h-3.5 ${autoplaySimilar ? 'text-[#60A5FA]' : 'text-zinc-500'}`}
                  />
                  <span className="truncate">{m.autoplayLabel}</span>
                </p>
                <p className="text-[11px] text-zinc-400 truncate">{m.autoplaySub}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoplaySimilar}
                onClick={() => {
                  triggerHaptic('light');
                  setAutoplaySimilar(!autoplaySimilar);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  autoplaySimilar ? 'bg-[#3B82F6]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    autoplaySimilar ? 'translate-x-[22px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
            {(seedGenre || isFetchingRelated) && autoplaySimilar && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#93C5FD]">
                {isFetchingRelated ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>{m.autoplayLoadingNext}</span>
                  </>
                ) : (
                  <span>
                    {m.autoplayBadge} · {seedGenre}
                  </span>
                )}
              </div>
            )}

            {/* #85 Auto-DJ Crossfade Beatmatch */}
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Disc3 className={`w-3.5 h-3.5 ${autoDjEnabled ? 'text-[#60A5FA]' : 'text-zinc-500'}`} />
                  <span className="truncate">{m.autoDjLabel}</span>
                </p>
                <p className="text-[11px] text-zinc-400 truncate">{m.autoDjSub}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoDjEnabled}
                onClick={() => {
                  triggerHaptic('light');
                  toggleAutoDj();
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  autoDjEnabled ? 'bg-[#3B82F6]' : 'bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    autoDjEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            {/* #84 Riffan Jam Session */}
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Users className={`w-3.5 h-3.5 ${jamSession.active ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  <span className="truncate">
                    {m.jamLabel}
                    {jamSession.active && jamSession.roomCode ? ` · ${jamSession.roomCode}` : ''}
                  </span>
                </p>
                <p className="text-[11px] text-zinc-400 truncate">{m.jamSub}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={jamSession.active}
                onClick={() => {
                  triggerHaptic('medium');
                  toggleJamSession();
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  jamSession.active ? 'bg-emerald-500' : 'bg-white/15'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    jamSession.active ? 'translate-x-[22px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 no-scrollbar">
            {queue.length === 0 ? (
              <p className="text-xs text-zinc-500 py-8 text-center">{m.queueEmpty}</p>
            ) : (
              queue.map((t, idx) => {
                const active = idx === queueIndex;
                return (
                  <div
                    key={`${t.id}-q-${idx}`}
                    className={`flex items-center gap-2.5 p-2 rounded-xl ${
                      active ? 'bg-[#3B82F6]/16 border border-[#3B82F6]/40' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(t, queue, { preserveSeed: true })}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <CoverArt
                        src={t.album.cover}
                        alt={t.title}
                        fallbackLabel={t.artist.name}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            active ? 'text-[#60A5FA]' : 'text-white'
                          }`}
                        >
                          {t.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{t.artist.name}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => moveQueueItem(idx, idx - 1)}
                          aria-label="Subir en cola"
                          className="w-8 h-8 rounded-full text-zinc-500 hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {idx < queue.length - 1 && (
                        <button
                          type="button"
                          onClick={() => moveQueueItem(idx, idx + 1)}
                          aria-label="Bajar en cola"
                          className="w-8 h-8 rounded-full text-zinc-500 hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!active && (
                        <button
                          type="button"
                          onClick={() => removeFromQueue(idx)}
                          aria-label={m.removeFromPlaylist}
                          className="w-8 h-8 rounded-full text-zinc-500 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Global Create Playlist Modal */}
      {showCreatePlaylistModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowCreatePlaylistModal(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!newPlaylistName.trim()) return;
              const id = createUserPlaylist(newPlaylistName, playlistPickerTrack || undefined);
              setNewPlaylistName('');
              setShowCreatePlaylistModal(false);
              setPlaylistPickerTrack(null);
              if (activeWorld === 'music') {
                pushMusicDetail({ kind: 'user_playlist', playlistId: id });
              }
              showMusicToast(m.playlistCreated);
            }}
            className="w-full max-w-sm rounded-xl bg-[#0C0C0F] border border-[#3B82F6]/25 p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">{m.createPlaylistTitle}</h3>
            <input
              type="text"
              autoFocus
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder={m.createPlaylistPlaceholder}
              className="w-full h-11 px-4 rounded-xl bg-white/[0.06] border border-white/15 focus:border-[#3B82F6] text-sm text-white outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreatePlaylistModal(false)}
                className="min-h-10 px-4 rounded-full text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                {m.cancel}
              </button>
              <button
                type="submit"
                className="min-h-10 px-5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#3B82F6] text-white text-xs font-bold cursor-pointer"
              >
                {m.create}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Global Add-to-Playlist Picker Modal */}
      {playlistPickerTrack && !showCreatePlaylistModal && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPlaylistPickerTrack(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-xl sm:rounded-xl bg-[#0C0C0F] border border-[#3B82F6]/25 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white truncate pr-3">
                {m.addTrackPrefix} “{playlistPickerTrack.title}”
              </h3>
              <button
                type="button"
                onClick={() => setPlaylistPickerTrack(null)}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCreatePlaylistModal(true)}
              className="w-full min-h-11 px-4 rounded-lg bg-[#3B82F6]/15 border border-[#3B82F6]/40 text-sm font-bold text-[#93C5FD] flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {m.createNewPlaylistBtn}
            </button>

            <div className="space-y-1.5 max-h-60 overflow-y-auto no-scrollbar">
              {userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    addTrackToUserPlaylist(pl.id, playlistPickerTrack);
                    showMusicToast(`${m.addedToPlaylist} ${pl.name}`);
                    setPlaylistPickerTrack(null);
                  }}
                  className="w-full min-h-11 p-2.5 rounded-xl hover:bg-white/[0.06] flex items-center justify-between text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-white truncate">{pl.name}</span>
                  <span className="text-xs text-zinc-400 tabular-nums">{pl.tracks.length}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Global Music Toast */}
      {musicToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-gradient-to-r from-[#2563EB] to-[#3B82F6] text-white text-xs font-bold shadow-[0_8px_24px_rgba(59,130,246,0.42)] pointer-events-none ${
            activeWorld === 'music' ? 'bottom-36 lg:bottom-24' : 'bottom-32 md:bottom-24'
          }`}
        >
          {musicToast}
        </div>
      )}
    </>
  );
};
