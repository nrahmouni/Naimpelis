/**
 * @module src/hooks/useSmartTvSpatialNav
 * @description Smart TV D-Pad & Keyboard Spatial Navigation layer powered by
 * `@noriginmedia/norigin-spatial-navigation` (NoriginMedia/Norigin-Spatial-Navigation).
 * Designed for Samsung Tizen (.wgt), LG webOS (.ipk), Android TV, and desktop keyboard navigation.
 */
import { useEffect } from 'react';
import {
  FocusContext,
  init,
  navigateByDirection,
  pause,
  resume,
  setFocus,
  useFocusable,
} from '@noriginmedia/norigin-spatial-navigation';

export { FocusContext, navigateByDirection, setFocus, useFocusable };

let spatialNavInitialized = false;

export function detectSmartTvUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Tizen|Web0S|webOS|SMART-TV|SmartTV|BRAVIA|Android TV|VIDAA|Hisense|AppleTV|NetCast/i.test(ua);
}

/**
 * Initializes Norigin Spatial Navigation once at app root and safely pauses spatial focus
 * while typing inside inputs/textareas/Monaco editors so D-pad arrows never hijack text editing.
 */
export function useSmartTvSpatialNav(options: {
  enabled?: boolean;
  isTvMode?: boolean;
  debug?: boolean;
} = {}): void {
  const { enabled = true, isTvMode = false, debug = false } = options;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const shouldActivate = isTvMode || detectSmartTvUserAgent();

    if (!spatialNavInitialized) {
      init({
        debug,
        visualDebug: debug,
        distanceCalculationMethod: 'center',
        shouldFocusDOMNode: true,
        shouldUseNativeEvents: false,
      });
      spatialNavInitialized = true;
    }

    if (!shouldActivate) {
      // Keep spatial nav initialized on-demand when user presses arrow keys on desktop TV mode
      pause();
    } else {
      resume();
    }

    const onFocusIn = (evt: FocusEvent) => {
      const target = evt.target as HTMLElement | null;
      const tag = (target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        pause();
      }
    };

    const onFocusOut = () => {
      if (shouldActivate) {
        resume();
      }
    };

    const onTvRemoteKey = (evt: KeyboardEvent) => {
      // Support Samsung Tizen & LG webOS remote keyCodes alongside standard arrow keys
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
      if (evt.keyCode === 37 || evt.key === 'ArrowLeft') {
        if (shouldActivate) navigateByDirection('left', evt);
      } else if (evt.keyCode === 38 || evt.key === 'ArrowUp') {
        if (shouldActivate) navigateByDirection('up', evt);
      } else if (evt.keyCode === 39 || evt.key === 'ArrowRight') {
        if (shouldActivate) navigateByDirection('right', evt);
      } else if (evt.keyCode === 40 || evt.key === 'ArrowDown') {
        if (shouldActivate) navigateByDirection('down', evt);
      }
    };

    window.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('keydown', onTvRemoteKey);

    return () => {
      window.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('focusout', onFocusOut, true);
      window.removeEventListener('keydown', onTvRemoteKey);
    };
  }, [debug, enabled, isTvMode]);
}
