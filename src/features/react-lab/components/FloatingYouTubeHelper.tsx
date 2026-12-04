import React, { memo, useCallback, useState } from 'react';

export interface VideoRecommendation {
  title: string;
  youtubeId: string;
  channel: string;
  duration: string;
  description: string;
}

interface YouTubeCatalogResult {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
}

// Curated educational YouTube videos for React 19, Modern Angular (Signals) & Frontend Architecture
export const CURATED_TOPIC_VIDEOS: Record<number, VideoRecommendation[]> = {
  1: [
    {
      title: 'React 19 vs Angular Signals: El Cambio de Paradigma',
      youtubeId: 'b0IZo2Aho2Y',
      channel: 'Web Dev Mastery',
      duration: '14:20',
      description:
        'Comparativa visual del bucle de renderizado en React vs el grafo de reactividad de Signals en Angular 18+.',
    },
    {
      title: 'Virtual DOM & Fiber Reconciler Explicado en 10 Minutos',
      youtubeId: '7YhdqIR2Yzo',
      channel: 'Frontend Architecture',
      duration: '11:05',
      description: 'Cómo Fiber divide el trabajo en render phase y commit phase para mantener 60 FPS.',
    },
  ],
  2: [
    {
      title: 'useEffect vs Angular effect(): Stale Closures y Cleanup',
      youtubeId: 'dH6gtH9xV58',
      channel: 'React Deep Dive',
      duration: '16:45',
      description: 'Por qué ocurren los cierres obsoletos (stale closures) y cómo AbortController previene race conditions.',
    },
    {
      title: 'Estado Derivado: La Regla de Oro que el 90% Olvida',
      youtubeId: 'tz0fDABCabw',
      channel: 'Kent C. Dodds Lessons',
      duration: '09:30',
      description: 'Por qué sincronizar estado en useEffect es un antipatrón y cómo calcularlo síncronamente en render.',
    },
  ],
  3: [
    {
      title: 'Componentes Controlados vs Formularios Reactivos de Angular',
      youtubeId: 'IkMND33x0qQ',
      channel: 'TypeScript & React Pro',
      duration: '13:10',
      description: 'De [(ngModel)] a componentes controlados con única fuente de verdad y compound components.',
    },
  ],
  4: [
    {
      title: 'Zustand vs React Context: Por Qué Context NO es un State Manager',
      youtubeId: 'fu-zR2b5k_g',
      channel: 'Modern Frontend',
      duration: '15:50',
      description: 'La diferencia entre inyección de dependencias e interfaces pub/sub de alta frecuencia con selectores.',
    },
  ],
  5: [
    {
      title: 'React Profiler & React.memo: Encontrar Re-renders Fantasma',
      youtubeId: 'V9P4wB4g2sU',
      channel: 'Performance Tuning',
      duration: '18:15',
      description: 'Cómo usar las DevTools de React para medir milisegundos y eliminar re-renders innecesarios.',
    },
  ],
  6: [
    {
      title: 'Mock Interview Senior: Live Coding y TDD con RTL',
      youtubeId: 'GLSSRzn5z48',
      channel: 'Frontend Architect Academy',
      duration: '22:40',
      description: 'Simulacro completo de entrevista técnica para puesto Lead Frontend Architect resolviendo live coding.',
    },
  ],
};

interface FloatingYouTubeHelperProps {
  day: number;
  topicKeyword?: string;
}

