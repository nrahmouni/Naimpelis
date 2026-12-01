import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Cast,
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Link2,
  Monitor,
  Music,
  Pause,
  Play,
  RotateCw,
  SkipBack,
  SkipForward,
  Square,
  SwitchCamera,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { RiffanBackIcon } from '../ui/RiffanIcons';

interface BrowserCastSenderPageProps {
  lang?: AppLanguage;
  initialCode?: string;
  onExit: () => void;
}

type SenderTab = 'screen' | 'photos' | 'media' | 'camera';

interface ConnectedTvInfo {
  code: string;
  deviceName: string;
  platform: string;
  supportsWebRtc: boolean;
}

interface PlaybackStatusSnapshot {
  activeKind: 'idle' | 'screen' | 'camera' | 'canvas' | 'photo' | 'video' | 'audio' | 'url';
  state: 'idle' | 'connecting' | 'playing' | 'paused' | 'ended' | 'error';
  title?: string;
  currentTime?: number;
  duration?: number;
  paused?: boolean;
  muted?: boolean;
  volume?: number;
  rotation?: number;
  error?: string;
}

interface CastPhotoItem {
  id: string;
  name: string;
  previewUrl: string;
  remoteUrl?: string;
  mediaId?: string;
  uploading: boolean;
  progress: number;
  error?: string;
}

interface CastMediaItem {
  id: string;
  name: string;
  kind: 'video' | 'audio';
  mimeType: string;
  size: number;
  remoteUrl?: string;
  mediaId?: string;
  uploading: boolean;
  progress: number;
  error?: string;
}

function detectBrowserDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Safari';
  if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'iPad Safari';
  }
  if (/Android/i.test(ua)) {
    if (/Edg/i.test(ua)) return 'Android Edge';
    if (/Firefox/i.test(ua)) return 'Android Firefox';
    return 'Android Chrome';
  }
  if (/Mac OS X/i.test(ua)) {
    if (/Safari/i.test(ua) && !/Chrome|Edg/i.test(ua)) return 'Mac Safari';
    return 'Mac Navegador';
  }
  if (/Edg/i.test(ua)) return 'PC Edge';
  if (/Firefox/i.test(ua)) return 'PC Firefox';
  return 'PC Navegador';
}

function detectIsIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function formatClock(sec?: number): string {
  const safe = Math.max(0, Math.floor(Number(sec || 0)));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = m < 10 ? `0${m}` : String(m);
  const ss = s < 10 ? `0${s}` : String(s);
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function normalizePhotoForTv(file: File): Promise<{ blob: Blob; mimeType: string; fileName: string }> {
  if (typeof document === 'undefined' || (!file.type.startsWith('image/') && !/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name))) {
    return { blob: file, mimeType: file.type || 'image/jpeg', fileName: file.name };
  }
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;
    let cleanup: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
      cleanup = () => bitmap.close();
    } else {
      const objUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = objUrl;
      });
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
      drawSource = img;
      cleanup = () => URL.revokeObjectURL(objUrl);
    }

    if (!drawSource || sourceWidth <= 0 || sourceHeight <= 0) {
      cleanup?.();
      return { blob: file, mimeType: file.type || 'image/jpeg', fileName: file.name };
    }

    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(sourceWidth, sourceHeight));
    const targetW = Math.max(1, Math.round(sourceWidth * scale));
    const targetH = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cleanup?.();
      return { blob: file, mimeType: file.type || 'image/jpeg', fileName: file.name };
    }
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);
    cleanup?.();

    const jpegBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86);
    });
    if (!jpegBlob) {
      return { blob: file, mimeType: file.type || 'image/jpeg', fileName: file.name };
    }
    const cleanBase = file.name.replace(/\.[a-z0-9]+$/i, '') || 'foto';
    return { blob: jpegBlob, mimeType: 'image/jpeg', fileName: `${cleanBase}.jpg` };
  } catch {
    return { blob: file, mimeType: file.type || 'image/jpeg', fileName: file.name };
  }
}

