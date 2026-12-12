import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VideoState } from '../types';

export type MiniCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

interface UseMiniPlayerDragOptions {
  isDockedMini: boolean;
  isExtracting: boolean;
  isPlayerClosedLocally: boolean;
  videoMode: VideoState['mode'];
  isMobileKeyboardOpen: boolean;
}

const CORNER_CLASSES: Record<MiniCorner, string> = {
  'bottom-right': 'bottom-20 md:bottom-5 right-3 md:right-5',
  'bottom-left': 'bottom-20 md:bottom-5 left-3 md:left-5',
  'top-right': 'top-16 md:top-20 right-3 md:right-5',
  'top-left': 'top-16 md:top-20 left-3 md:left-5',
};

export function useMiniPlayerDrag({
  isDockedMini,
  isExtracting,
  isPlayerClosedLocally,
  videoMode,
  isMobileKeyboardOpen,
}: UseMiniPlayerDragOptions) {
  const [miniCorner, setMiniCorner] = useState<MiniCorner>('bottom-right');
  const [miniDragOffset, setMiniDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isAutoMiniByScroll, setIsAutoMiniByScroll] = useState<boolean>(false);

  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    if (videoMode === 'idle' || isPlayerClosedLocally || isExtracting) {
      setIsAutoMiniByScroll(false);
    }
  }, [isExtracting, isPlayerClosedLocally, videoMode]);

  useEffect(() => {
    if (!isDockedMini) {
      setMiniDragOffset({ x: 0, y: 0 });
      dragOriginRef.current = null;
    }
  }, [isDockedMini]);

  const handleCatalogOrWorkspaceScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (videoMode === 'idle' || isPlayerClosedLocally || isExtracting || isMobileKeyboardOpen) {
        return;
      }
      const scrollTop = e.currentTarget.scrollTop;
      setIsAutoMiniByScroll((prev) => {
        if (!prev && scrollTop > 220) return true;
        if (prev && scrollTop < 90) return false;
        return prev;
      });
    },
    [isExtracting, isMobileKeyboardOpen, isPlayerClosedLocally, videoMode]
  );

  const handleMiniPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDockedMini) return;
    if ((e.target as HTMLElement | null)?.closest('button, a, input')) return;
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, [isDockedMini]);

  const handleMiniPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    setMiniDragOffset({
      x: e.clientX - origin.startX,
      y: e.clientY - origin.startY,
    });
  }, []);

  const handleMiniPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    dragOriginRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined') {
      const isRight = e.clientX >= window.innerWidth / 2;
      const isBottom = e.clientY >= window.innerHeight / 2;
      const nextCorner: MiniCorner = isBottom
        ? isRight
          ? 'bottom-right'
          : 'bottom-left'
        : isRight
        ? 'top-right'
        : 'top-left';
      setMiniCorner(nextCorner);
    }
    setMiniDragOffset({ x: 0, y: 0 });
  }, []);

  const miniCornerPositionClasses = useMemo(() => CORNER_CLASSES[miniCorner], [miniCorner]);

  return {
    miniCorner,
    setMiniCorner,
    miniCornerPositionClasses,
    miniDragOffset,
    isAutoMiniByScroll,
    setIsAutoMiniByScroll,
    handleCatalogOrWorkspaceScroll,
    handleMiniPointerDown,
    handleMiniPointerMove,
    handleMiniPointerUp,
  };
}
