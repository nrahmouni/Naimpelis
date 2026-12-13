import React from 'react';
import { AlertTriangle, ExternalLink, Film, Loader2, RotateCcw, Tv, Users, Volume2, VolumeX, X, Youtube } from 'lucide-react';
import type { AppLanguage, CatalogMovie, MediaRichDetails } from '../../types';
import type { MovieAudioLangPreference } from '../MediaDetailsModal';
import { triggerHaptic } from '../../utils/haptics';
import { pickLang } from '../../utils/i18n';
import type { VideoModuleState } from '../../utils/videoPlaybackStateMachine';
import { PosterImage } from '../ui/PosterImage';
import type { FlagCode } from '../ui/LanguageBadge';

export const AUDIO_LANGUAGE_OPTIONS: {
  code: MovieAudioLangPreference;
  flagCode: FlagCode;
  labelEs: string;
  labelCa: string;
  labelEn: string;
  subEs: string;
  subCa: string;
  subEn: string;
}[] = [
  {
    code: 'ES',
    flagCode: 'es',
    labelEs: 'Castellano',
    labelCa: 'Castellà',
    labelEn: 'Spanish (Spain)',
    subEs: 'Castellano HD',
    subCa: 'Castellà HD',
    subEn: 'Castilian HD',
  },
  {
    code: 'LAT',
    flagCode: 'lat',
    labelEs: 'Latino',
    labelCa: 'Llatí',
    labelEn: 'Latin Spanish',
    subEs: 'Latino HD',
    subCa: 'Llatí HD',
    subEn: 'LatAm HD',
  },
  {
    code: 'VOSE',
    flagCode: 'vose',
    labelEs: 'Subtitulado (VOSE)',
    labelCa: 'Subtitulat (VOSE)',
    labelEn: 'Subtitled',
    subEs: 'Subtitulado ES',
    subCa: 'Subtitulat',
    subEn: 'Subtitled',
  },
  {
    code: 'EN',
    flagCode: 'en',
    labelEs: 'Versión original (EN)',
    labelCa: 'Versió original (EN)',
    labelEn: 'Original (EN)',
    subEs: 'Original HD',
    subCa: 'Original HD',
    subEn: 'Original HD',
  },
];

interface MediaDetailsHeroProps {
  lang: AppLanguage;
  title: string;
  isSeries: boolean;
  backdrop?: string;
  details: MediaRichDetails | null;
  playTrailer: boolean;
  trailerMuted: boolean;
  trailerState: VideoModuleState;
  trailerRetryNonce: number;
  trailerEmbedUrl: string | null;
  trailerIframeRef: React.MutableRefObject<HTMLIFrameElement | null>;
  onTrailerIframeLoad: () => void;
  onRetryTrailer: () => void;
  onToggleTrailerMute: () => void;
  setPlayTrailer: React.Dispatch<React.SetStateAction<boolean>>;
  setTrailerMuted: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
}

