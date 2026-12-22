import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  Glasses,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Orbit,
  RotateCcw,
  Send,
  Settings2,
  Sun,
  Sunrise,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ChatMessage, Participant, VideoState } from '../../types';
import type { GameVoiceChatState } from '../../hooks/useGameVoiceChat';
import {
  STADIUM_LIGHTING_MODES,
  STADIUM_QUALITY_TIERS,
  computeSeatProximityGain,
  getStadiumSeatById,
  getStadiumSeats,
  type StadiumHeadLookPayload,
  type StadiumLightingMode,
  type StadiumQualityTier,
  type StadiumReactionRecord,
  type StadiumReactionType,
  type StadiumRoomState,
} from '../../shared/stadiumMode';
import { socketService } from '../../services/socket';
import {
  createStadiumEngine,
  type StadiumCameraMode,
  type StadiumEngineDiagnostics,
  type StadiumEngineHandle,
} from './stadiumEngine';

export interface StadiumModeOverlayProps {
  roomName: string;
  currentUser: Participant;
  isHost: boolean;
  participants: Participant[];
  messages: ChatMessage[];
  videoState: VideoState;
  stadiumState: StadiumRoomState;
  lastReaction: StadiumReactionRecord | null;
  stadiumNotice: string | null;
  peerHeadLooksRef: React.MutableRefObject<Record<string, StadiumHeadLookPayload>>;
  voiceChat?: GameVoiceChatState;
  onSendMessage: (text: string) => void;
  onExitLocal: () => void;
}

type OpenPanel = 'seats' | 'audio' | 'quality' | 'chat' | null;

const LIGHTING_LABELS: Record<StadiumLightingMode, string> = {
  day: 'Día',
  sunset: 'Atardecer',
  night: 'Noche',
};

const QUALITY_LABELS: Record<StadiumQualityTier, string> = {
  auto: 'Auto',
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  ultra: 'Ultra',
};

