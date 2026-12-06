import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Gamepad2,
  Maximize2,
  Play,
  RotateCcw,
  Search,
  Smartphone,
  Tv,
} from 'lucide-react';
import type { GameVoiceChatState } from '../hooks/useGameVoiceChat';
import type {
  BlackjackGameState,
  BoardGameState,
  FutbolChapasState,
  HeadSoccerInput,
  HeadSoccerOnlineState,
  HeadSoccerSimulation,
  PartyGameState,
  PinturilloGameState,
  PokerGameState,
  Pool8BallState,
  RoomGameInviteType,
  RoomMatchResponsesState,
} from '../shared/protocol';
import type { AppLanguage, Participant } from '../types';
import { pickLang } from '../utils/i18n';
import { GameVoiceBar } from './games/GameVoiceBar';
import type { RoomGameActions } from '../hooks/useRoomGameActions';

interface ArcadeRepoCategory {
  id: string;
  label: string;
  emoji: string;
  color: string;
}

interface ArcadeRepoGame {
  id: string;
  slug: string;
  name: string;
  category: string;
  repo: string;
  tech: string;
  tags: string[];
  description: string;
  playUrl: string;
  tvCompatible: boolean;
  controlsHint: string;
}

interface OpenSourceDirectoryEntry {
  slug: string;
  name: string;
  genre: string;
  url: string;
  repo: string;
}

interface GamesHubSectionProps extends RoomGameActions {
  lang: AppLanguage;
  roomId: string;
  currentUser: Participant;
  participants: Participant[];
  roomBoardGame: BoardGameState | null;
  roomPartyGame: PartyGameState | null;
  roomPinturilloGame: PinturilloGameState | null;
  roomPoolGame: Pool8BallState | null;
  roomChapasGame: FutbolChapasState | null;
  roomHeadSoccerGame: HeadSoccerOnlineState | null;
  headSoccerSyncSnapshot: { seq: number; sim: HeadSoccerSimulation } | null;
  headSoccerPeerInput: { side: 0 | 1; input: HeadSoccerInput; seq: number } | null;
  roomPokerGame: PokerGameState | null;
  roomBlackjackGame: BlackjackGameState | null;
  matchResponses: RoomMatchResponsesState | null;
  gameMoveError: string | null;
  isHost: boolean;
  voiceChat?: GameVoiceChatState;
  requestedGameOpen?: { gameType: RoomGameInviteType; seq: number } | null;
  onSelectedGameChange?: (game: RoomGameInviteType | null) => void;
}

