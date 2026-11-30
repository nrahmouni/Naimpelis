import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionMode, WorldId } from '../store/useAppStore';
import {
  getActiveBackInterceptorCount,
  markBackPopHandled,
  subscribeBackInterceptorCount,
  tryConsumeBackInterceptor,
} from '../lib/backInterceptor';

interface GuardHistoryState {
  __riffanGuard?: 'root' | 'layer';
  naimInRoom?: boolean;
}

function getGuardType(state: unknown): 'root' | 'layer' | null {
  if (!state || typeof state !== 'object') return null;
  const g = (state as GuardHistoryState).__riffanGuard;
  return g === 'root' || g === 'layer' ? g : null;
}

export function useAppNavigationHistory(params: {
  enabled: boolean;
  sessionMode?: SessionMode;
  inRoom: boolean;
  hasEnteredApp?: boolean;
  activeWorld: WorldId;
  worldHistoryStackLength?: number;
  onReturnToEntry: () => void;
  onReturnToLogin?: () => void;
  hasActivePlayer: boolean;
  isPlayerMinimized: boolean;
  isFullscreen: boolean;
  onExitFullscreen: () => void;
  onMinimizePlayer: () => void;
  onExitRoomOrApp?: () => void;
}) {
  const {
    enabled,
    sessionMode = 'solo',
    inRoom,
    hasEnteredApp = false,
    activeWorld,
    worldHistoryStackLength = 0,
    onReturnToEntry,
    onReturnToLogin,
    hasActivePlayer,
    isPlayerMinimized,
    isFullscreen,
    onExitFullscreen,
    onMinimizePlayer,
    onExitRoomOrApp,
  } = params;

  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [overlayCount, setOverlayCount] = useState(() =>
    getActiveBackInterceptorCount()
  );

  const exitWindowTimerRef = useRef<number | null>(null);
  const readyToExitRef = useRef(false);
  const suppressNextPopRef = useRef(false);

  const latestRef = useRef({
    enabled,
    sessionMode,
    inRoom,
    hasEnteredApp,
    activeWorld,
    worldHistoryStackLength,
    onReturnToEntry,
    onReturnToLogin,
    hasActivePlayer,
    isPlayerMinimized,
    isFullscreen,
    onExitFullscreen,
    onMinimizePlayer,
    onExitRoomOrApp,
  });
  latestRef.current = {
    enabled,
    sessionMode,
    inRoom,
    hasEnteredApp,
    activeWorld,
    worldHistoryStackLength,
    onReturnToEntry,
    onReturnToLogin,
    hasActivePlayer,
    isPlayerMinimized,
    isFullscreen,
    onExitFullscreen,
    onMinimizePlayer,
    onExitRoomOrApp,
  };

  useEffect(() => {
    return subscribeBackInterceptorCount(() => {
      setOverlayCount(getActiveBackInterceptorCount());
    });
  }, []);

  const layerDepth =
    (overlayCount > 0 ? 1 : 0) +
    (isFullscreen ? 1 : 0) +
    (hasActivePlayer && !isPlayerMinimized ? 1 : 0) +
    (activeWorld !== 'entry' ? 1 : 0) +
    Math.min(3, Math.max(0, worldHistoryStackLength - 1)) +
    (sessionMode !== 'solo' && inRoom ? 1 : 0);
  const hasSubLayer = layerDepth > 0;
  const layerDepthRef = useRef(layerDepth);
  layerDepthRef.current = layerDepth;

  const getGuardDepth = (state: unknown): number => {
    if (!state || typeof state !== 'object') return -1;
    const g = (state as GuardHistoryState & { __depth?: number }).__riffanGuard;
    if (g === 'root') return 0;
    if (g === 'layer') return typeof (state as { __depth?: number }).__depth === 'number' ? (state as { __depth: number }).__depth : 1;
    return -1;
  };

  const syncHistoryDepth = useCallback((targetDepth: number) => {
    if (typeof window === 'undefined') return;
    let curDepth = getGuardDepth(window.history.state);
    if (curDepth < 0) {
      window.history.pushState(
        { ...(window.history.state || {}), __riffanGuard: 'root', __depth: 0 },
        '',
        window.location.href
      );
      curDepth = 0;
    }
    const clampedTarget = Math.min(6, Math.max(0, targetDepth));
    while (curDepth < clampedTarget) {
      curDepth += 1;
      window.history.pushState(
        { ...(window.history.state || {}), __riffanGuard: 'layer', __depth: curDepth },
        '',
        window.location.href
      );
    }
  }, []);

  // Sync guard depth synchronously when navigating forward or on user activation
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (readyToExitRef.current && layerDepth === 0) return;

    const syncNow = () => {
      if (!latestRef.current.enabled || readyToExitRef.current) return;
      syncHistoryDepth(layerDepthRef.current);
    };

    syncNow();
    window.addEventListener('pointerdown', syncNow, { passive: true });
    window.addEventListener('keydown', syncNow, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', syncNow);
      window.removeEventListener('keydown', syncNow);
    };
  }, [enabled, layerDepth, hasSubLayer, overlayCount, activeWorld, inRoom, syncHistoryDepth]);

  const armExitWindow = useCallback(() => {
    readyToExitRef.current = true;
    setExitToastVisible(true);
    if (exitWindowTimerRef.current) {
      window.clearTimeout(exitWindowTimerRef.current);
    }
    // Leave history entry un-rearmed for 2.2s so a 2nd Back press exits PWA/APK cleanly.
    // On timeout without 2nd Back, pointerdown/keydown or next interaction re-arms root cleanly.
    exitWindowTimerRef.current = window.setTimeout(() => {
      exitWindowTimerRef.current = null;
      readyToExitRef.current = false;
      setExitToastVisible(false);
    }, 2200);
  }, []);

  const disarmExitWindow = useCallback(() => {
    if (exitWindowTimerRef.current) {
      window.clearTimeout(exitWindowTimerRef.current);
      exitWindowTimerRef.current = null;
    }
    readyToExitRef.current = false;
    setExitToastVisible(false);
  }, []);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    const ensureRootGuard = () => {
      if (!getGuardType(window.history.state)) {
        window.history.replaceState(
          { ...(window.history.state || {}), __riffanGuard: 'root', __depth: 0 },
          '',
          window.location.href
        );
      }
    };

    const handlePopState = () => {
      if (suppressNextPopRef.current) {
        suppressNextPopRef.current = false;
        return;
      }

      const cur = latestRef.current;

      // Step 1: Close top-most modal / sheet / settings / HUD / filters / search / active game
      if (tryConsumeBackInterceptor()) {
        markBackPopHandled();
        disarmExitWindow();
        ensureRootGuard();
        return;
      }

      // Step 2: Exit browser fullscreen if active
      if (cur.isFullscreen || document.fullscreenElement) {
        markBackPopHandled();
        disarmExitWindow();
        cur.onExitFullscreen();
        ensureRootGuard();
        return;
      }

      // Step 3: Collapse full active player into persistent floating mini-dock and restore origin
      if (cur.hasActivePlayer && !cur.isPlayerMinimized) {
        markBackPopHandled();
        disarmExitWindow();
        cur.onMinimizePlayer();
        ensureRootGuard();
        return;
      }

      // Step 4: Step back through sub-worlds toward Entry Home
      if (cur.activeWorld !== 'entry') {
        markBackPopHandled();
        disarmExitWindow();
        cur.onReturnToEntry();
        ensureRootGuard();
        return;
      }

      // Step 5: From Entry Home inside a party room, return cleanly to Entry/Room chooser; solo stays at root
      if (cur.sessionMode !== 'solo' && cur.inRoom) {
        markBackPopHandled();
        disarmExitWindow();
        cur.onReturnToLogin?.();
        ensureRootGuard();
        return;
      }

      // Step 6: Root level (Login / LobbyScreen) — require double-back within 2.2s before exiting
      if (!readyToExitRef.current) {
        markBackPopHandled();
        armExitWindow();
        return;
      }

      disarmExitWindow();
      cur.onExitRoomOrApp?.();
    };

    // Capture phase ensures Riffan Back Stack runs BEFORE useDeepLinkRouter bubble popstate listener
    window.addEventListener('popstate', handlePopState, true);
    return () => {
      window.removeEventListener('popstate', handlePopState, true);
    };
  }, [armExitWindow, disarmExitWindow, enabled]);

  useEffect(() => {
    return () => {
      if (exitWindowTimerRef.current) {
        window.clearTimeout(exitWindowTimerRef.current);
      }
    };
  }, []);

  const triggerBackStep = useCallback((): boolean => {
    if (typeof window === 'undefined') return false;
    if (tryConsumeBackInterceptor()) {
      disarmExitWindow();
      return true;
    }
    const cur = latestRef.current;
    if (cur.isFullscreen || document.fullscreenElement) {
      disarmExitWindow();
      cur.onExitFullscreen();
      return true;
    }
    if (cur.hasActivePlayer && !cur.isPlayerMinimized) {
      disarmExitWindow();
      cur.onMinimizePlayer();
      return true;
    }
    if (cur.activeWorld !== 'entry') {
      disarmExitWindow();
      cur.onReturnToEntry();
      return true;
    }
    if (cur.sessionMode !== 'solo' && cur.inRoom) {
      disarmExitWindow();
      cur.onReturnToLogin?.();
      return true;
    }
    if (!readyToExitRef.current) {
      armExitWindow();
      return true;
    }
    disarmExitWindow();
    cur.onExitRoomOrApp?.();
    return false;
  }, [armExitWindow, disarmExitWindow]);

  return {
    exitToastVisible,
    triggerBackStep,
  };
}
