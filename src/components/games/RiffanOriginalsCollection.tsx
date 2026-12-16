import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Flame, Gamepad2, Loader2, Play, RotateCcw, Trophy } from 'lucide-react';
import { useBackInterceptor } from '../../lib/backInterceptor';
import velocityRushArt from '../../assets/images/game_velocity_rush_1797164033737.jpg';
import orbitDefenderArt from '../../assets/images/game_orbit_defender_1797164034526.jpg';
import crystalHeistArt from '../../assets/images/game_crystal_heist_1797164035074.jpg';
import precisionGolfArt from '../../assets/images/game_precision_golf_1797164035734.jpg';
import neonRallyArt from '../../assets/images/game_neon_rally_1797164036530.jpg';
import {
  formatOriginalScoreStatus,
  RIFFAN_ORIGINAL_GAMES,
  type OriginalGameSpec,
} from './originalsMeta';

const GAME_ARTWORK: Record<OriginalGameSpec['id'], string> = {
  velocityrush: velocityRushArt,
  orbitdefender: orbitDefenderArt,
  crystalheist: crystalHeistArt,
  precisiongolf: precisionGolfArt,
  neonrally: neonRallyArt,
};

type Handle = { destroy: () => void };
type Runtime = {
  mount: (el: HTMLElement, id: string, onClose: () => void, externalKeys?: boolean) => Handle;
};
interface WindowWithOriginals extends Window {
  RiffanOriginals?: Runtime;
}
function getRuntime(): Runtime | undefined {
  return (window as WindowWithOriginals).RiffanOriginals;
}
let runtimePromise: Promise<Runtime> | undefined;
function loadRuntime(): Promise<Runtime> {
  const existing = getRuntime();
  if (existing) return Promise.resolve(existing);
  if (!runtimePromise) {
    runtimePromise = new Promise<Runtime>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = import.meta.env.BASE_URL + 'tv/riffan-originals.js?v=20261213-ux3';
      const timeout = window.setTimeout(() => fail(), 15000);
      function fail() {
        window.clearTimeout(timeout);
        script.remove();
        reject(new Error('Game engine unavailable'));
      }
      script.onload = () => {
        window.clearTimeout(timeout);
        const api = getRuntime();
        if (api) resolve(api);
        else fail();
      };
      script.onerror = fail;
      document.body.appendChild(script);
    }).catch((error) => {
      runtimePromise = undefined;
      throw error;
    });
  }
  return runtimePromise;
}

export const RiffanOriginalsCollection: React.FC = () => {
  const [active, setActive] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const lastGame = useRef<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const errorRetry = useRef<HTMLButtonElement>(null);
  const close = () => setActive(null);

  useBackInterceptor(Boolean(active), 'riffan-originals', close, { priority: 35 });

  useEffect(() => {
    if (!active) {
      if (lastGame.current) cardRefs.current[lastGame.current]?.focus();
      return;
    }
    let cancelled = false;
    let handle: Handle | undefined;
    setStatus('loading');
    void loadRuntime()
      .then((api) => {
        if (cancelled || !host.current) return;
        handle = api.mount(host.current, active, () => setActive(null));
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
      handle?.destroy();
    };
  }, [active, attempt]);

  useEffect(() => {
    if (status === 'error') errorRetry.current?.focus();
    if (status === 'ready') {
      host.current?.querySelector<HTMLButtonElement>('[data-ro="start"]')?.focus();
    }
  }, [status]);

  const game = RIFFAN_ORIGINAL_GAMES.find((g) => g.id === active);
  const best = (id: string): number => {
    try {
      return Math.max(0, Number(localStorage.getItem('riffan-original-' + id)) || 0);
    } catch {
      return 0;
    }
  };

  return (
    <section className="space-y-5 min-w-0">
      <link rel="stylesheet" href={import.meta.env.BASE_URL + 'tv/riffan-originals.css?v=20261213-ux3'} />
      {active && game ? (
        <div
          className="rtv-original-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={game.title}
          data-tv-modal="true"
        >
          <div ref={host} className={status === 'ready' ? '' : 'hidden'} />
          {status !== 'ready' && (
            <div className="rtv-original-state">
              {status === 'loading' ? (
                <>
                  <Loader2 className="w-8 h-8 animate-spin text-[#A78BFA]" />
                  <p role="status">Cargando {game.title}…</p>
                </>
              ) : (
                <>
                  <AlertCircle size={32} />
                  <h2 className="text-xl font-semibold">No se pudo abrir {game.title}</h2>
                  <button
                    ref={errorRetry}
                    type="button"
                    className="rtv-cta-primary min-h-11 px-5 rounded-xl flex items-center gap-2"
                    onClick={() => setAttempt((a) => a + 1)}
                  >
                    <RotateCcw size={18} />
                    Reintentar
                  </button>
                </>
              )}
              <button
                type="button"
                data-tv-close="true"
                onClick={close}
                className="min-h-11 px-5 rounded-xl bg-white/10 flex items-center gap-2"
              >
                <ArrowLeft size={18} />
                Volver
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Originales de RiffanTV
              </h2>
              <p className="text-sm text-[#C2C6D4] mt-1">
                Cinco juegos exclusivos para jugar al instante sin descargas
              </p>
            </div>
            <Gamepad2 className="text-[#A78BFA]/70 shrink-0 hidden sm:block" size={26} aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {RIFFAN_ORIGINAL_GAMES.map((g) => {
              const scoreStatus = formatOriginalScoreStatus(best(g.id), g.firstChallenge);
              return (
                <button
                  type="button"
                  key={g.id}
                  ref={(el) => {
                    cardRefs.current[g.id] = el;
                  }}
                  onClick={() => {
                    lastGame.current = g.id;
                    setStatus('loading');
                    setActive(g.id);
                  }}
                  className="rtv-motion-game-card group relative flex flex-col overflow-hidden rounded-xl bg-[#0B0B0E] border border-white/[0.07] hover:border-white/25 text-left cursor-pointer active:scale-[0.99] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                >
                  <div className="rtv-motion-game-art relative aspect-video w-full overflow-hidden bg-[#141418]">
                    <img
                      src={GAME_ARTWORK[g.id]}
                      alt={g.title}
                      loading="lazy"
                      decoding="async"
                      className="rtv-motion-game-image w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0B0B0E] via-[#0B0B0E]/20 to-transparent"
                    />
                    <span aria-hidden="true" className="rtv-motion-glow"/>
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md text-[11px] font-semibold text-zinc-100">
                      {g.categoryLabel}
                    </span>
                    <span className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white text-black shadow-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Play size={17} className="fill-current ml-0.5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="p-4 pt-3 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <strong className="block font-display text-lg font-extrabold text-white tracking-tight leading-snug">
                        {g.title}
                      </strong>
                      <small className="block text-[13px] text-[#B0B3C0] leading-relaxed mt-1">
                        {g.desc}
                      </small>
                    </div>

                    <span className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs font-semibold">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          scoreStatus.hasRecord ? 'text-amber-300' : 'text-[#C4B5FD]'
                        }`}
                      >
                        {scoreStatus.hasRecord ? (
                          <Trophy size={14} aria-hidden="true" />
                        ) : (
                          <Flame size={14} aria-hidden="true" />
                        )}
                        <span className="tabular-nums">{scoreStatus.label}</span>
                      </span>
                      <span className="text-zinc-300 group-hover:text-white transition-colors">
                        Jugar
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
