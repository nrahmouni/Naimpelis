import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Tv,
  Volume2,
  Check,
  RefreshCw,
  Wifi,
  ArrowLeft,
  ArrowRight,
  Maximize,
  Minimize,
  ListVideo,
  Camera,
  Sparkles,
} from 'lucide-react';
import { AppLanguage } from '../types';
import { NaimBrandLogo } from './NaimBrandLogo';
import { TvIptvConfigModal, TvPairingSalonFooter } from './tv/TvPairingModalsAndGuide';
import { pickLang } from '../utils/i18n';
import {
  extractRoomCodeFromInput,
  getDisplayAppHost,
  getDisplayTvPairingLabel,
} from '../utils/shortLink';
import { isTizenTvRuntime } from '../utils/tvSpatialNav';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { clearStaleCachesAndReload } from '../utils/versionSync';
import { motionAudio } from './games/motion/motionAudio';

const MotionTvArenaStage = lazyWithRetry(() =>
  import('./games/motion/MotionTvArenaStage').then((m) => ({
    default: m.MotionTvArenaStage,
  }))
);

interface TvReceiverPairingScreenProps {
  lang: AppLanguage;
  onPaired: (params: {
    roomId: string;
    roomName: string;
    tvAuthToken: string;
  }) => void;
  onExitTvLobby: () => void;
}