export const MediaDetailsHero: React.FC<MediaDetailsHeroProps> = ({
  lang,
  title,
  isSeries,
  backdrop,
  details,
  playTrailer,
  trailerMuted,
  trailerState,
  trailerRetryNonce,
  trailerEmbedUrl,
  trailerIframeRef,
  onTrailerIframeLoad,
  onRetryTrailer,
  onToggleTrailerMute,
  setPlayTrailer,
  setTrailerMuted,
  onClose,
}) => (
  <div className="relative w-full aspect-video max-h-[36dvh] sm:max-h-[380px] bg-[#000000] shrink-0 overflow-hidden">
    {playTrailer && details?.trailerKey ? (
      trailerState.status === 'error' || !trailerEmbedUrl ? (
        <div
          role="alert"
          className="w-full h-full bg-[#000000] flex flex-col items-center justify-center gap-3 p-5 text-center"
        >
          <AlertTriangle className="w-7 h-7 text-amber-400" />
          <p className="text-xs sm:text-sm font-semibold text-white max-w-md">
            {trailerState.status === 'error'
              ? trailerState.message
              : pickLang(lang, {
                  es: 'No se pudo cargar el tráiler en este dispositivo.',
                  ca: 'No s’ha pogut carregar el tràiler.',
                  en: 'Could not load the trailer on this device.',
                })}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onRetryTrailer}
              className="min-h-11 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
            </button>
            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(details.trailerKey)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-10 px-4 rounded-xl bg-[#000000] border border-white/25 text-white hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>YouTube</span>
            </a>
            <button
              type="button"
              onClick={() => setPlayTrailer(false)}
              className="min-h-10 px-3.5 rounded-xl bg-[#000000] border border-white/20 text-zinc-300 hover:bg-white/10 text-xs font-semibold cursor-pointer"
            >
              {pickLang(lang, { es: 'Cerrar tráiler', ca: 'Tancar tràiler', en: 'Close trailer' })}
            </button>
          </div>
        </div>
      ) : (
        <div className="relative w-full h-full bg-[#000000]">
          <iframe
            ref={trailerIframeRef}
            key={`${details.trailerKey}-${trailerRetryNonce}`}
            title={`${title} Trailer`}
            src={trailerEmbedUrl}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={onTrailerIframeLoad}
            className="w-full h-full border-0 bg-[#000000]"
          />
          {trailerState.status === 'loading' && (
            <div
              role="status"
              className="pointer-events-none absolute bottom-3 left-3 px-3 py-1.5 rounded-full bg-[#000000] border border-white/20 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-200" />
              <span>{trailerState.label}</span>
            </div>
          )}
        </div>
      )
    ) : backdrop ? (
      <>
        <PosterImage
          src={backdrop}
          alt={title}
          aspect="none"
          priority
          className="w-full h-full"
          imgClassName="object-cover"
          fallbackTitle={title}
          fallbackIcon={
            isSeries ? <Tv className="w-6 h-6 text-zinc-500" /> : <Film className="w-6 h-6 text-zinc-500" />
          }
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D12] via-[#0D0D12]/40 to-black/30 pointer-events-none" />
      </>
    ) : (
      <div className="w-full h-full flex items-center justify-center bg-[#000000]">
        {isSeries ? <Tv className="w-12 h-12 text-zinc-600" /> : <Film className="w-12 h-12 text-zinc-600" />}
      </div>
    )}

    <div className="sm:hidden absolute top-2 inset-x-0 z-20 flex justify-center pointer-events-none">
      <div className="sheet-handle bg-white/40" />
    </div>

    <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
      {playTrailer && details?.trailerKey && trailerState.status !== 'error' && (
        <button
          type="button"
          onClick={onToggleTrailerMute}
          className={`min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
            trailerMuted
              ? 'bg-white border-white text-black'
              : 'bg-[#0D0D12]/85 hover:bg-[#14141C] border-white/20 text-white'
          }`}
          title={
            trailerMuted
              ? pickLang(lang, {
                  es: 'Activar sonido del tráiler',
                  ca: 'Activar so del tràiler',
                  en: 'Unmute trailer',
                })
              : pickLang(lang, {
                  es: 'Silenciar tráiler',
                  ca: 'Silenciar tràiler',
                  en: 'Mute trailer',
                })
          }
        >
          {trailerMuted ? (
            <>
              <VolumeX className="w-3.5 h-3.5" />
              <span>{pickLang(lang, { es: 'Activar sonido', ca: 'Activar so', en: 'Unmute' })}</span>
            </>
          ) : (
            <>
              <Volume2 className="w-3.5 h-3.5 text-zinc-200" />
              <span>{pickLang(lang, { es: 'Sonido', ca: 'So', en: 'Sound' })}</span>
            </>
          )}
        </button>
      )}
      {details?.trailerKey && (
        <button
          type="button"
          onClick={() => {
            setPlayTrailer((v) => {
              const next = !v;
              if (next) setTrailerMuted(false);
              return next;
            });
          }}
          className="min-h-[36px] px-3 rounded-xl bg-[#0D0D12]/85 hover:bg-[#14141C] border border-white/20 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
        >
          <Youtube className="w-3.5 h-3.5 text-[#A78BFA]" />
          <span>
            {playTrailer
              ? pickLang(lang, { es: 'Ocultar tráiler', ca: 'Amagar tràiler', en: 'Hide trailer' })
              : pickLang(lang, { es: 'Tráiler', ca: 'Tràiler', en: 'Trailer' })}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        data-tv-close="true"
        aria-label={pickLang(lang, { es: 'Cerrar ficha', ca: 'Tancar fitxa', en: 'Close details' })}
        className="w-11 h-11 rounded-full bg-[#0D0D12]/85 hover:bg-black border border-white/20 flex items-center justify-center text-white cursor-pointer active:scale-95 transition-all"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  </div>
);

interface MediaDetailsCastAndSimilarProps {
  lang: AppLanguage;
  isSeries: boolean;
  details: MediaRichDetails | null;
  baseYear?: string | number;
  baseGenres?: string[];
  onSelectSimilar: (movie: CatalogMovie) => void;
}

const TECHNICAL_CREW_RE =
  /\b(gaffer|grip|key grip|boom operator|sound mixer|foley|colorist|stunt coordinator|best boy|camera operator|electrician|set dresser|script supervisor|unit production|visual effects|vfx)\b/i;

function translateCastRole(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\bSelf\b/gi, 'Él/Ella mismo/a')
    .replace(/\((voice)\)/gi, '(voz)')
    .replace(/\bvoice\b/gi, 'voz')
    .replace(/\((uncredited)\)/gi, '')
    .replace(/\bExecutive Producer\b/gi, 'Producción ejecutiva')
    .replace(/\bDirector\b/gi, 'Dirección')
    .trim();
}

export const MediaDetailsCastAndSimilar: React.FC<MediaDetailsCastAndSimilarProps> = ({
  lang,
  isSeries,
  details,
  baseYear,
  baseGenres = [],
  onSelectSimilar,
}) => {
  const filteredCast = React.useMemo(() => {
    if (!details?.cast) return [];
    return details.cast
      .filter((actor) => !TECHNICAL_CREW_RE.test(actor.character || ''))
      .slice(0, 12);
  }, [details?.cast]);

  const sortedSimilar = React.useMemo(() => {
    if (!details?.similar) return [];
    const targetYear = Number(String(baseYear || '').slice(0, 4)) || 0;
    const genreSet = new Set(baseGenres.map((g) => g.toLowerCase()));
    return [...details.similar]
      .sort((a, b) => {
        const aGenreHits = (a.genres || []).filter((g) => genreSet.has(g.toLowerCase())).length;
        const bGenreHits = (b.genres || []).filter((g) => genreSet.has(g.toLowerCase())).length;
        if (bGenreHits !== aGenreHits) return bGenreHits - aGenreHits;
        const aYear = Number(String(a.year || '').slice(0, 4)) || 0;
        const bYear = Number(String(b.year || '').slice(0, 4)) || 0;
        if (targetYear && aYear && bYear) {
          return Math.abs(aYear - targetYear) - Math.abs(bYear - targetYear);
        }
        return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      })
      .slice(0, 8);
  }, [details?.similar, baseYear, baseGenres]);

  return (
    <>
      {filteredCast.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-semibold text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
              <span>
                {pickLang(lang, { es: 'Reparto principal', ca: 'Repartiment principal', en: 'Top Cast' })}
              </span>
            </h3>
            {details?.directorOrCreator && (
              <span className="text-[13px] text-[#C2C6D4]">
                {isSeries
                  ? pickLang(lang, { es: 'Creada por ', ca: 'Creada per ', en: 'Created by ' })
                  : pickLang(lang, { es: 'Dirección: ', ca: 'Direcció: ', en: 'Dir. ' })}
                <strong className="text-white font-semibold">{details.directorOrCreator}</strong>
              </span>
            )}
          </div>

          <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar rtv-scroll-fade-x pb-1">
            {filteredCast.map((actor) => {
              const roleLabel = translateCastRole(actor.character);
              return (
                <div
                  key={actor.id}
                  className="w-[122px] sm:w-[136px] shrink-0 rounded-2xl bg-[#0D0D12] border border-white/[0.08] p-3 flex flex-col items-center text-center gap-2"
                >
                  {actor.photo ? (
                    <img
                      src={actor.photo}
                      alt={actor.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover border border-white/10"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-white/[0.07] flex items-center justify-center text-xs font-bold text-zinc-200">
                      {actor.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 w-full space-y-0.5">
                    <div className="text-[13px] font-semibold text-white leading-snug line-clamp-2">{actor.name}</div>
                    {roleLabel && (
                      <div className="text-xs text-[#C2C6D4] leading-snug line-clamp-2">{roleLabel}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sortedSimilar.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="font-display font-semibold text-sm text-zinc-100">
            {pickLang(lang, { es: 'Títulos similares', ca: 'Títols similars', en: 'More Like This' })}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {sortedSimilar.map((sim) => {
              const simRatingNum = Number(String(sim.rating || '').replace(',', '.'));
              const simRatingStr =
                Number.isFinite(simRatingNum) && simRatingNum > 0
                  ? `${simRatingNum.toFixed(1).replace('.', ',')}/10`
                  : null;
              return (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectSimilar(sim);
                  }}
                  className="group text-left rounded-2xl overflow-hidden bg-[#0D0D12] nc-card-sheen border border-white/[0.08] hover:border-[#9146FF]/60 active:scale-95 transition-all cursor-pointer flex flex-col"
                >
                  <PosterImage
                    src={sim.poster}
                    alt={sim.title}
                    aspect="poster"
                    className="w-full"
                    imgClassName="object-cover group-hover:scale-105 transition-transform duration-200"
                    fallbackTitle={sim.title}
                  />
                  <div className="p-2.5 space-y-1">
                    <div className="text-[13px] font-semibold text-white leading-snug line-clamp-2 min-h-[2.6em]">
                      {sim.title}
                    </div>
                    <div className="text-xs text-[#C2C6D4] leading-snug tabular-nums">
                      {sim.year}
                      {simRatingStr ? ` · ★ ${simRatingStr}` : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};
