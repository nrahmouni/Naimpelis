import React, { memo, useCallback, useEffect, useRef, useState } from 'react';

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

// Verified 200 OK educational YouTube videos for React 19, Modern Angular (Signals) & Frontend Architecture
export const CURATED_TOPIC_VIDEOS: Record<number, VideoRecommendation[]> = {
  1: [
    {
      title: 'How Does React Actually Work? React.js Deep Dive #1',
      youtubeId: '7YhdqIR2Yzo',
      channel: 'Philip Fabianek',
      duration: '11:05',
      description: 'Cómo React Fiber divide el trabajo en render phase, reconciliación VDOM y commit phase.',
    },
    {
      title: 'Curso de Reactjs desde Cero para Principiantes (Español)',
      youtubeId: 'rLoWMU4L_qE',
      channel: 'Fazt Code',
      duration: '2:15:00',
      description: 'Fundamentos de componentes, JSX, props y estado explicados desde cero en español.',
    },
    {
      title: 'Virtual DOM vs Proxies vs Signals: React, Vue, Angular',
      youtubeId: '1HI6oIwipqo',
      channel: 'Techno Bytes Unlocked',
      duration: '05:24',
      description: 'Comparativa arquitectónica entre el reconciliador VDOM de React y las Signals de Angular.',
    },
    {
      title: 'Angular is back with a vengeance (Signals vs React)',
      youtubeId: 'nQ2A30cD3Q8',
      channel: 'Fireship',
      duration: '03:48',
      description: 'Resumen rápido del modelo reactivo fino de Angular Signals frente al renderizado declarativo.',
    },
  ],
  2: [
    {
      title: 'Full React Tutorial - Using State (useState hook)',
      youtubeId: '4pO-HcG2igk',
      channel: 'Net Ninja',
      duration: '12:44',
      description: 'Manejo de estado inmutable en React frente a asignaciones directas en Angular.',
    },
    {
      title: 'Async tasks inside React.useEffect can create Stale Closure BUGS!',
      youtubeId: 'QdByGrUzmY8',
      channel: 'Joel Codes',
      duration: '08:24',
      description: 'Por qué ocurren los cierres obsoletos (stale closures) en useEffect y cómo evitar race conditions.',
    },
    {
      title: 'Why "Stale Closure" Misleads React Devs',
      youtubeId: '7yw_D3h4xSo',
      channel: 'UI Engineering',
      duration: '12:37',
      description: 'Modelo mental real de closures por render en Hooks frente a señales mutables.',
    },
  ],
  3: [
    {
      title: 'Full React Tutorial #27 - Controlled Inputs (forms)',
      youtubeId: 'IkMND33x0qQ',
      channel: 'Net Ninja',
      duration: '09:27',
      description: 'De [(ngModel)] en Angular a inputs controlados con flujo unidireccional en React.',
    },
    {
      title: 'ReactJS Tutorial - 21 - Basics of Form Handling',
      youtubeId: '7Vo_VCcWupQ',
      channel: 'Codevolution',
      duration: '13:49',
      description: 'Patrones limpios de formularios controlados, eventos sintéticos y callbacks.',
    },
  ],
  4: [
    {
      title: 'Zustand - Complete Tutorial',
      youtubeId: '_ngCLZ5Iz-0',
      channel: 'Cosden Solutions',
      duration: '19:27',
      description: 'Estado global reactivo con selectores finos y cero waterfalls frente a Context API.',
    },
    {
      title: 'Zustand Tutorial – Simple State Management in React',
      youtubeId: 'h2QN8cBsy-A',
      channel: 'Austin Davis',
      duration: '11:01',
      description: 'Store externo suscrito con selectores atómicos como alternativa a servicios DI + BehaviorSubject.',
    },
  ],
  5: [
    {
      title: 'React Memo | useMemo | useCallback - Optimize Performance',
      youtubeId: '3cYtqrNUiVw',
      channel: 'Justin Kim',
      duration: '25:54',
      description: 'Cuándo usar React.memo, useMemo y useCallback para evitar re-renders innecesarios (equivalente OnPush).',
    },
    {
      title: 'React JS 19 Advanced | useCallback hook, React.memo & Avoid Rerenders',
      youtubeId: 'tNn0vMDvuVU',
      channel: 'LEARNING PARTNER',
      duration: '09:56',
      description: 'Estabilidad referencial en callbacks y memoización efectiva en React 19.',
    },
  ],
  6: [
    {
      title: 'React Vite Testing Tutorial - Vitest Testing Crash Course',
      youtubeId: 'CxSL0knFxAs',
      channel: 'PedroTech',
      duration: '38:45',
      description: 'Testing profesional con Vitest y React Testing Library orientado a comportamiento real.',
    },
    {
      title: 'React Testing Tutorial - 40 - Custom React Hooks',
      youtubeId: 'Ru4V8yCR6jQ',
      channel: 'Codevolution',
      duration: '07:36',
      description: 'Estrategias de test unitario para Custom Hooks reutilizables y casos límite.',
    },
  ],
};

