import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Download,
  FlipHorizontal2,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { AppLanguage } from '../../../types';
import { useBackInterceptor } from '../../../lib/backInterceptor';
import {
  isGoogleTvEnvironment,
  isTizenTvRuntime,
  syncTizenScreenSaver,
} from '../../../utils/tvSpatialNav';
import { resolvePublicLinkOrigin } from '../../../utils/shortLink';
import { motionAudio } from './motionAudio';
import { DRAW_PALETTE_COLORS, MotionArenaGameEngine } from './motionGameEngines';
import {
  MOTION_GAMES_CATALOG,
  MOTION_RTC_CONFIG,
  type BladeThemeId,
  type MotionGameId,
  type MotionHudSnapshot,
  type MotionTrackingFrame,
  type TrackedHand,
} from './motionTypes';
import { MotionVisionEngine } from './motionVisionEngine';

interface MotionTvArenaStageProps {
  lang: AppLanguage;
  userName?: string;
  tvMode?: boolean;
  onClose?: () => void;
}

const BEST_SCORE_PREFIX = 'riffan_motion_best_v1_';

function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function loadBestScore(gameId: MotionGameId): number {
  try {
    const raw = localStorage.getItem(`${BEST_SCORE_PREFIX}${gameId}`);
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(gameId: MotionGameId, score: number): number {
  const prev = loadBestScore(gameId);
  const next = Math.max(prev, Math.round(score));
  try {
    localStorage.setItem(`${BEST_SCORE_PREFIX}${gameId}`, String(next));
  } catch {}
  return next;
}

export const MotionTvArenaStage: React.FC<MotionTvArenaStageProps> = ({
  userName = 'Salón TV',
  tvMode = false,
  onClose,
}) => {
  const isTizen = isTizenTvRuntime();
  const isTvUi = Boolean(tvMode || isTizen || isGoogleTvEnvironment());
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const primaryStartBtnRef = useRef<HTMLButtonElement | null>(null);

  const visionRef = useRef<MotionVisionEngine | null>(null);
  const gameEngineRef = useRef<MotionArenaGameEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [pairCode] = useState<string>(() => generateFourDigitCode());
  const [sourceMode, setSourceMode] = useState<'none' | 'phone_webrtc' | 'phone_relay' | 'local_cam' | 'pointer'>(
    'none'
  );
  const [relayFrameUrl, setRelayFrameUrl] = useState<string | null>(null);
  const [phoneCamName, setPhoneCamName] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mirror, setMirror] = useState<boolean>(true);
  const mirrorRef = useRef(true);
  mirrorRef.current = mirror;

  const [muted, setMuted] = useState<boolean>(false);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [bladeTheme, setBladeTheme] = useState<BladeThemeId>('cyan');
  const [visionStatus, setVisionStatus] = useState<MotionTrackingFrame['engineMode']>(
    'optical_fallback'
  );
  const [fpsDisplay, setFpsDisplay] = useState<number>(60);
  const [handsCount, setHandsCount] = useState<number>(0);
  const [facesCount, setFacesCount] = useState<number>(0);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore('fruit'));
  const [snapshotToast, setSnapshotToast] = useState<string | null>(null);

  const [hud, setHud] = useState<MotionHudSnapshot>({
    score: 0,
    combo: 0,
    maxCombo: 0,
    lives: 3,
    maxLives: 3,
    timeLeftSec: 60,
    phase: 'lobby',
    gameId: 'fruit',
    activeColor: DRAW_PALETTE_COLORS[0],
    brushSize: 10,
    pictionaryPrompt: 'Un cohete espacial',
    bannerText: null,
    peakPhotoDataUrl: null,
    stats: { hits: 0, misses: 0, caloriesEst: 0 },
  });

  // Pointer fallback state (allows immediate mouse/touch play even without camera)
  const pointerRef = useRef<{
    active: boolean;
    down: boolean;
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    lastMoveAt: number;
  }>({
    active: false,
    down: false,
    x: 0.5,
    y: 0.5,
    prevX: 0.5,
    prevY: 0.5,
    lastMoveAt: 0,
  });

  const phoneJoinUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : resolvePublicLinkOrigin();
    return `${origin}/motioncam?code=${pairCode}`;
  }, [pairCode]);

  const activeGameMeta = useMemo(
    () => MOTION_GAMES_CATALOG.find((g) => g.id === hud.gameId) || MOTION_GAMES_CATALOG[0],
    [hud.gameId]
  );

  // Composite live video + AR canvas into a downloadable PNG Foto Finish
  const captureCompositePhoto = useCallback((): string | null => {
    const video = videoRef.current;
    const overlay = canvasRef.current;
    if (!overlay) return null;
    const out = document.createElement('canvas');
    const w = overlay.width || 1280;
    const h = overlay.height || 720;
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#07090F';
    ctx.fillRect(0, 0, w, h);

    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      ctx.save();
      if (mirrorRef.current) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      // Cover-fit video
      const vRatio = video.videoWidth / video.videoHeight;
      const cRatio = w / h;
      let dw = w;
      let dh = h;
      let dx = 0;
      let dy = 0;
      if (vRatio > cRatio) {
        dw = h * vRatio;
        dx = (w - dw) / 2;
      } else {
        dh = w / vRatio;
        dy = (h - dh) / 2;
      }
      ctx.drawImage(video, dx, dy, dw, dh);
      ctx.restore();
    }

    ctx.drawImage(overlay, 0, 0, w, h);
    try {
      return out.toDataURL('image/jpeg', 0.86);
    } catch {
      return null;
    }
  }, []);

  const downloadPhoto = useCallback(
    (dataUrl?: string | null) => {
      const url = dataUrl || captureCompositePhoto();
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = `RiffanMotion_${hud.gameId}_${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSnapshotToast('Foto AR guardada');
      window.setTimeout(() => setSnapshotToast(null), 2200);
    },
    [captureCompositePhoto, hud.gameId]
  );

  // Initialize Game Engine & MediaPipe Vision Engine once
  useEffect(() => {
    const engine = new MotionArenaGameEngine(captureCompositePhoto);
    gameEngineRef.current = engine;

    const vision = new MotionVisionEngine();
    visionRef.current = vision;
    void vision.initialize({ enableFace: true }).then(() => {
      setVisionStatus(vision.getEngineMode());
    });

    return () => {
      vision.dispose();
      visionRef.current = null;
      gameEngineRef.current = null;
    };
  }, [captureCompositePhoto]);

  // Stop local camera helper
  const stopLocalCamera = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  }, []);

  // Activate Local Device Camera (1-click instant play)
  const startLocalCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Tu navegador no expone cámara. Puedes jugar usando ratón o tacto.');
      setSourceMode('pointer');
      return;
    }
    try {
      stopLocalCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 60, min: 30 },
        },
      });
      localStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setSourceMode('local_cam');
      setPhoneCamName(null);
      setShowQrModal(false);
    } catch {
      setCameraError('Permiso de cámara bloqueado. Usa el QR del móvil o el modo táctil.');
    }
  }, [stopLocalCamera]);

  // WebSocket + WebRTC Receiver for Phone HD Camera Pairing
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const closePc = () => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {}
        pcRef.current = null;
      }
    };

    const connectWs = () => {
      if (closed) return;
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      const send = (type: string, payload: Record<string, unknown>) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type, payload }));
        }
      };

      ws.onopen = () => {
        send('MOTION_TV_REGISTER', {
          code: pairCode,
          deviceName: userName ? `TV · ${userName}` : 'Pantalla TV',
        });
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}')) as {
            type?: string;
            payload?: Record<string, unknown>;
          };
          const p = msg.payload || {};

          if (msg.type === 'MOTION_CAM_CONNECTED') {
            setPhoneCamName(String(p.deviceName || 'Cámara Móvil HD'));
            setShowQrModal(false);
            setCameraError(null);
          } else if (msg.type === 'MOTION_CAM_DISCONNECTED') {
            closePc();
            setPhoneCamName(null);
            setRelayFrameUrl(null);
            setSourceMode((curr) =>
              curr === 'phone_webrtc' || curr === 'phone_relay' ? 'none' : curr
            );
          } else if (msg.type === 'MOTION_VIDEO_FRAME' && typeof p.frameData === 'string') {
            setRelayFrameUrl(p.frameData);
            setSourceMode((curr) => (curr === 'phone_webrtc' ? curr : 'phone_relay'));
            setShowQrModal(false);
          } else if (msg.type === 'MOTION_SIGNAL') {
            const senderId = String(p.senderId || '');
            if (!senderId) return;

            if (p.signalType === 'offer' && p.sdp) {
              closePc();
              stopLocalCamera();
              const pc = new RTCPeerConnection(MOTION_RTC_CONFIG);
              pcRef.current = pc;

              pc.onicecandidate = (iceEv) => {
                if (iceEv.candidate) {
                  send('MOTION_SIGNAL', {
                    code: pairCode,
                    senderId,
                    signalType: 'ice',
                    candidate: iceEv.candidate.toJSON(),
                  });
                }
              };

              pc.ontrack = (trackEv) => {
                const remoteStream = trackEv.streams[0] || new MediaStream([trackEv.track]);
                if (videoRef.current) {
                  videoRef.current.srcObject = remoteStream;
                  void videoRef.current.play().catch(() => {});
                }
                setSourceMode('phone_webrtc');
                setShowQrModal(false);
              };

              await pc.setRemoteDescription(
                new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit)
              );
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              send('MOTION_SIGNAL', {
                code: pairCode,
                senderId,
                signalType: 'answer',
                sdp: { type: answer.type, sdp: answer.sdp },
              });
            } else if (p.signalType === 'ice' && p.candidate && pcRef.current) {
              await pcRef.current
                .addIceCandidate(new RTCIceCandidate(p.candidate as RTCIceCandidateInit))
                .catch(() => {});
            }
          } else if (msg.type === 'MOTION_TV_COMMAND') {
            const engine = gameEngineRef.current;
            if (!engine) return;
            if (p.cmd === 'set_mirror' && typeof p.value === 'boolean') {
              setMirror(p.value);
            } else if (p.cmd === 'select_game' && typeof p.value === 'string') {
              const nextGame = p.value as MotionGameId;
              engine.setGame(nextGame, nextGame === 'draw' || nextGame === 'sandbox');
              setBestScore(loadBestScore(nextGame));
            } else if (p.cmd === 'start_game' || p.cmd === 'restart_game') {
              engine.startGame();
            } else if (p.cmd === 'pause_game') {
              engine.togglePause();
            } else if (p.cmd === 'clear_canvas') {
              engine.clearDrawing();
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connectWs, 1800);
        }
      };
    };

    connectWs();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {}
      closePc();
      stopLocalCamera();
    };
  }, [pairCode, stopLocalCamera, userName]);

  // Main 60 FPS Render & AI Vision Loop
  useEffect(() => {
    let rafId = 0;
    let prevTime = performance.now();
    let framesAcc = 0;
    let fpsTimer = performance.now();
    let lastHudPush = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = (now - prevTime) / 1000;
      prevTime = now;

      const canvas = canvasRef.current;
      const engine = gameEngineRef.current;
      if (!canvas || !engine) return;

      const rect = canvas.getBoundingClientRect();
      let targetW = Math.max(320, Math.round(rect.width));
      let targetH = Math.max(240, Math.round(rect.height));
      if (isTvUi && targetW > 1280) {
        const scale = 1280 / targetW;
        targetW = 1280;
        targetH = Math.max(240, Math.round(targetH * scale));
      }
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Run MediaPipe / Optical Tracking on Live Video (local or WebRTC HD)
      const video = videoRef.current;
      const currentGame = engine.getHudSnapshot().gameId;
      const needFace =
        currentGame === 'eat' ||
        currentGame === 'sandbox' ||
        engine.getHudSnapshot().combo >= 3;

      let tracking: MotionTrackingFrame = {
        ts: now,
        hands: [],
        faces: [],
        motionBlobs: [],
        engineMode: visionRef.current?.getEngineMode() || 'optical_fallback',
      };

      if (
        visionRef.current &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0
      ) {
        tracking = visionRef.current.detect(video, {
          mirror: mirrorRef.current,
          needFace,
          nowMs: now,
        });
      }

      // 2. Merge Pointer/Touch Hand when user interacts directly with canvas (works as fallback & co-op!)
      const ptr = pointerRef.current;
      if (ptr.active && now - ptr.lastMoveAt < 1800) {
        const vx = (ptr.x - ptr.prevX) / Math.max(0.016, dt);
        const vy = (ptr.y - ptr.prevY) / Math.max(0.016, dt);
        ptr.prevX = ptr.x;
        ptr.prevY = ptr.y;
        const virtualHand: TrackedHand = {
          id: 'pointer_0',
          handedness: ptr.x < 0.5 ? 'Left' : 'Right',
          indexTip: { x: ptr.x, y: ptr.y },
          thumbTip: { x: ptr.x, y: ptr.y },
          palmCenter: { x: ptr.x, y: ptr.y },
          fingertips: [{ x: ptr.x, y: ptr.y }],
          vx,
          vy,
          speed: Math.hypot(vx, vy),
          gesture: ptr.down ? 'pinch' : 'open_palm',
          pinchStrength: ptr.down ? 1 : 0,
          confidence: 1,
        };
        tracking = {
          ...tracking,
          hands: [...tracking.hands, virtualHand],
        };
      }

      // 3. Step Physics & Render AR Canvas at 60 FPS
      engine.stepAndRender(ctx, canvas.width, canvas.height, dt, tracking);

      // 4. Throttled HUD React sync (10 Hz to keep React overhead near zero)
      framesAcc += 1;
      if (now - fpsTimer >= 600) {
        setFpsDisplay(Math.round((framesAcc * 1000) / (now - fpsTimer)));
        framesAcc = 0;
        fpsTimer = now;
      }

      if (now - lastHudPush >= 100) {
        lastHudPush = now;
        const snap = engine.getHudSnapshot();
        setHud(snap);
        setHandsCount(tracking.hands.length);
        setFacesCount(tracking.faces.length);
        setVisionStatus(tracking.engineMode);
        if (snap.phase === 'gameover' && snap.score > 0) {
          setBestScore(saveBestScore(snap.gameId, snap.score));
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isTvUi]);

  // Keep Tizen TV screensaver disabled while Motion Arena AR is open
  useEffect(() => {
    if (!isTvUi) return undefined;
    syncTizenScreenSaver(true);
    return () => {
      syncTizenScreenSaver(false);
    };
  }, [isTvUi]);

  // Auto-focus primary CTA on TV / Tizen load & when game phase changes
  useEffect(() => {
    if (!isTvUi) return;
    const t = window.setTimeout(() => {
      primaryStartBtnRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(t);
  }, [isTvUi, hud.phase, showQrModal]);

  const handleSelectGame = useCallback((gameId: MotionGameId) => {
    motionAudio.unlock();
    const isFreePlay = gameId === 'draw' || gameId === 'sandbox';
    gameEngineRef.current?.setGame(gameId, isFreePlay);
    setBestScore(loadBestScore(gameId));
    setHud((prev) => ({
      ...prev,
      gameId,
      phase: isFreePlay ? 'playing' : 'lobby',
    }));
  }, []);

  const handleBackAction = useCallback((): boolean => {
    if (showQrModal) {
      setShowQrModal(false);
      return true;
    }
    const cur = gameEngineRef.current?.getHudSnapshot();
    if (cur && cur.phase === 'playing' && cur.gameId !== 'draw' && cur.gameId !== 'sandbox') {
      gameEngineRef.current?.setGame(cur.gameId, false);
      return true;
    }
    if (onClose) {
      onClose();
      return true;
    }
    return false;
  }, [onClose, showQrModal]);

  useBackInterceptor(Boolean(tvMode || showQrModal), 'motion-tv-arena-stage', handleBackAction, {
    priority: 75,
    lockScroll: Boolean(tvMode),
  });

  // Samsung Tizen / TV Remote key shortcuts (1-5 switch games, Play/Pause, Channel +/-, Back 10009)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      motionAudio.unlock();
      const key = e.key;
      const code = e.keyCode || e.which || 0;

      if (key >= '1' && key <= '5') {
        const target = MOTION_GAMES_CATALOG[Number(key) - 1];
        if (target) {
          e.preventDefault();
          handleSelectGame(target.id);
        }
        return;
      }

      if (code === 427 || code === 166 || key === 'ChannelUp') {
        e.preventDefault();
        const curIdx = MOTION_GAMES_CATALOG.findIndex((g) => g.id === hud.gameId);
        const next = MOTION_GAMES_CATALOG[(curIdx + 1) % MOTION_GAMES_CATALOG.length];
        if (next) handleSelectGame(next.id);
        return;
      }
      if (code === 428 || code === 167 || key === 'ChannelDown') {
        e.preventDefault();
        const curIdx = MOTION_GAMES_CATALOG.findIndex((g) => g.id === hud.gameId);
        const prev =
          MOTION_GAMES_CATALOG[(curIdx - 1 + MOTION_GAMES_CATALOG.length) % MOTION_GAMES_CATALOG.length];
        if (prev) handleSelectGame(prev.id);
        return;
      }

      if (code === 10252 || code === 179 || key === 'MediaPlayPause') {
        e.preventDefault();
        const snap = gameEngineRef.current?.getHudSnapshot();
        if (snap?.phase === 'lobby' || snap?.phase === 'gameover') {
          gameEngineRef.current?.startGame();
        } else {
          gameEngineRef.current?.togglePause();
        }
        return;
      }

      // When not inside global TV spatial hook or modal is open, handle Tizen Return (10009)
      if ((code === 10009 || key === 'Escape' || key === 'GoBack') && showQrModal) {
        e.preventDefault();
        setShowQrModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectGame, hud.gameId, showQrModal]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    motionAudio.setMuted(next);
  };

  const handleToggleFullscreen = async () => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const el = stageRootRef.current as (HTMLDivElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      }) | null;
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement && el) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
        setIsFullscreen(true);
      } else if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        setIsFullscreen(false);
      }
    } catch {}
  };

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, isDown?: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    pointerRef.current.active = true;
    pointerRef.current.x = nx;
    pointerRef.current.y = ny;
    pointerRef.current.lastMoveAt = performance.now();
    if (typeof isDown === 'boolean') {
      pointerRef.current.down = isDown;
    }
  };

  const hasLiveVideo =
    sourceMode === 'phone_webrtc' || sourceMode === 'phone_relay' || sourceMode === 'local_cam';

  return (
    <div
      ref={stageRootRef}
      className={
        tvMode
          ? 'fixed inset-0 z-[140] w-screen h-[100dvh] bg-[#05070E] flex flex-col select-none text-white overflow-hidden tv-10foot-stage'
          : `relative w-full ${
              isTvUi ? 'h-[calc(100dvh-64px)] min-h-[400px]' : 'h-[calc(100dvh-76px)] min-h-[480px]'
            } rounded-2xl overflow-hidden bg-[#06080F] border border-white/10 flex flex-col select-none text-white`
      }
    >
      {/* Top Console Header (Single-line TV-friendly controls) */}
      <div
        className={`relative z-20 flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 ${
          isTvUi ? 'py-2.5 bg-[#070A14]' : 'py-2.5 bg-[#070A14]/92 backdrop-blur-md'
        } border-b border-white/10`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onClose && (
            <button
              type="button"
              data-tv-focusable="true"
              onClick={onClose}
              className="min-h-[40px] flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-bold text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{tvMode ? 'Volver a /tv' : 'Juegos'}</span>
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap">
              Riffan Motion Arena
            </span>
            <span className="hidden md:inline text-xs text-zinc-400 whitespace-nowrap">
              · {phoneCamName ? `${phoneCamName} (HD)` : sourceMode === 'local_cam' ? 'Cámara local' : `PIN ${pairCode}`}
            </span>
          </div>
        </div>

        {/* Mini-Game Segmented Switcher */}
        <div className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
          {MOTION_GAMES_CATALOG.map((g, idx) => (
            <button
              key={g.id}
              type="button"
              data-tv-focusable="true"
              onClick={() => handleSelectGame(g.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.gameId === g.id
                  ? 'bg-white text-[#070A14]'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {isTvUi ? `${idx + 1}. ${g.shortTitle}` : g.shortTitle}
            </button>
          ))}
        </div>

        {/* Right Primary Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setShowQrModal(true)}
            className={`min-h-[40px] flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              phoneCamName
                ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                : 'bg-cyan-400 text-[#04111A] hover:bg-cyan-300'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>{phoneCamName ? `Móvil #${pairCode}` : `Conectar QR (${pairCode})`}</span>
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => setMirror((m) => !m)}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors cursor-pointer flex items-center justify-center"
            title="Voltear espejo"
            aria-label="Voltear espejo"
          >
            <FlipHorizontal2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => downloadPhoto()}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors cursor-pointer flex items-center justify-center"
            title="Guardar Foto AR"
            aria-label="Guardar Foto AR"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={handleToggleMute}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors cursor-pointer flex items-center justify-center"
            title={muted ? 'Activar sonido' : 'Silenciar'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={() => void handleToggleFullscreen()}
            className="min-w-[40px] min-h-[40px] p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 transition-colors cursor-pointer flex items-center justify-center"
            title="Pantalla completa"
            aria-label="Pantalla completa"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile/Tablet Horizontal Game Selector */}
      <div className="lg:hidden relative z-20 flex items-center gap-1.5 overflow-x-auto px-3 py-2 bg-[#070A14]/85 border-b border-white/10">
        {MOTION_GAMES_CATALOG.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => handleSelectGame(g.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              hud.gameId === g.id ? 'bg-white text-[#070A14]' : 'bg-white/5 text-zinc-300'
            }`}
          >
            {g.shortTitle}
          </button>
        ))}
      </div>

      {/* LIVE HD CAMERA + 60 FPS AR STAGE */}
      <div className="relative flex-1 w-full overflow-hidden bg-gradient-to-br from-[#0A1022] via-[#070A14] to-[#05060C]">
        {/* Hardware-accelerated HD Video Stream (WebRTC P2P or Local Camera) */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`gpu-layer absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            sourceMode === 'phone_webrtc' || sourceMode === 'local_cam'
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none'
          } ${mirror ? 'scale-x-[-1]' : ''}`}
        />

        {sourceMode === 'phone_relay' && relayFrameUrl && (
          <img
            src={relayFrameUrl}
            alt=""
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
              mirror ? 'scale-x-[-1]' : ''
            }`}
          />
        )}

        {/* Subtle dark edge vignette so neon effects pop cleanly on any living room */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at center, transparent 58%, rgba(5,7,14,0.68) 100%)',
          }}
        />

        {/* 60 FPS AR Interactive Canvas */}
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => handleCanvasPointer(e, true)}
          onPointerMove={(e) => handleCanvasPointer(e)}
          onPointerUp={(e) => handleCanvasPointer(e, false)}
          onPointerLeave={() => {
            pointerRef.current.down = false;
          }}
          className={`absolute inset-0 w-full h-full touch-none ${isTvUi ? '' : 'cursor-crosshair'}`}
        />

        {/* Unobtrusive Top-In-Arena HUD */}
        <div className="absolute top-3 left-4 right-4 z-10 flex items-start justify-between pointer-events-none">
          {/* Score & Streak */}
          <div
            className={`${
              isTvUi ? 'bg-[#070A14]/92' : 'bg-[#070A14]/75 backdrop-blur-md'
            } border border-white/12 rounded-xl px-4 py-2 flex items-center gap-5 pointer-events-auto`}
          >
            <div>
              <div className="text-[11px] font-medium text-zinc-400">Puntos</div>
              <div className="text-2xl font-extrabold tabular-nums tracking-tight text-white leading-none mt-0.5">
                {hud.score}
              </div>
            </div>

            {hud.combo >= 2 && (
              <div className="border-l border-white/10 pl-4">
                <div className="text-[11px] font-medium text-amber-300">Racha</div>
                <div className="text-2xl font-extrabold tabular-nums text-amber-400 leading-none mt-0.5">
                  x{hud.combo}
                </div>
              </div>
            )}

            {activeGameMeta.isTimed && (
              <div className="border-l border-white/10 pl-4">
                <div className="text-[11px] font-medium text-zinc-400">Tiempo</div>
                <div
                  className={`text-2xl font-extrabold tabular-nums leading-none mt-0.5 ${
                    hud.timeLeftSec <= 10 && hud.phase === 'playing'
                      ? 'text-rose-400'
                      : 'text-cyan-300'
                  }`}
                >
                  {hud.timeLeftSec}s
                </div>
              </div>
            )}

            {activeGameMeta.isTimed && (
              <div className="hidden sm:flex items-center gap-1 border-l border-white/10 pl-4">
                {Array.from({ length: hud.maxLives }).map((_, idx) => (
                  <Heart
                    key={idx}
                    className={`w-5 h-5 ${
                      idx < hud.lives
                        ? 'fill-rose-500 text-rose-500'
                        : 'text-zinc-700'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right contextual toolbar: Game controls + real tracking metrics */}
          <div className="flex items-center gap-2 pointer-events-auto">
            {hud.gameId === 'fruit' && (
              <div className="hidden md:flex items-center gap-1 bg-[#070A14]/75 backdrop-blur-md border border-white/10 rounded-xl p-1">
                {(
                  [
                    { id: 'cyan', label: 'Plasma', col: '#22D3EE' },
                    { id: 'solar', label: 'Fuego', col: '#F59E0B' },
                    { id: 'rainbow', label: 'Arcoíris', col: '#A855F7' },
                    { id: 'emerald', label: 'Láser', col: '#10B981' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setBladeTheme(b.id);
                      gameEngineRef.current?.setBladeTheme(b.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      bladeTheme === b.id ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}

            {hud.gameId === 'draw' && (
              <div className="flex items-center gap-2 bg-[#070A14]/80 backdrop-blur-md border border-white/10 rounded-xl px-3 py-1.5">
                <span className="hidden md:inline text-xs text-zinc-300">
                  Reto: <strong className="text-white">{hud.pictionaryPrompt}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => gameEngineRef.current?.nextPictionaryPrompt()}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Reto
                </button>
                <button
                  type="button"
                  onClick={() => gameEngineRef.current?.clearDrawing()}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold text-rose-200 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpiar
                </button>
              </div>
            )}

            {hud.phase === 'playing' && activeGameMeta.isTimed && (
              <button
                type="button"
                onClick={() => gameEngineRef.current?.togglePause()}
                className="p-2.5 rounded-xl bg-[#070A14]/75 backdrop-blur-md border border-white/10 hover:bg-white/15 text-white"
                title="Pausar"
              >
                <Pause className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Mid-Screen Combo Banner */}
        {hud.bannerText && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
            <div className="px-5 py-2 rounded-xl bg-amber-400 text-[#120A00] font-black text-lg tracking-wide shadow-2xl">
              {hud.bannerText}
            </div>
          </div>
        )}

        {/* Snapshot Saved Toast */}
        {snapshotToast && (
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-xl bg-emerald-500 text-[#021A0F] text-sm font-bold shadow-xl">
            {snapshotToast}
          </div>
        )}

        {/* Bottom Quiet Tracking Info Strip */}
        <div className="absolute bottom-3 left-4 right-4 z-10 flex items-center justify-between gap-3 text-xs sm:text-sm text-zinc-200 pointer-events-none">
          <div
            className={`${
              isTvUi ? 'bg-[#070A14]/92' : 'bg-[#070A14]/75 backdrop-blur-md'
            } border border-white/12 rounded-lg px-3 py-1.5 flex items-center gap-2.5 tabular-nums`}
          >
            <span>{fpsDisplay} FPS</span>
            <span className="text-zinc-600">·</span>
            <span>Manos: {handsCount}</span>
            <span className="text-zinc-600">·</span>
            <span>Caras: {facesCount}</span>
            <span className="text-zinc-600 hidden sm:inline">·</span>
            <span className="hidden sm:inline text-zinc-400">
              {visionStatus === 'mediapipe_gpu'
                ? 'IA GPU activa'
                : visionStatus === 'mediapipe_cpu'
                  ? 'IA CPU activa'
                  : 'Detección de movimiento'}
            </span>
          </div>

          {isTvUi && (
            <div className="hidden md:flex items-center gap-3 bg-[#070A14]/92 border border-white/12 rounded-lg px-3.5 py-1.5 text-xs text-zinc-300">
              <span>◀▶ Elegir</span>
              <span>·</span>
              <span>OK Empezar</span>
              <span>·</span>
              <span>1-5 Cambiar juego</span>
              <span>·</span>
              <span>Return Volver</span>
            </div>
          )}

          <div
            className={`${
              isTvUi ? 'bg-[#070A14]/92' : 'bg-[#070A14]/75 backdrop-blur-md'
            } border border-white/12 rounded-lg px-3 py-1.5 flex items-center gap-2 tabular-nums`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Récord: {bestScore}</span>
          </div>
        </div>

        {/* LOBBY / START OVERLAY (Setup Camera OR Launch Round) */}
        {hud.phase === 'lobby' && (
          <div
            className={`absolute inset-0 z-20 flex items-center justify-center p-4 sm:p-6 ${
              isTvUi
                ? 'bg-[#05070E]/92'
                : 'bg-gradient-to-t from-[#05070E]/92 via-[#05070E]/68 to-[#05070E]/45 backdrop-blur-[2px]'
            }`}
          >
            <div
              className={`w-full ${
                isTvUi && !hasLiveVideo ? 'max-w-4xl' : 'max-w-2xl'
              } rounded-2xl bg-[#0B1020] border border-white/15 p-5 sm:p-8 shadow-2xl grid ${
                isTvUi && !hasLiveVideo ? 'grid-cols-1 md:grid-cols-[1.2fr_auto]' : 'grid-cols-1'
              } gap-5 sm:gap-7 items-center`}
            >
              <div className="flex flex-col gap-5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-cyan-300">
                      Cámara HD en Directo · Detección de Manos y Cara
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1 text-balance">
                      {activeGameMeta.title}
                    </h2>
                    <p className="text-sm sm:text-base text-zinc-300 mt-2 max-w-lg leading-relaxed">
                      {activeGameMeta.howToPlay}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-zinc-400">Récord del salón</div>
                    <div className="text-2xl font-extrabold tabular-nums text-amber-400">
                      {bestScore}
                    </div>
                  </div>
                </div>

                {cameraError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-200">
                    {cameraError}
                  </div>
                )}

                {/* Camera Source Selector */}
                {!hasLiveVideo ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => setShowQrModal(true)}
                      className="p-3.5 sm:p-4 rounded-xl bg-cyan-400/14 hover:bg-cyan-400/22 border border-cyan-400/50 text-left transition-colors flex items-start gap-3 cursor-pointer"
                    >
                      <Smartphone className="w-6 h-6 text-cyan-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-white">
                          Cámara Móvil HD (PIN {pairCode})
                        </div>
                        <div className="text-xs text-zinc-300 mt-1">
                          {isTvUi
                            ? 'Escanea el QR a la derecha con tu móvil frente al sofá.'
                            : 'Escanea el QR y coloca el móvil frente al sofá (WebRTC 60 FPS).'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => void startLocalCamera()}
                      className="p-3.5 sm:p-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-left transition-colors flex items-start gap-3 cursor-pointer"
                    >
                      <Camera className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-white">
                          Cámara de este Dispositivo
                        </div>
                        <div className="text-xs text-zinc-300 mt-1">
                          Usa webcam integrada o cámara USB conectada a la TV.
                        </div>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl bg-emerald-500/15 border border-emerald-400/45 px-4 py-3 text-sm text-emerald-200">
                    <span className="flex items-center gap-2 font-semibold">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      {phoneCamName
                        ? `Móvil conectado: ${phoneCamName}`
                        : 'Cámara en directo lista y detectando'}
                    </span>
                    <button
                      type="button"
                      data-tv-focusable="true"
                      onClick={() => setShowQrModal(true)}
                      className="text-xs font-bold text-white underline underline-offset-4 hover:text-cyan-300 cursor-pointer"
                    >
                      Cambiar cámara
                    </button>
                  </div>
                )}

                {/* Primary CTA */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    ref={primaryStartBtnRef}
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      motionAudio.unlock();
                      if (!hasLiveVideo) setSourceMode('pointer');
                      gameEngineRef.current?.startGame();
                    }}
                    className="flex-1 min-w-[200px] min-h-[52px] py-3.5 px-6 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111A] font-extrabold text-base sm:text-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>
                      {hasLiveVideo
                        ? 'Empezar Partida (Pulsa OK)'
                        : isTvUi
                          ? 'Probar con Mando / Puntero'
                          : 'Probar Ahora (Táctil / Ratón)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Couch-Scannable Instant QR Card directly inside TV Lobby */}
              {isTvUi && !hasLiveVideo && (
                <div className="hidden md:flex flex-col items-center text-center gap-3 p-4 rounded-2xl bg-[#070A14] border border-cyan-400/40 shrink-0 w-[236px]">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                    Escanea desde el sofá
                  </span>
                  <div className="p-3 rounded-xl bg-white shadow-lg">
                    <QRCodeSVG value={phoneJoinUrl} size={168} level="M" includeMargin={false} />
                  </div>
                  <div className="w-full rounded-lg bg-white/8 border border-white/10 py-2 px-3">
                    <div className="text-[11px] text-zinc-400">/motioncam · PIN</div>
                    <div className="text-2xl font-black tracking-[0.32em] tabular-nums text-cyan-300">
                      {pairCode}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAUSED OVERLAY */}
        {hud.phase === 'paused' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75">
            <div
              role="dialog"
              aria-modal="true"
              className="rounded-2xl bg-[#0B1020] border border-white/15 p-6 text-center w-full max-w-sm flex flex-col gap-4"
            >
              <h3 className="text-2xl font-extrabold text-white">Partida en pausa</h3>
              <button
                ref={primaryStartBtnRef}
                type="button"
                data-tv-focusable="true"
                onClick={() => gameEngineRef.current?.togglePause()}
                className="min-h-[48px] py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111A] font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Continuar
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => gameEngineRef.current?.startGame()}
                className="min-h-[44px] py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Reiniciar
              </button>
            </div>
          </div>
        )}

        {/* GAME OVER + FOTO FINISH OVERLAY */}
        {hud.phase === 'gameover' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-xl rounded-2xl bg-[#0B1020]/95 border border-white/15 p-6 shadow-2xl flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-amber-300">Fin de la ronda</p>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
                    {activeGameMeta.title}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-zinc-400">Puntuación final</div>
                  <div className="text-3xl font-black tabular-nums text-cyan-300">
                    {hud.score}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                  <div className="text-xs text-zinc-400">Racha máx.</div>
                  <div className="text-xl font-bold tabular-nums text-amber-400 mt-0.5">
                    x{hud.maxCombo}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                  <div className="text-xs text-zinc-400">Aciertos</div>
                  <div className="text-xl font-bold tabular-nums text-emerald-400 mt-0.5">
                    {hud.stats.hits}
                  </div>
                </div>
                <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                  <div className="text-xs text-zinc-400">Actividad</div>
                  <div className="text-xl font-bold tabular-nums text-white mt-0.5">
                    {hud.stats.caloriesEst} kcal
                  </div>
                </div>
              </div>

              {hud.peakPhotoDataUrl && (
                <div className="relative rounded-xl overflow-hidden border border-white/15 aspect-video bg-black">
                  <img
                    src={hud.peakPhotoDataUrl}
                    alt="Foto Finish de la mejor jugada"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-lg text-xs">
                    <span className="font-semibold text-white">Foto Finish · Mejor jugada</span>
                    <button
                      type="button"
                      onClick={() => downloadPhoto(hud.peakPhotoDataUrl)}
                      className="flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200 font-bold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Descargar
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  ref={primaryStartBtnRef}
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => gameEngineRef.current?.startGame()}
                  className="flex-1 min-h-[48px] py-3 px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111A] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Jugar otra vez
                </button>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() =>
                    gameEngineRef.current?.setGame(hud.gameId, false)
                  }
                  className="min-h-[48px] py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold cursor-pointer"
                >
                  Menú
                </button>
              </div>
            </div>
          </div>
        )}

        {/* QR & 4-DIGIT PIN PAIRING MODAL */}
        {showQrModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Escanea con tu móvil"
            className={`absolute inset-0 z-30 flex items-center justify-center p-4 ${
              isTvUi ? 'bg-black/88' : 'bg-black/75 backdrop-blur-md'
            }`}
          >
            <div className="w-full max-w-md rounded-2xl bg-[#0B1020] border border-white/15 p-6 shadow-2xl flex flex-col items-center text-center gap-5 relative">
              <button
                type="button"
                data-tv-close="true"
                data-tv-focusable="true"
                aria-label="Cerrar"
                onClick={() => setShowQrModal(false)}
                className="absolute top-4 right-4 min-w-[40px] min-h-[40px] p-2 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div>
                <p className="text-xs font-medium text-cyan-300">Conexión HD P2P Directa</p>
                <h3 className="text-xl font-extrabold text-white mt-1">
                  Escanea con la cámara de tu móvil
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  El móvil emitirá vídeo en Full HD a esta pantalla sin cortes ni cables.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white shadow-xl">
                <QRCodeSVG value={phoneJoinUrl} size={isTvUi ? 220 : 196} level="M" includeMargin={false} />
              </div>

              <div className="w-full rounded-xl bg-white/5 border border-white/10 py-3 px-4">
                <div className="text-[11px] text-zinc-400">O entra en /motioncam e introduce el PIN</div>
                <div className="text-3xl font-black tracking-[0.38em] tabular-nums text-cyan-300 mt-1">
                  {pairCode}
                </div>
              </div>

              <div className="w-full flex items-center gap-2.5">
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => void startLocalCamera()}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-emerald-400" />
                  Usar cámara de aquí
                </button>
                <button
                  type="button"
                  data-tv-focusable="true"
                  onClick={() => setShowQrModal(false)}
                  className="min-h-[44px] py-2.5 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-xs font-bold text-[#04111A] cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