export const FloatingYouTubeHelper: React.FC<FloatingYouTubeHelperProps> = memo(({ day, topicKeyword }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);
  const [customVideo, setCustomVideo] = useState<VideoRecommendation | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeCatalogResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const defaultVideos = CURATED_TOPIC_VIDEOS[day] || CURATED_TOPIC_VIDEOS[1]!;
  const currentVideo = customVideo ?? defaultVideos[Math.min(activeVideoIdx, defaultVideos.length - 1)]!;

  const handleSearchVideos = useCallback(
    async (rawQuery: string) => {
      const cleanQuery = (rawQuery || topicKeyword || 'React 19 Signals').trim();
      if (!cleanQuery) return;

      setSearching(true);
      setSearchError(null);
      setHasSearched(true);

      try {
        const res = await fetch(`/api/catalog/youtube?q=${encodeURIComponent(`React Angular ${cleanQuery}`)}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const payload = (await res.json()) as {
          success?: boolean;
          videos?: YouTubeCatalogResult[];
        };

        const videos = Array.isArray(payload.videos) ? payload.videos : [];
        setSearchResults(videos);

        if (videos.length === 0) {
          setSearchError('No se encontraron vídeos para esa búsqueda. Prueba otra palabra clave o usa los recomendados.');
        }
      } catch {
        setSearchResults([]);
        setSearchError('El catálogo en vivo de YouTube no respondió. Puedes reproducir los vídeos recomendados del día.');
      } finally {
        setSearching(false);
      }
    },
    [topicKeyword]
  );

  const handleSelectSearchVideo = (item: YouTubeCatalogResult) => {
    setCustomVideo({
      title: item.title,
      youtubeId: item.videoId,
      channel: item.channel,
      duration: item.duration || 'Tutorial',
      description: item.views
        ? `Vídeo seleccionado del catálogo integrado (${item.views}).`
        : 'Vídeo seleccionado del catálogo integrado de YouTube.',
    });
  };

  return (
    <>
      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
          setIsMinimized(false);
        }}
        aria-label="Abrir vídeo explicativo de YouTube"
        className="inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold rl-tone-danger hover:opacity-90 transition-all shadow-md"
      >
        <span className="flex h-4 w-5 items-center justify-center rounded bg-red-600 text-white text-[10px]">
          ▶
        </span>
        <span>Vídeo Explicativo YouTube</span>
      </button>

      {/* Floating Modal / Picture in Picture */}
      {isOpen && (
        <div
          className={`fixed z-50 transition-all duration-200 shadow-2xl border border-[var(--rl-border-strong)] rounded-2xl overflow-hidden bg-[var(--rl-bg-surface)] ${
            isMinimized
              ? 'bottom-4 right-4 w-72 p-2'
              : 'bottom-4 right-4 w-[92vw] sm:w-[480px] md:w-[560px] max-h-[85vh] flex flex-col'
          }`}
          role="dialog"
          aria-label="Reproductor explicativo de YouTube"
        >
          {/* Header Bar */}
          <div className="flex items-center justify-between border-b border-[var(--rl-border)] bg-[var(--rl-bg-elevated)] px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-4 w-5 shrink-0 items-center justify-center rounded bg-red-600 text-white text-[10px]">
                ▶
              </span>
              <span className="font-semibold text-[var(--rl-text-primary)] truncate max-w-[240px]">
                {currentVideo.title}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsMinimized(v => !v)}
                aria-label={isMinimized ? 'Expandir reproductor' : 'Minimizar reproductor'}
                title={isMinimized ? 'Expandir' : 'Minimizar'}
                className="rounded p-1 text-[var(--rl-text-secondary)] hover:bg-[var(--rl-border)] hover:text-[var(--rl-text-primary)] text-xs"
              >
                {isMinimized ? '🗖' : '🗕'}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar reproductor"
                title="Cerrar reproductor"
                className="rounded p-1 text-[var(--rl-text-secondary)] hover:bg-[var(--rl-border)] hover:text-[var(--rl-text-primary)] text-xs"
              >
                ✕
              </button>
            </div>
          </div>

          {!isMinimized && (
            <div className="p-3 space-y-3 overflow-y-auto max-h-[75vh]">
              {/* Responsive Iframe Container */}
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black shadow-inner">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${currentVideo.youtubeId}?rel=0&modestbranding=1`}
                  title={currentVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 h-full w-full border-0"
                />
              </div>

              {/* Video Info */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--rl-text-secondary)]">
                  <span>
                    Canal: <strong>{currentVideo.channel}</strong>
                  </span>
                  <span className="font-mono">Duración: {currentVideo.duration}</span>
                </div>
                <p className="text-xs text-[var(--rl-text-primary)] leading-relaxed">{currentVideo.description}</p>
              </div>

              {/* Related Videos Playlist for this Day */}
              {defaultVideos.length > 0 && (
                <div className="space-y-1.5 border-t border-[var(--rl-border)] pt-2.5">
                  <span className="text-[11px] font-semibold text-[var(--rl-text-secondary)] block">
                    Vídeos recomendados para este bloque:
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {defaultVideos.map((vid, idx) => {
                      const isActive = customVideo === null && activeVideoIdx === idx;
                      return (
                        <button
                          key={vid.youtubeId}
                          type="button"
                          onClick={() => {
                            setCustomVideo(null);
                            setActiveVideoIdx(idx);
                          }}
                          className={`w-full text-left p-2 rounded-lg border text-xs transition-colors flex items-center justify-between ${
                            isActive
                              ? 'rl-tone-danger font-semibold'
                              : 'border-[var(--rl-border)] hover:bg-[var(--rl-bg-elevated)] text-[var(--rl-text-secondary)]'
                          }`}
                        >
                          <span className="truncate pr-2">{vid.title}</span>
                          <span className="font-mono text-[10px] text-[var(--rl-text-muted)] whitespace-nowrap">
                            {vid.duration}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* In-App YouTube Search */}
              <div className="border-t border-[var(--rl-border)] pt-2.5 space-y-2">
                <span className="text-[11px] font-semibold text-[var(--rl-text-secondary)] block">
                  Buscar otro vídeo dentro del laboratorio (reproducción embebida):
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="search"
                    aria-label="Buscar tutorial en YouTube"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={topicKeyword ? `Ej: ${topicKeyword}` : 'Ej: useEffect stale closure'}
                    className="flex-1 rounded-lg rl-input px-2.5 py-1.5 text-xs focus:outline-none"
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        void handleSearchVideos(searchQuery);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={searching}
                    onClick={() => void handleSearchVideos(searchQuery)}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                  >
                    {searching ? 'Buscando...' : 'Buscar'}
                  </button>
                </div>

                {searching && (
                  <p className="text-[11px] text-[var(--rl-text-secondary)]">
                    Consultando resultados de YouTube para cargarlos aquí mismo...
                  </p>
                )}

                {searchError && !searching && (
                  <div className="rounded-lg border px-2.5 py-2 text-[11px] rl-tone-warning flex items-center justify-between gap-2">
                    <span>{searchError}</span>
                    <button
                      type="button"
                      onClick={() => void handleSearchVideos(searchQuery)}
                      className="underline font-semibold shrink-0"
                    >
                      Reintentar
                    </button>
                  </div>
                )}

                {hasSearched && searchResults.length > 0 && !searching && (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {searchResults.map(item => {
                      const isPlaying = customVideo?.youtubeId === item.videoId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectSearchVideo(item)}
                          className={`w-full text-left p-2 rounded-lg border text-xs transition-colors flex items-center gap-2.5 ${
                            isPlaying
                              ? 'rl-interactive-tile-active'
                              : 'rl-interactive-tile'
                          }`}
                        >
                          {item.thumbnail && (
                            <img
                              src={item.thumbnail}
                              alt=""
                              className="w-14 h-9 rounded object-cover shrink-0 bg-black"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[var(--rl-text-primary)] truncate">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-[var(--rl-text-secondary)] truncate">
                              {item.channel} {item.duration ? `· ${item.duration}` : ''}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
});
FloatingYouTubeHelper.displayName = 'FloatingYouTubeHelper';
