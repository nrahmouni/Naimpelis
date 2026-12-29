import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, ExternalLink, Layers3, ScanLine, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useSuppressFloatingBubble } from '../../utils/useSuppressFloatingBubble';
import { world2CodePlayerUrl, type World2CodeDemo } from '../../../shared/world2code';
import {
  createWorld2CodePlayerHandle,
  injectWorld2CodePlayerChrome,
  isWorld2CodePlayerReady,
  readWorld2CodePlayerState,
  type World2CodePlayerHandle,
  type World2CodePlayerState,
} from './world2codeBridge';
import { World2CodeTouchControls } from './World2CodeTouchControls';

interface World2CodePlayerSheetProps {
  demo: World2CodeDemo;
  lang: AppLanguage;
  onClose: () => void;
  onInspect: () => void;
  /** True while the inspector sheet sits on top: pause polling/HUD work. */
  suspended?: boolean;
}

const POLL_INTERVAL_MS = 400;
const BOOT_POLL_MS = 50;
const BOOT_MAX_ATTEMPTS = 240; // ~12 s

function sameState(a: World2CodePlayerState | null, b: World2CodePlayerState | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.frame === b.frame && a.chapter === b.chapter && a.live === b.live && a.text === b.text && a.guide === b.guide;
}

export const World2CodePlayerSheet: React.FC<World2CodePlayerSheetProps> = ({
  demo,
  lang,
  onClose,
  onInspect,
  suspended = false,
}) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const reduceMotion = useReducedMotion();
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const bootTimerRef = useRef<number | null>(null);
  const actionTimersRef = useRef<number[]>([]);
  const bootTokenRef = useRef(0);
  const [chapter, setChapter] = useState<string | null>(demo.defaultChapter);
  const [ready, setReady] = useState(false);
  const [bootFailed, setBootFailed] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [state, setState] = useState<World2CodePlayerState | null>(null);
  const [handle, setHandle] = useState<World2CodePlayerHandle | null>(null);
  const isDuel = demo.touchLayout === 'duel';

  const clearTimers = useCallback(() => {
    if (bootTimerRef.current) {
      window.clearInterval(bootTimerRef.current);
      bootTimerRef.current = null;
    }
    for (const id of actionTimersRef.current) window.clearTimeout(id);
    actionTimersRef.current = [];
  }, []);

  const closeSheet = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    onClose();
  }, [onClose]);

  // Android back: the inspector BottomSheet (priority 25) must win over the player.
  useBackInterceptor(
    true,
    `world2code-player-${demo.id}`,
    () => {
      if (minimized) {
        setMinimized(false);
        return;
      }
      closeSheet();
    },
    { priority: 20, lockScroll: !minimized }
  );
  // Focus trap covers the whole backdrop so the minimized mini-player stays reachable.
  useFocusTrap(true, () => {
    if (minimized) setMinimized(false);
    else closeSheet();
  }, backdropRef, { restoreFocus: true });
  useSuppressFloatingBubble(true);

  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  // Reset when switching worlds.
  useEffect(() => {
    clearTimers();
    bootTokenRef.current += 1;
    setChapter(demo.defaultChapter);
    setReady(false);
    setBootFailed(false);
    setState(null);
    setHandle(null);
    setMinimized(false);
  }, [demo.id, demo.defaultChapter, clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  const updateState = useCallback((next: World2CodePlayerState | null) => {
    setState((prev) => (sameState(prev, next) ? prev : next));
  }, []);

  const beginBootPolling = useCallback(() => {
    if (bootTimerRef.current) {
      window.clearInterval(bootTimerRef.current);
      bootTimerRef.current = null;
    }
    const token = ++bootTokenRef.current;
    let attempts = 0;
    bootTimerRef.current = window.setInterval(() => {
      if (token !== bootTokenRef.current) {
        if (bootTimerRef.current) window.clearInterval(bootTimerRef.current);
        bootTimerRef.current = null;
        return;
      }
      attempts += 1;
      const iframe = iframeRef.current;
      injectWorld2CodePlayerChrome(iframe);
      if (isWorld2CodePlayerReady(iframe)) {
        if (bootTimerRef.current) window.clearInterval(bootTimerRef.current);
        bootTimerRef.current = null;
        setReady(true);
        setBootFailed(false);
        updateState(readWorld2CodePlayerState(iframe));
        return;
      }
      if (attempts >= BOOT_MAX_ATTEMPTS) {
        if (bootTimerRef.current) window.clearInterval(bootTimerRef.current);
        bootTimerRef.current = null;
        setReady(false);
        setBootFailed(true);
      }
    }, BOOT_POLL_MS);
  }, [updateState]);

  const onIframeLoad = useCallback(() => {
    const iframe = iframeRef.current;
    injectWorld2CodePlayerChrome(iframe);
    const nextHandle = createWorld2CodePlayerHandle(iframe);
    setHandle(nextHandle);
    updateState(nextHandle.getState());
    if (nextHandle.ready) {
      setReady(true);
      setBootFailed(false);
      updateState(readWorld2CodePlayerState(iframe));
      return;
    }
    setReady(false);
    setBootFailed(false);
    beginBootPolling();
  }, [beginBootPolling, updateState]);

  // Poll the HUD while open and visible; pause while minimized or under the inspector.
  useEffect(() => {
    if (!ready || minimized || suspended) return;
    const interval = window.setInterval(() => {
      if (document.hidden) return;
      const iframe = iframeRef.current;
      injectWorld2CodePlayerChrome(iframe);
      updateState(readWorld2CodePlayerState(iframe));
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [ready, minimized, suspended, updateState]);

  // Free any held keys when hiding the panel (minimized) or when the inspector opens.
  useEffect(() => {
    if (!minimized && !suspended) return;
    handle?.blurAll();
  }, [minimized, suspended, handle]);

  const retryBoot = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    setBootFailed(false);
    setReady(false);
    setHandle(null);
    setState(null);
    try {
      // Re-assign src to force a fresh boot of the vendored player.
      const url = world2CodePlayerUrl(demo.id, chapter);
      iframe.src = url;
    } catch {
      // ignore
    }
  }, [demo.id, chapter]);

  const toggleFullscreen = useCallback(async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen?.();
      }
    } catch {
      // Fullscreen may be denied in embedded contexts.
    }
  }, []);

  const minimize = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    triggerHaptic('light');
    setMinimized(true);
  }, []);

  const pendingTakeOverRef = useRef(false);
  const handleTakeOver = useCallback(() => {
    if (!handle || !handle.ready || pendingTakeOverRef.current) return;
    pendingTakeOverRef.current = true;
    triggerHaptic('medium');
    // Re-read live state directly from the player to avoid a stale closure.
    const wasLive = Boolean(readWorld2CodePlayerState(iframeRef.current)?.live ?? state?.live);
    for (const id of actionTimersRef.current) window.clearTimeout(id);
    actionTimersRef.current = [];
    if (wasLive) {
      handle.takeover();
    } else {
      handle.takeover();
      actionTimersRef.current.push(
        window.setTimeout(() => {
          handle.play();
        }, 350)
      );
    }
    actionTimersRef.current.push(
      window.setTimeout(() => {
        pendingTakeOverRef.current = false;
        updateState(readWorld2CodePlayerState(iframeRef.current));
      }, 480)
    );
  }, [handle, state?.live, updateState]);

  const handleInspect = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    iframeRef.current?.contentWindow?.focus?.();
    onInspect();
  }, [onInspect]);

  const selectChapter = (nextChapter: string) => {
    if (nextChapter === chapter) return;
    triggerHaptic('light');
    clearTimers();
    bootTokenRef.current += 1;
    setChapter(nextChapter);
    setReady(false);
    setBootFailed(false);
    setState(null);
    setHandle(null);
  };

  const guide = state?.guide?.trim() || pickLang(lang, {
    es: demo.controlsEs,
    ca: demo.controlsCa,
    en: demo.controlsEn,
  });

  const playerUrl = useMemo(() => world2CodePlayerUrl(demo.id, chapter), [demo.id, chapter]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="w2c-player-sheet"
        ref={backdropRef}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.18 }}
        className={`w2c-player-backdrop ${minimized ? 'is-minimized' : ''}`}
        role="dialog"
        aria-modal={minimized ? undefined : true}
        aria-label={pickLang(lang, { es: demo.nameEs, ca: demo.nameCa, en: demo.name })}
      >
        {minimized ? (
          <div className="w2c-mini-player" data-testid="world2code-mini-player">
            <button
              type="button"
              className="w2c-mini-surface"
              onClick={() => setMinimized(false)}
              aria-label={t('Expandir reproductor', 'Expandir el reproductor', 'Expand player')}
            >
              <img src={`/vendor/world2code/demos/${demo.id}/preview.jpg`} alt="" />
              <span>{pickLang(lang, { es: demo.nameEs, ca: demo.nameCa, en: demo.name })}</span>
            </button>
            <div className="w2c-mini-buttons">
              <button
                type="button"
                className="w2c-touch-icon"
                onClick={() => setMinimized(false)}
                aria-label={t('Expandir', 'Expandir', 'Expand')}
              >
                <ChevronDown className="w-5 h-5 rotate-180" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="w2c-touch-icon"
                onClick={closeSheet}
                aria-label={t('Cerrar', 'Tancar', 'Close')}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        <motion.div
          initial={{ y: reduceMotion ? 0 : 26, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }}
          className={`w2c-player-panel ${minimized ? 'is-minimized' : ''}`}
          tabIndex={-1}
        >
          <div ref={shellRef} className="w2c-player-shell">
            <header className="w2c-player-header">
              <div className="w2c-player-title">
                <span className="w2c-player-dot" aria-hidden="true" />
                <h2>{pickLang(lang, { es: demo.nameEs, ca: demo.nameCa, en: demo.name })}</h2>
              </div>
              <div className="w2c-player-actions">
                <button
                  type="button"
                  className="w2c-touch-icon w2c-mobile-only"
                  onClick={handleInspect}
                  aria-label={t('Prompts, código y vídeo', 'Prompts, codi i vídeo', 'Prompts, code and video')}
                  data-testid="world2code-inspect-toggle"
                >
                  <ScanLine className="w-5 h-5" aria-hidden="true" />
                </button>
                <a
                  className="w2c-touch-icon w2c-mobile-only"
                  href={playerUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={t('Abrir en pestaña', 'Obrir en pestanya', 'Open in tab')}
                >
                  <ExternalLink className="w-5 h-5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="w2c-touch-icon"
                  onClick={minimize}
                  aria-label={t('Minimizar', 'Minimitzar', 'Minimize')}
                >
                  <ChevronDown className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="w2c-touch-icon"
                  onClick={closeSheet}
                  aria-label={t('Cerrar', 'Tancar', 'Close')}
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className="w2c-player-stage-wrap">
              <div className="w2c-player-stage">
                <iframe
                  ref={iframeRef}
                  key={`${demo.id}:${chapter || 'single'}`}
                  className="w2c-player-frame"
                  title={pickLang(lang, { es: demo.nameEs, ca: demo.nameCa, en: demo.name })}
                  src={playerUrl}
                  allow="fullscreen; autoplay"
                  onLoad={onIframeLoad}
                  data-testid="world2code-player"
                />
                {!ready && !bootFailed && (
                  <div className="w2c-stage-loading" role="status">
                    <span className="w2c-spinner" aria-hidden="true" />
                    {t('Cargando mundo 3D…', 'Carregant món 3D…', 'Loading 3D world…')}
                  </div>
                )}
                {bootFailed && (
                  <div className="w2c-stage-loading is-error" role="alert">
                    <span>
                      {t(
                        'El mundo no terminó de cargar.',
                        'El món no ha acabat de carregar.',
                        'The world did not finish loading.'
                      )}
                    </span>
                    <button type="button" className="w2c-ghost-btn" onClick={retryBoot}>
                      {t('Reintentar', 'Reintentar', 'Retry')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {demo.chapters.length > 1 && (
              <div className="w2c-chapter-row" role="tablist" aria-label={t('Capítulos', 'Capítols', 'Chapters')}>
                <Layers3 className="w-4 h-4 shrink-0 opacity-60" aria-hidden="true" />
                <div className="w2c-chapter-scroll">
                  {demo.chapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      role="tab"
                      aria-selected={chapter === ch.id}
                      className={`w2c-chip ${chapter === ch.id ? 'is-active' : ''}`}
                      onClick={() => selectChapter(ch.id)}
                    >
                      {pickLang(lang, { es: ch.labelEs, ca: ch.labelCa, en: ch.labelEn })}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="w2c-guide-line">{guide}</p>

            <World2CodeTouchControls
              demo={demo}
              lang={lang}
              handle={handle}
              state={state}
              onTakeOver={handleTakeOver}
              onToggleFullscreen={() => void toggleFullscreen()}
              isFullscreen={isFullscreen}
              showTransport={!isDuel}
            />

            <div className="w2c-player-footer">
              <button
                type="button"
                className="w2c-ghost-btn"
                onClick={handleInspect}
                data-testid="world2code-inspect-open"
              >
                <ScanLine className="w-4 h-4" aria-hidden="true" />
                {t('Ver prompts, código y vídeo', 'Veure prompts, codi i vídeo', 'View prompts, code and video')}
              </button>
              <a
                className="w2c-ghost-btn"
                href={playerUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                {t('Abrir en pestaña', 'Obrir en pestanya', 'Open in tab')}
              </a>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
