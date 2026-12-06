import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Compass, Flame, Gamepad2, Wifi, WifiOff } from 'lucide-react';
import type { AppLanguage } from '../../../types';
import { pickLang } from '../../../utils/i18n';
import { socketService } from '../../../services/socket';

interface PhoneGyroControllerProps {
  lang: AppLanguage;
  initialRoomId: string;
  initialPairCode?: string;
  userId: string;
  userName: string;
  userColor: string;
  onExit: () => void;
}

export const PhoneGyroController: React.FC<PhoneGyroControllerProps> = ({
  lang,
  initialRoomId,
  initialPairCode,
  userId,
  userName,
  userColor,
  onExit,
}) => {
  const [roomCode, setRoomCode] = useState(
    (initialPairCode || initialRoomId || '').trim().toLowerCase()
  );
  const [connected, setConnected] = useState(false);
  const [steer, setSteer] = useState(0);
  const [throttle, setThrottle] = useState(0);
  const [brake, setBrake] = useState(0);
  const [nitro, setNitro] = useState(false);
  const seqRef = useRef(0);

  const sendTelemetryFrame = useCallback(
    (nextSteer: number, nextThrottle: number, nextBrake: number, nextNitro: boolean) => {
      if (!roomCode) return;
      seqRef.current += 1;
      socketService.sendGyroInput(
        {
          steer: Math.max(-1, Math.min(1, nextSteer)),
          throttle: Math.max(0, Math.min(1, nextThrottle)),
          brake: Math.max(0, Math.min(1, nextBrake)),
          nitro: nextNitro,
          seq: seqRef.current,
          ts: Date.now(),
        },
        roomCode
      );
    },
    [roomCode]
  );

  const handleConnect = () => {
    if (!roomCode) return;
    socketService.connect(roomCode, { id: userId, name: userName, avatar: '🎮', color: userColor });
    socketService.joinGyroChannel('controller', userName, roomCode, { preferredSlot: 1 });
    setConnected(true);
  };

  useEffect(() => {
    if (!connected || typeof window === 'undefined') return undefined;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const beta = typeof ev.beta === 'number' ? ev.beta : 0;
      const normalized = Math.max(-1, Math.min(1, beta / 45));
      setSteer(normalized);
      sendTelemetryFrame(normalized, throttle, brake, nitro);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [connected, throttle, brake, nitro, sendTelemetryFrame]);

  useEffect(() => {
    if (!connected) return;
    sendTelemetryFrame(steer, throttle, brake, nitro);
  }, [connected, steer, throttle, brake, nitro, sendTelemetryFrame]);

  return (
    <div className="min-h-screen bg-[#090A10] text-white flex flex-col justify-between p-5 select-none">
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="min-h-10 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{pickLang(lang, { es: 'Salir', ca: 'Sortir', en: 'Exit' })}</span>
        </button>

        <div className="flex items-center gap-2 text-xs font-bold">
          {connected ? (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <Wifi className="w-4 h-4" />
              <span>{roomCode.toUpperCase()}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-zinc-400">
              <WifiOff className="w-4 h-4" />
              <span>{pickLang(lang, { es: 'Sin vincular', ca: 'Sense vincular', en: 'Disconnected' })}</span>
            </span>
          )}
        </div>
      </header>

      <main className="max-w-lg w-full mx-auto space-y-5">
        {!connected ? (
          <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Gamepad2 className="w-6 h-6 text-[#60A5FA]" />
              <h1 className="text-lg font-extrabold">
                {pickLang(lang, {
                  es: 'Mando Gyro para TV',
                  ca: 'Comandament Gyro per TV',
                  en: 'TV Gyro Controller',
                })}
              </h1>
            </div>
            <input
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.trim().toLowerCase())}
              placeholder="Código de sala / TV"
              className="w-full rounded-xl bg-white/[0.06] border border-white/15 px-3.5 py-2.5 text-sm text-white uppercase tracking-wider focus:outline-none focus:border-[#3B82F6]"
            />
            <button
              type="button"
              onClick={handleConnect}
              className="w-full min-h-11 rounded-xl rtv-cta-primary text-sm font-bold cursor-pointer"
            >
              {pickLang(lang, { es: 'Conectar mando', ca: 'Connectar comandament', en: 'Connect controller' })}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <Compass className="w-4 h-4 text-[#60A5FA]" />
                <span>Dirección: {steer.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={steer}
                onChange={(e) => setSteer(Number(e.target.value))}
                className="w-40 accent-[#3B82F6]"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onPointerDown={() => setBrake(1)}
                onPointerUp={() => setBrake(0)}
                onPointerLeave={() => setBrake(0)}
                className="min-h-24 rounded-2xl bg-rose-500/20 active:bg-rose-500/40 border border-rose-400/40 text-sm font-extrabold text-rose-200 cursor-pointer"
              >
                FRENO
              </button>
              <button
                type="button"
                onPointerDown={() => setNitro(true)}
                onPointerUp={() => setNitro(false)}
                onPointerLeave={() => setNitro(false)}
                className="min-h-24 rounded-2xl bg-amber-500/20 active:bg-amber-500/40 border border-amber-400/40 text-sm font-extrabold text-amber-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
              >
                <Flame className="w-5 h-5" />
                <span>NITRO</span>
              </button>
              <button
                type="button"
                onPointerDown={() => setThrottle(1)}
                onPointerUp={() => setThrottle(0)}
                onPointerLeave={() => setThrottle(0)}
                className="min-h-24 rounded-2xl bg-emerald-500/20 active:bg-emerald-500/40 border border-emerald-400/40 text-sm font-extrabold text-emerald-200 cursor-pointer"
              >
                ACELERAR
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="text-center text-xs text-zinc-500">
        Inclina el teléfono o usa los controles táctiles para conducir en pantalla grande.
      </footer>
    </div>
  );
};