export const GamesHubSection: React.FC<GamesHubSectionProps> = ({
  lang,
  gameMoveError,
  voiceChat,
  requestedGameOpen,
  onSelectedGameChange,
}) => {
  const [categories, setCategories] = useState<ArcadeRepoCategory[]>([]);
  const [games, setGames] = useState<ArcadeRepoGame[]>([]);
  const [directory, setDirectory] = useState<OpenSourceDirectoryEntry[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedRepoGame, setSelectedRepoGame] = useState<ArcadeRepoGame | null>(null);
  const [touchDpadEnabled, setTouchDpadEnabled] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/games/repos-catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setCategories(Array.isArray(data.categories) ? data.categories : []);
        setGames(Array.isArray(data.games) ? data.games : []);
        setDirectory(Array.isArray(data.directory) ? data.directory : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!requestedGameOpen?.gameType || games.length === 0) return;
    const requested = requestedGameOpen.gameType.toLowerCase();
    const match = games.find(
      (g) => g.slug.toLowerCase().includes(requested) || g.name.toLowerCase().includes(requested)
    );
    if (match) {
      setSelectedRepoGame(match);
      onSelectedGameChange?.(requestedGameOpen.gameType);
    }
  }, [requestedGameOpen, games, onSelectedGameChange]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev?.data?.type === 'RIFFAN_TV_EXIT_GAME') {
        setSelectedRepoGame(null);
        onSelectedGameChange?.(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onSelectedGameChange]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (activeCategory !== 'all' && activeCategory !== 'directory' && g.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.repo.toLowerCase().includes(q) ||
        g.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [games, activeCategory, searchQuery]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      (d) => d.name.toLowerCase().includes(q) || d.genre.toLowerCase().includes(q)
    );
  }, [directory, searchQuery]);

  const openGame = (game: ArcadeRepoGame) => {
    setSelectedRepoGame(game);
    setIframeKey((k) => k + 1);
    onSelectedGameChange?.('pacman');
  };

  const closeGame = () => {
    setSelectedRepoGame(null);
    onSelectedGameChange?.(null);
  };

  useEffect(() => {
    if (selectedRepoGame) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const onPop = () => {
        setSelectedRepoGame(null);
        onSelectedGameChange?.(null);
      };
      window.addEventListener('popstate', onPop);
      return () => {
        document.body.style.overflow = prev;
        window.removeEventListener('popstate', onPop);
      };
    }
  }, [selectedRepoGame, onSelectedGameChange]);

  const iframeUrl = selectedRepoGame
    ? `${selectedRepoGame.playUrl}${touchDpadEnabled ? '?dpad=1' : ''}`
    : '';

  return (
    <div className="max-w-6xl w-full mx-auto px-4 py-4 space-y-4 pb-28">
      {voiceChat && <GameVoiceBar lang={lang} voice={voiceChat} />}

      {gameMoveError && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3.5 py-2 text-xs font-semibold text-rose-200">
          {gameMoveError}
        </div>
      )}

      {selectedRepoGame && (
        <div
          ref={stageRef}
          className="fixed inset-0 z-[120] bg-[#05070D] flex flex-col w-screen h-screen overflow-hidden"
          style={{ height: '100dvh' }}
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0B0F19] border-b border-white/10 shrink-0 z-10">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={closeGame}
                className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md shrink-0 cursor-pointer"
                title="Volver al catálogo"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="font-extrabold">{pickLang(lang, { es: 'Volver', ca: 'Tornar', en: 'Back' })}</span>
              </button>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-extrabold text-white truncate max-w-[140px] sm:max-w-xs">
                  {selectedRepoGame.name}
                </h2>
                <p className="text-[10px] text-sky-300 truncate hidden xs:block">{selectedRepoGame.controlsHint}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTouchDpadEnabled((v) => !v);
                  setIframeKey((k) => k + 1);
                }}
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  touchDpadEnabled
                    ? 'bg-sky-500/30 border-sky-400 text-sky-200'
                    : 'bg-white/[0.06] border-white/12 text-zinc-300 hover:bg-white/10'
                }`}
                title="Mostrar/ocultar mando en pantalla"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mando D-Pad</span>
              </button>

              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/15 border border-white/10 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                title="Reiniciar partida"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reiniciar</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (document.fullscreenElement) {
                    void document.exitFullscreen?.().catch(() => undefined);
                  } else {
                    void stageRef.current?.requestFullscreen?.().catch(() => undefined);
                  }
                  iframeRef.current?.focus();
                }}
                className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/15 border border-white/10 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                title="Pantalla completa"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 w-full h-full relative bg-black overflow-hidden flex items-center justify-center">
            <iframe
              key={iframeKey}
              ref={iframeRef}
              src={iframeUrl}
              title={selectedRepoGame.name}
              allow="autoplay; fullscreen"
              className="w-full h-full border-0 absolute inset-0"
              onLoad={() => {
                try { iframeRef.current?.focus(); } catch (e) {}
              }}
            />
          </div>
        </div>
      )}

      <>
          <div className="rounded-2xl bg-gradient-to-br from-[#13192D] to-[#0D101B] border border-sky-400/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                <Gamepad2 className="w-4 h-4" />
                <span>Repositorios Open-Source · Web + Smart TV (Samsung Tizen / Google TV)</span>
              </div>
              <p className="text-xs text-zinc-300">
                {games.length} juegos listos de sausi-7/games, gabrielecirulli/2048, daleharvey/pacman y ellisonleao/clumsy-bird con puente automático de mando TV (Flechas, OK y Return).
              </p>
            </div>
            <a
              href="/tv"
              className="min-h-9 px-3.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-bold text-sky-200 inline-flex items-center gap-1.5 shrink-0"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Abrir Modo TV (/tv)</span>
            </a>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 max-w-md bg-white/[0.05] border border-white/12 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={pickLang(lang, {
                  es: 'Buscar juego (2048, Pac-Man, Flappy, Tetris...)',
                  ca: 'Cercar joc...',
                  en: 'Search game...',
                })}
                className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer border ${
                  activeCategory === 'all'
                    ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                    : 'bg-white/[0.05] border-white/10 text-zinc-300'
                }`}
              >
                Todos ({games.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer border ${
                    activeCategory === cat.id
                      ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-300'
                  }`}
                >
                  {cat.emoji} {cat.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setActiveCategory('directory')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer border ${
                  activeCategory === 'directory'
                    ? 'bg-[#2563EB] border-[#60A5FA] text-white'
                    : 'bg-white/[0.05] border-white/10 text-zinc-300'
                }`}
              >
                🌐 Trilarion OpenSource ({directory.length})
              </button>
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-8 text-center text-sm text-zinc-400">
              Cargando catálogo de repositorios GitHub...
            </div>
          ) : activeCategory === 'directory' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredDirectory.map((item) => (
                <a
                  key={item.slug}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-sky-400/50 p-4 flex items-center justify-between gap-3 transition-all"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-sky-300 truncate">{item.genre}</p>
                    <p className="text-sm font-extrabold text-white truncate">{item.name}</p>
                    <p className="text-xs text-zinc-400 truncate">Trilarion/opensourcegames</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-zinc-300 shrink-0" />
                </a>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredGames.map((game) => (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => openGame(game)}
                  className="group rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-sky-400/50 p-4 text-left flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-sky-300 truncate">
                      <span>{game.repo}</span>
                      <span>·</span>
                      <span>{game.tech}</span>
                    </div>
                    <p className="text-sm font-extrabold text-white truncate">{game.name}</p>
                    <p className="text-xs text-zinc-400 line-clamp-2">{game.description}</p>
                  </div>
                  <span className="w-10 h-10 rounded-full bg-sky-500/20 group-hover:bg-sky-500 text-sky-200 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
    </div>
  );
};
