import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  MOTION_GAMES_CATALOG,
  MOTION_RTC_CONFIG,
  type MotionGameId,
} from './motionTypes';
import { MotionVisionEngine } from './motionVisionEngine';

interface MotionCameraSenderPageProps {
  initialCode?: string;
  onExit: () => void;
}

type QualityPreset = '1080p' | '720p';

function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export const MotionCameraSenderPage: React.FC<MotionCameraSenderPageProps> = ({
  initialCode = '',
  onExit,
}) => {
  const [code, setCode] = useState<string>(
    initialCode.replace(/\D/g, '').slice(0, 4)
  );
  const [status, setStatus] = useState<
    'idle' | 'connecting' | 'waiting_cam' | 'streaming' | 'error'
  >('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tvName, setTvName] = useState<string>('Pantalla TV');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [quality, setQuality] = useState<QualityPreset>('1080p');
  const [mirror, setMirror] = useState<boolean>(true);
  const [ecoHud, setEcoHud] = useState<boolean>(false);
  const [activeGame, setActiveGame] = useState<MotionGameId>('fruit');
  const [streamMode, setStreamMode] = useState<'webrtc' | 'ws_hd'>('webrtc');
  const [streamStats, setStreamStats] = useState<{ w: number; h: number; fps: number }>({
    w: 0,
    h: 0,
    fps: 0,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const relayTimerRef = useRef<number | null>(null);
  const webrtcFallbackTimerRef = useRef<number | null>(null);
  const relaySeqRef = useRef<number>(0);
  const pendingRemoteIceRef = useRef<RTCIceCandidateInit[]>([]);
  const senderIdRef = useRef<string>(
    `mcam_${Math.random().toString(36).slice(2, 9)}`
  );
  const codeRef = useRef<string>(code);
  codeRef.current = code;
  const qualityRef = useRef<QualityPreset>(quality);
  qualityRef.current = quality;
  const facingRef = useRef<'environment' | 'user'>(facingMode);
  facingRef.current = facingMode;
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);

  const sendWs = useCallback((type: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }, []);

  const stopCameraTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const stopRelayLoop = useCallback(() => {
    if (relayTimerRef.current !== null) {
      window.clearInterval(relayTimerRef.current);
      relayTimerRef.current = null;
    }
  }, []);

  const closePeerConnection = useCallback(() => {
    if (webrtcFallbackTimerRef.current !== null) {
      window.clearTimeout(webrtcFallbackTimerRef.current);
      webrtcFallbackTimerRef.current = null;
    }
    pendingRemoteIceRef.current = [];
    if (dcRef.current) {
      try {
        dcRef.current.close();
      } catch {}
      dcRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
  }, []);

  const startWsVideoRelay = useCallback(
    (targetCode: string) => {
      closePeerConnection();
      stopRelayLoop();
      setStreamMode('ws_hd');
      setStatus('streaming');
      setErrorMsg(null);

      const offscreen = document.createElement('canvas');
      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;

      relayTimerRef.current = window.setInterval(() => {
        const ws = wsRef.current;
        const vid = videoRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN || !vid || vid.readyState < 2) return;
        if (ws.bufferedAmount > 180_000) return;

        const vw = vid.videoWidth || 0;
        const vh = vid.videoHeight || 0;
        if (vw < 16 || vh < 16) return;

        const maxW = qualityRef.current === '1080p' ? 768 : 640;
        const maxH = qualityRef.current === '1080p' ? 432 : 360;
        const ratio = Math.min(1, maxW / vw, maxH / vh);
        const tw = Math.max(64, Math.round(vw * ratio));
        const th = Math.max(64, Math.round(vh * ratio));
        if (offscreen.width !== tw) offscreen.width = tw;
        if (offscreen.height !== th) offscreen.height = th;
        offCtx.drawImage(vid, 0, 0, tw, th);

        const dataUrl = offscreen.toDataURL('image/jpeg', 0.62);
        if (dataUrl.length > 210_000) return;

        relaySeqRef.current += 1;
        sendWs('MOTION_VIDEO_FRAME', {
          code: targetCode,
          senderId: senderIdRef.current,
          frameData: dataUrl,
          width: tw,
          height: th,
          seq: relaySeqRef.current,
        });
      }, 45);
    },
    [closePeerConnection, sendWs, stopRelayLoop]
  );

  const acquireCameraStream = useCallback(
    async (nextFacing: 'environment' | 'user', nextQuality: QualityPreset) => {
      const targetW = nextQuality === '1080p' ? 1920 : 1280;
      const targetH = nextQuality === '1080p' ? 1080 : 720;

      const tryConstraints: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: targetW },
            height: { ideal: targetH },
            frameRate: { ideal: 60, min: 30 },
          },
        },
        {
          audio: false,
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
        },
        { audio: false, video: true },
      ];

      let acquired: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const c of tryConstraints) {
        try {
          acquired = await navigator.mediaDevices.getUserMedia(c);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!acquired) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('No se pudo abrir la cámara del dispositivo.');
      }

      stopCameraTracks();
      streamRef.current = acquired;

      const vTrack = acquired.getVideoTracks()[0];
      if (vTrack) {
        try {
          if ('contentHint' in vTrack) {
            vTrack.contentHint = 'motion';
          }
        } catch {}
        const s = vTrack.getSettings();
        setStreamStats({
          w: Math.round(s.width || targetW),
          h: Math.round(s.height || targetH),
          fps: Math.round(s.frameRate || 30),
        });
      }

      if (videoRef.current) {
        videoRef.current.srcObject = acquired;
        await videoRef.current.play().catch(() => {});
      }

      return acquired;
    },
    [stopCameraTracks]
  );

  const startWebRtcOffer = useCallback(
    async (stream: MediaStream, targetCode: string) => {
      closePeerConnection();
      stopRelayLoop();
      setStreamMode('webrtc');

      try {
        const pc = new RTCPeerConnection(MOTION_RTC_CONFIG);
        pcRef.current = pc;

        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        try {
          const dc = pc.createDataChannel('motion-meta', {
            ordered: false,
            maxRetransmits: 0,
          });
          dcRef.current = dc;
        } catch {}

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            sendWs('MOTION_SIGNAL', {
              code: targetCode,
              senderId: senderIdRef.current,
              signalType: 'ice',
              candidate: ev.candidate.toJSON(),
            });
          }
        };

        const markP2pReady = () => {
          if (webrtcFallbackTimerRef.current !== null) {
            window.clearTimeout(webrtcFallbackTimerRef.current);
            webrtcFallbackTimerRef.current = null;
          }
          stopRelayLoop();
          setStreamMode('webrtc');
          setStatus('streaming');
          setErrorMsg(null);
        };

        pc.oniceconnectionstatechange = () => {
          const st = pc.iceConnectionState;
          if (st === 'connected' || st === 'completed') {
            markP2pReady();
          } else if (st === 'failed' || st === 'disconnected') {
            startWsVideoRelay(targetCode);
          }
        };

        pc.onconnectionstatechange = () => {
          const st = pc.connectionState;
          if (st === 'connected') {
            markP2pReady();
          } else if (st === 'failed') {
            startWsVideoRelay(targetCode);
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs('MOTION_SIGNAL', {
          code: targetCode,
          senderId: senderIdRef.current,
          signalType: 'offer',
          sdp: { type: offer.type, sdp: offer.sdp },
        });

        // Fallback seamlessly to Live HD WS video if P2P ICE is blocked by NAT/Tizen within 2.8s
        webrtcFallbackTimerRef.current = window.setTimeout(() => {
          const curPc = pcRef.current;
          if (
            curPc &&
            curPc.iceConnectionState !== 'connected' &&
            curPc.iceConnectionState !== 'completed' &&
            curPc.connectionState !== 'connected'
          ) {
            startWsVideoRelay(targetCode);
          }
        }, 2800);
      } catch {
        startWsVideoRelay(targetCode);
      }
    },
    [closePeerConnection, sendWs, startWsVideoRelay, stopRelayLoop]
  );

  const connectToTv = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.replace(/\D/g, '').slice(0, 4);
      if (clean.length !== 4) {
        setErrorMsg('Introduce el código de 4 dígitos que aparece en la TV.');
        return;
      }

      setErrorMsg(null);
      setStatus('waiting_cam');

      // Acquire camera immediately inside user gesture so iOS/Android Safari never blocks it
      let stream: MediaStream;
      try {
        stream = await acquireCameraStream(facingRef.current, qualityRef.current);
      } catch (err) {
        setStatus('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Permiso de cámara denegado. Actívalo en el navegador.'
        );
        return;
      }

      // Request screen Wake Lock so phone never sleeps mid-game
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {}

      setStatus('connecting');
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {}
      }

      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        const deviceLabel = /iPhone|iPad/i.test(navigator.userAgent)
          ? 'Cámara iPhone HD'
          : /Android/i.test(navigator.userAgent)
            ? 'Cámara Android HD'
            : 'Cámara Móvil HD';
        sendWs('MOTION_CAM_JOIN', {
          code: clean,
          senderId: senderIdRef.current,
          deviceName: deviceLabel,
        });
      };

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}')) as {
            type?: string;
            payload?: Record<string, unknown>;
          };
          const p = msg.payload || {};

          if (msg.type === 'MOTION_CAM_JOINED') {
            setTvName(String(p.tvDeviceName || 'Pantalla TV'));
            const activeStream = streamRef.current || stream;
            await startWebRtcOffer(activeStream, clean);
          } else if (msg.type === 'MOTION_SIGNAL') {
            if (p.signalType === 'fallback') {
              startWsVideoRelay(clean);
              return;
            }
            const pc = pcRef.current;
            if (!pc) return;
            if (p.signalType === 'answer' && p.sdp) {
              await pc.setRemoteDescription(
                new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit)
              );
              while (pendingRemoteIceRef.current.length > 0) {
                const c = pendingRemoteIceRef.current.shift();
                if (c) {
                  await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                }
              }
            } else if (p.signalType === 'ice' && p.candidate) {
              if (!pc.remoteDescription) {
                pendingRemoteIceRef.current.push(p.candidate as RTCIceCandidateInit);
              } else {
                await pc
                  .addIceCandidate(new RTCIceCandidate(p.candidate as RTCIceCandidateInit))
                  .catch(() => {});
              }
            }
          } else if (msg.type === 'MOTION_TV_COMMAND') {
            if (p.cmd === 'switch_camera') {
              const next: 'environment' | 'user' =
                facingRef.current === 'environment' ? 'user' : 'environment';
              setFacingMode(next);
              const nextStream = await acquireCameraStream(next, qualityRef.current);
              const pc = pcRef.current;
              const vTrack = nextStream.getVideoTracks()[0];
              const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
              if (sender && vTrack) {
                await sender.replaceTrack(vTrack);
              } else if (relayTimerRef.current === null) {
                await startWebRtcOffer(nextStream, clean);
              }
            } else if (p.cmd === 'request_offer' && streamRef.current) {
              await startWebRtcOffer(streamRef.current, clean);
            }
          } else if (msg.type === 'MOTION_TV_DISCONNECTED') {
            stopRelayLoop();
            closePeerConnection();
            setStatus('error');
            setErrorMsg('La pantalla de la TV se ha cerrado. Vuelve a conectar cuando esté lista.');
          } else if (msg.type === 'MOTION_ERROR') {
            stopRelayLoop();
            closePeerConnection();
            setStatus('error');
            setErrorMsg(String(p.error || 'No se pudo conectar con la TV.'));
          }
        } catch {}
      };

      ws.onerror = () => {
        stopRelayLoop();
        setStatus('error');
        setErrorMsg('Error de conexión con el servidor. Comprueba tu Wi-Fi.');
      };
    },
    [acquireCameraStream, closePeerConnection, sendWs, startWebRtcOffer, startWsVideoRelay, stopRelayLoop]
  );

  const handleFlipCamera = async () => {
    const next: 'environment' | 'user' =
      facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (!streamRef.current) return;
    try {
      const nextStream = await acquireCameraStream(next, quality);
      const pc = pcRef.current;
      const vTrack = nextStream.getVideoTracks()[0];
      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && vTrack) {
        await sender.replaceTrack(vTrack);
      } else if (status === 'streaming') {
        await startWebRtcOffer(nextStream, codeRef.current);
      }
    } catch {}
  };

  const handleToggleQuality = async () => {
    const next: QualityPreset = quality === '1080p' ? '720p' : '1080p';
    setQuality(next);
    if (!streamRef.current) return;
    try {
      const nextStream = await acquireCameraStream(facingMode, next);
      const pc = pcRef.current;
      const vTrack = nextStream.getVideoTracks()[0];
      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && vTrack) {
        await sender.replaceTrack(vTrack);
      }
    } catch {}
  };

  const handleToggleMirror = () => {
    const next = !mirror;
    setMirror(next);
    sendWs('MOTION_TV_COMMAND', {
      code: codeRef.current,
      cmd: 'set_mirror',
      value: next,
    });
  };

  const sendRemoteGameCmd = (cmd: string, value?: string | boolean) => {
    sendWs('MOTION_TV_COMMAND', {
      code: codeRef.current,
      cmd,
      ...(value !== undefined ? { value } : {}),
    });
  };

  // Phone-side AI vision tracking (~20Hz) sent immediately to TV while connecting & streaming
  useEffect(() => {
    if (status !== 'streaming' && status !== 'connecting') return undefined;
    const vision = new MotionVisionEngine();
    let cancelled = false;
    let rafId = 0;
    let lastEmitAt = 0;

    void vision.initialize({ enableFace: true }).catch(() => {});

    const step = (now: number) => {
      if (cancelled) return;
      rafId = requestAnimationFrame(step);
      if (now - lastEmitAt < 46) return;
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2) return;
      lastEmitAt = now;

      // Keep raw un-mirrored camera coords so TV receiver can toggle mirror cleanly
      const frame = vision.detect(vid, { mirror: false, needFace: true, nowMs: now });
      if (frame.hands.length === 0 && frame.faces.length === 0) return;

      const compactFrame = {
        ts: frame.ts,
        hands: frame.hands.map((h) => ({
          id: h.id,
          indexTip: h.indexTip,
          palmCenter: h.palmCenter,
          gesture: h.gesture,
          vx: Number(h.vx.toFixed(2)),
          vy: Number(h.vy.toFixed(2)),
        })),
        faces: frame.faces.map((f) => ({
          nose: f.nose,
          mouthCenter: f.mouthCenter,
          leftEye: f.leftEye,
          rightEye: f.rightEye,
          foreheadTop: f.foreheadTop,
          faceWidth: Number(f.faceWidth.toFixed(3)),
          isMouthOpen: f.isMouthOpen,
          isSmiling: f.isSmiling,
        })),
      };

      const dc = dcRef.current;
      if (dc && dc.readyState === 'open') {
        try {
          dc.send(JSON.stringify({ type: 'track', frame: compactFrame }));
          return;
        } catch {}
      }
      sendWs('MOTION_TRACK_FRAME', {
        code: codeRef.current,
        senderId: senderIdRef.current,
        frame: compactFrame,
      });
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      vision.dispose();
    };
  }, [status, sendWs]);

  useEffect(() => {
    return () => {
      try {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'MOTION_CAM_LEAVE',
              payload: { code: codeRef.current, senderId: senderIdRef.current },
            })
          );
        }
        wsRef.current?.close();
      } catch {}
      stopRelayLoop();
      closePeerConnection();
      stopCameraTracks();
      void wakeLockRef.current?.release?.().catch(() => {});
    };
  }, [closePeerConnection, stopCameraTracks, stopRelayLoop]);

  const isLive = status === 'streaming' || status === 'connecting';

  return (
    <div className="min-h-screen w-full bg-[#06080F] text-white flex flex-col select-none">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-4 px-4 py-3 border-b border-white/10 bg-[#090D18]/90 backdrop-blur-md">
        <button
          type="button"
          onClick={onExit}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-zinc-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Salir
        </button>

        <div className="text-sm font-semibold tracking-tight text-white truncate">
          Riffan Motion Cam
        </div>

        <button
          type="button"
          onClick={() => setEcoHud((v) => !v)}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            ecoHud ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10 text-zinc-200'
          }`}
          title="Modo ahorro de batería"
        >
          {ecoHud ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {ecoHud ? 'Brillo' : 'Ahorro'}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 gap-5 max-w-xl w-full mx-auto">
        {ecoHud && status === 'streaming' ? (
          <div className="w-full rounded-2xl bg-black border border-white/10 p-8 flex flex-col items-center text-center gap-5">
            <Wifi className="w-10 h-10 text-emerald-400" />
            <div>
              <p className="text-lg font-semibold text-white">Cámara HD en directo</p>
              <p className="text-sm text-zinc-400 mt-1 tabular-nums">
                {tvName} · {streamStats.w}x{streamStats.h} · {streamStats.fps} FPS
              </p>
            </div>
            <p className="text-xs text-zinc-500 max-w-xs">
              Pantalla atenuada para evitar calentamiento y ahorrar batería mientras juegas en la TV.
            </p>
            <button
              type="button"
              onClick={() => setEcoHud(false)}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white transition-colors"
            >
              Mostrar controles
            </button>
          </div>
        ) : (
          <>
            {/* Live Camera Preview */}
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0C101E] border border-white/10">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`w-full h-full object-cover ${
                  mirror && facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
              {!isLive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-t from-[#06080F] via-[#06080F]/75 to-transparent">
                  <Camera className="w-11 h-11 text-cyan-400 mb-3" />
                  <h1 className="text-xl font-bold tracking-tight text-white">
                    Conecta tu cámara a la TV
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1.5 max-w-sm">
                    Coloca el móvil apoyado mirando al salón. El vídeo HD viajará en directo a la pantalla grande.
                  </p>
                </div>
              )}

              {isLive && (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-xs font-medium text-white bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-lg">
                  <span className="flex items-center gap-2">
                    {status === 'streaming' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin" />
                    )}
                    {status === 'streaming'
                      ? `${tvName} · ${streamMode === 'webrtc' ? 'P2P HD' : 'Live Universal'}`
                      : 'Enlazando vídeo HD...'}
                  </span>
                  <span className="tabular-nums text-zinc-300">
                    {streamStats.w > 0 ? `${streamStats.w}x${streamStats.h} · ${streamStats.fps} FPS` : quality}
                  </span>
                </div>
              )}
            </div>

            {isLive && streamStats.h > streamStats.w && (
              <div className="w-full rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3.5 py-2 text-xs text-cyan-200 text-center">
                Coloca el móvil en <strong>horizontal</strong> apoyado mirando a la zona de juego para llenar toda la tele 16:9.
              </div>
            )}

            {errorMsg && (
              <div className="w-full rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-3 text-sm text-rose-200 flex items-center gap-2.5">
                <WifiOff className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Pairing Form when not streaming */}
            {status !== 'streaming' ? (
              <div className="w-full rounded-2xl bg-[#0D1221] border border-white/10 p-5 flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-2">
                    Código de 4 dígitos de la TV
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={4}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Ej. 4829"
                    className="w-full text-center text-3xl font-bold tracking-[0.45em] tabular-nums py-3 rounded-xl bg-[#06080F] border border-white/15 text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))
                    }
                    className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2"
                  >
                    <FlipHorizontal2 className="w-4 h-4 text-cyan-400" />
                    {facingMode === 'environment' ? 'Lente trasera HD' : 'Lente frontal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuality((q) => (q === '1080p' ? '720p' : '1080p'))}
                    className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2"
                  >
                    <Video className="w-4 h-4 text-amber-400" />
                    Calidad {quality} 60 FPS
                  </button>
                </div>

                <button
                  type="button"
                  disabled={code.length !== 4 || status === 'connecting' || status === 'waiting_cam'}
                  onClick={() => void connectToTv(code)}
                  className="w-full py-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 text-[#04111A] font-bold text-base transition-colors flex items-center justify-center gap-2"
                >
                  <Camera className="w-5 h-5" />
                  {status === 'connecting' || status === 'waiting_cam'
                    ? 'Activando cámara HD...'
                    : 'Transmitir Cámara en Directo'}
                </button>
              </div>
            ) : (
              /* Live Camera + Remote Game Controls while streaming */
              <div className="w-full flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFlipCamera()}
                    className="py-3 px-2 rounded-xl bg-[#0E1526] border border-white/10 text-xs font-semibold text-zinc-100 flex flex-col items-center gap-1.5"
                  >
                    <FlipHorizontal2 className="w-4 h-4 text-cyan-400" />
                    {facingMode === 'environment' ? 'Trasera' : 'Frontal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleQuality()}
                    className="py-3 px-2 rounded-xl bg-[#0E1526] border border-white/10 text-xs font-semibold text-zinc-100 flex flex-col items-center gap-1.5"
                  >
                    <Video className="w-4 h-4 text-amber-400" />
                    {quality}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMirror}
                    className="py-3 px-2 rounded-xl bg-[#0E1526] border border-white/10 text-xs font-semibold text-zinc-100 flex flex-col items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    Espejo: {mirror ? 'Sí' : 'No'}
                  </button>
                </div>

                {/* Remote Mini-Game Switcher */}
                <div className="rounded-2xl bg-[#0D1221] border border-white/10 p-4">
                  <div className="text-xs font-medium text-zinc-400 mb-2.5">
                    Cambiar minijuego en la TV
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {MOTION_GAMES_CATALOG.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setActiveGame(g.id);
                          sendRemoteGameCmd('select_game', g.id);
                        }}
                        className={`py-2.5 px-3 rounded-xl text-left text-xs font-semibold transition-colors border ${
                          activeGame === g.id
                            ? 'bg-cyan-400/15 border-cyan-400/60 text-white'
                            : 'bg-white/5 border-white/10 text-zinc-300'
                        }`}
                      >
                        {g.shortTitle}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => sendRemoteGameCmd('start_game')}
                      className="py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Jugar
                    </button>
                    <button
                      type="button"
                      onClick={() => sendRemoteGameCmd('pause_game')}
                      className="py-2.5 rounded-xl bg-white/10 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      Pausa
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendRemoteGameCmd(
                          activeGame === 'draw' ? 'clear_canvas' : 'restart_game'
                        )
                      }
                      className="py-2.5 rounded-xl bg-white/10 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {activeGame === 'draw' ? 'Borrar' : 'Reiniciar'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