function sanitizeTopicForYouTube(rawTopic: string): string {
  return rawTopic
    .replace(/^#\d+\s*/, '')
    .replace(/^Nivel\s*\d+\s*:\s*/i, '')
    .replace(/[·|➔→()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface FloatingYouTubeHelperProps {
  day: number;
  topicKeyword?: string;
}

export const FloatingYouTubeHelper: React.FC<FloatingYouTubeHelperProps> = memo(({ day, topicKeyword }) => {
  const cleanTopic = sanitizeTopicForYouTube(topicKeyword || '');
  const contextKey = `${day}::${cleanTopic}`;

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);
  const [customVideo, setCustomVideo] = useState<VideoRecommendation | null>(null);
  const [searchQuery, setSearchQuery] = useState(cleanTopic);
  const [searchResults, setSearchResults] = useState<YouTubeCatalogResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const autoFetchedKeyRef = useRef<string | null>(null);
  const activeContextRef = useRef<string>(contextKey);
  activeContextRef.current = contextKey;

  const defaultVideos = CURATED_TOPIC_VIDEOS[day] || CURATED_TOPIC_VIDEOS[1]!;
  const currentVideo = customVideo ?? defaultVideos[Math.min(activeVideoIdx, defaultVideos.length - 1)]!;

  // Reset playlist and search input whenever lesson/topic changes
  useEffect(() => {
    setCustomVideo(null);
    setActiveVideoIdx(0);
    setSearchQuery(cleanTopic);
    setSearchResults([]);
    setHasSearched(false);
    setSearchError(null);
    autoFetchedKeyRef.current = null;
  }, [contextKey, cleanTopic]);

  const handleSearchVideos = useCallback(
    async (rawQuery: string, opts?: { autoSelectFirst?: boolean; targetContextKey?: string }) => {
      const sanitized = sanitizeTopicForYouTube(rawQuery || cleanTopic || `React Día ${day}`);
      if (!sanitized) return;

      const requestContext = opts?.targetContextKey ?? activeContextRef.current;
      const queryWithDomain = /react|angular|hooks|zustand|vitest/i.test(sanitized)
        ? sanitized
        : `React ${sanitized}`;

      setSearching(true);
      setSearchError(null);
      setHasSearched(true);

      try {
        const res = await fetch(`/api/catalog/youtube?q=${encodeURIComponent(queryWithDomain)}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const payload = (await res.json()) as {
          success?: boolean;
          videos?: YouTubeCatalogResult[];
        };

        if (activeContextRef.current !== requestContext) {
          return;
        }

        const videos = Array.isArray(payload.videos) ? payload.videos.filter((v) => v.videoId) : [];
        setSearchResults(videos);

        if (videos.length > 0 && opts?.autoSelectFirst) {
          const top = videos[0]!;
          setCustomVideo({
            title: top.title,
            youtubeId: top.videoId,
            channel: top.channel,
            duration: top.duration || 'Tutorial',
            description: `Cargado automáticamente para la lección actual: "${cleanTopic || sanitized}".`,
          });
        } else if (videos.length === 0 && !opts?.autoSelectFirst) {
          setSearchError(
            'No se encontraron vídeos nuevos para esa búsqueda. Usa los recomendados verificados abajo.'
          );
        }
      } catch {
        if (activeContextRef.current !== requestContext) {
          return;
        }
        setSearchResults([]);
        if (!opts?.autoSelectFirst) {
          setSearchError(
            'El catálogo en vivo de YouTube no respondió. Puedes reproducir los vídeos verificados del día.'
          );
        }
      } finally {
        if (activeContextRef.current === requestContext) {
          setSearching(false);
        }
      }
    },
    [cleanTopic, day]
  );

  // Automatically fetch topic-specific YouTube videos when the player opens on a lesson/topic
  useEffect(() => {
    if (!isOpen || !cleanTopic) return;
    if (autoFetchedKeyRef.current === contextKey) return;
    autoFetchedKeyRef.current = contextKey;
    void handleSearchVideos(cleanTopic, { autoSelectFirst: false, targetContextKey: contextKey });
  }, [isOpen, cleanTopic, contextKey, handleSearchVideos]);

  const handleSelectSearchVideo = (item: YouTubeCatalogResult) => {
    setCustomVideo({
      title: item.title,
      youtubeId: item.videoId,
      channel: item.channel,
      duration: item.duration || 'Tutorial',
      description: item.views
        ? `Vídeo seleccionado para "${cleanTopic || `Día ${day}`}" (${item.views}).`
        : `Vídeo seleccionado del catálogo integrado de YouTube.`,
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
              ? 'bottom-16 right-3 sm:bottom-5 sm:right-5 w-72 p-2'
              : 'bottom-16 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[480px] md:w-[560px] max-h-[78vh] flex flex-col'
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
              <span className="font-semibold text-[var(--rl-text-primary)] truncate max-w-[220px] sm:max-w-[320px]">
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
              {cleanTopic && (
                <div className="flex items-center justify-between gap-2 text-[11px] rounded-lg px-2.5 py-1.5 bg-[var(--rl-bg-elevated)] border border-[var(--rl-border)]">
                  <span className="text-[var(--rl-text-secondary)] truncate">
                    Tema actual: <strong className="text-[var(--rl-text-primary)]">{cleanTopic}</strong>
                  </span>
                  {searching && <span className="font-mono text-cyan-400 shrink-0">Sincronizando...</span>}
                </div>
              )}

              {/* Responsive Iframe Container */}
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black shadow-inner">
                <iframe
                  key={currentVideo.youtubeId}
                  src={`https://www.youtube-nocookie.com/embed/${currentVideo.youtubeId}?rel=0&modestbranding=1`}
                  title={currentVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 h-full w-full border-0"
                />
              </div>

              {/* Video Info + Direct Fallback Link */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--rl-text-secondary)]">
                  <span>
                    Canal: <strong>{currentVideo.channel}</strong>
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono">Duración: {currentVideo.duration}</span>
                    <a
                      href={`https://www.youtube.com/watch?v=${currentVideo.youtubeId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:underline font-medium"
                    >
                      Ver en YouTube ↗
                    </a>
                  </div>
                </div>
                <p className="text-xs text-[var(--rl-text-primary)] leading-relaxed">{currentVideo.description}</p>
              </div>

              {/* Direct playback helper if third-party iframe cookies are blocked in browser */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--rl-bg-elevated)] border border-[var(--rl-border)] text-[10px] text-[var(--rl-text-secondary)]">
                <span className="truncate">¿Restricción de reproducción en tu navegador?</span>
                <a
                  href={`https://www.youtube.com/watch?v=${currentVideo.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-cyan-400 hover:underline shrink-0"
                >
                  Abrir en YouTube ↗
                </a>
              </div>

              {/* Live Topic Search Results */}
              {hasSearched && searchResults.length > 0 && !searching && (
                <div className="space-y-1.5 border-t border-[var(--rl-border)] pt-2.5">
                  <span className="text-[11px] font-semibold text-[var(--rl-text-secondary)] block">
                    Vídeos encontrados para este tema ({searchResults.length}):
                  </span>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {searchResults.slice(0, 6).map(item => {
                      const isPlaying = customVideo?.youtubeId === item.videoId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectSearchVideo(item)}
                          className={`w-full text-left p-2 rounded-lg border text-xs transition-colors flex items-center gap-2.5 ${
                            isPlaying ? 'rl-interactive-tile-active' : 'rl-interactive-tile'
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
                </div>
              )}

              {/* Curated Verified Playlist Backup for this Day */}
              {defaultVideos.length > 0 && (
                <div className="space-y-1.5 border-t border-[var(--rl-border)] pt-2.5">
                  <span className="text-[11px] font-semibold text-[var(--rl-text-secondary)] block">
                    Selección verificada del Día {day} (respaldo sin fallos):
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {defaultVideos.map((vid, idx) => {
                      const isActive =
                        (customVideo === null && activeVideoIdx === idx) ||
                        customVideo?.youtubeId === vid.youtubeId;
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

              {/* In-App YouTube Manual Search */}
              <div className="border-t border-[var(--rl-border)] pt-2.5 space-y-2">
                <span className="text-[11px] font-semibold text-[var(--rl-text-secondary)] block">
                  Buscar otro vídeo dentro del laboratorio:
                </span>
                <div className="flex gap-1.5">
                  <input
                    type="search"
                    aria-label="Buscar tutorial en YouTube"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={cleanTopic ? `Ej: ${cleanTopic}` : 'Ej: useEffect stale closure'}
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
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
});
FloatingYouTubeHelper.displayName = 'FloatingYouTubeHelper';
