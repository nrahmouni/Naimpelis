import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Loader2,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { useSportsAntiSpoiler } from '../../utils/sportsAntiSpoiler';

export interface GoalVaultClipItem {
  id: string;
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  scoreLabel: string;
  minuteLabel: string;
  scorerName: string;
  teamName: string;
  teamSide: 'home' | 'away' | 'neutral';
  source: 'auto' | 'manual';
  isDisallowedVar?: boolean;
  durationSec: number;
  sizeBytes: number;
  createdAt: number;
  videoUrl: string;
  posterUrl: string | null;
}

interface GoalVaultStatus {
  matchKey: string;
  armed: boolean;
  recording: boolean;
  bufferedSeconds: number;
  segmentCount: number;
  lastError: string | null;
  clipsCount: number;
}

export interface MatchGoalsVaultDrawerProps {
  lang: AppLanguage;
  homeTeam: string;
  awayTeam: string;
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  statusState?: 'live' | 'upcoming' | 'finished' | string;
  homeScore?: string;
  awayScore?: string;
  minuteLabel?: string;
  streamUrl?: string;
  referer?: string;
}

function formatBufferDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

export const MatchGoalsVaultDrawer: React.FC<MatchGoalsVaultDrawerProps> = ({
  lang,
  homeTeam,
  awayTeam,
  eventId,
  fotmobMatchId,
  leagueSlug,
  statusState,
  homeScore,
  awayScore,
  minuteLabel,
  streamUrl,
  referer,
}) => {
  // Hidden / collapsed by default so it NEVER distracts or interrupts the user watching live.
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<GoalVaultStatus | null>(null);
  const [clips, setClips] = useState<GoalVaultClipItem[]>([]);
  const [matchKey, setMatchKey] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeReplayClip, setActiveReplayClip] = useState<GoalVaultClipItem | null>(null);
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [antiSpoilerEnabled] = useSportsAntiSpoiler();

  const feedbackTimerRef = useRef<number | null>(null);
  const showFeedback = useCallback((msg: string) => {
    setFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 4000);
  }, []);

  const canArm = Boolean(homeTeam && awayTeam && streamUrl && statusState !== 'finished');

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (matchKey) p.set('matchKey', matchKey);
    if (eventId) p.set('eventId', eventId);
    if (fotmobMatchId) p.set('fotmobMatchId', fotmobMatchId);
    if (homeTeam) p.set('homeTeam', homeTeam);
    if (awayTeam) p.set('awayTeam', awayTeam);
    return p.toString();
  }, [matchKey, eventId, fotmobMatchId, homeTeam, awayTeam]);

  const fetchVaultState = useCallback(async (silent = true) => {
    if (!homeTeam || !awayTeam) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/goal-vault/match?${queryString}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok) {
        if (data.matchKey) setMatchKey(data.matchKey);
        if (data.status) setStatus(data.status);
        if (Array.isArray(data.clips)) setClips(data.clips);
      }
    } catch {
      // ignore background polling errors — never impact playback
    } finally {
      if (!silent) setLoading(false);
    }
  }, [homeTeam, awayTeam, queryString]);

  const armVault = useCallback(async () => {
    if (!canArm || manuallyPaused) return;
    try {
      const res = await fetch('/api/goal-vault/arm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchKey: matchKey || undefined,
          eventId,
          fotmobMatchId,
          leagueSlug,
          homeTeam,
          awayTeam,
          streamUrl,
          referer,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok && data.status) {
        setMatchKey(data.status.matchKey);
        setStatus(data.status);
      }
    } catch {
      // completely silent — never bother live viewer
    }
  }, [canArm, manuallyPaused, matchKey, eventId, fotmobMatchId, leagueSlug, homeTeam, awayTeam, streamUrl, referer]);

  // Silently arm background goal capture when a match + stream is selected (and refresh heartbeat every 90s)
  useEffect(() => {
    if (!canArm || manuallyPaused) return;
    const initialTimer = window.setTimeout(() => {
      void armVault();
    }, 2500);
    const heartbeat = window.setInterval(() => {
      void armVault();
    }, 90_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(heartbeat);
    };
  }, [canArm, manuallyPaused, armVault]);

  // Lightweight polling for saved goal clips (faster when drawer is open, very quiet when collapsed)
  useEffect(() => {
    if (!homeTeam || !awayTeam) return;
    void fetchVaultState(true);
    const interval = window.setInterval(
      () => void fetchVaultState(true),
      isOpen ? 12_000 : 35_000
    );
    return () => window.clearInterval(interval);
  }, [homeTeam, awayTeam, isOpen, fetchVaultState]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const handleManualCapture = async () => {
    if (!matchKey) {
      await armVault();
    }
    const targetKey = matchKey || status?.matchKey;
    if (!targetKey) {
      showFeedback('Activando grabación en segundo plano… inténtalo en unos segundos.');
      return;
    }
    setCapturing(true);
    triggerHaptic('medium');
    try {
      const res = await fetch('/api/goal-vault/capture-now', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchKey: targetKey,
          homeScore: Number.parseInt(String(homeScore ?? '0'), 10) || 0,
          awayScore: Number.parseInt(String(awayScore ?? '0'), 10) || 0,
          minuteLabel: minuteLabel || 'LIVE',
          label: pickLang(lang, {
            es: 'Gol / Jugada guardada',
            ca: 'Gol / Jugada guardada',
            en: 'Saved Goal / Highlight',
          }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        showFeedback(data?.error || 'Espera ~10s a que se llene el búfer de vídeo.');
        return;
      }
      if (data.clip) {
        setClips((prev) => [data.clip, ...prev.filter((c) => c.id !== data.clip.id)]);
        showFeedback('Clip guardado en Goles grabados.');
      }
    } catch {
      showFeedback('No se pudo guardar el clip ahora mismo.');
    } finally {
      setCapturing(false);
    }
  };

  const handleTogglePause = async () => {
    triggerHaptic('light');
    if (status?.armed) {
      setManuallyPaused(true);
      if (matchKey) {
        await fetch('/api/goal-vault/disarm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matchKey }),
        }).catch(() => {});
      }
      setStatus((prev) => (prev ? { ...prev, armed: false, recording: false } : prev));
    } else {
      setManuallyPaused(false);
      await armVault();
    }
  };

  const handleDeleteClip = async (clipId: string) => {
    triggerHaptic('light');
    if (activeReplayClip?.id === clipId) setActiveReplayClip(null);
    setClips((prev) => prev.filter((c) => c.id !== clipId));
    await fetch(`/api/goal-vault/clips/${encodeURIComponent(clipId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  if (!homeTeam || !awayTeam) return null;

  const isRecording = Boolean(status?.armed && status?.recording);
  const visibleClipsCount = clips.length;

  return (
    <div className="rounded-xl bg-[var(--bg-elevated)] border border-white/[0.08] overflow-hidden transition-all">
      {/* Collapsed unobtrusive bar — hidden by default until user clicks */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          const next = !isOpen;
          setIsOpen(next);
          if (next) void fetchVaultState(false);
        }}
        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/12 border border-emerald-400/25 text-emerald-300 shrink-0">
            <Film className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {pickLang(lang, {
                  es: 'Goles grabados',
                  ca: 'Gols gravats',
                  en: 'Recorded Goals',
                })}
              </span>
              {!antiSpoilerEnabled && visibleClipsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  {visibleClipsCount}
                </span>
              )}
              {isRecording && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.05] text-zinc-300 border border-white/[0.08]"
                  title="Grabación silenciosa en servidor (0% impacto en tu directo)"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>REC</span>
                </span>
              )}
            </div>
            <div className="text-[11px] text-zinc-400 truncate">
              {antiSpoilerEnabled && !isOpen
                ? pickLang(lang, {
                    es: 'Oculto (anti-spoiler) · Pulsa para ver los goles del partido',
                    ca: 'Ocult (anti-espòiler) · Prem per veure els gols',
                    en: 'Hidden (anti-spoiler) · Tap to view recorded goals',
                  })
                : pickLang(lang, {
                    es: 'Pulsa para desplegar los goles capturados sin cortar tu directo',
                    ca: 'Prem per desplegar els gols capturats sense tallar el directe',
                    en: 'Tap to expand captured goals without interrupting live playback',
                  })}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 shrink-0">
          <span className="hidden sm:inline">
            {isOpen
              ? pickLang(lang, { es: 'Ocultar', ca: 'Ocultar', en: 'Hide' })
              : pickLang(lang, { es: 'Abrir', ca: 'Obrir', en: 'Open' })}
          </span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {/* Expanded drawer */}
      {isOpen && (
        <div className="border-t border-white/[0.07] px-3.5 sm:px-4 py-3.5 space-y-3.5 bg-black/25">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              {isRecording ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/25 text-emerald-300 font-semibold">
                  <Radio className="w-3 h-3 animate-pulse" />
                  <span>
                    {pickLang(lang, {
                      es: `Capturando en servidor · Búfer ${formatBufferDuration(status?.bufferedSeconds || 0)}`,
                      ca: `Capturant al servidor · Búfer ${formatBufferDuration(status?.bufferedSeconds || 0)}`,
                      en: `Capturing on server · Buffer ${formatBufferDuration(status?.bufferedSeconds || 0)}`,
                    })}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-zinc-300">
                  <span>
                    {status?.lastError
                      ? 'En pausa (señal en espera)'
                      : statusState === 'finished'
                        ? 'Partido finalizado'
                        : 'Captura en espera'}
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canArm && (
                <button
                  type="button"
                  disabled={capturing}
                  onClick={() => void handleManualCapture()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/35 text-emerald-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {capturing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PlusCircle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {pickLang(lang, {
                      es: 'Guardar últimos 45s',
                      ca: 'Guardar últims 45s',
                      en: 'Save last 45s',
                    })}
                  </span>
                </button>
              )}
              {canArm && (
                <button
                  type="button"
                  onClick={() => void handleTogglePause()}
                  title={status?.armed ? 'Pausar captura en servidor' : 'Reanudar captura'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-semibold cursor-pointer"
                >
                  {status?.armed ? (
                    <>
                      <Square className="w-3 h-3" />
                      <span className="hidden sm:inline">Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span className="hidden sm:inline">Activar</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void fetchVaultState(false)}
                title="Actualizar goles"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {feedback && (
            <div className="text-xs px-3 py-2 rounded-lg bg-amber-400/10 border border-amber-400/25 text-amber-200">
              {feedback}
            </div>
          )}

          {/* Isolated inline replay player — plays independently without touching the live stream */}
          {activeReplayClip && (
            <div className="rounded-xl bg-black border border-white/15 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-zinc-900/90 border-b border-white/10">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                    {activeReplayClip.minuteLabel}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {activeReplayClip.scorerName} · {activeReplayClip.scoreLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={activeReplayClip.videoUrl}
                    download={`gol_${activeReplayClip.minuteLabel.replace(/[^0-9a-z]/gi, '') || 'live'}.mp4`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                  >
                    <Download className="w-3 h-3" />
                    <span>MP4</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveReplayClip(null)}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
                    aria-label="Cerrar replay"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <video
                key={activeReplayClip.id}
                src={activeReplayClip.videoUrl}
                poster={activeReplayClip.posterUrl || undefined}
                controls
                playsInline
                autoPlay
                className="w-full max-h-[340px] bg-black"
              />
            </div>
          )}

          {/* Recorded goals grid */}
          {clips.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center space-y-1">
              <div className="text-xs font-semibold text-zinc-300">
                {pickLang(lang, {
                  es: 'Aún no hay goles grabados en este partido',
                  ca: 'Encara no hi ha gols gravats en aquest partit',
                  en: 'No recorded goals for this match yet',
                })}
              </div>
              <div className="text-[11px] text-zinc-500">
                {pickLang(lang, {
                  es: 'El servidor captura cada gol automáticamente (~18s tras marcar) o puedes pulsar «Guardar últimos 45s» cuando quieras.',
                  ca: 'El servidor captura cada gol automàticament (~18s després) o pots prémer «Guardar últims 45s».',
                  en: 'The server captures each goal automatically (~18s after scoring), or tap "Save last 45s" anytime.',
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {clips.map((clip) => {
                const isPlaying = activeReplayClip?.id === clip.id;
                return (
                  <div
                    key={clip.id}
                    className={`rounded-xl overflow-hidden border transition-all bg-zinc-900/80 ${
                      isPlaying
                        ? 'border-emerald-400/60 ring-1 ring-emerald-400/30'
                        : 'border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setActiveReplayClip(clip);
                      }}
                      className="relative w-full aspect-video bg-zinc-950 block overflow-hidden group cursor-pointer"
                    >
                      {clip.posterUrl ? (
                        <img
                          src={clip.posterUrl}
                          alt={clip.scorerName}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black text-zinc-600">
                          <Film className="w-7 h-7" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <div className="absolute top-2 left-2 flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-extrabold text-emerald-300">
                          {clip.minuteLabel}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-bold text-white">
                          {clip.scoreLabel}
                        </span>
                        {clip.isDisallowedVar && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/85 text-[10px] font-extrabold text-white">
                            VAR
                          </span>
                        )}
                      </div>
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-semibold text-zinc-200">
                        {clip.durationSec}s
                      </span>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white group-hover:bg-emerald-500 group-hover:border-emerald-400 transition-colors">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </span>
                      </div>
                    </button>

                    <div className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {clip.scorerName}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {clip.teamName || `${clip.homeTeam} vs ${clip.awayTeam}`}
                          {clip.source === 'manual' ? ' · Manual' : ' · Auto'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={clip.videoUrl}
                          download={`gol_${clip.id}.mp4`}
                          title="Descargar MP4"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteClip(clip.id)}
                          title="Eliminar clip"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
