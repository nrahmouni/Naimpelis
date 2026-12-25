import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Download,
  Film,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import type { GoalVaultClipItem } from '../liveMatch/MatchGoalsVaultDrawer';

interface LibraryMatchGroup {
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  clubTag?: 'barca' | 'madrid';
  latestScoreLabel: string;
  latestClipAt: number;
  isRecordingNow: boolean;
  autoPinned: boolean;
  clips: GoalVaultClipItem[];
}

interface LibraryResponse {
  ok: boolean;
  retentionHours: number;
  autoTeams: string[];
  totalClips: number;
  activeWatchers: Array<{
    matchKey: string;
    homeTeam?: string;
    awayTeam?: string;
    clubTag?: 'barca' | 'madrid';
    recording: boolean;
    bufferedSeconds: number;
  }>;
  matches: LibraryMatchGroup[];
}

export interface SavedGoalsLibraryViewProps {
  lang: AppLanguage;
}

function formatRelativeAge(ts: number): string {
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 2) return 'Ahora';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const hours = Math.round(diffMin / 60);
  if (hours < 24) return `Hace ${hours}h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Hace 1 día' : `Hace ${days} días`;
}

export const SavedGoalsLibraryView: React.FC<SavedGoalsLibraryViewProps> = ({ lang }) => {
  const [clubFilter, setClubFilter] = useState<'all' | 'barca' | 'madrid'>('all');
  const [data, setData] = useState<LibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeClip, setActiveClip] = useState<GoalVaultClipItem | null>(null);

  const loadLibrary = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/goal-vault/library?club=${clubFilter}`);
        if (!res.ok) return;
        const json = (await res.json()) as LibraryResponse;
        if (json?.ok) setData(json);
      } catch {
        // ignore network hiccups
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [clubFilter]
  );

  useEffect(() => {
    void loadLibrary(false);
    const timer = window.setInterval(() => void loadLibrary(true), 25_000);
    return () => window.clearInterval(timer);
  }, [loadLibrary]);

  const handleDelete = async (clipId: string) => {
    triggerHaptic('light');
    if (activeClip?.id === clipId) setActiveClip(null);
    setData((prev) =>
      prev
        ? {
            ...prev,
            totalClips: Math.max(0, prev.totalClips - 1),
            matches: prev.matches
              .map((m) => ({ ...m, clips: m.clips.filter((c) => c.id !== clipId) }))
              .filter((m) => m.clips.length > 0 || m.isRecordingNow),
          }
        : prev
    );
    await fetch(`/api/goal-vault/clips/${encodeURIComponent(clipId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const retentionDays = Math.max(2, Math.round((data?.retentionHours || 72) / 24));
  const activeRecordingCount =
    data?.activeWatchers?.filter((w) => w.recording).length || 0;

  return (
    <div className="space-y-4 pb-8">
      {/* Header banner */}
      <div className="rounded-2xl bg-[var(--bg-elevated)] border border-white/[0.08] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
                <Film className="w-4 h-4" />
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                {pickLang(lang, {
                  es: 'Goles Guardados',
                  ca: 'Gols Gravats',
                  en: 'Saved Goals Vault',
                })}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/[0.06] border border-white/[0.1] text-zinc-200">
                <Clock className="w-3 h-3 text-amber-300" />
                <span>{retentionDays} días</span>
              </span>
              {activeRecordingCount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                  <Radio className="w-3 h-3 animate-pulse" />
                  <span>{activeRecordingCount} en grabación</span>
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
              {pickLang(lang, {
                es: 'FC Barcelona y Real Madrid (masculino) se graban automáticamente 24/7 en el servidor aunque no abras la app. También aparecen aquí los goles de cualquier partido que veas en directo.',
                ca: 'FC Barcelona i Real Madrid (masculí) es graven automàticament 24/7 al servidor encara que no obris l’app. També apareixen aquí els gols de qualsevol partit que vegis.',
                en: 'FC Barcelona & Real Madrid (men’s first team) are recorded automatically 24/7 on the server even when the app is closed, alongside goals from any live match you watch.',
              })}
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => {
              triggerHaptic('light');
              void loadLibrary(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Auto-monitored clubs + filter pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos los partidos' },
                { id: 'barca', label: 'FC Barcelona' },
                { id: 'madrid', label: 'Real Madrid' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setClubFilter(opt.id);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                  clubFilter === opt.id
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.04] text-zinc-300 border-white/[0.09] hover:bg-white/[0.09]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300/90 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Auto-captura 24/7 activa · Barça &amp; Real Madrid</span>
          </div>
        </div>
      </div>

      {/* Inline Replay Player */}
      {activeClip && (
        <div className="rounded-2xl bg-black border border-emerald-400/40 overflow-hidden shadow-2xl">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-zinc-900/95 border-b border-white/10">
            <div className="min-w-0 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-extrabold shrink-0">
                {activeClip.minuteLabel}
              </span>
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {activeClip.scorerName} · {activeClip.homeTeam} {activeClip.scoreLabel}{' '}
                {activeClip.awayTeam}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={activeClip.videoUrl}
                download={`gol_${activeClip.id}.mp4`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>MP4</span>
              </a>
              <button
                type="button"
                onClick={() => setActiveClip(null)}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 cursor-pointer"
                aria-label="Cerrar replay"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <video
            key={activeClip.id}
            src={activeClip.videoUrl}
            poster={activeClip.posterUrl || undefined}
            controls
            playsInline
            autoPlay
            className="w-full max-h-[420px] bg-black"
          />
        </div>
      )}

      {/* Matches & Clips */}
      {loading && !data ? (
        <div className="flex items-center justify-center py-14 text-zinc-400 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Cargando goles guardados...</span>
        </div>
      ) : !data || data.matches.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-dashed border-white/12 p-8 text-center space-y-2">
          <Film className="w-8 h-8 text-zinc-600 mx-auto" />
          <div className="text-sm font-bold text-zinc-200">
            Todavía no hay goles guardados en las últimas {data?.retentionHours || 72}h
          </div>
          <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
            En cuanto empiece un partido del <strong>FC Barcelona</strong> o{' '}
            <strong>Real Madrid</strong> masculino, el servidor empezará a grabar los goles
            automáticamente aquí durante {retentionDays} días sin que tengas que abrir la app.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.matches.map((match) => (
            <section
              key={match.matchKey}
              className="rounded-2xl bg-[var(--bg-elevated)] border border-white/[0.08] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    {match.homeTeam} vs {match.awayTeam}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.08] text-xs font-extrabold text-white">
                    {match.latestScoreLabel}
                  </span>
                  {match.clubTag === 'barca' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/20 text-blue-300 border border-blue-400/30">
                      AUTO · BARÇA
                    </span>
                  )}
                  {match.clubTag === 'madrid' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                      AUTO · MADRID
                    </span>
                  )}
                  {match.isRecordingNow && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>GRABANDO EN VIVO</span>
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0">
                  {match.clips.length} {match.clips.length === 1 ? 'gol' : 'goles'} ·{' '}
                  {formatRelativeAge(match.latestClipAt)}
                </span>
              </div>

              {match.clips.length === 0 ? (
                <div className="px-4 py-5 text-xs text-zinc-400 text-center">
                  Partido monitorizado en directo — los goles aparecerán aquí automáticamente en
                  cuanto se marquen.
                </div>
              ) : (
                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {match.clips.map((clip) => (
                    <div
                      key={clip.id}
                      className={`rounded-xl overflow-hidden border bg-zinc-950/80 transition-all ${
                        activeClip?.id === clip.id
                          ? 'border-emerald-400/60 ring-1 ring-emerald-400/30'
                          : 'border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setActiveClip(clip);
                        }}
                        className="relative w-full aspect-video bg-black block overflow-hidden group cursor-pointer"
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
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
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
                            {clip.teamName || `${clip.homeTeam} vs ${clip.awayTeam}`} ·{' '}
                            {formatRelativeAge(clip.createdAt)}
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
                            onClick={() => void handleDelete(clip.id)}
                            title="Eliminar clip"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