export const StadiumModeOverlay: React.FC<StadiumModeOverlayProps> = ({
  roomName,
  currentUser,
  isHost,
  participants,
  messages,
  videoState,
  stadiumState,
  lastReaction,
  stadiumNotice,
  peerHeadLooksRef,
  voiceChat,
  onSendMessage,
  onExitLocal,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const cssHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StadiumEngineHandle | null>(null);
  const lastHandledReactionIdRef = useRef<string>('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showLookPad, setShowLookPad] = useState(true);
  const [cameraMode, setCameraMode] = useState<StadiumCameraMode>('seat');
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [gyroActive, setGyroActive] = useState(false);
  const [qualityTier, setQualityTier] = useState<StadiumQualityTier>('auto');
  const [ambientVolume, setAmbientVolume] = useState(0.32);
  const [ambientMuted, setAmbientMuted] = useState(false);
  const [matchVolume, setMatchVolume] = useState(0.85);
  const [matchMuted, setMatchMuted] = useState(false);
  const [proximityVoice, setProximityVoice] = useState(true);
  const [chatDraft, setChatDraft] = useState('');
  const [inlineToast, setInlineToast] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<StadiumEngineDiagnostics>({
    fps: 60,
    isSoftwareGl: false,
    effectiveQuality: 'high',
    xrSupported: false,
    xrActive: false,
    screenStatus: { mode: 'standby', vrCompatible: true, notice: null },
  });

  const allSeats = useMemo(() => getStadiumSeats(), []);
  const selfSeatId = stadiumState.seats[currentUser.id] ?? null;
  const selfSeatDef = useMemo(() => getStadiumSeatById(selfSeatId), [selfSeatId]);

  const occupiedSeatToUser = useMemo(() => {
    const map = new Map<string, string>();
    for (const [uid, sid] of Object.entries(stadiumState.seats)) {
      if (participants.some((p) => p.id === uid)) {
        map.set(sid, uid);
      }
    }
    return map;
  }, [stadiumState.seats, participants]);

  const avatarParticipants = useMemo(() => {
    const speaking = new Set(voiceChat?.speakingUserIds ?? []);
    return participants
      .filter((p) => !p.name.includes('(TV)') && p.avatar !== '📺')
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color || '#22c55e',
        isHost: Boolean(p.isHost),
        seatId: stadiumState.seats[p.id] ?? '',
        isSelf: p.id === currentUser.id,
        isSpeaking: speaking.has(p.id),
      }))
      .filter((p) => Boolean(p.seatId));
  }, [participants, stadiumState.seats, currentUser.id, voiceChat?.speakingUserIds]);

  const showToast = useCallback((msg: string) => {
    setInlineToast(msg);
  }, []);

  useEffect(() => {
    if (!inlineToast) return;
    const t = window.setTimeout(() => setInlineToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [inlineToast]);

  // Mount Three.js stadium engine once
  useEffect(() => {
    const canvasHost = canvasHostRef.current;
    const cssHost = cssHostRef.current;
    if (!canvasHost || !cssHost) return;

    const handle = createStadiumEngine({
      container: canvasHost,
      cssContainer: cssHost,
      roomName,
      initialLighting: stadiumState.lighting,
      initialQuality: qualityTier,
      initialSeatId: selfSeatId,
      onPickSeat: (seatId) => {
        socketService.pickStadiumSeat(seatId);
      },
      onHeadLookChange: (yaw, pitch) => {
        socketService.sendStadiumLook(yaw, pitch);
      },
      onContextUnavailable: (reason) => {
        setFallbackError(reason);
      },
      onDiagnosticsChange: (diag) => {
        setDiagnostics(diag);
      },
    });

    if (!handle) {
      setFallbackError('WebGL no está disponible en este navegador.');
      return;
    }
    engineRef.current = handle;

    return () => {
      handle.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once per stadium session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync lighting preset from authoritative room state
  useEffect(() => {
    engineRef.current?.setLighting(stadiumState.lighting);
  }, [stadiumState.lighting]);

  // Sync selected seat & room avatars
  useEffect(() => {
    engineRef.current?.setSeat(selfSeatId);
    engineRef.current?.syncRoomState({
      roomName,
      participants: avatarParticipants,
      occupiedSeatToUser,
      selfSeatId,
      crowdSurgeUntilMs: stadiumState.crowdSurgeUntil ?? 0,
      waveStartedAtMs: stadiumState.waveStartedAt ?? 0,
      headLooks: peerHeadLooksRef.current,
    });
  }, [
    roomName,
    avatarParticipants,
    occupiedSeatToUser,
    selfSeatId,
    stadiumState.crowdSurgeUntil,
    stadiumState.waveStartedAt,
    peerHeadLooksRef,
  ]);

  // Sync live video / iframe playback state
  useEffect(() => {
    engineRef.current?.syncVideoState(videoState, socketService.serverClockOffsetMs);
  }, [videoState]);

  // Trigger synchronized reactions
  useEffect(() => {
    if (!lastReaction || lastReaction.id === lastHandledReactionIdRef.current) return;
    lastHandledReactionIdRef.current = lastReaction.id;
    engineRef.current?.triggerReaction(
      lastReaction.userId,
      lastReaction.kind,
      lastReaction.serverTime || Date.now()
    );
  }, [lastReaction]);

  // Sync audio & quality controls
  useEffect(() => {
    engineRef.current?.setAmbientVolume(ambientVolume);
    engineRef.current?.setAmbientMuted(ambientMuted);
  }, [ambientVolume, ambientMuted]);

  useEffect(() => {
    engineRef.current?.setMatchVolume(matchVolume);
    engineRef.current?.setMatchMuted(matchMuted);
  }, [matchVolume, matchMuted]);

  useEffect(() => {
    engineRef.current?.setQuality(qualityTier);
  }, [qualityTier]);

  useEffect(() => {
    engineRef.current?.setScreenZoom(isZoomed);
  }, [isZoomed]);

  useEffect(() => {
    engineRef.current?.setCameraMode(cameraMode);
    if (cameraMode === 'screen') setIsZoomed(true);
    else setIsZoomed(false);
  }, [cameraMode]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Scroll chat to latest message when drawer opens
  useEffect(() => {
    if (openPanel === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [openPanel, messages.length]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && rootRef.current?.requestFullscreen) {
        await rootRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Pantalla completa no disponible en este navegador.');
    }
  };

  const handleToggleGyro = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const next = await eng.setGyroEnabled(!gyroActive);
    setGyroActive(next);
    if (!gyroActive && !next) {
      showToast('Giroscopio no disponible o permiso denegado.');
    }
  };

  const handleToggleVr = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const res = await eng.toggleVrSession();
    if (res.message) showToast(res.message);
  };

  const handleSendReaction = (kind: StadiumReactionType) => {
    engineRef.current?.unlockAudio();
    socketService.sendStadiumReaction(kind);
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    onSendMessage(clean);
    setChatDraft('');
  };

  const handleExit = () => {
    if (isHost) {
      socketService.toggleStadiumMode(false);
    }
    onExitLocal();
  };

  const togglePanel = (panel: OpenPanel) => {
    setOpenPanel((curr) => (curr === panel ? null : panel));
  };

  const handleSelectCameraMode = (mode: StadiumCameraMode) => {
    setCameraMode(mode);
  };

  const handleNudgeLook = (dYaw: number, dPitch: number) => {
    engineRef.current?.nudgeLook(dYaw, dPitch);
  };

  const handleResetLook = () => {
    engineRef.current?.resetView();
    if (cameraMode === 'screen') setCameraMode('seat');
    setIsZoomed(false);
  };

  const seatsBySection = useMemo(() => {
    const groups = new Map<string, typeof allSeats>();
    for (const s of allSeats) {
      const existing = groups.get(s.sectionLabel) ?? [];
      groups.set(s.sectionLabel, [...existing, s]);
    }
    return Array.from(groups.entries());
  }, [allSeats]);

  // Proximity gain summary for voice popover
  const nearestFriendGain = useMemo(() => {
    const others = participants.filter((p) => p.id !== currentUser.id);
    if (others.length === 0 || !selfSeatId) return 100;
    let best = 0;
    for (const p of others) {
      const g = computeSeatProximityGain(selfSeatId, stadiumState.seats[p.id]);
      if (g > best) best = g;
    }
    return Math.round(best * 100);
  }, [participants, currentUser.id, selfSeatId, stadiumState.seats]);

  if (fallbackError) {
    return (
      <div className="fixed inset-0 z-[140] bg-[#080a0f] text-white flex flex-col items-center justify-center p-6">
        <img
          src="/assets/games/penalty/stadium_backdrop.jpg"
          alt="Estadio RiffanTV"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="relative max-w-md w-full rounded-2xl border border-white/15 bg-[#0b0e14]/92 p-6 text-center space-y-4">
          <h2 className="text-xl font-bold tracking-tight">Vista 2D de Estadio</h2>
          <p className="text-sm text-zinc-300 leading-relaxed">{fallbackError}</p>
          <p className="text-xs text-zinc-400">
            Tu sala, chat y reproducción siguen funcionando con normalidad en el modo clásico.
          </p>
          <button
            type="button"
            onClick={handleExit}
            className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm cursor-pointer transition-colors"
          >
            Volver a la sala clásica
          </button>
        </div>
      </div>
    );
  }

  const noticeBanner = stadiumNotice || inlineToast || diagnostics.screenStatus.notice;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[140] bg-[#05080f] text-white overflow-hidden select-none"
      role="dialog"
      aria-label="Modo Estadio 3D"
    >
      {/* 3D WebGL viewport */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />
      {/* Parallel CSS3D layer for iframe/YouTube sources */}
      <div ref={cssHostRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Single-line responsive top bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="min-w-0 px-2.5 py-1.5 rounded-lg bg-[#090d14]/90 border border-white/12 text-[11px] flex items-center gap-1.5 pointer-events-auto whitespace-nowrap">
          <span className="font-bold text-white truncate max-w-[100px] sm:max-w-[180px]">
            {roomName}
          </span>
          <span className="text-zinc-500">·</span>
          <span className="text-emerald-400 font-semibold tabular-nums truncate max-w-[108px] sm:max-w-none">
            {selfSeatDef ? selfSeatDef.label : 'Grada'}
          </span>
          <span className="hidden sm:inline text-zinc-500">·</span>
          <span className="hidden sm:inline text-zinc-300 tabular-nums">
            {avatarParticipants.length} en sala
          </span>
        </div>

        <button
          type="button"
          onClick={handleExit}
          className="h-9 px-3 rounded-lg bg-[#090d14]/90 hover:bg-[#171d28] border border-white/15 text-xs font-semibold text-zinc-100 flex items-center gap-1.5 pointer-events-auto cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>{isHost ? 'Cerrar' : 'Salir'}</span>
        </button>
      </div>

      {/* Camera perspective presets strip (Asiento / Pantalla / Campo / Órbita 3D) */}
      <div className="absolute top-14 left-3 z-20 flex items-center gap-1 p-1 rounded-lg bg-[#090d14]/90 border border-white/12 pointer-events-auto">
        {(
          [
            { id: 'seat', label: 'Asiento' },
            { id: 'screen', label: 'Pantalla' },
            { id: 'pitch', label: 'Campo' },
            { id: 'orbit', label: 'Órbita' },
          ] as ReadonlyArray<{ id: StadiumCameraMode; label: string }>
        ).map((cam) => {
          const active = cameraMode === cam.id;
          return (
            <button
              key={cam.id}
              type="button"
              onClick={() => handleSelectCameraMode(cam.id)}
              className={`h-7 px-2 sm:px-2.5 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-500 text-black'
                  : 'text-zinc-300 hover:bg-white/10 hover:text-white'
              }`}
              title={cam.id === 'orbit' ? 'Girar 360° alrededor del estadio' : `Vista: ${cam.label}`}
            >
              {cam.id === 'orbit' && <Orbit className="w-3 h-3" />}
              <span>{cam.label}</span>
            </button>
          );
        })}
      </div>

      {/* On-screen look/rotate pad (visible by default so users can always turn the view) */}
      {showLookPad && !dockCollapsed && !openPanel && (
        <div
          className="absolute bottom-32 sm:bottom-24 left-3 z-20 p-1.5 rounded-xl bg-[#090d14]/88 border border-white/12 grid grid-cols-3 gap-1 pointer-events-auto"
          aria-label="Controles para girar la vista"
        >
          <div />
          <button
            type="button"
            onClick={() => handleNudgeLook(0, cameraMode === 'orbit' ? 0.14 : 0.16)}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/18 text-zinc-100 flex items-center justify-center cursor-pointer"
            aria-label="Mirar arriba"
            title="Arriba"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => handleNudgeLook(cameraMode === 'orbit' ? -0.35 : 0.28, 0)}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/18 text-zinc-100 flex items-center justify-center cursor-pointer"
            aria-label="Girar izquierda"
            title="Izquierda"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetLook}
            className="w-8 h-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 flex items-center justify-center cursor-pointer"
            aria-label="Centrar vista"
            title="Centrar vista"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleNudgeLook(cameraMode === 'orbit' ? 0.35 : -0.28, 0)}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/18 text-zinc-100 flex items-center justify-center cursor-pointer"
            aria-label="Girar derecha"
            title="Derecha"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <div />
          <button
            type="button"
            onClick={() => handleNudgeLook(0, cameraMode === 'orbit' ? -0.14 : -0.16)}
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/18 text-zinc-100 flex items-center justify-center cursor-pointer"
            aria-label="Mirar abajo"
            title="Abajo"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <div />
        </div>
      )}

      {/* Subtle transient notice strip */}
      {noticeBanner && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20 max-w-[92vw] sm:max-w-lg px-3.5 py-2 rounded-lg bg-[#1c1608]/94 border border-amber-400/40 text-amber-100 text-xs font-medium text-center pointer-events-none">
          {noticeBanner}
        </div>
      )}

      {/* Expandable popovers anchored cleanly above the bottom dock */}
      {openPanel === 'seats' && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,520px)] max-h-[58vh] overflow-y-auto rounded-2xl bg-[#0b0f17]/96 border border-white/14 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">Elegir butaca</h3>
              <p className="text-[11px] text-zinc-400">
                Haz clic en una butaca libre o pulsa directamente en el estadio 3D
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpenPanel(null)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-zinc-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Tu asiento
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" /> Ocupado
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" /> Libre
            </span>
          </div>
          <div className="space-y-3">
            {seatsBySection.map(([secLabel, list]) => (
              <div key={secLabel} className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  {secLabel}
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                  {list.map((s) => {
                    const occupantId = occupiedSeatToUser.get(s.id);
                    const isSelf = s.id === selfSeatId;
                    const occupant = occupantId
                      ? participants.find((p) => p.id === occupantId)
                      : null;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={Boolean(occupantId && !isSelf)}
                        title={
                          occupant
                            ? `${s.label} (${occupant.name})`
                            : `${s.label} — Libre`
                        }
                        onClick={() => {
                          socketService.pickStadiumSeat(s.id);
                          setOpenPanel(null);
                        }}
                        className={`h-8 rounded-md text-[10px] font-bold transition-colors ${
                          isSelf
                            ? 'bg-emerald-500 text-black cursor-default'
                            : occupantId
                              ? 'bg-amber-500/80 text-black cursor-not-allowed'
                              : s.isVip
                                ? 'bg-slate-700 hover:bg-sky-500 text-white cursor-pointer'
                                : 'bg-blue-800 hover:bg-sky-500 text-white cursor-pointer'
                        }`}
                      >
                        {s.row}-{s.col}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {openPanel === 'audio' && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,340px)] rounded-2xl bg-[#0b0f17]/96 border border-white/14 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Audio espacial del estadio</h3>
            <button
              type="button"
              onClick={() => setOpenPanel(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-semibold">Ambiente y público</span>
              <button
                type="button"
                onClick={() => setAmbientMuted((m) => !m)}
                className="text-zinc-300 hover:text-white cursor-pointer"
              >
                {ambientMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={ambientMuted ? 0 : ambientVolume}
              onChange={(e) => {
                setAmbientMuted(false);
                setAmbientVolume(Number(e.target.value));
              }}
              className="w-full accent-emerald-500"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-semibold">Volumen del partido</span>
              <button
                type="button"
                onClick={() => setMatchMuted((m) => !m)}
                className="text-zinc-300 hover:text-white cursor-pointer"
              >
                {matchMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={matchMuted ? 0 : matchVolume}
              onChange={(e) => {
                setMatchMuted(false);
                setMatchVolume(Number(e.target.value));
              }}
              className="w-full accent-sky-400"
            />
          </div>
          {voiceChat && (
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-semibold">Voz de sala</span>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proximityVoice}
                    onChange={(e) => setProximityVoice(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Proximidad ({nearestFriendGain}%)</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                {voiceChat.isJoined ? (
                  <>
                    <button
                      type="button"
                      onClick={voiceChat.toggleMute}
                      className="flex-1 h-9 rounded-lg bg-white/10 hover:bg-white/18 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {voiceChat.isMuted ? <MicOff className="w-3.5 h-3.5 text-rose-400" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                      <span>{voiceChat.isMuted ? 'Activar micro' : 'Silenciar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={voiceChat.leaveVoice}
                      className="h-9 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Salir voz
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void voiceChat.joinVoice()}
                    className="w-full h-9 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Unirse al chat de voz</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {openPanel === 'quality' && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[min(92vw,300px)] rounded-2xl bg-[#0b0f17]/96 border border-white/14 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Calidad gráfica</h3>
            <span className="text-[11px] text-zinc-400 tabular-nums">
              {diagnostics.fps} FPS · {QUALITY_LABELS[diagnostics.effectiveQuality]}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {STADIUM_QUALITY_TIERS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQualityTier(q)}
                className={`h-9 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  qualityTier === q
                    ? 'bg-emerald-500 text-black'
                    : 'bg-white/10 hover:bg-white/18 text-zinc-200'
                }`}
              >
                {QUALITY_LABELS[q]}
              </button>
            ))}
          </div>
        </div>
      )}

      {openPanel === 'chat' && (
        <div className="absolute bottom-20 right-4 z-30 w-[min(92vw,340px)] h-[min(56vh,420px)] rounded-2xl bg-[#0b0f17]/96 border border-white/14 flex flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-bold text-white">Chat de la sala</span>
            <button
              type="button"
              onClick={() => setOpenPanel(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
            {messages.slice(-40).map((m) => (
              <div key={m.id} className="leading-snug">
                {m.isSystem ? (
                  <span className="text-zinc-400 italic">{m.text}</span>
                ) : (
                  <>
                    <span
                      className="font-bold mr-1.5"
                      style={{ color: m.senderColor || '#22c55e' }}
                    >
                      {m.senderName}:
                    </span>
                    <span className="text-zinc-100 break-words">{m.text}</span>
                  </>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={handleSubmitChat} className="p-2 border-t border-white/10 flex gap-1.5">
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Escribe al estadio..."
              className="flex-1 h-9 px-3 rounded-lg bg-white/8 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold flex items-center justify-center cursor-pointer"
              aria-label="Enviar mensaje"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Collapsible bottom control dock (zero viewport clutter) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[96vw]">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          aria-label={dockCollapsed ? 'Mostrar controles' : 'Ocultar controles'}
          className="h-6 px-3 rounded-t-lg bg-[#090d14]/88 border border-white/12 text-zinc-300 hover:text-white flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{dockCollapsed ? 'Controles' : 'Ocultar'}</span>
        </button>

        {!dockCollapsed && (
          <div className="px-2 py-2 rounded-xl bg-[#090d14]/92 border border-white/12 flex flex-wrap items-center justify-center gap-1.5 max-w-[96vw]">
            {/* Lighting modes */}
            <div className="flex items-center gap-1 pr-1.5 border-r border-white/10 shrink-0">
              {STADIUM_LIGHTING_MODES.map((m) => {
                const active = stadiumState.lighting === m;
                const Icon = m === 'day' ? Sun : m === 'sunset' ? Sunrise : Moon;
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={!isHost}
                    title={
                      isHost
                        ? `Iluminación: ${LIGHTING_LABELS[m]}`
                        : `Iluminación controlada por el anfitrión (${LIGHTING_LABELS[m]})`
                    }
                    onClick={() => socketService.setStadiumLighting(m)}
                    className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 ${
                      active
                        ? 'bg-emerald-500 text-black'
                        : isHost
                          ? 'bg-white/8 hover:bg-white/16 text-zinc-200 cursor-pointer'
                          : 'bg-white/5 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{LIGHTING_LABELS[m]}</span>
                  </button>
                );
              })}
            </div>

            {/* Reactions */}
            <div className="flex items-center gap-1 pr-1.5 border-r border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => handleSendReaction('goal')}
                className="h-9 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/30 text-emerald-100 text-[11px] font-bold cursor-pointer shrink-0"
              >
                ¡Gol!
              </button>
              <button
                type="button"
                onClick={() => handleSendReaction('applause')}
                className="h-9 px-2.5 rounded-lg bg-white/8 hover:bg-white/16 text-zinc-100 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Aplauso
              </button>
              <button
                type="button"
                onClick={() => handleSendReaction('whistle')}
                className="h-9 px-2.5 rounded-lg bg-white/8 hover:bg-white/16 text-zinc-100 text-[11px] font-semibold cursor-pointer shrink-0"
              >
                Silbido
              </button>
            </div>

            {/* Seat picker, zoom, audio, quality, gyro, VR, chat, fullscreen */}
            <button
              type="button"
              onClick={() => togglePanel('seats')}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                openPanel === 'seats' ? 'bg-sky-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
            >
              <Armchair className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Asiento</span>
            </button>

            <button
              type="button"
              onClick={() => setIsZoomed((z) => !z)}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                isZoomed ? 'bg-sky-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Zoom a la pantalla gigante"
            >
              {isZoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">Zoom</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('audio')}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                openPanel === 'audio' ? 'bg-sky-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Audio espacial y voz"
            >
              {ambientMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => togglePanel('quality')}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                openPanel === 'quality' ? 'bg-sky-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Calidad gráfica"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setShowLookPad((v) => !v)}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                showLookPad ? 'bg-white/18 text-white' : 'bg-white/8 hover:bg-white/16 text-zinc-300'
              }`}
              title="Mostrar u ocultar cruceta de giro"
            >
              <Orbit className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void handleToggleGyro()}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                gyroActive ? 'bg-emerald-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Giroscopio (móvil)"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void handleToggleVr()}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                diagnostics.xrActive
                  ? 'bg-emerald-500 text-black'
                  : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Modo gafas VR (WebXR)"
            >
              <Glasses className="w-3.5 h-3.5" />
              <span>VR</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('chat')}
              className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                openPanel === 'chat' ? 'bg-sky-500 text-black' : 'bg-white/8 hover:bg-white/16 text-zinc-100'
              }`}
              title="Chat de sala"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="h-9 px-2.5 rounded-lg bg-white/8 hover:bg-white/16 text-zinc-100 flex items-center cursor-pointer shrink-0"
              title="Pantalla completa"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
