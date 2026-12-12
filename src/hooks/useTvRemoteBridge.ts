import { useEffect } from 'react';
import type { CatalogSection } from '../components/MediaCatalogHub';
import type { VideoState } from '../types';
import type { MobileNavTab } from '../utils/appSessionHelpers';

interface UseTvRemoteBridgeOptions {
  isAdsPageOpen: boolean;
  setIsAdsPageOpen: React.Dispatch<React.SetStateAction<boolean>>;
  smartTvModalOpen: boolean;
  setSmartTvModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  friendsModalOpen: boolean;
  setFriendsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  profileHubOpen: boolean;
  setProfileHubOpen: React.Dispatch<React.SetStateAction<boolean>>;
  floatingChatOpen: boolean;
  setFloatingChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  videoState: VideoState;
  isExtracting: boolean;
  isPlayerClosedLocally: boolean;
  setIsPlayerClosedLocally: React.Dispatch<React.SetStateAction<boolean>>;
  setIsExtracting: React.Dispatch<React.SetStateAction<boolean>>;
  inRoom: boolean;
  catalogSection: CatalogSection;
  setCatalogSection: (section: CatalogSection) => void;
  setMobileTab: React.Dispatch<React.SetStateAction<MobileNavTab>>;
  handleSelectTrack: (trackIdx: number, seekSec?: number) => Promise<void> | void;
}

export function useTvRemoteBridge({
  isAdsPageOpen,
  setIsAdsPageOpen,
  smartTvModalOpen,
  setSmartTvModalOpen,
  friendsModalOpen,
  setFriendsModalOpen,
  profileHubOpen,
  setProfileHubOpen,
  floatingChatOpen,
  setFloatingChatOpen,
  sidebarOpen,
  setSidebarOpen,
  videoState,
  isExtracting,
  isPlayerClosedLocally,
  setIsPlayerClosedLocally,
  setIsExtracting,
  inRoom,
  catalogSection,
  setCatalogSection,
  setMobileTab,
  handleSelectTrack,
}: UseTvRemoteBridgeOptions): void {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      const key = ev.key;
      const code = ev.keyCode;

      // Smart TV Back key (Tizen 10009, WebOS 461, Android TV BrowserBack / GoBack)
      const isTvBack =
        code === 10009 ||
        code === 461 ||
        key === 'BrowserBack' ||
        key === 'GoBack' ||
        key === 'XF86Back';

      if (isTvBack) {
        if (isAdsPageOpen) {
          ev.preventDefault();
          setIsAdsPageOpen(false);
          return;
        }
        if (smartTvModalOpen) {
          ev.preventDefault();
          setSmartTvModalOpen(false);
          return;
        }
        if (friendsModalOpen) {
          ev.preventDefault();
          setFriendsModalOpen(false);
          return;
        }
        if (profileHubOpen) {
          ev.preventDefault();
          setProfileHubOpen(false);
          return;
        }
        if (floatingChatOpen) {
          ev.preventDefault();
          setFloatingChatOpen(false);
          return;
        }
        if (sidebarOpen) {
          ev.preventDefault();
          setSidebarOpen(false);
          return;
        }
        if (isExtracting) {
          ev.preventDefault();
          setIsExtracting(false);
          return;
        }
        if (videoState.mode !== 'idle' && !isPlayerClosedLocally) {
          ev.preventDefault();
          setIsPlayerClosedLocally(true);
          return;
        }
        if (inRoom && catalogSection !== 'home') {
          ev.preventDefault();
          setCatalogSection('home');
          setMobileTab('home');
          return;
        }
      }

      // Channel Up / Down switches tracks when live tracks are present
      if (
        (key === 'ChannelUp' || key === 'ChannelDown' || code === 427 || code === 428) &&
        videoState.mode !== 'idle' &&
        Array.isArray(videoState.tracks) &&
        videoState.tracks.length > 1
      ) {
        ev.preventDefault();
        const delta = key === 'ChannelDown' || code === 428 ? -1 : 1;
        const len = videoState.tracks.length;
        const nextIdx = (videoState.activeTrackIndex + delta + len) % len;
        void handleSelectTrack(nextIdx, videoState.isLive ? 0 : videoState.currentTime);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    catalogSection,
    floatingChatOpen,
    friendsModalOpen,
    handleSelectTrack,
    inRoom,
    isAdsPageOpen,
    isExtracting,
    isPlayerClosedLocally,
    profileHubOpen,
    setCatalogSection,
    setFloatingChatOpen,
    setFriendsModalOpen,
    setIsAdsPageOpen,
    setIsExtracting,
    setIsPlayerClosedLocally,
    setMobileTab,
    setProfileHubOpen,
    setSidebarOpen,
    setSmartTvModalOpen,
    sidebarOpen,
    smartTvModalOpen,
    videoState,
  ]);
}