export const TvReceiverPairingScreen: React.FC<TvReceiverPairingScreenProps> = ({
  lang,
  onPaired,
  onExitTvLobby,
}) => {
  const isTizen = isTizenTvRuntime();
  const [pairingCode, setPairingCode] = useState<string>('');
  const [connected, setConnected] = useState<boolean>(false);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [directRoomDraft, setDirectRoomDraft] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [pairedByBanner, setPairedByBanner] = useState<string | null>(null);
  const [showIptvModal, setShowIptvModal] = useState<boolean>(false);
  const [showMotionArena, setShowMotionArena] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('motion') === '1';
    } catch {
      return false;
    }
  });
  const [lastSavedRoom] = useState<{
    roomId: string;
    roomName: string;
    claimedBy: string;
  } | null>(() => {
    try {
      const stored = localStorage.getItem('naim_tv_last_room_v1');
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    const onFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, []);

  const toggleTvBrowserFullscreen = () => {
    unlockTvAudioGesture();
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      return;
    }
    if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
  };

  const wsRef = useRef<WebSocket | null>(null);
  const codeRef = useRef<string>('');
  const hasPairedRef = useRef<boolean>(false);

  const liveTvLabel = getDisplayTvPairingLabel();
  const liveHostLabel = getDisplayAppHost();

  const completePairingOnce = useCallback(
    (params: {
      roomId: string;
      roomName?: string;
      claimedBy?: string;
      tvAuthToken?: string;
    }) => {
      if (hasPairedRef.current) return;
      hasPairedRef.current = true;
      const cleanRoomId = String(params.roomId).trim().toLowerCase();
      const resolvedTitle =
        params.roomName ||
        pickLang(lang, {
          es: `Sala ${cleanRoomId.toUpperCase()}`,
          ca: `Sala ${cleanRoomId.toUpperCase()}`,
          en: `Room ${cleanRoomId.toUpperCase()}`,
        });

      const deviceFallback = pickLang(lang, {
        es: 'tu móvil',
        ca: 'el teu mòbil',
        en: 'your phone',
      });
      const who = params.claimedBy || deviceFallback;
      setPairedByBanner(
        pickLang(lang, {
          es: `✓ Vinculada por ${who} · Entrando a ${resolvedTitle}...`,
          ca: `✓ Vinculada per ${who} · Entrant a ${resolvedTitle}...`,
          en: `✓ Paired by ${who} · Entering ${resolvedTitle}...`,
        })
      );

      try {
        localStorage.setItem(
          'naim_tv_last_room_v1',
          JSON.stringify({
            roomId: cleanRoomId,
            roomName: resolvedTitle,
            claimedBy: who,
            time: Date.now(),
          })
        );
      } catch {
        // ignore
      }

      setTimeout(() => {
        onPaired({
          roomId: cleanRoomId,
          roomName: resolvedTitle,
          tvAuthToken: String(params.tvAuthToken || ''),
        });
      }, 450);
    },
    [lang, onPaired]
  );

  const registerViaHttp = useCallback(async (forceNew = false) => {
    try {
      const res = await fetch('/api/tv/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          forceNew,
          existingCode: forceNew ? '' : codeRef.current,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && data?.code) {
        const nextCode = String(data.code);
        codeRef.current = nextCode;
        setPairingCode(nextCode);
        setConnected(true);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'TV_REGISTER_PAIRING',
              payload: { existingCode: nextCode },
            })
          );
        }
      }
    } catch {
      // WebSocket or next poll cycle will retry
    }
  }, []);

  const unlockTvAudioGesture = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        ctx.resume().catch(() => {});
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }
      setAudioUnlocked(true);
    } catch {
      setAudioUnlocked(true);
    }
  };

  const requestFreshCode = useCallback(() => {
    hasPairedRef.current = false;
    registerViaHttp(true);
  }, [registerViaHttp]);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let httpPollTimer: ReturnType<typeof setInterval> | null = null;
    let refreshCodeTimer: ReturnType<typeof setInterval> | null = null;

    // 1. Immediate HTTP registration (<150ms on Samsung Tizen even if WS is blocked!)
    registerViaHttp(false);

    // 2. WebSocket real-time channel (instant push when available)
    const connectPairingSocket = () => {
      if (!active) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          if (!active) return;
          setConnected(true);
          socket.send(
            JSON.stringify({
              type: 'TV_REGISTER_PAIRING',
              payload: { existingCode: codeRef.current },
            })
          );
        };

        socket.onmessage = (ev) => {
          if (!active) return;
          try {
            const msg = JSON.parse(ev.data);
            if (
              (msg.type === 'TV_PAIRING_READY' || msg.type === 'TV_PAIRING_CODE') &&
              msg.payload?.code
            ) {
              const nextCode = String(msg.payload.code);
              codeRef.current = nextCode;
              setPairingCode(nextCode);
              setConnected(true);
            } else if (msg.type === 'TV_PAIRED_REDIRECT' && msg.payload?.roomId) {
              const { roomId, roomName, claimedBy, pairedBy, tvAuthToken } = msg.payload;
              completePairingOnce({
                roomId: String(roomId),
                roomName: roomName ? String(roomName) : undefined,
                claimedBy: claimedBy || pairedBy ? String(claimedBy || pairedBy) : undefined,
                tvAuthToken: String(tvAuthToken || ''),
              });
            }
          } catch {
            // ignore malformed messages
          }
        };

        socket.onclose = () => {
          if (!active) return;
          reconnectTimer = setTimeout(connectPairingSocket, 2500);
        };
      } catch {
        // Fallback HTTP polling continues uninterrupted on older Smart TV browsers
      }
    };

    connectPairingSocket();

    // 3. Resilient HTTP Polling Fallback every 2s for Samsung Tizen / LG webOS browsers
    httpPollTimer = setInterval(async () => {
      if (!active || hasPairedRef.current) return;
      const currentCode = codeRef.current;
      if (!currentCode) {
        await registerViaHttp(false);
        return;
      }
      try {
        const res = await fetch(`/api/tv/poll/${encodeURIComponent(currentCode)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!active || hasPairedRef.current) return;

        if (data?.paired && data?.roomId) {
          completePairingOnce({
            roomId: String(data.roomId),
            roomName: data.roomName ? String(data.roomName) : undefined,
            claimedBy: data.claimedBy ? String(data.claimedBy) : undefined,
            tvAuthToken: String(data.tvAuthToken || ''),
          });
        } else if (data?.expired) {
          await registerViaHttp(true);
        } else if (data?.success) {
          setConnected(true);
        }
      } catch {
        // transient offline
      }
    }, 2000);

    // 4. Auto-refresh before 15-min expiry so TV can wait on standby indefinitely
    refreshCodeTimer = setInterval(() => {
      if (!hasPairedRef.current) {
        registerViaHttp(true);
      }
    }, 12 * 60 * 1000);

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (httpPollTimer) clearInterval(httpPollTimer);
      if (refreshCodeTimer) clearInterval(refreshCodeTimer);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [completePairingOnce, registerViaHttp]);

  const handleDirectRoomEnter = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractRoomCodeFromInput(directRoomDraft);
    if (!parsed) return;
    unlockTvAudioGesture();
    completePairingOnce({
      roomId: parsed,
      roomName: pickLang(lang, {
        es: `Sala ${parsed.toUpperCase()}`,
        ca: `Sala ${parsed.toUpperCase()}`,
        en: `Room ${parsed.toUpperCase()}`,
      }),
      claimedBy: pickLang(lang, {
        es: 'Mando TV',
        ca: 'Comandament TV',
        en: 'TV Remote',
      }),
      tvAuthToken: '',
    });
  };

  const openMotionArenaFromTv = () => {
    unlockTvAudioGesture();
    motionAudio.unlock();
    setShowMotionArena(true);
  };

  if (showMotionArena) {
    return (
      <React.Suspense
        fallback={
          <div className="fixed inset-0 bg-[#05070E] flex items-center justify-center text-base font-bold text-cyan-300">
            Iniciando Riffan Motion Arena AR...
          </div>
        }
      >
        <MotionTvArenaStage
          lang={lang}
          userName="Smart TV"
          tvMode
          onClose={() => setShowMotionArena(false)}
        />
      </React.Suspense>
    );
  }

  const digits = pairingCode ? pairingCode.split('') : ['•', '•', '•', '•'];

  return (
    <div
      className={`min-h-[100dvh] w-full bg-[var(--bg-obsidian)] text-[var(--text-primary)] flex flex-col justify-between ${
        isTizen ? 'p-4 sm:p-7 tv-10foot-stage' : 'p-5 sm:p-10 lg:p-12'
      } rtv-tv-pairing relative overflow-x-clip select-none`}
    >
      {/* Ambient Aurora & Broadcast Lighting (skip expensive blur on Tizen TV GPU) */}
      <div className="pointer-events-none fixed inset-0 nc-aurora-ambient" />
      {!isTizen && (
        <div className="rtv-ambient-heavy pointer-events-none fixed -top-48 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full bg-[var(--brand-primary)]/16 blur-[150px]" />
      )}

      {/* Top TV Header */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <NaimBrandLogo variant="full" size={44} />
          <div className="min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--brand-primary)]/15 border border-[var(--brand-primary)]/35 text-[11px] font-bold text-[var(--brand-glow)] uppercase tracking-wider mb-0.5">
              Smart TV
            </span>
            <div className="text-xs sm:text-sm text-zinc-400">
              {liveTvLabel} ·{' '}
              {pickLang(lang, {
                es: 'Receptor compatible con Google TV, Samsung Tizen y LG webOS',
                ca: 'Receptor compatible amb Google TV, Samsung Tizen i LG webOS',
                en: 'Compatible with Google TV, Samsung Tizen & LG webOS',
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-tv-focusable="true"
            onClick={openMotionArenaFromTv}
            className="min-h-[44px] px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-[#04111A] text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer transition-colors shadow-[0_8px_24px_rgba(34,211,238,0.28)]"
          >
            <Camera className="w-4 h-4" />
            <span>
              {pickLang(lang, {
                es: 'Juegos Cámara AR',
                ca: 'Jocs Càmera AR',
                en: 'AR Camera Games',
              })}
            </span>
          </button>

          <div
            className={`px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-medium flex items-center gap-2 ${
              connected || pairingCode
                ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300'
                : 'bg-amber-500/12 border-amber-400/35 text-amber-300'
            }`}
          >
            <Wifi className="w-4 h-4" />
            <span>
              {connected || pairingCode
                ? pickLang(lang, {
                    es: 'TV lista esperando tu móvil',
                    ca: 'TV llesta esperant el teu mòbil',
                    en: 'TV ready for your phone',
                  })
                : pickLang(lang, {
                    es: 'Conectando...',
                    ca: 'Connectant...',
                    en: 'Connecting...',
                  })}
            </span>
          </div>

          <button
            type="button"
            data-tv-focusable="true"
            onClick={onExitTvLobby}
            className="min-h-[44px] px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs sm:text-sm font-semibold text-zinc-200 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {pickLang(lang, {
                es: 'Salir de Modo TV',
                ca: 'Sortir de Mode TV',
                en: 'Exit TV Mode',
              })}
            </span>
          </button>
        </div>
      </header>

      {/* Center 10-Foot Giant 4-Digit Code Display */}
      <main
        className={`relative z-10 my-auto ${
          isTizen ? 'py-2 space-y-3' : 'py-5 space-y-6'
        } max-w-4xl mx-auto w-full flex flex-col items-center text-center`}
      >
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--brand-glow)] tracking-wide uppercase">
            <Tv className="w-4 h-4 text-[#8B5CF6]" />
            <span>
              {pickLang(lang, {
                es: 'Código de vinculación rápida para Google TV / Smart TV',
                ca: 'Codi de vinculació ràpida per a Google TV / Smart TV',
                en: 'Quick pairing code for Google TV / Smart TV',
              })}
            </span>
          </div>
          <h1 className="font-display font-bold text-2xl sm:text-4xl lg:text-5xl text-white tracking-tight">
            {pickLang(lang, {
              es: 'Introduce estos 4 números en tu móvil',
              ca: 'Introdueix aquests 4 números al teu mòbil',
              en: 'Enter these 4 digits on your phone',
            })}
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
            {pickLang(lang, {
              es: 'En tu móvil entra a tu sala de RiffanTV, toca el botón TV y escribe este código:',
              ca: 'Al teu mòbil entra a la teva sala de RiffanTV, toca el botó TV i escriu aquest codi:',
              en: 'On your phone, open your RiffanTV room, tap the TV button, and enter this code:',
            })}
          </p>
        </div>

        {/* 4 Giant Illuminated Specular Broadcast Digit Tiles */}
        <div
          className="flex items-center justify-center gap-3 sm:gap-5"
          aria-label={
            pairingCode
              ? pickLang(lang, {
                  es: `Código de vinculación ${pairingCode.split('').join(' ')}`,
                  ca: `Codi de vinculació ${pairingCode.split('').join(' ')}`,
                  en: `Pairing code ${pairingCode.split('').join(' ')}`,
                })
              : undefined
          }
        >
          {digits.map((digit, index) => (
            <div
              key={index}
              className={`${
                isTizen
                  ? 'w-20 h-24 sm:w-24 sm:h-32 lg:w-32 lg:h-36 text-5xl sm:text-6xl lg:text-7xl'
                  : 'w-20 h-28 sm:w-28 sm:h-36 lg:w-36 lg:h-40 text-5xl sm:text-7xl lg:text-8xl'
              } rounded-xl bg-[var(--bg-surface)] border border-[var(--brand-primary)]/45 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(124,58,237,0.22),inset_0_1px_0_rgba(255,255,255,0.12)] flex items-center justify-center font-mono font-bold text-white tabular-nums`}
            >
              {digit}
            </div>
          ))}
        </div>

        {/* Direct 10-Foot Motion Arena AR Launch Card */}
        <div className="w-full max-w-2xl rounded-2xl bg-gradient-to-r from-[#071D2E] via-[#131036] to-[#230B27] border border-cyan-400/45 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-left shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-cyan-400/18 border border-cyan-400/45 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold text-white">
                {pickLang(lang, {
                  es: 'Motion Arena AR · Juega con la Cámara de tu Móvil',
                  ca: 'Motion Arena AR · Juga amb la Càmera del Mòbil',
                  en: 'Motion Arena AR · Play with Your Phone Camera',
                })}
              </div>
              <div className="text-xs sm:text-sm text-zinc-300 mt-0.5">
                {pickLang(lang, {
                  es: 'Katana Fruta, Lienzo en el Aire, Lluvia Glotona, Pulso 2P y Espejo Mágico en directo.',
                  ca: 'Katana Fruita, Llenç a l’Aire, Pluja Goluda, Pols 2P i Mirall Màgic en directe.',
                  en: 'Fruit Katana, Air Canvas, Greedy Rain, 2P Beat & Magic Mirror live in HD.',
                })}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={openMotionArenaFromTv}
            className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#04111A] font-extrabold text-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
          >
            <Camera className="w-4 h-4" />
            <span>
              {pickLang(lang, {
                es: 'Jugar Ahora (OK)',
                ca: 'Jugar Ara (OK)',
                en: 'Play Now (OK)',
              })}
            </span>
          </button>
        </div>

        {/* 1-Touch Smart Reconnect to Previous Room */}
        {lastSavedRoom && (
          <div className="pt-2">
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => {
                unlockTvAudioGesture();
                onPaired({
                  roomId: lastSavedRoom.roomId,
                  roomName: lastSavedRoom.roomName,
                  tvAuthToken: '',
                });
              }}
              className="min-h-[58px] px-8 rounded-lg bg-[var(--brand-primary)] hover:bg-[#8B5CF6] text-white font-display font-bold text-base sm:text-lg flex items-center gap-3 cursor-pointer shadow-[0_12px_36px_rgba(124,58,237,0.4)] active:scale-95 transition-all"
            >
              <Tv className="w-5 h-5 text-white" />
              <span>
                {pickLang(lang, {
                  es: `Reconectar a ${lastSavedRoom.roomName} (Pulsa OK)`,
                  ca: `Reconnectar a ${lastSavedRoom.roomName} (Prem OK)`,
                  en: `Reconnect to ${lastSavedRoom.roomName} (Press OK)`,
                })}
              </span>
            </button>
          </div>
        )}

        {pairedByBanner ? (
          <div className="px-6 py-4 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-display font-bold text-base sm:text-xl">
            {pairedByBanner}
          </div>
        ) : (
          <div className="w-full max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={unlockTvAudioGesture}
                className={`min-h-[52px] px-6 rounded-lg border font-semibold text-sm sm:text-base flex items-center gap-2.5 cursor-pointer transition-all ${
                  audioUnlocked
                    ? 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200'
                    : 'bg-[var(--brand-primary)] hover:bg-[#8B5CF6] border-[var(--brand-primary)] text-white shadow-[0_12px_36px_rgba(124,58,237,0.4)]'
                }`}
              >
                {audioUnlocked ? (
                  <>
                    <Check className="w-5 h-5" />
                    <span>
                      {pickLang(lang, {
                        es: 'Sonido de TV activado y listo',
                        ca: 'So de la TV activat i llest',
                        en: 'TV Audio Enabled & Ready',
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-5 h-5" />
                    <span>
                      {pickLang(lang, {
                        es: 'Pulsa OK aquí con el mando de la TV para activar sonido',
                        ca: 'Prem OK aquí amb el comandament de la TV per activar el so',
                        en: 'Press OK once with TV remote to enable sound',
                      })}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-tv-focusable="true"
                onClick={toggleTvBrowserFullscreen}
                className="min-h-[52px] px-5 rounded-lg bg-[var(--bg-surface)] hover:bg-white/[0.1] border border-white/[0.12] text-white text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="w-4 h-4 text-[var(--brand-glow)]" />
                    <span>
                      {pickLang(lang, {
                        es: 'Salir Pantalla Completa',
                        ca: 'Sortir de Pantalla Completa',
                        en: 'Exit Fullscreen',
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <Maximize className="w-4 h-4 text-[var(--brand-glow)]" />
                    <span>
                      {pickLang(lang, {
                        es: 'Pantalla Completa TV',
                        ca: 'Pantalla Completa TV',
                        en: 'TV Fullscreen',
                      })}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-tv-focusable="true"
                onClick={requestFreshCode}
                className="min-h-[52px] px-5 rounded-lg bg-[var(--bg-surface)] hover:bg-white/[0.1] border border-white/[0.08] text-sm font-semibold text-zinc-200 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4 text-zinc-300" />
                <span>
                  {pickLang(lang, {
                    es: 'Nuevo código',
                    ca: 'Nou codi',
                    en: 'New code',
                  })}
                </span>
              </button>
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setShowIptvModal(true)}
                className="min-h-[52px] px-5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-sm font-semibold text-emerald-200 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <ListVideo className="w-4 h-4 text-emerald-300" />
                <span>
                  {pickLang(lang, {
                    es: 'Lista M3U y EPG XML',
                    ca: 'Llista M3U i EPG XML',
                    en: 'M3U List & EPG XML',
                  })}
                </span>
              </button>

              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  void clearStaleCachesAndReload({ force: true });
                }}
                className="min-h-[52px] px-5 rounded-lg bg-[#231746] hover:bg-[#312062] border border-[var(--brand-glow)]/45 text-sm font-bold text-[#EDE9FE] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4 text-[#C4B5FD]" />
                <span>
                  {pickLang(lang, {
                    es: 'Actualizar app',
                    ca: 'Actualitzar app',
                    en: 'Force update',
                  })}
                </span>
              </button>
            </div>

            {/* Direct Room Entry on TV (Zero Phone Required Fallback!) */}
            <form
              onSubmit={handleDirectRoomEnter}
              className="mx-auto max-w-lg p-3 rounded-lg bg-[var(--bg-surface)] border border-white/[0.08] flex flex-col sm:flex-row items-center gap-2.5"
            >
              <span className="text-xs text-zinc-400 shrink-0 px-1">
                {pickLang(lang, {
                  es: '¿O entrar directo con código de sala?',
                  ca: 'O entrar directe amb codi de sala?',
                  en: 'Or enter room code directly:',
                })}
              </span>
              <div className="flex items-center gap-2 w-full sm:flex-1">
                <input
                  type="text"
                  data-tv-focusable="true"
                  value={directRoomDraft}
                  onChange={(e) => setDirectRoomDraft(e.target.value)}
                  placeholder={pickLang(lang, {
                    es: 'Ej: k8x4',
                    ca: 'Ex: k8x4',
                    en: 'e.g. k8x4',
                  })}
                  aria-label={pickLang(lang, {
                    es: 'Código de sala directo',
                    ca: 'Codi de sala directe',
                    en: 'Direct room code',
                  })}
                  maxLength={24}
                  className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[var(--bg-obsidian)] border border-white/[0.08] focus:border-[var(--brand-primary)] text-center font-mono font-bold text-sm uppercase text-white placeholder:text-zinc-600 outline-none"
                />
                <button
                  type="submit"
                  data-tv-focusable="true"
                  disabled={!directRoomDraft.trim()}
                  className="h-11 px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[#8B5CF6] text-white disabled:opacity-35 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <span>
                    {pickLang(lang, { es: 'Entrar', ca: 'Entrar', en: 'Join' })}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {showIptvModal && (
        <TvIptvConfigModal
          lang={lang}
          liveHostLabel={liveHostLabel}
          onClose={() => setShowIptvModal(false)}
        />
      )}

      <TvPairingSalonFooter lang={lang} liveHostLabel={liveHostLabel} />
    </div>
  );
};
