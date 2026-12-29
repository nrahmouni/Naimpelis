import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Swords,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import type { World2CodeDemo, World2CodeTouchKey } from '../../../shared/world2code';
import type { World2CodePlayerHandle, World2CodePlayerState } from './world2codeBridge';
import { postWorld2CodeKey } from './world2codeBridge';

interface World2CodeTouchControlsProps {
  demo: World2CodeDemo;
  lang: AppLanguage;
  /** DOM bridge (official world iframe, same-origin). */
  handle?: World2CodePlayerHandle | null;
  /** Sandboxed preview bridge (studio iframe via postMessage). */
  postTarget?: Window | null;
  state?: World2CodePlayerState | null;
  onFrameChange?: (frame: number) => void;
  onTakeOver?: () => void;
  onToggleFullscreen?: () => void;
  isFullscreen?: boolean;
  className?: string;
  compact?: boolean;
  /** Hide the replay transport bar for worlds without a timeline (duel). */
  showTransport?: boolean;
}

const JOYSTICK_DEADZONE = 0.34;

export const World2CodeTouchControls: React.FC<World2CodeTouchControlsProps> = ({
  demo,
  lang,
  handle,
  postTarget,
  state,
  onFrameChange,
  onTakeOver,
  onToggleFullscreen,
  isFullscreen = false,
  className = '',
  compact = false,
  showTransport = true,
}) => {
  const live = Boolean(state?.live) || demo.touchLayout === 'duel';
  const canDrive = Boolean(handle?.canTakeOver);
  const heldCodes = useRef<Set<string>>(new Set());
  const joystickActive = useRef(false);
  const joystickPointerId = useRef<number | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [seekDraft, setSeekDraft] = useState<number | null>(null);
  const seekDraftRef = useRef<number | null>(null);

  const press = useCallback(
    (code: string, hold: boolean) => {
      if (handle?.ready) {
        handle.keyDown(code, false);
        if (!hold) handle.keyUp(code);
        return;
      }
      if (postTarget) {
        postWorld2CodeKey(postTarget, code, true, false);
        if (!hold) postWorld2CodeKey(postTarget, code, false, false);
      }
    },
    [handle, postTarget]
  );

  const release = useCallback(
    (code: string) => {
      if (handle?.ready) {
        handle.keyUp(code);
        return;
      }
      if (postTarget) postWorld2CodeKey(postTarget, code, false, false);
    },
    [handle, postTarget]
  );

  const releaseAll = useCallback(() => {
    for (const code of heldCodes.current) release(code);
    heldCodes.current.clear();
    joystickActive.current = false;
    if (knobRef.current) knobRef.current.style.transform = 'translate3d(0,0,0)';
  }, [release]);

  useEffect(() => {
    return () => {
      releaseAll();
    };
  }, [releaseAll]);

  // Release everything when the page loses focus (matches the vendor behaviour).
  useEffect(() => {
    const onBlur = () => releaseAll();
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [releaseAll]);

  const joystickRects = () => {
    const pad = padRef.current;
    if (!pad) return null;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = Math.max(24, rect.width / 2);
    return { cx, cy, radius };
  };

  const applyJoystick = (clientX: number, clientY: number) => {
    const geo = joystickRects();
    if (!geo) return;
    const dx = (clientX - geo.cx) / geo.radius;
    const dy = (clientY - geo.cy) / geo.radius;
    const clampedX = Math.max(-1, Math.min(1, dx));
    const clampedY = Math.max(-1, Math.min(1, dy));
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${clampedX * 28}px, ${clampedY * 28}px, 0)`;
    }
    const want = new Set<string>();
    if (clampedX > JOYSTICK_DEADZONE) want.add('KeyD');
    if (clampedX < -JOYSTICK_DEADZONE) want.add('KeyA');
    if (clampedY > JOYSTICK_DEADZONE) want.add('KeyS');
    if (clampedY < -JOYSTICK_DEADZONE) want.add('KeyW');
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      if (want.has(code) && !heldCodes.current.has(code)) {
        press(code, true);
        heldCodes.current.add(code);
      } else if (!want.has(code) && heldCodes.current.has(code)) {
        release(code);
        heldCodes.current.delete(code);
      }
    }
  };

  const endJoystick = () => {
    if (!joystickActive.current) return;
    joystickActive.current = false;
    if (knobRef.current) knobRef.current.style.transform = 'translate3d(0,0,0)';
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      if (heldCodes.current.has(code)) {
        release(code);
        heldCodes.current.delete(code);
      }
    }
  };

  const actionKeys = useMemo(() => demo.touchKeys, [demo.touchKeys]);
  const isDuel = demo.touchLayout === 'duel';

  const releaseAction = (key: World2CodeTouchKey, target: HTMLElement) => {
    target.classList.remove('is-pressed');
    if (key.hold && heldCodes.current.has(key.code)) {
      release(key.code);
      heldCodes.current.delete(key.code);
    }
  };

  const renderAction = (key: World2CodeTouchKey) => (
    <button
      key={key.code}
      type="button"
      className="w2c-touch-btn"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        event.currentTarget.classList.add('is-pressed');
        triggerHaptic('light');
        press(key.code, key.hold);
        if (key.hold) heldCodes.current.add(key.code);
      }}
      onPointerUp={(event) => releaseAction(key, event.currentTarget)}
      onPointerCancel={(event) => releaseAction(key, event.currentTarget)}
      onLostPointerCapture={(event) => releaseAction(key, event.currentTarget)}
      // Keyboard/assistive activation (Enter/Space emit click, not pointer events).
      onClick={(event) => {
        if (event.detail === 0) {
          triggerHaptic('light');
          press(key.code, false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (!key.hold) return;
        event.preventDefault();
        if (heldCodes.current.has(key.code)) return;
        triggerHaptic('light');
        press(key.code, true);
        heldCodes.current.add(key.code);
      }}
      onKeyUp={(event) => {
        if ((event.key !== 'Enter' && event.key !== ' ') || !key.hold) return;
        if (heldCodes.current.has(key.code)) {
          release(key.code);
          heldCodes.current.delete(key.code);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      aria-label={pickLang(lang, { es: key.labelEs, ca: key.labelCa, en: key.labelEn })}
    >
      {pickLang(lang, { es: key.labelEs, ca: key.labelCa, en: key.labelEn })}
    </button>
  );

  const frameMax = Math.max(0, demo.frames - 1);
  const currentFrame = Math.max(0, Math.min(frameMax, Number(state?.frame ?? 0)));

  return (
    <div className={`w2c-touch ${compact ? 'is-compact' : ''} ${className}`} data-testid="world2code-touch-controls">
      {/* Transport bar */}
      {showTransport && (
      <div className="w2c-transport">
        <button
          type="button"
          className="w2c-touch-icon"
          onClick={() => {
            triggerHaptic('light');
            handle?.play();
          }}
          aria-label={pickLang(lang, { es: 'Reproducir', ca: 'Reproduir', en: 'Play' })}
        >
          <Play className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="w2c-touch-icon"
          onClick={() => {
            triggerHaptic('light');
            handle?.pause();
          }}
          aria-label={pickLang(lang, { es: 'Pausa', ca: 'Pausa', en: 'Pause' })}
        >
          <Pause className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="w2c-touch-icon"
          onClick={() => {
            triggerHaptic('light');
            handle?.reset();
          }}
          aria-label={pickLang(lang, { es: 'Reiniciar', ca: 'Reiniciar', en: 'Reset' })}
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </button>
        <input
          type="range"
          className="w2c-seek"
          min={0}
          max={frameMax}
          step={1}
          value={seekDraft ?? currentFrame}
          onPointerDown={() => {
            seekDraftRef.current = currentFrame;
            setSeekDraft(currentFrame);
          }}
          onPointerUp={() => {
            seekDraftRef.current = null;
            setSeekDraft(null);
          }}
          onPointerCancel={() => {
            seekDraftRef.current = null;
            setSeekDraft(null);
          }}
          onChange={(event) => {
            const next = Number(event.target.value);
            seekDraftRef.current = next;
            setSeekDraft(next);
            if (handle?.ready) handle.seekFrame(next);
            onFrameChange?.(next);
          }}
          aria-label={pickLang(lang, { es: 'Fotograma', ca: 'Fotograma', en: 'Frame' })}
        />
        <span className="w2c-frame-label">
          {seekDraft ?? currentFrame}
          <span className="opacity-50">/{frameMax}</span>
        </span>
        {onToggleFullscreen && (
          <button
            type="button"
            className="w2c-touch-icon"
            onClick={() => {
              triggerHaptic('light');
              onToggleFullscreen();
            }}
            aria-label={
              isFullscreen
                ? pickLang(lang, { es: 'Salir de pantalla completa', ca: 'Sortir de pantalla completa', en: 'Exit fullscreen' })
                : pickLang(lang, { es: 'Pantalla completa', ca: 'Pantalla completa', en: 'Fullscreen' })
            }
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      )}

      {/* Live / Take over */}
      {canDrive && !isDuel && (
        <div className="w2c-live-row">
          <button
            type="button"
            className={`w2c-takeover-btn ${live ? 'is-live' : ''}`}
            onClick={() => {
              triggerHaptic('medium');
              onTakeOver?.();
            }}
          >
            <Swords className="w-4 h-4" aria-hidden="true" />
            {live
              ? pickLang(lang, { es: 'Volver al replay', ca: 'Tornar al replay', en: 'Back to replay' })
              : pickLang(lang, { es: 'Take over · jugar en vivo', ca: 'Take over · jugar en directe', en: 'Take over · play live' })}
          </button>
          {state?.text && <span className="w2c-hud-text">{state.text}</span>}
        </div>
      )}
      {isDuel && (
        <div className="w2c-live-row">
          <span className="w2c-hud-text">
            {pickLang(lang, {
              es: 'Duelo en vivo activo · mueve con el joystick y usa los botones de acción',
              ca: 'Duel en directe actiu · mou-te amb el joystick i usa els botons d\'acció',
              en: 'Live duel active · move with the joystick and use the action buttons',
            })}
          </span>
        </div>
      )}

      <div className="w2c-pad-row">
        <div
              ref={padRef}
              className="w2c-joystick"
              role="group"
              aria-label={pickLang(lang, { es: 'Joystick de movimiento', ca: 'Joystick de moviment', en: 'Movement joystick' })}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture?.(event.pointerId);
                joystickPointerId.current = event.pointerId;
                joystickActive.current = true;
                applyJoystick(event.clientX, event.clientY);
              }}
              onPointerMove={(event) => {
                if (!joystickActive.current) return;
                if (joystickPointerId.current !== null && event.pointerId !== joystickPointerId.current) return;
                event.preventDefault();
                applyJoystick(event.clientX, event.clientY);
              }}
              onPointerUp={endJoystick}
              onPointerCancel={endJoystick}
              onLostPointerCapture={(event) => {
                if (joystickPointerId.current === event.pointerId) endJoystick();
              }}
              onContextMenu={(event) => event.preventDefault()}
            >
              <span className="w2c-joy-dir w2c-joy-up" aria-hidden="true">
                <ArrowUp className="w-4 h-4" />
              </span>
              <span className="w2c-joy-dir w2c-joy-down" aria-hidden="true">
                <ArrowDown className="w-4 h-4" />
              </span>
              <span className="w2c-joy-dir w2c-joy-left" aria-hidden="true">
                <ArrowLeft className="w-4 h-4" />
              </span>
              <span className="w2c-joy-dir w2c-joy-right" aria-hidden="true">
                <ArrowRight className="w-4 h-4" />
              </span>
              <div ref={knobRef} className="w2c-joy-knob" aria-hidden="true" />
            </div>
        <div className="w2c-action-pad">{actionKeys.map(renderAction)}</div>
      </div>
    </div>
  );
};
