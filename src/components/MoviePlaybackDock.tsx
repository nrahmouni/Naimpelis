import React, { useEffect, useState } from 'react';
import {
  Film,
  Loader2,
  Play,
  Sparkles,
  Users,
  ChevronDown,
  ChevronUp,
  Search,
} from 'lucide-react';
import type { AppLanguage, CatalogMovie, MediaRichDetails } from '../types';
import { pickLang } from '../utils/i18n';
import { triggerHaptic } from '../utils/haptics';
import { PosterImage } from './ui/PosterImage';
import { LanguageBadge } from './ui/LanguageBadge';
import { studioFetch } from '../utils/studioApi';
import { MovieSubtitlesPanel } from './catalog/MovieSubtitlesPanel';

function decodeUiHtmlEntities(raw: string | undefined | null): string {
  const s = String(raw || '');
  if (!s || !s.includes('&')) return s;
  return s
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

export interface ActiveMovieContext {
  tmdbId?: number;
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  poster?: string;
  backdrop?: string;
  overview?: string;
  preferLang?: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT';
}

interface MoviePlaybackDockProps {
  movie: ActiveMovieContext;
  lang: AppLanguage;
  preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT';
  loadingItemId?: string | null;
  onSelectMovie: (movie: CatalogMovie, preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN' | 'CAT') => void;
}

export const MoviePlaybackDock: React.FC<MoviePlaybackDockProps> = ({
  movie,
  lang,
  preferLang,
  loadingItemId,
  onSelectMovie,
}) => {
  const [details, setDetails] = useState<MediaRichDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [synopsisExpanded, setSynopsisExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [aiQuery, setAiQuery] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiProviderLabel, setAiProviderLabel] = useState<string | null>(null);
  const [spoilerSafe, setSpoilerSafe] = useState(true);
  const [aiTurns, setAiTurns] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);

  useEffect(() => {
    setSubtitlesOpen(false);
    setAiTurns((prev) => (prev.length === 0 ? prev : []));
    setAiError(null);
    setAiProviderLabel(null);
    setAiQuery((prev) => (prev === '' ? prev : ''));
    const cleanTitle = (movie.title || '')
      .replace(/\s*\(\s*(?:19|20)\d{2}\s*\)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const effectiveYear =
      (movie.year && /^\d{4}$/.test(movie.year.trim()) ? movie.year.trim() : '') ||
      (movie.title || '').match(/\b((?:19|20)\d{2})\b/)?.[1] ||
      '';
    if (!movie.tmdbId && !cleanTitle) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setSynopsisExpanded(false);

    const idSegment = movie.tmdbId || 0;
    const mediaSegment = movie.mediaType === 'tv' ? 'tv' : 'movie';
    const yearParam = effectiveYear ? `&year=${encodeURIComponent(effectiveYear)}` : '';
    fetch(
      `/api/catalog/details/${mediaSegment}/${idSegment}?lang=${lang}&title=${encodeURIComponent(
        cleanTitle
      )}${yearParam}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.success && data?.details) {
          setDetails(data.details as MediaRichDetails);
        } else if (!cancelled) {
          setDetails(null);
        }
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [movie.tmdbId, movie.title, movie.year, movie.mediaType, lang]);

  const title = decodeUiHtmlEntities(details?.title || movie.title);
  const poster = details?.poster || movie.poster;
  const overview = decodeUiHtmlEntities(details?.overview || movie.overview);
  const year = details?.year || movie.year;
  const rating = details?.rating;
  const runtime = details?.runtimeText;
  const genres = (details?.genres || []).map((g) => decodeUiHtmlEntities(g));
  const cast = details?.cast || [];
  const isSeriesDock = movie.mediaType === 'tv';
  const similarMovies = (details?.similar || [])
    .map((item) => ({ ...item, title: decodeUiHtmlEntities(item.title) }))
    .filter((item) => item.title && item.title !== title);

  const askMovieAi = async (question: string, mode = 'chat') => {
    const q = question.trim();
    if (!q || aiBusy) return;
    if (mode === 'ending' && spoilerSafe) {
      setAiError(
        pickLang(lang, {
          es: 'La explicación del final contiene spoilers. Desactiva “Sin spoilers” para continuar.',
          ca: 'L’explicació del final conté espòilers. Desactiva “Sense espòilers” per continuar.',
          en: 'The ending explanation contains spoilers. Turn off spoiler-safe mode to continue.',
        })
      );
      return;
    }
    setAiBusy(true);
    setAiError(null);
    const nextTurns = [...aiTurns, { role: 'user' as const, text: q }].slice(-10);
    setAiTurns(nextTurns);
    setAiQuery('');
    try {
      const data = await studioFetch<{
        ok: boolean;
        reply: string;
        providerLabel?: string;
        provider?: string;
      }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          lang,
          movieMode: mode,
          spoilerSafe: mode === 'ending' ? false : spoilerSafe,
          movieContext: {
            title,
            year,
            mediaType: isSeriesDock ? 'tv' : 'movie',
            overview,
            genres,
            cast: cast.map((member) => member.name).filter(Boolean),
            rating,
            runtime,
            director: details?.directorOrCreator,
            similarTitles: similarMovies.map((item) => item.title).filter(Boolean).slice(0, 8),
          },
          messages: nextTurns.map((turn) => ({
            role: turn.role === 'assistant' ? 'assistant' : 'user',
            text: turn.text,
          })),
        }),
      });
      const reply = String(data.reply || '').trim();
      if (!reply) throw new Error('empty');
      setAiTurns((prev) => [...prev, { role: 'assistant' as const, text: reply }].slice(-12));
      setAiProviderLabel(data.providerLabel || data.provider || null);
    } catch {
      setAiError(
        pickLang(lang, {
          es: 'No pude obtener una respuesta ahora. Prueba de nuevo en unos segundos.',
          ca: 'No he pogut obtenir una resposta ara. Torna-ho a provar d’aquí uns segons.',
          en: 'I could not get an answer right now. Try again in a few seconds.',
        })
      );
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <section
      aria-label={pickLang(lang, {
        es: 'Ficha de la película y sugerencias',
        ca: 'Fitxa de la pel·lícula i suggeriments',
        en: 'Movie details & suggestions',
      })}
      className="rounded-xl bg-[var(--bg-surface)]/95 border border-white/[0.08] overflow-hidden shadow-[0_18px_48px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-4 h-4 text-zinc-300 shrink-0" />
          <h3 className="font-display font-bold text-xs sm:text-sm text-white break-words">
            {pickLang(lang, {
              es: 'Ficha y similares',
              ca: 'Fitxa i similars',
              en: 'Movie Info & Similar',
            })}
          </h3>
          {loading && <Loader2 className="w-3.5 h-3.5 text-white animate-spin shrink-0" />}
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setCollapsed((v) => !v);
          }}
          aria-label={
            collapsed
              ? pickLang(lang, { es: 'Mostrar ficha', ca: 'Mostrar fitxa', en: 'Show info' })
              : pickLang(lang, { es: 'Ocultar ficha', ca: 'Amagar fitxa', en: 'Hide info' })
          }
          className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3.5 sm:p-4 space-y-5">
          {/* Movie Sheet */}
          <div className="flex gap-3.5 sm:gap-4 items-start">
            <div className="w-20 sm:w-24 shrink-0 rounded-xl overflow-hidden border border-white/10 bg-[#0B0C12] shadow-md">
              <PosterImage
                src={poster}
                alt={title}
                aspect="poster"
                fallbackTitle={title}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="space-y-1.5">
                <h2 className="font-display font-extrabold text-base sm:text-lg text-white leading-snug">
                  {title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 tabular-nums">
                  {rating && (
                    <span className="font-mono font-bold text-[#E9D5FF]">
                      ★ {rating}
                    </span>
                  )}
                  {rating && (year || runtime) && (
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                  )}
                  {year && (
                    <span className="text-zinc-200 font-semibold">
                      {year}
                    </span>
                  )}
                  {year && runtime && (
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                  )}
                  {runtime ? (
                    <span className="text-zinc-300">
                      {runtime}
                    </span>
                  ) : null}
                  <span className="inline-flex items-center ml-0.5">
                    <LanguageBadge code={preferLang} size="xs" />
                  </span>
                </div>
              </div>

              {genres.length > 0 && (
                <p className="text-[11px] font-medium text-zinc-400 leading-snug">
                  {genres.slice(0, 4).join(' · ')}
                </p>
              )}

              {overview && (
                <div className="space-y-1">
                  <p
                    className={`text-xs sm:text-sm text-zinc-300 leading-relaxed ${
                      synopsisExpanded ? '' : 'line-clamp-3'
                    }`}
                  >
                    {overview}
                  </p>
                  {overview.length > 150 && (
                    <button
                      type="button"
                      onClick={() => setSynopsisExpanded((v) => !v)}
                      className="text-[11px] font-bold text-[var(--brand-glow)] hover:text-white cursor-pointer"
                    >
                      {synopsisExpanded
                        ? pickLang(lang, { es: 'Ver menos', ca: 'Veure menys', en: 'Show less' })
                        : pickLang(lang, { es: 'Leer más', ca: 'Llegir més', en: 'Read more' })}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Cast Strip */}
          {cast.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-400 uppercase tracking-wider">
                <Users className="w-3.5 h-3.5 text-[var(--brand-glow)]" />
                <span>{pickLang(lang, { es: 'Reparto', ca: 'Repartiment', en: 'Cast' })}</span>
              </div>
              <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {cast.slice(0, 10).map((actor) => (
                  <div
                    key={`${actor.name}-${actor.character || ''}`}
                    className="w-[110px] shrink-0 p-2 rounded-xl bg-[var(--bg-obsidian)]/60 border border-white/[0.08] flex flex-col items-center text-center gap-1.5"
                  >
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-[var(--bg-elevated)] border border-white/15 shrink-0 flex items-center justify-center text-xs font-bold text-zinc-300">
                      {actor.photo ? (
                        <img
                          src={actor.photo}
                          alt={actor.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        actor.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <p className="text-[11px] font-bold text-white leading-snug break-words w-full">
                      {actor.name}
                    </p>
                    {actor.character && (
                      <p className="text-[10px] text-zinc-400 leading-snug break-words w-full">
                        {actor.character}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Downloadable .SRT Subtitles */}
          <details
            open={subtitlesOpen}
            onToggle={(e) => setSubtitlesOpen(e.currentTarget.open)}
            className="rounded-lg bg-[var(--bg-obsidian)] border border-white/[0.08] overflow-hidden group"
          >
            <summary className="px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer select-none">
              <span>
                {pickLang(lang, {
                  es: 'Subtítulos de la película (.SRT)',
                  ca: 'Subtítols de la pel·lícula (.SRT)',
                  en: 'Movie subtitles (.SRT)',
                })}
              </span>
              <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180 shrink-0" />
            </summary>
            <div className="px-4 pb-4 pt-1">
              <MovieSubtitlesPanel
                tmdbId={movie.tmdbId || details?.tmdbId}
                title={title}
                year={year}
                mediaType={isSeriesDock ? 'tv' : 'movie'}
                lang={lang}
                active={subtitlesOpen}
              />
            </div>
          </details>

          {/* RiffanAI In-Player Movie Copilot */}
          <div className="rounded-xl bg-[var(--bg-obsidian)] border border-white/[0.08] p-3.5 sm:p-4 space-y-3 overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brand-glow)]">
                  <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  <span>
                    {pickLang(lang, {
                      es: isSeriesDock ? 'Asistente IA de esta serie' : 'Asistente IA de esta película',
                      ca: isSeriesDock ? 'Assistent IA d’aquesta sèrie' : 'Assistent IA d’aquesta pel·lícula',
                      en: isSeriesDock ? 'Series AI Copilot' : 'Movie AI Copilot',
                    })}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {pickLang(lang, {
                    es: 'Respuestas gratuitas, con la ficha de RiffanTV y seguimiento en el mismo panel.',
                    ca: 'Respostes gratuïtes, amb la fitxa de RiffanTV i seguiment al mateix panell.',
                    en: 'Free answers grounded in the RiffanTV title card, with follow-ups in this panel.',
                  })}
                </p>
              </div>
              {aiBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--brand-glow)] shrink-0" />}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => setSpoilerSafe((value) => !value)}
                className={`min-h-11 px-3 rounded-full border text-[11px] font-semibold cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)] ${
                  spoilerSafe
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-400/30 text-amber-100'
                }`}
              >
                {spoilerSafe
                  ? pickLang(lang, { es: 'Sin spoilers', ca: 'Sense espòilers', en: 'Spoiler-safe' })
                  : pickLang(lang, { es: 'Spoilers permitidos', ca: 'Espòilers permesos', en: 'Spoilers allowed' })}
              </button>
              <div className="flex items-center gap-2 min-w-0">
                {aiProviderLabel && (
                  <span className="text-[10px] uppercase tracking-wide text-zinc-500 truncate">
                    {pickLang(lang, { es: 'IA libre', ca: 'IA lliure', en: 'Free AI' })} · {aiProviderLabel}
                  </span>
                )}
                {aiTurns.length > 0 && (
                  <button
                    type="button"
                    data-tv-focusable="true"
                    onClick={() => {
                      setAiTurns([]);
                      setAiError(null);
                      setAiProviderLabel(null);
                    }}
                    className="min-h-11 px-3 rounded-full border border-white/[0.08] text-[11px] font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]"
                  >
                    {pickLang(lang, { es: 'Limpiar', ca: 'Netejar', en: 'Clear' })}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {[
                { mode: 'synopsis', label: pickLang(lang, { es: 'Sinopsis sin spoilers', ca: 'Sinopsi sense espòilers', en: 'Spoiler-free synopsis' }) },
                { mode: 'postcredits', label: pickLang(lang, { es: '¿Tiene post-créditos?', ca: 'Té postcrèdits?', en: 'Post-credits scene?' }) },
                { mode: 'trivia', label: pickLang(lang, { es: 'Curiosidades del rodaje', ca: 'Curiositats del rodatge', en: 'Behind-the-scenes trivia' }) },
                { mode: 'review', label: pickLang(lang, { es: '¿Vale la pena y crítica?', ca: 'Val la pena i crítica?', en: 'Reviews & reception' }) },
                { mode: 'ending', label: pickLang(lang, { es: 'Explicación del final', ca: 'Explicació del final', en: 'Ending explained' }) },
                { mode: 'similar', label: pickLang(lang, { es: isSeriesDock ? 'Series parecidas' : 'Películas parecidas', ca: isSeriesDock ? 'Sèries semblants' : 'Pel·lícules semblants', en: 'Similar titles' }) },
                { mode: 'cast', label: pickLang(lang, { es: 'Reparto y trayectoria', ca: 'Repartiment i trajectòria', en: 'Cast & careers' }) },
              ].map((preset) => (
                <button
                  key={preset.mode}
                  type="button"
                  data-tv-focusable="true"
                  disabled={aiBusy}
                  onClick={() => void askMovieAi(preset.label, preset.mode)}
                  className="min-h-11 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] hover:border-white/25 text-[11px] font-semibold text-zinc-200 cursor-pointer active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)] disabled:opacity-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {aiTurns.length > 0 && (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1" aria-live="polite">
                {aiTurns.map((turn, index) => (
                  <div
                    key={`${turn.role}-${index}`}
                    className={`rounded-xl border p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                        : 'bg-[var(--bg-surface)] border-white/[0.08] text-zinc-100'
                    }`}
                  >
                    {turn.text}
                  </div>
                ))}
              </div>
            )}

            {aiBusy && (
              <p className="text-[11px] text-zinc-400">
                {pickLang(lang, { es: 'Pensando con la IA gratuita…', ca: 'Pensant amb la IA gratuïta…', en: 'Thinking with free AI…' })}
              </p>
            )}
            {aiError && (
              <p className="text-[11px] text-amber-200" role="alert">{aiError}</p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askMovieAi(aiQuery, 'chat');
              }}
              className="flex items-center gap-2 w-full min-w-0"
            >
              <input
                type="text"
                data-tv-focusable="true"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                placeholder={pickLang(lang, {
                  es: `Pregunta algo sobre "${title}"...`,
                  ca: `Pregunta sobre "${title}"...`,
                  en: `Ask about "${title}"...`,
                })}
                className="flex-1 min-w-0 min-h-11 px-4 rounded-full bg-white/[0.04] border border-white/[0.09] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]"
              />
              <button
                type="submit"
                data-tv-focusable="true"
                disabled={aiBusy || !aiQuery.trim()}
                className="shrink-0 min-h-11 px-3 sm:px-4 rounded-full rtv-cta-primary disabled:opacity-45 text-xs font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-[var(--brand-glow)]"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{pickLang(lang, { es: 'Buscar', ca: 'Cercar', en: 'Ask' })}</span>
              </button>
            </form>
          </div>

          {/* Similar / Suggested Movies */}
          {similarMovies.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--brand-glow)]">
                <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
                <span>
                  {pickLang(lang, {
                    es: 'Películas similares sugeridas',
                    ca: 'Pel·lícules similars suggerides',
                    en: 'Similar & Suggested Movies',
                  })}
                </span>
              </div>

              <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1">
                {similarMovies.slice(0, 12).map((sim) => {
                  const isLoadingThis = loadingItemId === sim.id;
                  return (
                    <button
                      key={sim.id || sim.tmdbId || sim.title}
                      type="button"
                      disabled={Boolean(loadingItemId)}
                      onClick={() => {
                        triggerHaptic('medium');
                        onSelectMovie(sim, preferLang);
                      }}
                      className="group w-[128px] sm:w-[140px] shrink-0 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] hover:border-white/25 overflow-hidden text-left cursor-pointer transition-all active:scale-[0.97] flex flex-col"
                    >
                      <div className="relative aspect-[2/3] w-full bg-[var(--bg-surface)] overflow-hidden">
                        <PosterImage
                          src={sim.poster}
                          alt={sim.title}
                          aspect="poster"
                          fallbackTitle={sim.title}
                          imgClassName="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                        <span className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full rtv-cta-primary flex items-center justify-center shadow-md opacity-95 group-hover:scale-105 transition-transform">
                          {isLoadingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </span>
                      </div>
                      <div className="p-2.5 min-w-0">
                        <p className="text-xs font-bold text-white leading-snug break-words">
                          {sim.title}
                        </p>
                        <p className="text-[10px] text-zinc-400 tabular-nums mt-0.5 break-words">
                          {sim.year || 'HD'}
                          {sim.rating ? ` · ★ ${sim.rating}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