function uploadMediaWithProgress(
  code: string,
  fileOrBlob: Blob,
  fileName: string,
  mimeType: string,
  onProgress: (pct: number) => void
): Promise<{ mediaId: string; mediaUrl: string; mimeType: string; fileName: string; size: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const q = new URLSearchParams({
      code,
      name: fileName,
      mime: mimeType,
    });
    xhr.open('POST', `/api/cast/upload?${q.toString()}`, true);
    xhr.setRequestHeader('Content-Type', mimeType || 'application/octet-stream');
    xhr.setRequestHeader('X-Cast-Code', code);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(fileName));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onreadystatechange = () => {
      if (xhr.readyState !== 4) return;
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && parsed.ok && parsed.mediaUrl) {
          onProgress(100);
          const origin =
            typeof window !== 'undefined' && window.location.origin.startsWith('http')
              ? window.location.origin
              : '';
          resolve({
            mediaId: String(parsed.mediaId || ''),
            mediaUrl: origin ? `${origin}${parsed.mediaUrl}` : String(parsed.mediaUrl),
            mimeType: String(parsed.mimeType || mimeType),
            fileName: String(parsed.fileName || fileName),
            size: Number(parsed.size || fileOrBlob.size || 0),
          });
        } else {
          reject(new Error(parsed.error || `Error al subir (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Error de red al subir (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('No se pudo conectar para subir el archivo.'));
    xhr.send(fileOrBlob);
  });
}

export const BrowserCastSenderPage: React.FC<BrowserCastSenderPageProps> = ({
  initialCode = '',
  onExit,
}) => {
  const cleanInitial = initialCode.replace(/\D/g, '').slice(0, 4);
  const [codeInput, setCodeInput] = useState(cleanInitial);
  const [senderName, setSenderName] = useState(() => detectBrowserDeviceLabel());
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectedTv, setConnectedTv] = useState<ConnectedTvInfo | null>(null);
  const [activeTab, setActiveTab] = useState<SenderTab>(() => {
    const canDisplay =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
    return canDisplay && !detectIsIosDevice() ? 'screen' : 'photos';
  });

  // Live capabilities
  const isIos = useMemo(() => detectIsIosDevice(), []);
  const canScreenCapture = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') &&
      !isIos,
    [isIos]
  );
  const canCameraCapture = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'),
    []
  );

  // Mirror & camera states
  const [screenQuality, setScreenQuality] = useState<'1080p' | '720p'>('720p');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [mirrorState, setMirrorState] = useState<'idle' | 'starting' | 'webrtc' | 'canvas'>('idle');
  const [mirrorKind, setMirrorKind] = useState<'screen' | 'camera' | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('environment');
  const [mirrorNotice, setMirrorNotice] = useState<string | null>(null);

  // Photos state
  const [photos, setPhotos] = useState<CastPhotoItem[]>([]);
  const [activePhotoIndex, setActivePhotoIndex] = useState<number>(-1);
  const [photoRotation, setPhotoRotation] = useState(0);
  const [slideshowOn, setSlideshowOn] = useState(false);

  // Local Video & Music state
  const [mediaQueue, setMediaQueue] = useState<CastMediaItem[]>([]);
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);

  // Web URL cast state
  const [webUrlInput, setWebUrlInput] = useState('');
  const [webTitleInput, setWebTitleInput] = useState('');
  const [webFeedback, setWebFeedback] = useState<string | null>(null);

  // Remote TV playback status
  const [tvStatus, setTvStatus] = useState<PlaybackStatusSnapshot>({
    activeKind: 'idle',
    state: 'idle',
  });
  const [seekDraft, setSeekDraft] = useState<number | null>(null);

  // Refs for WebSocket, WebRTC & capture streams
  const senderIdRef = useRef<string>(
    `sender_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
  );
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const localPreviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const hiddenCaptureVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasLoopTimerRef = useRef<number | null>(null);
  const webrtcFallbackTimerRef = useRef<number | null>(null);
  const frameSeqRef = useRef(0);
  const connectedCodeRef = useRef<string>('');
  const mirrorStateRef = useRef(mirrorState);
  mirrorStateRef.current = mirrorState;

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const sendWs = useCallback((type: string, payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const stopMirrorPipeline = useCallback(
    (notifyTv: boolean) => {
      if (webrtcFallbackTimerRef.current) {
        window.clearTimeout(webrtcFallbackTimerRef.current);
        webrtcFallbackTimerRef.current = null;
      }
      if (canvasLoopTimerRef.current) {
        window.clearInterval(canvasLoopTimerRef.current);
        canvasLoopTimerRef.current = null;
      }
      if (pcRef.current) {
        try {
          pcRef.current.onicecandidate = null;
          pcRef.current.oniceconnectionstatechange = null;
          pcRef.current.close();
        } catch {
          // ignore
        }
        pcRef.current = null;
      }
      pendingIceRef.current = [];
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) {
          try {
            t.stop();
          } catch {
            // ignore
          }
        }
        streamRef.current = null;
      }
      if (localPreviewVideoRef.current) {
        localPreviewVideoRef.current.srcObject = null;
      }
      if (hiddenCaptureVideoRef.current) {
        hiddenCaptureVideoRef.current.srcObject = null;
      }
      if (notifyTv && connectedCodeRef.current) {
        sendWs('CAST_MEDIA_EVENT', {
          code: connectedCodeRef.current,
          senderId: senderIdRef.current,
          action: 'mirror_stop',
        });
      }
      setMirrorState('idle');
      setMirrorKind(null);
    },
    [sendWs]
  );

  const startCanvasFallbackLoop = useCallback(
    (stream: MediaStream) => {
      if (webrtcFallbackTimerRef.current) {
        window.clearTimeout(webrtcFallbackTimerRef.current);
        webrtcFallbackTimerRef.current = null;
      }
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // ignore
        }
        pcRef.current = null;
      }
      if (canvasLoopTimerRef.current) {
        window.clearInterval(canvasLoopTimerRef.current);
        canvasLoopTimerRef.current = null;
      }

      const captureVideo = hiddenCaptureVideoRef.current;
      if (!captureVideo) return;
      captureVideo.srcObject = stream;
      void captureVideo.play().catch(() => {});

      const offscreen = document.createElement('canvas');
      const ctx = offscreen.getContext('2d');
      if (!ctx) return;

      setMirrorState('canvas');
      setMirrorNotice('Transmitiendo en Modo Compatibilidad (ideal para Smart TVs antiguas).');

      canvasLoopTimerRef.current = window.setInterval(() => {
        if (!streamRef.current || !connectedCodeRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        if (ws.bufferedAmount > 256_000) return; // avoid congesting slow Wi-Fi
        const vw = captureVideo.videoWidth || 0;
        const vh = captureVideo.videoHeight || 0;
        if (vw < 16 || vh < 16) return;

        const maxW = 960;
        const maxH = 540;
        const ratio = Math.min(1, maxW / vw, maxH / vh);
        const tw = Math.max(64, Math.round(vw * ratio));
        const th = Math.max(64, Math.round(vh * ratio));
        if (offscreen.width !== tw) offscreen.width = tw;
        if (offscreen.height !== th) offscreen.height = th;
        ctx.drawImage(captureVideo, 0, 0, tw, th);

        const dataUrl = offscreen.toDataURL('image/jpeg', 0.62);
        if (dataUrl.length > 215_000) return;

        frameSeqRef.current += 1;
        sendWs('CAST_FRAME_CHUNK', {
          code: connectedCodeRef.current,
          senderId: senderIdRef.current,
          frameData: dataUrl,
          width: tw,
          height: th,
          seq: frameSeqRef.current,
        });
      }, 105);
    },
    [sendWs]
  );

  const handleConnect = useCallback(
    async (rawCode?: string) => {
      const code = (rawCode ?? codeInput).replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4) {
        setConnectError('Introduce los 4 dígitos que ves en el televisor.');
        return;
      }
      setCodeInput(code);
      setConnectError(null);
      setConnecting(true);

      try {
        const res = await fetch(`/api/cast/status/${encodeURIComponent(code)}`);
        const statusJson = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          active?: boolean;
          enabled?: boolean;
          error?: string;
        };
        if (!statusJson.active) {
          setConnecting(false);
          setConnectError(
            'No hay ninguna TV activa con ese código. Abre la app RiffanTV en la tele (pestaña Proyectar).'
          );
          return;
        }
        if (statusJson.enabled === false) {
          setConnecting(false);
          setConnectError('El receptor AirCast está pausado en la TV. Pulsa "Activar receptor".');
          return;
        }
      } catch {
        // Proceed to WS which also validates state
      }

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'CAST_SENDER_JOIN',
            payload: {
              code,
              senderId: senderIdRef.current,
              senderName: senderName.trim() || detectBrowserDeviceLabel(),
              browserInfo: navigator.userAgent.slice(0, 76),
            },
          })
        );
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data || '{}')) as {
            type?: string;
            payload?: Record<string, any>;
          };
          const p = msg.payload || {};

          if (msg.type === 'CAST_SESSION_READY') {
            connectedCodeRef.current = String(p.code || code);
            setConnecting(false);
            setConnectError(null);
            setConnectedTv({
              code: String(p.code || code),
              deviceName: String(p.deviceName || 'Smart TV'),
              platform: String(p.platform || 'tv'),
              supportsWebRtc: p.supportsWebRtc !== false,
            });
            try {
              const nextUrl = `/proyectar?code=${encodeURIComponent(code)}`;
              window.history.replaceState({}, '', nextUrl);
            } catch {
              // ignore
            }
          } else if (msg.type === 'CAST_ERROR') {
            setConnecting(false);
            setConnectError(String(p.error || 'Error de conexión con la TV.'));
            if (p.pausedByTv) {
              stopMirrorPipeline(false);
              setConnectedTv(null);
              connectedCodeRef.current = '';
            }
          } else if (msg.type === 'CAST_RECEIVER_DISCONNECTED') {
            stopMirrorPipeline(false);
            setConnectedTv(null);
            connectedCodeRef.current = '';
            setConnectError('El televisor se ha desconectado.');
          } else if (msg.type === 'CAST_SIGNAL') {
            const pc = pcRef.current;
            if (!pc) return;
            if (p.signalType === 'answer' && p.sdp) {
              void pc
                .setRemoteDescription(new RTCSessionDescription(p.sdp))
                .then(() => {
                  while (pendingIceRef.current.length > 0 && pcRef.current) {
                    const cand = pendingIceRef.current.shift();
                    if (cand) {
                      void pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                    }
                  }
                })
                .catch(() => {});
            } else if (p.signalType === 'ice' && p.candidate) {
              if (!pc.remoteDescription || !pc.remoteDescription.type) {
                pendingIceRef.current.push(p.candidate);
              } else {
                void pc.addIceCandidate(new RTCIceCandidate(p.candidate)).catch(() => {});
              }
            }
          } else if (msg.type === 'CAST_PLAYBACK_STATUS') {
            setTvStatus({
              activeKind: p.activeKind || 'idle',
              state: p.state || 'idle',
              title: p.title,
              currentTime: typeof p.currentTime === 'number' ? p.currentTime : 0,
              duration: typeof p.duration === 'number' ? p.duration : 0,
              paused: Boolean(p.paused),
              muted: Boolean(p.muted),
              volume: typeof p.volume === 'number' ? p.volume : 1,
              rotation: typeof p.rotation === 'number' ? p.rotation : 0,
              error: p.error,
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setConnecting(false);
        setConnectError('No se pudo abrir la conexión en tiempo real con el servidor.');
      };

      ws.onclose = () => {
        if (connectedCodeRef.current) {
          stopMirrorPipeline(false);
        }
      };
    },
    [codeInput, senderName, stopMirrorPipeline]
  );

  // Auto-connect if arrived via QR (?code=XXXX)
  useEffect(() => {
    if (cleanInitial.length === 4) {
      void handleConnect(cleanInitial);
    }
    return () => {
      stopMirrorPipeline(true);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && connectedCodeRef.current) {
        try {
          wsRef.current.send(
            JSON.stringify({
              type: 'CAST_SENDER_LEAVE',
              payload: { code: connectedCodeRef.current, senderId: senderIdRef.current },
            })
          );
        } catch {
          // ignore
        }
      }
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attach local preview video whenever stream changes
  useEffect(() => {
    if (localPreviewVideoRef.current && streamRef.current) {
      localPreviewVideoRef.current.srcObject = streamRef.current;
    }
  }, [mirrorState, mirrorKind]);

  const startLiveStreamToTv = useCallback(
    async (kind: 'screen' | 'camera', facingOverride?: 'user' | 'environment') => {
      if (!connectedTv) return;
      stopMirrorPipeline(false);
      setMirrorNotice(null);
      setMirrorState('starting');
      setMirrorKind(kind);

      try {
        let stream: MediaStream;
        if (kind === 'screen') {
          const widthConstraint = screenQuality === '1080p' ? 1920 : 1280;
          const heightConstraint = screenQuality === '1080p' ? 1080 : 720;
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: widthConstraint },
              height: { ideal: heightConstraint },
              frameRate: { ideal: 30, max: 30 },
            },
            audio: includeAudio,
          });
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: facingOverride || cameraFacing,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: true,
          });
        }

        streamRef.current = stream;
        if (localPreviewVideoRef.current) {
          localPreviewVideoRef.current.srcObject = stream;
        }

        // Stop neatly if browser native "Stop sharing" pill is clicked
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            stopMirrorPipeline(true);
          };
        }

        sendWs('CAST_MEDIA_EVENT', {
          code: connectedTv.code,
          senderId: senderIdRef.current,
          action: 'mirror_start',
          kind,
          hasAudio: stream.getAudioTracks().length > 0,
          senderName,
        });

        if (!connectedTv.supportsWebRtc || typeof RTCPeerConnection === 'undefined') {
          startCanvasFallbackLoop(stream);
          return;
        }

        const pc = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        });
        pcRef.current = pc;

        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            sendWs('CAST_SIGNAL', {
              code: connectedTv.code,
              senderId: senderIdRef.current,
              signalType: 'ice',
              candidate: {
                candidate: ev.candidate.candidate,
                sdpMid: ev.candidate.sdpMid,
                sdpMLineIndex: ev.candidate.sdpMLineIndex,
                usernameFragment: ev.candidate.usernameFragment,
              },
            });
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (!pcRef.current) return;
          const st = pcRef.current.iceConnectionState;
          if (st === 'connected' || st === 'completed') {
            if (webrtcFallbackTimerRef.current) {
              window.clearTimeout(webrtcFallbackTimerRef.current);
              webrtcFallbackTimerRef.current = null;
            }
            setMirrorState('webrtc');
            setMirrorNotice(null);
          } else if (st === 'failed') {
            if (streamRef.current) {
              startCanvasFallbackLoop(streamRef.current);
            }
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        setMirrorState('webrtc');
        sendWs('CAST_SIGNAL', {
          code: connectedTv.code,
          senderId: senderIdRef.current,
          signalType: 'offer',
          sdp: {
            type: offer.type,
            sdp: offer.sdp,
          },
        });

        // Automatic fallback to adaptive WS frames if NAT prevents WebRTC within 5.5s
        webrtcFallbackTimerRef.current = window.setTimeout(() => {
          const curPc = pcRef.current;
          if (
            curPc &&
            curPc.iceConnectionState !== 'connected' &&
            curPc.iceConnectionState !== 'completed' &&
            streamRef.current
          ) {
            startCanvasFallbackLoop(streamRef.current);
          }
        }, 5500);
      } catch (err) {
        stopMirrorPipeline(false);
        const msg = err instanceof Error ? err.message : '';
        if (/Permission|NotAllowed|Abort/i.test(msg)) {
          setMirrorNotice('Has cancelado la selección de pantalla o cámara.');
        } else {
          setMirrorNotice('No se pudo iniciar la captura en este navegador.');
        }
      }
    },
    [
      cameraFacing,
      connectedTv,
      includeAudio,
      screenQuality,
      senderName,
      sendWs,
      startCanvasFallbackLoop,
      stopMirrorPipeline,
    ]
  );

  // Photos handlers
  const sendPhotoToTv = useCallback(
    (index: number, itemsOverride?: CastPhotoItem[], rotationOverride?: number) => {
      if (!connectedTv) return;
      const list = itemsOverride || photos;
      const target = list[index];
      if (!target || !target.remoteUrl) return;
      setActivePhotoIndex(index);
      const nextRot = typeof rotationOverride === 'number' ? rotationOverride : 0;
      setPhotoRotation(nextRot);
      sendWs('CAST_MEDIA_EVENT', {
        code: connectedTv.code,
        senderId: senderIdRef.current,
        action: 'show_photo',
        kind: 'photo',
        mediaUrl: target.remoteUrl,
        title: target.name,
        index,
        total: list.length,
        rotation: nextRot,
        senderName,
      });
    },
    [connectedTv, photos, senderName, sendWs]
  );

  const handlePhotoFilesSelected = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || !fileList.length || !connectedTv) return;
      const chosen = Array.from(fileList).slice(0, 24);
      const added: CastPhotoItem[] = chosen.map((file, idx) => ({
        id: `ph_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        uploading: true,
        progress: 5,
      }));
      setPhotos((prev) => [...prev, ...added]);

      let autoShownFirst = false;
      for (let i = 0; i < chosen.length; i++) {
        const file = chosen[i];
        const entryId = added[i].id;
        try {
          const normalized = await normalizePhotoForTv(file);
          const uploaded = await uploadMediaWithProgress(
            connectedTv.code,
            normalized.blob,
            normalized.fileName,
            normalized.mimeType,
            (pct) => {
              setPhotos((prev) =>
                prev.map((p) => (p.id === entryId ? { ...p, progress: pct } : p))
              );
            }
          );
          let resolvedIndex = -1;
          let updatedSnapshot: CastPhotoItem[] = [];
          setPhotos((prev) => {
            updatedSnapshot = prev.map((p, idx) => {
              if (p.id === entryId) {
                resolvedIndex = idx;
                return {
                  ...p,
                  uploading: false,
                  progress: 100,
                  remoteUrl: uploaded.mediaUrl,
                  mediaId: uploaded.mediaId,
                };
              }
              return p;
            });
            return updatedSnapshot;
          });
          if (!autoShownFirst && resolvedIndex >= 0) {
            autoShownFirst = true;
            sendPhotoToTv(resolvedIndex, updatedSnapshot, 0);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Error al subir foto';
          setPhotos((prev) =>
            prev.map((p) =>
              p.id === entryId ? { ...p, uploading: false, error: msg } : p
            )
          );
        }
      }
    },
    [connectedTv, sendPhotoToTv]
  );

  // Auto slideshow effect
  useEffect(() => {
    if (!slideshowOn || !connectedTv || photos.length < 2) return;
    const timer = window.setInterval(() => {
      const readyIndices = photos
        .map((p, idx) => (p.remoteUrl ? idx : -1))
        .filter((idx) => idx >= 0);
      if (readyIndices.length < 2) return;
      const curPos = readyIndices.indexOf(activePhotoIndex);
      const nextIdx = readyIndices[(curPos + 1) % readyIndices.length];
      sendPhotoToTv(nextIdx, photos, 0);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activePhotoIndex, connectedTv, photos, sendPhotoToTv, slideshowOn]);

  // Video & Audio upload handlers
  const playMediaItemOnTv = useCallback(
    (item: CastMediaItem) => {
      if (!connectedTv || !item.remoteUrl) return;
      stopMirrorPipeline(false);
      setActiveMediaId(item.id);
      sendWs('CAST_MEDIA_EVENT', {
        code: connectedTv.code,
        senderId: senderIdRef.current,
        action: 'play_media',
        kind: item.kind,
        mediaUrl: item.remoteUrl,
        mimeType: item.mimeType,
        title: item.name,
        senderName,
      });
    },
    [connectedTv, senderName, sendWs, stopMirrorPipeline]
  );

  const handleMediaFilesSelected = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || !fileList.length || !connectedTv) return;
      const chosen = Array.from(fileList).slice(0, 12);
      const added: CastMediaItem[] = chosen.map((file, idx) => {
        const isAudio =
          file.type.startsWith('audio/') ||
          /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(file.name);
        return {
          id: `md_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          kind: isAudio ? 'audio' : 'video',
          mimeType: file.type || (isAudio ? 'audio/mpeg' : 'video/mp4'),
          size: file.size,
          uploading: true,
          progress: 2,
        };
      });
      setMediaQueue((prev) => [...prev, ...added]);

      let startedFirst = false;
      for (let i = 0; i < chosen.length; i++) {
        const file = chosen[i];
        const draft = added[i];
        try {
          const uploaded = await uploadMediaWithProgress(
            connectedTv.code,
            file,
            file.name,
            draft.mimeType,
            (pct) => {
              setMediaQueue((prev) =>
                prev.map((m) => (m.id === draft.id ? { ...m, progress: pct } : m))
              );
            }
          );
          const readyItem: CastMediaItem = {
            ...draft,
            uploading: false,
            progress: 100,
            remoteUrl: uploaded.mediaUrl,
            mediaId: uploaded.mediaId,
            mimeType: uploaded.mimeType,
          };
          setMediaQueue((prev) => prev.map((m) => (m.id === draft.id ? readyItem : m)));
          if (!startedFirst) {
            startedFirst = true;
            playMediaItemOnTv(readyItem);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Error al subir archivo';
          setMediaQueue((prev) =>
            prev.map((m) =>
              m.id === draft.id ? { ...m, uploading: false, error: msg } : m
            )
          );
        }
      }
    },
    [connectedTv, playMediaItemOnTv]
  );

  const sendControl = useCallback(
    (
      cmd: 'play' | 'pause' | 'toggle_play' | 'seek' | 'seek_delta' | 'volume' | 'mute' | 'unmute' | 'rotate' | 'stop',
      value?: number
    ) => {
      if (!connectedTv) return;
      sendWs('CAST_MEDIA_EVENT', {
        code: connectedTv.code,
        senderId: senderIdRef.current,
        action: 'control',
        cmd,
        value,
      });
    },
    [connectedTv, sendWs]
  );

  const handleSendWebUrl = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!connectedTv) return;
      const trimmed = webUrlInput.trim();
      if (!/^https?:\/\/\S+/i.test(trimmed)) {
        setWebFeedback('Introduce un enlace completo que empiece por http:// o https://');
        return;
      }
      setWebFeedback(null);
      stopMirrorPipeline(false);
      sendWs('CAST_MEDIA_EVENT', {
        code: connectedTv.code,
        senderId: senderIdRef.current,
        action: 'play_url',
        kind: 'url',
        mediaUrl: trimmed,
        title: webTitleInput.trim() || 'Enlace web desde navegador',
        senderName,
      });
      setWebFeedback('Enlace enviado al televisor.');
    },
    [connectedTv, senderName, sendWs, stopMirrorPipeline, webTitleInput, webUrlInput]
  );

  const handleDisconnect = useCallback(() => {
    setSlideshowOn(false);
    stopMirrorPipeline(true);
    if (connectedCodeRef.current) {
      sendWs('CAST_SENDER_LEAVE', {
        code: connectedCodeRef.current,
        senderId: senderIdRef.current,
      });
    }
    wsRef.current?.close();
    wsRef.current = null;
    connectedCodeRef.current = '';
    setConnectedTv(null);
    setTvStatus({ activeKind: 'idle', state: 'idle' });
  }, [sendWs, stopMirrorPipeline]);

  const effectiveTime = seekDraft !== null ? seekDraft : Number(tvStatus.currentTime || 0);
  const totalDur = Number(tvStatus.duration || 0);

  return (
    <div className="min-h-[100dvh] w-full bg-[#000000] text-[#FAFAFA] flex flex-col">
      {/* Compact Sticky Top Bar (< 10% viewport height) */}
      <header className="sticky top-0 z-30 h-14 px-3 sm:px-6 bg-[#07070B]/95 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="min-h-11 min-w-11 px-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-white flex items-center justify-center gap-1.5 text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors"
            aria-label="Volver"
          >
            <RiffanBackIcon size={18} />
            <span className="hidden sm:inline">Volver</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
              Proyectar a TV
            </h1>
          </div>
        </div>

        {connectedTv ? (
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-400/30 text-xs font-bold text-emerald-200 whitespace-nowrap">
              <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {connectedTv.deviceName} · {connectedTv.code}
              </span>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="min-h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-rose-500/20 border border-white/[0.12] hover:border-rose-400/40 text-xs font-bold text-zinc-200 whitespace-nowrap cursor-pointer transition-colors"
            >
              Desconectar
            </button>
          </div>
        ) : (
          <span className="text-xs font-semibold text-zinc-400 whitespace-nowrap">
            Sin sesión activa
          </span>
        )}
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-12">
        {!connectedTv ? (
          /* PAIRING / CONNECT SCREEN */
          <div className="max-w-xl mx-auto mt-4 sm:mt-8">
            <div className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 sm:p-7 space-y-6 shadow-2xl">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 text-[#A78BFA] text-xs font-extrabold uppercase tracking-wider">
                  <Cast className="w-4 h-4 shrink-0" />
                  <span>AirCast Universal desde tu navegador</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  Conecta con tu televisor
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Abre <strong className="text-white">RiffanTV</strong> en tu Samsung Tizen TV o navegador del televisor y entra en la pestaña <strong className="text-white">Proyectar</strong> para ver el código de 4 dígitos.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleConnect();
                }}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label htmlFor="cast-code-input" className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Código de la TV (4 dígitos)
                  </label>
                  <input
                    id="cast-code-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="0000"
                    className="w-full h-14 px-4 rounded-xl bg-black border border-white/[0.16] focus:border-[#9146FF] focus:outline-none text-center font-mono text-2xl sm:text-3xl font-black tracking-[0.45em] text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cast-device-name" className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Nombre de este dispositivo
                  </label>
                  <input
                    id="cast-device-name"
                    type="text"
                    maxLength={40}
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Mi móvil o portátil"
                    className="w-full min-h-11 px-3.5 rounded-xl bg-black border border-white/[0.14] focus:border-[#9146FF] focus:outline-none text-base text-white"
                  />
                </div>

                {connectError && (
                  <div className="rounded-xl bg-rose-500/12 border border-rose-400/35 px-3.5 py-2.5 text-sm text-rose-200 leading-snug">
                    {connectError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={connecting || codeInput.length !== 4}
                  className="w-full min-h-12 px-5 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] disabled:opacity-40 text-white text-base font-extrabold whitespace-nowrap cursor-pointer transition-colors"
                >
                  {connecting ? 'Conectando con TV...' : 'Conectar con la TV'}
                </button>
              </form>

              <div className="pt-4 border-t border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs text-zinc-300">
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3 flex flex-col gap-1.5">
                  <Monitor className="w-4 h-4 text-[#A78BFA]" />
                  <span className="font-bold text-white">Pantalla</span>
                  <span className="text-[11px] text-zinc-400">PC y Android</span>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3 flex flex-col gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#A78BFA]" />
                  <span className="font-bold text-white">Fotos</span>
                  <span className="text-[11px] text-zinc-400">Todos los móviles</span>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3 flex flex-col gap-1.5">
                  <Film className="w-4 h-4 text-[#A78BFA]" />
                  <span className="font-bold text-white">Vídeos</span>
                  <span className="text-[11px] text-zinc-400">MP4, MOV, WebM</span>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-3 flex flex-col gap-1.5">
                  <Music className="w-4 h-4 text-[#A78BFA]" />
                  <span className="font-bold text-white">Música</span>
                  <span className="text-[11px] text-zinc-400">MP3, M4A, WAV</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* CONNECTED STUDIO WORKSPACE */
          <div className="space-y-5">
            {/* Compact Tab Selector */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveTab('screen')}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'screen'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-[#0D0D14] border border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>Pantalla</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('photos')}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'photos'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-[#0D0D14] border border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>Fotos</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('media')}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'media'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-[#0D0D14] border border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <Film className="w-4 h-4 shrink-0" />
                <span>Vídeo y Música</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'camera'
                    ? 'bg-[#9146FF] text-white'
                    : 'bg-[#0D0D14] border border-white/[0.1] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Cámara y Web</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT WORKSPACE COLUMN */}
              <div className="lg:col-span-7 space-y-4">
                {activeTab === 'screen' && (
                  <section className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-4">
                    <div>
                      <h2 className="text-xl font-extrabold text-white">Duplicar pantalla en la TV</h2>
                      <p className="text-sm text-zinc-400 mt-1">
                        Comparte una pestaña, ventana o toda la pantalla con sonido en directo.
                      </p>
                    </div>

                    {!canScreenCapture ? (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-2 text-sm text-amber-100">
                        <p className="font-bold">
                          {isIos
                            ? 'Safari en iPhone y iPad no permite capturar la pantalla desde una web.'
                            : 'Este navegador no admite captura de pantalla web.'}
                        </p>
                        <p className="text-xs text-amber-200/90 leading-relaxed">
                          Desde este navegador sí puedes enviar directamente <strong>Fotos</strong>, <strong>Vídeos</strong>, <strong>Música</strong>, <strong>Cámara en vivo</strong> y <strong>Enlaces web / YouTube</strong>. Para duplicar pantalla completa usa Chrome/Edge en ordenador o Android.
                        </p>
                        <div className="pt-1 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveTab('photos')}
                            className="min-h-10 px-3.5 rounded-lg bg-white text-black text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            Enviar Fotos
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('media')}
                            className="min-h-10 px-3.5 rounded-lg bg-white/[0.12] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            Enviar Vídeos o Música
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="p-3 rounded-xl bg-black border border-white/[0.09] space-y-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                              Calidad de emisión
                            </span>
                            <div className="flex gap-2">
                              {(['720p', '1080p'] as const).map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  disabled={mirrorState !== 'idle'}
                                  onClick={() => setScreenQuality(q)}
                                  className={`flex-1 min-h-10 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                                    screenQuality === q
                                      ? 'bg-[#9146FF] text-white'
                                      : 'bg-white/[0.06] text-zinc-300'
                                  }`}
                                >
                                  {q} HD
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-black border border-white/[0.09] space-y-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                              Audio del sistema / pestaña
                            </span>
                            <button
                              type="button"
                              disabled={mirrorState !== 'idle'}
                              onClick={() => setIncludeAudio((v) => !v)}
                              className={`w-full min-h-10 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                                includeAudio
                                  ? 'bg-emerald-500/18 border border-emerald-400/40 text-emerald-200'
                                  : 'bg-white/[0.06] text-zinc-300'
                              }`}
                            >
                              {includeAudio ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                              <span>{includeAudio ? 'Con sonido incluido' : 'Solo imagen (sin audio)'}</span>
                            </button>
                          </div>
                        </div>

                        {mirrorNotice && (
                          <div className="rounded-xl bg-white/[0.07] border border-white/[0.14] px-3.5 py-2.5 text-xs text-zinc-200">
                            {mirrorNotice}
                          </div>
                        )}

                        {mirrorState !== 'idle' && mirrorKind === 'screen' ? (
                          <div className="space-y-3">
                            <div className="relative rounded-xl overflow-hidden bg-black border border-[#9146FF]/40 aspect-video">
                              <video
                                ref={localPreviewVideoRef}
                                muted
                                playsInline
                                autoPlay
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                onClick={() => stopMirrorPipeline(true)}
                                className="flex-1 min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                              >
                                <Square className="w-4 h-4" />
                                <span>Detener pantalla</span>
                              </button>
                              {mirrorState === 'webrtc' && streamRef.current && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (streamRef.current) startCanvasFallbackLoop(streamRef.current);
                                  }}
                                  className="min-h-11 px-4 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-xs font-bold text-zinc-100 whitespace-nowrap cursor-pointer"
                                >
                                  ¿Pantalla en negro? Modo compatibilidad
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void startLiveStreamToTv('screen')}
                            className="w-full min-h-12 px-5 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-white text-base font-extrabold flex items-center justify-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Monitor className="w-5 h-5" />
                            <span>Compartir pantalla en la TV</span>
                          </button>
                        )}
                      </>
                    )}
                  </section>
                )}

                {activeTab === 'photos' && (
                  <section className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-extrabold text-white">Fotos en la TV</h2>
                        <p className="text-sm text-zinc-400 mt-1">
                          Elige una o varias fotos de tu galería para verlas en gran formato.
                        </p>
                      </div>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handlePhotoFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="min-h-11 px-4 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Elegir fotos</span>
                      </button>
                    </div>

                    {photos.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="w-full py-10 px-4 rounded-xl border-2 border-dashed border-white/[0.16] hover:border-[#9146FF] bg-black/50 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors"
                      >
                        <ImageIcon className="w-8 h-8 text-[#A78BFA]" />
                        <span className="text-sm font-bold text-white">
                          Toca aquí para seleccionar fotos del móvil u ordenador
                        </span>
                        <span className="text-xs text-zinc-400">
                          JPG, PNG, WebP o HEIC (optimizadas automáticamente para la TV)
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-4">
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                          {photos.map((photo, idx) => {
                            const isActive = idx === activePhotoIndex;
                            return (
                              <button
                                key={photo.id}
                                type="button"
                                disabled={!photo.remoteUrl}
                                onClick={() => sendPhotoToTv(idx, photos, 0)}
                                className={`relative aspect-square rounded-xl overflow-hidden bg-black border-2 cursor-pointer transition-all ${
                                  isActive
                                    ? 'border-[#9146FF]'
                                    : 'border-white/[0.1] hover:border-white/40'
                                }`}
                              >
                                <img
                                  src={photo.previewUrl}
                                  alt={photo.name}
                                  className="w-full h-full object-cover"
                                />
                                {photo.uploading && (
                                  <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs font-extrabold text-white tabular-nums">
                                    {photo.progress}%
                                  </div>
                                )}
                                {photo.error && (
                                  <div className="absolute inset-0 bg-rose-950/85 p-1.5 flex items-center justify-center text-[10px] font-bold text-rose-200 text-center">
                                    Error
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={photos.length < 2}
                            onClick={() => {
                              const prevIdx = (activePhotoIndex - 1 + photos.length) % photos.length;
                              sendPhotoToTv(prevIdx, photos, 0);
                            }}
                            className="min-h-11 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                            <span>Anterior</span>
                          </button>
                          <button
                            type="button"
                            disabled={photos.length < 2}
                            onClick={() => {
                              const nextIdx = (activePhotoIndex + 1) % photos.length;
                              sendPhotoToTv(nextIdx, photos, 0);
                            }}
                            className="min-h-11 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <span>Siguiente</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={activePhotoIndex < 0}
                            onClick={() => {
                              const nextRot = (photoRotation + 90) % 360;
                              setPhotoRotation(nextRot);
                              sendControl('rotate', nextRot);
                            }}
                            className="min-h-11 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-35 text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <RotateCw className="w-4 h-4" />
                            <span>Girar 90°</span>
                          </button>
                          <button
                            type="button"
                            disabled={photos.length < 2}
                            onClick={() => setSlideshowOn((v) => !v)}
                            className={`min-h-11 px-3.5 rounded-xl text-sm font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                              slideshowOn
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 disabled:opacity-35'
                            }`}
                          >
                            {slideshowOn ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                            <span>{slideshowOn ? 'Pausar pase' : 'Pase auto (5s)'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {activeTab === 'media' && (
                  <section className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-extrabold text-white">Vídeos y Música locales</h2>
                        <p className="text-sm text-zinc-400 mt-1">
                          Envía archivos desde tu dispositivo hasta 350 MB con control total de reproducción.
                        </p>
                      </div>
                      <input
                        ref={mediaInputRef}
                        type="file"
                        accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.mp3,.m4a,.wav,.ogg,.flac"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleMediaFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => mediaInputRef.current?.click()}
                        className="min-h-11 px-4 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Elegir archivos</span>
                      </button>
                    </div>

                    {mediaQueue.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => mediaInputRef.current?.click()}
                        className="w-full py-10 px-4 rounded-xl border-2 border-dashed border-white/[0.16] hover:border-[#9146FF] bg-black/50 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 text-[#A78BFA]">
                          <Film className="w-7 h-7" />
                          <Music className="w-7 h-7" />
                        </div>
                        <span className="text-sm font-bold text-white">
                          Seleccionar vídeos o canciones del dispositivo
                        </span>
                        <span className="text-xs text-zinc-400">
                          MP4, MOV, WebM, MP3, M4A, WAV
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-2.5">
                        {mediaQueue.map((item) => {
                          const isCurrent = item.id === activeMediaId;
                          return (
                            <div
                              key={item.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                                isCurrent
                                  ? 'bg-[#9146FF]/15 border-[#9146FF]/60'
                                  : 'bg-black/60 border-white/[0.09]'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="w-10 h-10 rounded-lg bg-white/[0.07] flex items-center justify-center shrink-0 text-[#A78BFA]">
                                  {item.kind === 'audio' ? (
                                    <Music className="w-5 h-5" />
                                  ) : (
                                    <Film className="w-5 h-5" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-bold text-white truncate">
                                    {item.name}
                                  </div>
                                  <div className="text-xs text-zinc-400 tabular-nums">
                                    {item.uploading
                                      ? `Subiendo ${item.progress}% · ${formatBytes(item.size)}`
                                      : item.error
                                      ? item.error
                                      : `${item.kind === 'audio' ? 'Música' : 'Vídeo'} · ${formatBytes(item.size)}`}
                                  </div>
                                  {item.uploading && (
                                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                      <div
                                        className="h-full bg-[#9146FF] transition-all"
                                        style={{ width: `${item.progress}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={!item.remoteUrl}
                                  onClick={() => playMediaItemOnTv(item)}
                                  className="min-h-10 px-3.5 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-35 text-black text-xs font-extrabold whitespace-nowrap cursor-pointer"
                                >
                                  {isCurrent ? 'En TV' : 'Reproducir'}
                                </button>
                                <button
                                  type="button"
                                  aria-label="Eliminar archivo"
                                  onClick={() => {
                                    if (item.mediaId) {
                                      void fetch(`/api/cast/media/${encodeURIComponent(item.mediaId)}`, {
                                        method: 'DELETE',
                                      }).catch(() => {});
                                    }
                                    setMediaQueue((prev) => prev.filter((m) => m.id !== item.id));
                                  }}
                                  className="min-h-10 min-w-10 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-200 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {activeTab === 'camera' && (
                  <div className="space-y-4">
                    <section className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-4">
                      <div>
                        <h2 className="text-xl font-extrabold text-white">Cámara en directo</h2>
                        <p className="text-sm text-zinc-400 mt-1">
                          Envía la cámara y el micrófono de tu dispositivo directamente al televisor.
                        </p>
                      </div>

                      {!canCameraCapture ? (
                        <div className="rounded-xl bg-white/[0.06] p-3 text-xs text-zinc-300">
                          Este navegador no permite acceso a la cámara.
                        </div>
                      ) : mirrorState !== 'idle' && mirrorKind === 'camera' ? (
                        <div className="space-y-3">
                          <div className="relative rounded-xl overflow-hidden bg-black border border-[#9146FF]/40 aspect-video">
                            <video
                              ref={localPreviewVideoRef}
                              muted
                              playsInline
                              autoPlay
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                const next = cameraFacing === 'environment' ? 'user' : 'environment';
                                setCameraFacing(next);
                                void startLiveStreamToTv('camera', next);
                              }}
                              className="min-h-11 px-4 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] text-white text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                            >
                              <SwitchCamera className="w-4 h-4" />
                              <span>Cambiar cámara</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => stopMirrorPipeline(true)}
                              className="flex-1 min-h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                            >
                              <Square className="w-4 h-4" />
                              <span>Detener cámara</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              const next = cameraFacing === 'environment' ? 'user' : 'environment';
                              setCameraFacing(next);
                            }}
                            className="min-h-11 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-sm font-bold text-white flex items-center gap-2 whitespace-nowrap cursor-pointer"
                          >
                            <SwitchCamera className="w-4 h-4" />
                            <span>{cameraFacing === 'environment' ? 'Cámara trasera' : 'Cámara frontal'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void startLiveStreamToTv('camera')}
                            className="flex-1 min-h-11 px-5 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-white text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Iniciar cámara en TV</span>
                          </button>
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-3.5">
                      <div className="flex items-center gap-2">
                        <Link2 className="w-5 h-5 text-[#A78BFA]" />
                        <h3 className="text-lg font-extrabold text-white">Enviar enlace web o YouTube</h3>
                      </div>
                      <form onSubmit={handleSendWebUrl} className="space-y-3">
                        <input
                          type="url"
                          value={webUrlInput}
                          onChange={(e) => setWebUrlInput(e.target.value)}
                          placeholder="https://www.youtube.com/watch?v=... o enlace MP4 / M3U8"
                          className="w-full min-h-11 px-3.5 rounded-xl bg-black border border-white/[0.14] focus:border-[#9146FF] focus:outline-none text-base text-white"
                        />
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            value={webTitleInput}
                            onChange={(e) => setWebTitleInput(e.target.value)}
                            placeholder="Título opcional"
                            className="flex-1 min-h-11 px-3.5 rounded-xl bg-black border border-white/[0.14] focus:border-[#9146FF] focus:outline-none text-base text-white"
                          />
                          <button
                            type="submit"
                            className="min-h-11 px-5 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-extrabold whitespace-nowrap cursor-pointer"
                          >
                            Reproducir en TV
                          </button>
                        </div>
                        {webFeedback && (
                          <div className="text-xs font-semibold text-zinc-200">{webFeedback}</div>
                        )}
                      </form>
                    </section>
                  </div>
                )}
              </div>

              {/* RIGHT CONTROL PANEL (WHAT'S ON TV + REMOTE TRANSPORT) */}
              <aside className="lg:col-span-5 rounded-2xl bg-[#0D0D14] border border-white/[0.1] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#A78BFA]">
                      MANDO EN TIEMPO REAL
                    </div>
                    <h3 className="text-lg font-extrabold text-white">
                      {connectedTv.deviceName}
                    </h3>
                  </div>
                  <span className="text-xs font-mono font-bold text-zinc-300 bg-white/[0.07] px-2.5 py-1 rounded-lg">
                    {connectedTv.code}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-black border border-white/[0.08] space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    En pantalla ahora
                  </div>
                  <div className="text-sm font-bold text-white truncate">
                    {tvStatus.state === 'idle'
                      ? 'Esperando contenido'
                      : tvStatus.title || 'Proyectando en TV'}
                  </div>
                  {tvStatus.error && (
                    <div className="text-xs text-rose-300">{tvStatus.error}</div>
                  )}
                </div>

                {(tvStatus.activeKind === 'video' || tvStatus.activeKind === 'audio') &&
                  tvStatus.state !== 'idle' && (
                    <div className="space-y-3">
                      {totalDur > 0 && (
                        <div className="space-y-1.5">
                          <input
                            type="range"
                            min={0}
                            max={totalDur}
                            value={Math.min(totalDur, effectiveTime)}
                            onChange={(e) => setSeekDraft(Number(e.target.value))}
                            onMouseUp={() => {
                              if (seekDraft !== null) {
                                sendControl('seek', seekDraft);
                                setSeekDraft(null);
                              }
                            }}
                            onTouchEnd={() => {
                              if (seekDraft !== null) {
                                sendControl('seek', seekDraft);
                                setSeekDraft(null);
                              }
                            }}
                            className="w-full accent-[#9146FF] cursor-pointer"
                          />
                          <div className="flex justify-between text-xs font-mono text-zinc-400 tabular-nums">
                            <span>{formatClock(effectiveTime)}</span>
                            <span>{formatClock(totalDur)}</span>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => sendControl('seek_delta', -10)}
                          className="min-h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <SkipBack className="w-4 h-4" />
                          <span>-10s</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => sendControl('toggle_play')}
                          className="min-h-11 rounded-xl bg-[#9146FF] hover:bg-[#7C3AED] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          {tvStatus.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                          <span>{tvStatus.paused ? 'Reanudar' : 'Pausar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => sendControl('seek_delta', 10)}
                          className="min-h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <span>+10s</span>
                          <SkipForward className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => sendControl(tvStatus.muted ? 'unmute' : 'mute')}
                          className="min-h-10 min-w-10 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
                          aria-label={tvStatus.muted ? 'Activar sonido' : 'Silenciar'}
                        >
                          {tvStatus.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={tvStatus.muted ? 0 : Math.round((tvStatus.volume ?? 1) * 100)}
                          onChange={(e) => sendControl('volume', Number(e.target.value) / 100)}
                          className="flex-1 accent-[#9146FF] cursor-pointer"
                          aria-label="Volumen de la TV"
                        />
                      </div>
                    </div>
                  )}

                {tvStatus.state !== 'idle' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlideshowOn(false);
                      stopMirrorPipeline(true);
                      sendControl('stop');
                    }}
                    className="w-full min-h-11 px-4 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Square className="w-4 h-4" />
                    <span>Quitar de la TV</span>
                  </button>
                )}

                <p className="text-xs text-zinc-400 leading-relaxed pt-1 border-t border-white/[0.07]">
                  Los archivos compartidos se borran automáticamente tras 45 minutos sin uso.
                </p>
              </aside>
            </div>
          </div>
        )}
      </main>

      {/* Hidden video element used to draw frames during compatibility canvas fallback */}
      <video ref={hiddenCaptureVideoRef} muted playsInline autoPlay className="hidden" />
    </div>
  );
};

export default BrowserCastSenderPage;
